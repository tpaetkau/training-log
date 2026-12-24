"""Records the body scans and meditations: text in voice/scripts, sound out to web/public/voice.

  python voice/record.py              record what is missing or has changed
  python voice/record.py --check      only read the scripts and print the lengths of the pauses

Setup and format: voice/README.md. Lines are recorded once and kept in the cache, so a changed word costs seconds.
"""
import argparse, hashlib, json, os, re, subprocess, sys, tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path(os.environ.get('VOICE_CACHE', Path.home() / 'Library/Caches/training-log-voice'))
OUT = ROOT / 'web/public/voice'
INDEX = ROOT / 'web/src/core/voice-index.json'
VOICE, SPEED, LANG = 'af_heart', 0.82, 'en-us'
RATE = 24000
LEVEL = 10 ** (-21 / 20)  # how loud speech is, on average
SHORTEST, LONGEST = 1.0, 75.0  # seconds between two lines


def programs():
    """Every script as a dict. See README.md for the format."""
    out = []
    for name in ('body-scans', 'foundations', 'singles', 'silent'):
        for block in (ROOT / f'voice/scripts/{name}.txt').read_text().split('=== ')[1:]:
            head, body = block.split('\n---\n', 1)
            pid, *facts = head.strip().split('\n')
            p = {'id': pid.strip(), **dict(f.split(': ', 1) for f in facts)}
            p['lengths'] = [int(n) for n in p['lengths'].split()]
            p['steps'] = []
            for raw in filter(None, (l.strip() for l in body.split('\n'))):
                if raw.startswith('@'):
                    p['steps'].append({'mark': raw[1:]})
                    continue
                m = re.fullmatch(r'(?:(\d+)\| )?(.+?)(?: ~([\d.]+))?', raw)
                p['steps'].append({'from': int(m[1] or 0), 'text': m[2], 'pause': float(m[3] or 1)})
            out.append(p)
    return out


_kokoro = None


def speak(text):
    """One line as sound, from the cache if it was recorded before."""
    global _kokoro
    key = hashlib.sha256(f'{VOICE}|{SPEED}|{LANG}|{text}'.encode()).hexdigest()[:24]
    file = CACHE / 'lines' / f'{key}.wav'
    if not file.exists():
        if _kokoro is None:
            from kokoro_onnx import Kokoro
            _kokoro = Kokoro(str(CACHE / 'kokoro-v1.0.onnx'), str(CACHE / 'voices-v1.0.bin'))
        sound, rate = _kokoro.create(text, voice=VOICE, speed=SPEED, lang=LANG)
        assert rate == RATE
        file.parent.mkdir(parents=True, exist_ok=True)
        sf.write(file, sound, RATE)
    sound = sf.read(file, dtype='float32')[0]
    # Trim the silence around it, so a pause is as long as it says. Fade the cut, so nothing clicks.
    loud = np.flatnonzero(np.abs(sound) > 0.004)
    sound = sound[max(0, loud[0] - 1200): loud[-1] + 2400].copy()
    ramp = np.linspace(0, 1, 480, dtype=np.float32)
    sound[:480] *= ramp
    sound[-480:] *= ramp[::-1]
    active = sound[np.abs(sound) > 0.01]
    return sound * np.clip(LEVEL / np.sqrt(np.mean(active ** 2)), 0.4, 2.5)


def bell(gain=1.0, seconds=11.0):
    """A small singing bowl: a few partials that beat against each other and fade at their own pace."""
    t = np.arange(int(seconds * RATE)) / RATE
    x = np.zeros_like(t)
    for ratio, level, decay in ((1, 1, 3.6), (1.003, 0.6, 3.3), (2.71, 0.42, 2.1), (2.722, 0.24, 1.9), (5.2, 0.12, 1.0), (8.4, 0.04, 0.5)):
        x += level * np.exp(-t / decay) * np.sin(2 * np.pi * 208 * ratio * t)
    x *= np.minimum(1, t / 0.012) * np.minimum(1, (seconds - t) / 1.5)
    return (x / np.abs(x).max() * 0.16 * gain).astype(np.float32)


def lay_out(p, minutes):
    """Where everything goes: [(second, sound)] and the cues for the screen."""
    total = minutes * 60
    steps = [s for s in p['steps'] if 'mark' in s or s['from'] <= minutes]
    spoken = [s for s in steps if 'text' in s]
    sounds = {id(s): speak(s['text']) for s in spoken}
    quiet = p.get('end') == 'quiet'
    if not spoken:
        half = total / 2
        return [(0.5, bell()), (half, bell(0.7)), (total - 16, bell()), (total - 11.5, bell())], [], None
    begin, finish = 6.5, 2.0 if quiet else 13.0
    free = total - begin - finish - sum(len(x) for x in sounds.values()) / RATE
    # The last line runs into the end, so its pause doesn't count.
    weights = [s['pause'] for s in spoken[:-1]]
    lo, hi = 0.0, 60.0
    for _ in range(60):
        unit = (lo + hi) / 2
        if sum(min(LONGEST, max(SHORTEST, unit * w)) for w in weights) < free: lo = unit
        else: hi = unit
    pauses = [min(LONGEST, max(SHORTEST, unit * w)) for w in weights]
    if free < SHORTEST * len(weights) or abs(sum(pauses) - free) > 1:
        raise SystemExit(f"{p['id']} at {minutes} min does not fit: {free:.0f} s of silence for {len(weights)} pauses")
    parts, cues, at, look = [(0.5, bell())], [], begin, None
    pauses = iter(pauses + [0])
    for s in steps:
        if 'mark' in s:
            look = s['mark']
            continue
        cue = [round(at, 1), s['text']]
        if look: cue.append(look)
        look = None
        cues.append(cue)
        parts.append((at, sounds[id(s)]))
        at += len(sounds[id(s)]) / RATE + next(pauses)
    if not quiet: parts += [(total - 11.5, bell())]
    return parts, cues, unit


def main():
    args = argparse.ArgumentParser()
    args.add_argument('--check', action='store_true')
    check = args.parse_args().check
    OUT.mkdir(parents=True, exist_ok=True)
    index, wanted, words = [], set(), 0
    for p in programs():
        words += sum(len(s['text'].split()) for s in p['steps'] if 'text' in s)
        files = {}
        for minutes in p['lengths']:
            parts, cues, unit = lay_out(p, minutes)
            mix = np.zeros(minutes * 60 * RATE, dtype=np.float32)
            for at, sound in parts:
                i = int(at * RATE)
                mix[i: i + len(sound)] += sound[: len(mix) - i]
            assert np.abs(mix).max() < 0.99, f"{p['id']} {minutes} is too loud"
            talk = sum(len(x) for _, x in parts) / RATE / (minutes * 60)
            print(f"{p['id']:24}{minutes:3} min  {len(cues):3} lines  {talk:4.0%} sound  " + (f'pause unit {unit:4.1f} s' if unit else ''), flush=True)
            name = f"{p['id']}-{minutes}"
            version = hashlib.sha256(mix.tobytes()).hexdigest()[:8]
            target = OUT / f'{name}.m4a'
            stamp = CACHE / 'made' / f'{name}.txt'
            wanted |= {f'{name}.m4a', f'{name}.json'}
            if check: continue
            if not target.exists() or not stamp.exists() or stamp.read_text() != version:
                with tempfile.TemporaryDirectory() as tmp:
                    wav = f'{tmp}/x.wav'
                    sf.write(wav, mix, RATE, subtype='PCM_16')
                    subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-s', '3', '-u', 'vbrq', '45', '-q', '127', wav, str(target)], check=True)
                stamp.parent.mkdir(exist_ok=True)
                stamp.write_text(version)
            (OUT / f'{name}.json').write_text(json.dumps(cues, ensure_ascii=False, separators=(',', ':')) + '\n')
            files[str(minutes)] = {'v': version, 'bytes': target.stat().st_size}
        index.append({k: p[k] for k in ('id', 'title', 'kind', 'group', 'summary')} | {'files': files})
    print(f'{words} words, {len(index)} programs')
    if check: return
    for old in OUT.iterdir():
        if old.suffix in ('.m4a', '.json') and old.name not in wanted: old.unlink()
    INDEX.write_text(json.dumps(index, ensure_ascii=False, indent=1) + '\n')
    print(f'{sum(f.stat().st_size for f in OUT.iterdir()) / 1e6:.1f} MB in {OUT.relative_to(ROOT)}')


main()
