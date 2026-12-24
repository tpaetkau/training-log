/** Runs a stretching routine: the clock, the beeps, the screen lock, and a saved row after every stretch. */
import { batch, signal } from '@preact/signals';
import type { AnyRow } from '../../shared/api';
import { prefs } from './core/prefs';
import { blankRow } from './core/rows';
import { groupSets, ungroup, type StrengthSet } from './core/sets';
import { hush, play, wakeSound } from './core/sound';
import { StretchRun, type Line } from './core/stretches';
import { ulid } from './core/ulid';
import { stayAwake } from './core/wake';
import { readyPhone } from './ready';
import { drafts, exercises } from './state';
import { stopTimer } from './timers';

export interface Routine {
  /** The session the rows go to. Its draft is open, with its rows loaded. */
  session: string;
  run: StretchRun;
  startedAt: number;
  /** Ids of the rows saved so far, by round. */
  rows: Map<string, string>;
  /** Called once, when nothing is left. */
  onDone: (stretches: number, minutes: number) => void;
}

export const routine = signal<Routine | null>(null);
/** The moment the screen shows. */
export const stretchBeat = signal(0);

let ticker: ReturnType<typeof setInterval> | undefined;

/** Call inside a tap, or iPhones play no sound. */
export function startStretching(session: string, lines: readonly Line[], onDone: Routine['onDone']): void {
  wakeSound();
  stopTimer();
  const now = Date.now();
  const hasSides = (id: string) => !!exercises.value.find((e) => e.id === id)?.unilateral;
  batch(() => {
    stretchBeat.value = now;
    routine.value = { session, run: new StretchRun(lines, hasSides, now), startedAt: now, rows: new Map(), onDone };
  });
  readyPhone();
  clearInterval(ticker);
  ticker = setInterval(tick, 100);
}

/** Write what is done so far behind the sets the session had before. */
function log(r: Routine): void {
  const draft = drafts.get(r.session);
  if (!draft) return;
  const mine = new Set(r.rows.values());
  const before = groupSets(((draft.children?.StrengthSets ?? []) as StrengthSet[]).filter((s) => !mine.has(s.id!)));
  const picked = [...((draft.extra?.picked as string[] | undefined) ?? [])];
  const rounds = r.run.rounds();
  const groups = r.run.lines.map(({ exerciseId }, line) => ({
    exerciseId,
    sets: rounds.filter((x) => x.line === line).map((x): StrengthSet => {
      if (!r.rows.has(x.key)) {
        // It has a card of its own now, so it no longer waits to be started.
        const at = [...r.rows.keys()].some((k) => k.startsWith(`${line}/`)) ? -1 : picked.indexOf(exerciseId);
        if (at !== -1) picked.splice(at, 1);
        r.rows.set(x.key, ulid());
      }
      return { ...blankRow('StrengthSets'), id: r.rows.get(x.key)!, exercise_id: exerciseId, set_type: 'work', duration_s: x.seconds, reps: x.reps, side: x.side };
    }),
  }));
  drafts.note(r.session, { picked });
  drafts.edit(r.session, {}, { StrengthSets: ungroup([...before, ...groups]) as AnyRow[] });
}

function tick(): void {
  const r = routine.value;
  if (!r) return clearInterval(ticker);
  const now = Date.now();
  if (r.run.advance(now)) log(r);
  if (r.run.done) return finish(r, now);
  for (const cue of r.run.countdown.cues(now, 250)) play(cue, cue.at - now, prefs.value.volume);
  stretchBeat.value = now;
}

function finish(r: Routine, now: number): void {
  clearInterval(ticker);
  stayAwake(false);
  routine.value = null; // the closing tone may still ring
  r.onDone(new Set(r.run.rounds().map((x) => x.line)).size, Math.max(1, Math.round((now - r.startedAt) / 60000)));
}

/** Do something to the run at this very moment, then show it. */
function act(change: (run: StretchRun, now: number) => void): void {
  const r = routine.value;
  if (!r) return;
  hush();
  const [now, before] = [Date.now(), JSON.stringify(r.run.rounds())];
  r.run.advance(now);
  if (!r.run.done) change(r.run, now);
  if (JSON.stringify(r.run.rounds()) !== before) log(r);
  tick();
}

export const nextStretch = () => {
  const stopped = routine.value?.run.stretching;
  act((run, now) => run.next(now));
  if (stopped) play({ sound: 'stop', into: 'rest' }, 0, prefs.value.volume);
};
export const skipStretch = () => act((run, now) => run.skipLine(now));
export const endStretching = () => act((run, now) => run.end(now));
export const pauseStretching = () =>
  act((run, now) => {
    if (!run.countdown.view(now).paused) return run.countdown.pause(now);
    wakeSound();
    run.countdown.resume(now);
  });

/** Leaving the screen stops the clock. What was finished is saved already. */
export function closeStretching(): void {
  if (!routine.value) return;
  clearInterval(ticker);
  hush();
  stayAwake(false);
  routine.value = null;
}

// Out of sight, no beep can tell him to change sides, so the clock waits.
document.addEventListener('visibilitychange', () => {
  const r = routine.value;
  if (r && document.visibilityState === 'hidden' && !r.run.countdown.view(Date.now()).paused) pauseStretching();
});
