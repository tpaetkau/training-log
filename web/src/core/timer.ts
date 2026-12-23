/**
 * The countdown behind rests, timed sets and hangs. No screen and no sound in here, and every answer
 * comes from timestamps the caller passes in, so a frozen or hidden page is right again on the next look.
 */

export interface Phase {
  /** `ready` and `rest` lead into work; `work` leads into rest. */
  kind: 'ready' | 'work' | 'rest';
  seconds: number;
  label?: string;
}

export interface Cue {
  /** warn: 10 seconds left. count: 3, 2, 1. go: work starts. stop: work ends. */
  sound: 'warn' | 'count' | 'go' | 'stop';
  /** What the cue leads into. Decides the pitch. */
  into: 'work' | 'rest';
  /** When, in the caller's milliseconds. */
  at: number;
}

export interface View {
  /** null once everything is over. */
  phase: Phase | null;
  index: number;
  /** Whole seconds left in this phase, never 0 while it runs. */
  left: number;
  /** Whole seconds since the end, once it is over. */
  over: number;
  /** warn: the last 10 seconds. count: the last 3. */
  stage: 'calm' | 'warn' | 'count';
  /** The first second of a phase, for "Go" and "Rest". */
  fresh: boolean;
  paused: boolean;
}

export const READY_S = 10;
/** A 10-second warning in a phase shorter than this would come almost at its start. */
const WARN_FROM_S = 15;

export const totalSeconds = (phases: readonly Phase[]) => phases.reduce((n, p) => n + p.seconds, 0);

export class Countdown {
  readonly phases: Phase[];
  private index = 0;
  private start: number;
  private pausedAt: number | null = null;
  /** Cues up to this moment have been handed out. */
  private told: number;

  constructor(phases: readonly Phase[], now: number) {
    this.phases = phases.map((p) => ({ ...p }));
    this.start = now;
    this.told = now;
  }

  get done(): boolean {
    return this.index >= this.phases.length;
  }

  get current(): Phase | null {
    return this.phases[this.index] ?? null;
  }

  private end(): number {
    return this.start + (this.current?.seconds ?? 0) * 1000;
  }

  /** Step past every phase that has ended. Returns their numbers. */
  advance(now: number): number[] {
    const ended: number[] = [];
    while (this.pausedAt === null && !this.done && now >= this.end()) {
      this.start = this.end();
      ended.push(this.index++);
    }
    return ended;
  }

  /** End the running phase now. Returns the whole seconds it lasted. */
  skip(now: number): number {
    if (this.pausedAt !== null) this.resume(now);
    const lasted = this.elapsed(now);
    this.start = now;
    this.told = now;
    this.index++;
    return lasted;
  }

  /** Whole seconds since this phase began. */
  elapsed(now: number): number {
    return Math.max(0, Math.floor(((this.pausedAt ?? now) - this.start) / 1000));
  }

  extend(now: number, seconds: number): void {
    if (this.current) this.current.seconds += seconds;
    this.told = now;
  }

  /** Change what comes after the running phase. */
  replaceNext(now: number, count: number, phases: readonly Phase[] = []): void {
    this.phases.splice(this.index + 1, count, ...phases.map((p) => ({ ...p })));
    this.told = now;
  }

  /** True when the running phase should have ended by now, without stepping past it. */
  overdue(now: number): boolean {
    return this.pausedAt === null && !this.done && now >= this.end();
  }

  pause(now: number): void {
    if (this.pausedAt === null && !this.done) this.pausedAt = now;
  }

  resume(now: number): void {
    if (this.pausedAt === null) return;
    this.start += now - this.pausedAt;
    this.told = now;
    this.pausedAt = null;
  }

  view(now: number): View {
    const at = this.pausedAt ?? now;
    const phase = this.current;
    const left = phase ? Math.max(1, Math.ceil((this.end() - at) / 1000)) : 0;
    return {
      phase,
      index: this.index,
      left,
      over: phase ? 0 : Math.max(0, Math.floor((at - this.start) / 1000)),
      stage: !phase || left > 10 ? 'calm' : left <= 3 ? 'count' : phase.seconds >= WARN_FROM_S ? 'warn' : 'calm',
      fresh: this.index > 0 && at - this.start < 1000,
      paused: this.pausedAt !== null,
    };
  }

  /** Cues due from the last call until `horizon` ms from now, so sound can be scheduled exactly. Never late ones. */
  cues(now: number, horizon: number): Cue[] {
    if (this.pausedAt !== null) return [];
    const until = now + horizon;
    // After a gap (the app was hidden), old beeps are pointless.
    const from = Math.max(this.told, now - 200);
    const out: Cue[] = [];
    for (let i = this.index, start = this.start; i < this.phases.length && start <= until; i++) {
      for (const cue of cuesOf(this.phases[i]!, start)) if (cue.at > from && cue.at <= until) out.push(cue);
      start += this.phases[i]!.seconds * 1000;
    }
    this.told = Math.max(this.told, until);
    return out;
  }
}

/** Everything heard in one phase, its closing tone included. */
export function cuesOf(phase: Phase, start = 0): Cue[] {
  const into = phase.kind === 'work' ? 'rest' : 'work';
  const left = (s: number) => start + (phase.seconds - s) * 1000;
  const out: Cue[] = [];
  if (phase.seconds >= WARN_FROM_S) out.push({ sound: 'warn', into, at: left(10) });
  // The tone that opens a phase takes the place of a beep at the same moment.
  for (const n of [3, 2, 1]) if (phase.seconds > n) out.push({ sound: 'count', into, at: left(n) });
  out.push({ sound: into === 'work' ? 'go' : 'stop', into, at: left(0) });
  return out;
}

/** The phases of one timed set: get ready, then hold, for each side in turn. */
export function holdPhases(seconds: number, sides: readonly string[] = []): Phase[] {
  return (sides.length ? sides : ['']).flatMap((side) => [
    { kind: 'ready' as const, seconds: READY_S, label: side },
    { kind: 'work' as const, seconds, label: side },
  ]);
}

export const showClock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
