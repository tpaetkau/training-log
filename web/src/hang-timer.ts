/** Runs a hangboard workout: the clock, the beeps, the screen lock, and a saved row after every set. */
import { batch, signal } from '@preact/signals';
import type { AnyRow } from '../../shared/api';
import { HangRun, type Block } from './core/hang-run';
import type { Hang } from './core/hangs';
import type { PlanSession } from './core/plan';
import { timeNow } from './core/clock';
import { prefs, setPref } from './core/prefs';
import { hush, play, wakeSound } from './core/sound';
import { ulid } from './core/ulid';
import { stayAwake } from './core/wake';
import { drafts, go, newSession, say } from './state';
import { stopTimer } from './timers';

export interface Workout {
  session: string;
  name: string;
  protocol: Hang['protocol'];
  run: HangRun;
  startedAt: number;
  /** Ids of the rows saved so far, by set. */
  rows: Map<number, string>;
}

export const workout = signal<Workout | null>(null);
/** The moment the screen shows. */
export const beat = signal(0);

let ticker: ReturnType<typeof setInterval> | undefined;

export function startWorkout(options: { name: string; protocol: Hang['protocol']; blocks: Block[]; plan?: PlanSession }): void {
  wakeSound(); // inside the tap on Start
  stopTimer();
  const session = newSession('hangboard', options.plan);
  drafts.edit(session, { title: options.name, start_time: timeNow() });
  const now = Date.now();
  batch(() => {
    beat.value = now;
    workout.value = { session, name: options.name, protocol: options.protocol, run: new HangRun(options.blocks, now), startedAt: now, rows: new Map() };
  });
  const hinting = !prefs.value.hinted && prefs.value.volume !== 'off';
  stayAwake(true, () => setTimeout(() => say('This phone may turn its screen off. In the iPhone’s Settings, set Auto-Lock to Never while you train.'), hinting ? 9000 : 0));
  if (hinting) {
    setPref({ hinted: true });
    say('Turn silent mode off to hear the beeps. They play over your music.');
  }
  clearInterval(ticker);
  ticker = setInterval(tick, 100);
  go(`hang-run/${session}`, true);
}

/** Write the rows of these sets, new or corrected, and send them at once: a crash costs one set at most. */
function log(sets: number[]): void {
  const w = workout.value;
  if (!w || !sets.length) return;
  const draft = drafts.get(w.session);
  if (!draft) return;
  const rows = [...((draft.children?.HangSets ?? []) as Hang[])];
  for (const set of sets) {
    const id = w.rows.get(set) ?? ulid();
    w.rows.set(set, id);
    const at = rows.findIndex((r) => r.id === id);
    const row = { ...w.run.row(set, w.protocol), id };
    if (at === -1) rows.push(row);
    else rows[at] = row;
  }
  drafts.edit(w.session, {}, { HangSets: rows.map((r, i) => ({ ...r, order: i + 1 })) as AnyRow[] });
  void drafts.flush(w.session);
}

function tick(): void {
  const w = workout.value;
  if (!w) return clearInterval(ticker);
  if (document.visibilityState === 'hidden') return;
  const now = Date.now();
  log(w.run.advance(now));
  if (w.run.done) {
    clearInterval(ticker);
    stayAwake(false);
  } else for (const cue of w.run.countdown.cues(now, 250)) play(cue, cue.at - now, prefs.value.volume);
  beat.value = now;
}

/** Do something to the run at this very moment, then show it. */
function act(change: (run: HangRun, now: number) => number[] | void): void {
  const w = workout.value;
  if (!w) return;
  hush();
  log(change(w.run, Date.now()) ?? []);
  tick();
}

export function cameOff(): void {
  act((run, now) => run.cameOff(now));
  play({ sound: 'stop', into: 'rest' }, 0, prefs.value.volume);
}
export const correctLast = (seconds: number) => act((run) => run.correctLast(seconds));
export const setNextLoad = (kg: number | null) => act((run) => run.setLoad(kg));
export const skipNextSet = () => act((run, now) => run.skipNextSet(now));
export const answerHang = (finished: boolean) => act((run, now) => run.answer(finished, now));
export const endWorkout = () => act((run, now) => run.end(now));
export const togglePause = () =>
  act((run, now) => {
    if (run.countdown.view(now).paused) {
      wakeSound();
      run.countdown.resume(now);
    } else run.countdown.pause(now);
  });

export function closeWorkout(): void {
  clearInterval(ticker);
  hush();
  stayAwake(false);
  workout.value = null;
}

document.addEventListener('visibilitychange', () => {
  const w = workout.value;
  if (!w || w.run.done) return;
  const now = Date.now();
  if (document.visibilityState === 'hidden') {
    hush();
    log(w.run.advance(now));
    w.run.hide(now);
  } else {
    wakeSound();
    w.run.show(now);
    tick();
  }
});
