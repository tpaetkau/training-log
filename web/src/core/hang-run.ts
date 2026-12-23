/**
 * A hangboard workout while it runs: which phase comes when, what was held, and what gets logged. No
 * screen and no sound. Every method takes the time, so tests can run a whole workout in no time.
 */
import { BOARD, holdNo, type Hold } from '../../../shared/board';
import type { Row } from '../../../shared/schema';
import type { Hang } from './hangs';
import { plannedHang } from './plan';
import { blankRow } from './rows';
import { ulid } from './ulid';
import { Countdown, READY_S, totalSeconds, type Phase } from './timer';

/** Some hangs on one hold, repeated in sets. */
export interface Block {
  hold_no: number | null;
  edge_mm: number | null;
  grip: Hang['grip'];
  fingers: Hang['fingers'];
  hands: Hang['hands'];
  feet_on: boolean;
  added_load_kg: number | null;
  hang_s: number;
  rest_s: number | null;
  reps: number;
  sets: number;
  set_rest_s: number | null;
  rest_after_s: number | null;
  effort: string | null;
}

/** Between sets, when nobody says. */
export const DEFAULT_SET_REST_S = 180;

export function blockFrom(item: Row<'HangWorkoutItems'>): Block {
  const { hold_no, grip, fingers, hands, added_load_kg, rest_s, set_rest_s, rest_after_s, effort } = item;
  return {
    hold_no, grip, fingers, hands: hands ?? 'both', added_load_kg, rest_s, set_rest_s, rest_after_s, effort,
    edge_mm: holdNo(hold_no)?.edge_mm ?? null,
    feet_on: item.feet_on === true,
    hang_s: item.hang_s ?? 10,
    reps: item.reps ?? 1,
    sets: item.sets ?? 1,
  };
}

/** A block as a row of HangWorkoutItems. */
export function itemFrom(b: Block, order: number): Row<'HangWorkoutItems'> {
  const { edge_mm: _edge, ...columns } = b;
  return { ...blankRow('HangWorkoutItems'), ...columns, id: ulid(), order };
}

/** The edge closest in depth. Pockets are left out: they decide which fingers fit. */
export const nearestEdge = (mm: number): Hold =>
  BOARD.holds.filter((h) => h.kind === 'edge').sort((a, b) => Math.abs(a.edge_mm! - mm) - Math.abs(b.edge_mm! - mm))[0]!;

/** What the coach planned, as blocks to run. `assumed` says what the plan left open. */
export function blocksFromPlan(
  items: readonly Row<'PlanItems'>[],
  workout: (id: string) => { protocol: Hang['protocol']; items: readonly Row<'HangWorkoutItems'>[] } | null,
): { blocks: Block[]; protocol: Hang['protocol']; assumed: string[] } {
  const blocks: Block[] = [];
  const assumed = new Set<string>();
  let protocol: Hang['protocol'] = null;
  for (const item of items.filter((i) => i.item_type === 'hang')) {
    const saved = item.hang_workout_id ? workout(item.hang_workout_id) : null;
    if (saved) {
      protocol ??= saved.protocol;
      blocks.push(...saved.items.map(blockFrom));
      continue;
    }
    if (item.hang_workout_id && item.duration_s === null) {
      assumed.add(`The plan asks for a workout this phone doesn't know: ${item.hang_workout_id}`);
      continue;
    }
    const hold = item.hold_no ?? (item.edge_mm === null ? null : nearestEdge(item.edge_mm).no);
    if (item.hold_no === null && hold !== null) assumed.add(`Hold ${hold} (${holdNo(hold)!.name}), the closest to ${item.edge_mm} mm`);
    if (item.set_rest_s === null && (item.sets ?? 1) > 1) assumed.add(`${DEFAULT_SET_REST_S / 60} minutes between sets`);
    protocol ??= plannedHang(item).protocol;
    blocks.push({
      hold_no: hold,
      edge_mm: holdNo(hold)?.edge_mm ?? item.edge_mm,
      grip: item.grip,
      fingers: item.fingers ?? 'four',
      hands: 'both',
      feet_on: item.feet_on === true,
      added_load_kg: item.load_kg,
      hang_s: item.duration_s ?? 10,
      rest_s: item.rest_s,
      reps: item.reps ?? 1,
      sets: item.sets ?? 1,
      set_rest_s: item.set_rest_s,
      rest_after_s: null,
      effort: item.text,
    });
  }
  return { blocks, protocol: protocol ?? 'other', assumed: [...assumed] };
}

interface PlannedSet {
  block: number;
  /** Its number within the block, from 1. */
  nth: number;
  /** Its own copy, so a new load for the next set leaves the ones before alone. */
  of: Block;
  /** Rest before the next set. 0 after the last one. */
  restAfter: number;
}

export function setsOf(blocks: readonly Block[]): PlannedSet[] {
  const sets = blocks.flatMap((of, block) =>
    Array.from({ length: of.sets }, (_, i) => ({
      block,
      nth: i + 1,
      of: { ...of },
      restAfter: i + 1 < of.sets ? (of.set_rest_s ?? DEFAULT_SET_REST_S) : (of.rest_after_s ?? of.set_rest_s ?? DEFAULT_SET_REST_S),
    })),
  );
  if (sets.length) sets[sets.length - 1]!.restAfter = 0;
  return sets;
}

export interface Step {
  what: 'ready' | 'hang' | 'rest' | 'set rest';
  /** The set it belongs to. For "ready", the one that comes next. */
  set: number;
  /** From 1. For a rest, the hang before it. */
  rep: number;
}

type Timed = Phase & { step: Step };

const READY = (set: number, rep: number): Timed => ({ kind: 'ready', seconds: READY_S, step: { what: 'ready', set, rep } });

function phasesOf(sets: readonly PlannedSet[]): Timed[] {
  return [
    READY(0, 1),
    ...sets.flatMap((s, set) => {
      const out: Timed[] = [];
      for (let rep = 1; rep <= s.of.reps; rep++) {
        out.push({ kind: 'work', seconds: s.of.hang_s, step: { what: 'hang', set, rep } });
        if (rep < s.of.reps && s.of.rest_s) out.push({ kind: 'rest', seconds: s.of.rest_s, step: { what: 'rest', set, rep } });
      }
      if (s.restAfter > 0) out.push({ kind: 'rest', seconds: s.restAfter, step: { what: 'set rest', set, rep: s.of.reps } });
      return out;
    }),
  ];
}

/** From Start to the end of the last hang. */
export const workoutSeconds = (blocks: readonly Block[]) => totalSeconds(phasesOf(setsOf(blocks)));

export class HangRun {
  readonly sets: PlannedSet[];
  readonly countdown: Countdown;
  /** Seconds held per hang, for every set that was begun. */
  private readonly held = new Map<number, number[]>();
  /** Sets already handed over for logging. */
  private readonly logged = new Set<number>();
  private last: { set: number; index: number } | null = null;
  /** The app was hidden during a hang, so nobody knows how it ended. */
  asking = false;
  private over = false;

  constructor(blocks: readonly Block[], now: number) {
    this.sets = setsOf(blocks);
    this.countdown = new Countdown(phasesOf(this.sets), now);
  }

  private step(i: number): Step | null {
    return (this.countdown.phases[i] as Timed | undefined)?.step ?? null;
  }
  private get at(): number {
    return this.countdown.view(0).index;
  }

  get now(): Step | null {
    return this.over ? null : this.step(this.at);
  }
  /** The next hang, for the rest screen. */
  get next(): Step | null {
    for (let i = this.at + 1; i < this.countdown.phases.length; i++) if (this.step(i)!.what === 'hang') return this.step(i);
    return null;
  }
  get done(): boolean {
    return this.over || this.countdown.done;
  }
  /** Sets that were never begun. */
  get skipped(): number {
    return this.sets.length - this.held.size;
  }
  /** The hang that ended last, and how long it was held. */
  get lastHang(): { seconds: number; target: number } | null {
    return this.last && { seconds: this.held.get(this.last.set)![this.last.index]!, target: this.sets[this.last.set]!.of.hang_s };
  }

  private record({ set }: Step, seconds: number): void {
    const list = this.held.get(set) ?? [];
    list.push(seconds);
    this.held.set(set, list);
    this.last = { set, index: list.length - 1 };
  }

  private endsSet = (s: Step) => s.what === 'hang' && s.rep === this.sets[s.set]!.of.reps;

  /** Move with the clock. Returns the sets that ended, ready to be logged. */
  advance(now: number): number[] {
    if (this.over || this.asking) return [];
    const ended: number[] = [];
    for (const i of this.countdown.advance(now)) {
      const s = this.step(i)!;
      if (s.what !== 'hang') continue;
      this.record(s, this.sets[s.set]!.of.hang_s);
      if (this.endsSet(s)) ended.push(s.set);
    }
    ended.forEach((set) => this.logged.add(set));
    return ended;
  }

  private endHang(now: number, seconds: number | null): number[] {
    const s = this.now;
    if (s?.what !== 'hang') return [];
    const lasted = this.countdown.skip(now);
    this.record(s, Math.min(this.sets[s.set]!.of.hang_s, seconds ?? lasted));
    if (!this.endsSet(s)) return [];
    this.logged.add(s.set);
    return [s.set];
  }

  cameOff(now: number): number[] {
    return this.endHang(now, null);
  }

  /** Put the last hang right, during the rest after it. Returns its set if that was logged already. */
  correctLast(seconds: number): number[] {
    if (!this.last) return [];
    const { set, index } = this.last;
    const target = this.sets[set]!.of.hang_s;
    this.held.get(set)![index] = Math.max(0, Math.min(target, Math.floor(seconds)));
    return this.logged.has(set) ? [set] : [];
  }

  /** A new load for the next set, and the ones after it in the same block. */
  setLoad(kg: number | null): void {
    const from = this.next?.set;
    if (from === undefined) return;
    for (const s of this.sets.slice(from)) if (s.block === this.sets[from]!.block) s.of.added_load_kg = kg;
  }

  /** Leave out the next set. The rest goes on; without another set, the workout is over. */
  skipNextSet(now: number): void {
    const s = this.now;
    const next = this.next;
    if (s?.what !== 'set rest' || !next) return;
    const phases = this.countdown.phases as Timed[];
    let count = 0;
    while (phases[this.at + 1 + count]?.step.set === next.set) count++;
    this.countdown.replaceNext(now, count);
    if (!this.next) this.over = true;
  }

  /** Stop here. Returns the set that was under way, if there is anything to log. */
  end(now: number): number[] {
    if (this.done) return [];
    const s = this.now!;
    if (s.what === 'hang' && !this.asking) {
      const lasted = this.countdown.elapsed(now);
      if (lasted > 0) this.record(s, lasted);
    }
    this.over = true;
    if (!this.held.has(s.set) || this.logged.has(s.set)) return [];
    this.logged.add(s.set);
    return [s.set];
  }

  /** The app goes out of sight. A hang can't be watched any more, so it stops there. */
  hide(now: number): void {
    if (this.now?.what === 'hang' && !this.countdown.view(now).paused) {
      this.advance(now);
      if (this.now?.what === 'hang') {
        this.countdown.pause(now);
        this.asking = true;
      }
    }
  }

  /** Back again. A rest that ran out meanwhile is followed by a new "get ready", not by a hang nobody saw start. */
  show(now: number): void {
    const s = this.now;
    if (this.asking || !s || s.what === 'hang' || !this.countdown.overdue(now)) return;
    const next = this.next!;
    this.countdown.replaceNext(now, 0, [READY(next.set, next.rep)]);
    this.countdown.skip(now);
  }

  /** His answer to "Did you finish that hang?" */
  answer(finished: boolean, now: number): number[] {
    if (!this.asking) return [];
    this.asking = false;
    return this.endHang(now, finished ? Infinity : null);
  }

  /** The HangSets row of a set, as it was done. */
  row(set: number, protocol: Hang['protocol']): Hang {
    const { of, restAfter } = this.sets[set]!;
    const held = this.held.get(set) ?? [];
    const failed = held.filter((s) => s < of.hang_s);
    return {
      ...blankRow('HangSets'),
      protocol,
      hold_no: of.hold_no,
      edge_mm: of.edge_mm,
      grip: of.grip,
      fingers: of.fingers,
      hands: of.hands,
      feet_on: of.feet_on,
      added_load_kg: of.added_load_kg,
      hang_s: of.hang_s,
      rest_s: of.rest_s,
      reps: held.length - failed.length,
      sets: 1,
      set_rest_s: restAfter || null,
      fail_s: failed.at(-1) ?? null,
    };
  }
}
