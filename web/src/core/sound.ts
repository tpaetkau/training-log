/**
 * Timer beeps, as Web Audio tones. They must mix with Tyler's music and never pause or lower it, so the
 * page asks for the "ambient" audio session. The price: iPhones mute ambient sound in silent mode, and
 * a page can't detect that. No <audio> elements here: those can take over the phone's sound.
 */
import type { Cue } from './timer';
import type { Volume } from './prefs';

const GAIN: Record<Volume, number> = { off: 0, low: 0.12, medium: 0.35, high: 0.9 };
/** Higher when work comes next, lower when rest does, so he can tell without looking. */
const PITCH = { work: 1760, rest: 880 };

interface Note {
  hz: number;
  from: number;
  length: number;
}

/** What each cue sounds like, in seconds from its moment. */
export function notesFor({ sound, into }: Pick<Cue, 'sound' | 'into'>): Note[] {
  const hz = PITCH[into];
  switch (sound) {
    case 'warn':
      return [{ hz, from: 0, length: 0.7 }];
    case 'count':
      return [{ hz, from: 0, length: 0.12 }];
    case 'go': // rising
      return [{ hz: hz * 0.75, from: 0, length: 0.14 }, { hz: hz * 1.5, from: 0.15, length: 0.4 }];
    case 'stop': // falling
      return [{ hz: hz * 1.5, from: 0, length: 0.14 }, { hz: hz * 0.75, from: 0.15, length: 0.4 }];
  }
}

let context: AudioContext | null = null;
let playing: OscillatorNode[] = [];

/** Call inside a tap: iPhones only allow sound that starts from one. Safe to call often. */
export function wakeSound(): void {
  try {
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== 'ambient') session.type = 'ambient';
    context ??= new AudioContext();
    if (context.state !== 'running') void context.resume().catch(() => {});
  } catch {
    context = null; // no sound on this device; the screen still counts
  }
}

/** Play a cue `inMs` from now. */
export function play(cue: Pick<Cue, 'sound' | 'into'>, inMs: number, volume: Volume): void {
  if (!context || context.state !== 'running' || volume === 'off') return;
  const at = context.currentTime + Math.max(0, inMs) / 1000;
  for (const { hz, from, length } of notesFor(cue)) {
    const tone = context.createOscillator();
    const gain = context.createGain();
    // A square wave cuts through music far better than a sine at the same level.
    tone.type = 'square';
    tone.frequency.value = hz;
    const start = at + from;
    // Short ramps, so the tone doesn't click.
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(GAIN[volume], start + 0.01);
    gain.gain.setValueAtTime(GAIN[volume], start + length - 0.02);
    gain.gain.linearRampToValueAtTime(0, start + length);
    tone.connect(gain).connect(context.destination);
    tone.start(start);
    tone.stop(start + length);
    playing.push(tone);
    tone.onended = () => (playing = playing.filter((t) => t !== tone));
  }
}

/** Silence cues that were scheduled but are no longer right, after a pause or a skip. */
export function hush(): void {
  for (const tone of playing) {
    try {
      tone.stop();
    } catch {
      // it had not started yet, or was over
    }
  }
  playing = [];
}
