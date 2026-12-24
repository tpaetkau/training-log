/**
 * A quiet sound under the voice, made on the phone: waves or rain out of filtered noise. No files, no loops to
 * hear. The levels were measured: 10 dB or more below the voice, which speaks at about -21 dB.
 */
export type Scape = 'none' | 'waves' | 'rain';

let stopNow: (() => void) | null = null;

/** Noise that ends where it began, so the loop has no seam. */
function noise(context: AudioContext, seconds: number, brown: boolean): AudioBufferSourceNode {
  const n = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(1, n, context.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const white = Math.random() * 2 - 1;
    last = brown ? (last + 0.02 * white) / 1.02 : white;
    data[i] = brown ? last * 3.5 : white * 0.5;
  }
  const blend = Math.floor(context.sampleRate * 0.5);
  for (let i = 0; i < blend; i++) data[n - blend + i] = data[n - blend + i]! * (1 - i / blend) + data[i]! * (i / blend);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.loopStart = blend / context.sampleRate;
  return source;
}

/** Call inside a tap. */
export function startScape(scape: Scape): void {
  stopScape(0);
  if (scape === 'none') return;
  try {
    const context = new AudioContext();
    void context.resume().catch(() => {});
    const out = context.createGain();
    out.gain.setValueAtTime(0, context.currentTime);
    out.gain.linearRampToValueAtTime(1, context.currentTime + 6);
    out.connect(context.destination);
    /** One layer: noise through a filter, at a level that may swell. */
    const layer = (brown: boolean, type: BiquadFilterType, hz: number, level: number, swell?: { every: number; depth: number }) => {
      const source = noise(context, brown ? 11 : 7, brown);
      const filter = context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = hz;
      const gain = context.createGain();
      gain.gain.value = level;
      if (swell) {
        const slow = context.createOscillator();
        const depth = context.createGain();
        slow.frequency.value = 1 / swell.every;
        depth.gain.value = level * swell.depth;
        slow.connect(depth).connect(gain.gain);
        slow.start();
      }
      source.connect(filter).connect(gain).connect(out);
      source.start();
    };
    if (scape === 'waves') {
      layer(true, 'lowpass', 420, 0.075, { every: 11, depth: 0.75 });
      layer(false, 'bandpass', 900, 0.009, { every: 13, depth: 0.9 });
    } else {
      layer(false, 'highpass', 2600, 0.018);
      layer(true, 'lowpass', 700, 0.075);
    }
    stopNow = () => void context.close().catch(() => {});
    fade = (seconds) => {
      out.gain.cancelScheduledValues(context.currentTime);
      out.gain.setValueAtTime(out.gain.value, context.currentTime);
      out.gain.linearRampToValueAtTime(0, context.currentTime + seconds);
    };
    hold = (on) => void (on ? context.suspend() : context.resume()).catch(() => {});
  } catch {
    stopNow = null; // no Web Audio here; the voice still plays
  }
}

let fade: (seconds: number) => void = () => {};
let hold: (on: boolean) => void = () => {};
export const holdScape = (on: boolean) => stopNow && hold(on);

export function stopScape(seconds = 4): void {
  const stop = stopNow;
  if (!stop) return;
  stopNow = null;
  fade(seconds);
  setTimeout(stop, seconds * 1000 + 100);
}
