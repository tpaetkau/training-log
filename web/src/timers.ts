/** The one timer that can run: a rest or a timed set. Drives the countdown, the beeps and the screen lock. */
import { batch, signal } from '@preact/signals';
import { prefs, setPref } from './core/prefs';
import { hush, play, wakeSound } from './core/sound';
import { Countdown, holdPhases } from './core/timer';
import { stayAwake } from './core/wake';
import { say } from './state';

export interface Running {
  kind: 'rest' | 'hold';
  /** The session it belongs to. */
  session: string;
  title: string;
  countdown: Countdown;
}

export const running = signal<Running | null>(null);
/** The moment the screen shows. Moves while a timer runs. */
export const now = signal(Date.now());

const TICK_MS = 100;
/** Sound is scheduled this far ahead, so a busy page can't delay a beep. */
const AHEAD_MS = 250;
/** A finished rest keeps counting up this long. */
const COUNT_UP_S = 600;

let ticker: ReturnType<typeof setInterval> | undefined;
let onEnd: ((index: number, held: number) => void) | null = null;

function begin(r: Running, ended: typeof onEnd): void {
  wakeSound(); // we are inside a tap here
  // Replacing a timer silences it. After one that ended by itself, its closing tone may still ring.
  if (running.value) hush();
  onEnd = ended;
  batch(() => {
    now.value = Date.now();
    running.value = r;
  });
  clearInterval(ticker);
  ticker = setInterval(tick, TICK_MS);
  const hinting = !prefs.value.hinted && prefs.value.volume !== 'off';
  // Not at the same time as the other hint, or he would only see one of them.
  stayAwake(true, () => setTimeout(() => say('This phone may turn its screen off. In the iPhone’s Settings, set Auto-Lock to Never while you train.'), hinting ? 9000 : 0));
  if (hinting) {
    setPref({ hinted: true });
    say('Turn silent mode off to hear the beeps. They play over your music.');
  }
  tick();
}

function tick(): void {
  const r = running.value;
  if (!r) return clearInterval(ticker);
  const t = Date.now();
  for (const index of r.countdown.advance(t)) onEnd?.(index, r.countdown.phases[index]!.seconds);
  if (running.value !== r) return; // what ended has started something else
  for (const cue of r.countdown.cues(t, AHEAD_MS)) play(cue, cue.at - t, prefs.value.volume);
  if (r.countdown.done) {
    stayAwake(false);
    if (r.countdown.view(t).over > COUNT_UP_S) return stopTimer();
  }
  now.value = t;
}

export function stopTimer(): void {
  clearInterval(ticker);
  hush();
  stayAwake(false);
  onEnd = null;
  running.value = null;
}

/** Rest after a set, then count up until the next one. */
export function startRest(session: string, seconds: number): void {
  if (seconds > 0) begin({ kind: 'rest', session, title: 'Rest', countdown: new Countdown([{ kind: 'rest', seconds }], Date.now()) }, null);
}

export function addRest(seconds: number): void {
  const r = running.value;
  if (!r) return;
  if (r.countdown.done) return startRest(r.session, seconds);
  hush();
  r.countdown.extend(Date.now(), seconds);
  now.value = Date.now();
}

/** Get ready, hold, and the same for each side. Hands over the seconds held per side, once it is over. */
export function startHold(options: { session: string; title: string; seconds: number; sides: string[]; done: (held: number[]) => void }): void {
  const held: number[] = [];
  const phases = holdPhases(options.seconds, options.sides);
  begin({ kind: 'hold', session: options.session, title: options.title, countdown: new Countdown(phases, Date.now()) }, (index, seconds) => {
    if (phases[index]!.kind !== 'work') return;
    held.push(seconds);
    if (index === phases.length - 1) finish();
  });
  finishHold = finish;
  function finish() {
    // The closing tone has been scheduled already, so let it ring.
    clearInterval(ticker);
    stayAwake(false);
    onEnd = null;
    running.value = null;
    if (held.length) options.done(held);
  }
  recordHeld = (seconds) => held.push(seconds);
}
let finishHold = () => {};
let recordHeld: (seconds: number) => void = () => {};

/** End the hold early and keep the real time. While getting ready, call off what is left. */
export function stopHold(): void {
  const r = running.value;
  if (r?.kind !== 'hold') return;
  hush();
  const t = Date.now();
  if (r.countdown.current?.kind !== 'work') return finishHold();
  const seconds = r.countdown.skip(t);
  if (seconds > 0) recordHeld(seconds);
  play({ sound: 'stop', into: 'rest' }, 0, prefs.value.volume);
  if (r.countdown.done) finishHold();
  else now.value = t;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && running.value) {
    wakeSound();
    tick();
  }
});
