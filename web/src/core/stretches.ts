/** Stretches: their wording, what a plan still asks for, and a routine while it runs. No screen in here. */
import type { MUSCLE_GROUPS, PLAN_PARTS } from '../../../shared/schema';
import type { PlanItem } from './plan';
import { groupSets, type Exercise, type StrengthSet } from './sets';
import { Countdown, READY_S, type Phase } from './timer';

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];
export type Part = (typeof PLAN_PARTS)[number];

export const GROUP_LABEL: Record<MuscleGroup, string> = {
  neck: 'Neck',
  shoulders: 'Shoulders',
  chest: 'Chest',
  upper_back: 'Upper back',
  lats: 'Lats',
  lower_back: 'Lower back',
  abs: 'Abs and sides',
  arms: 'Upper arms',
  forearms: 'Forearms and wrists',
  hip_flexors: 'Hip flexors',
  glutes: 'Glutes',
  adductors: 'Inner thighs',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  calves: 'Calves',
  shins: 'Shins and ankles',
  full_body: 'Full body',
};
export const KIND_LABEL = { static: 'held', dynamic: 'moving' } as const;
export const PART_LABEL: Record<Part, string> = { warmup: 'Warm-up', main: 'Main part', cooldown: 'Cool-down' };

export const isStretch = (e: Pick<Exercise, 'stretch_type'> | undefined): boolean => !!e?.stretch_type;
export const partOf = (i: Pick<PlanItem, 'part'>): Part => i.part ?? 'main';

/** One line under an exercise's name in a list. */
export function exerciseFacts(e: Exercise): string {
  const words = (s: string | null) => (s ?? '').replace(/_/g, ' ');
  if (!isStretch(e)) return [e.category, e.equipment].filter(Boolean).map((s) => words(s)).join(', ');
  return [e.muscle_group ? GROUP_LABEL[e.muscle_group] : null, `${KIND_LABEL[e.stretch_type!]} stretch`].filter(Boolean).join(', ');
}

// ---------------------------------------------------------------------------
// Lines of a routine
// ---------------------------------------------------------------------------

/** One stretch in a routine. Either seconds or reps is set, for each side if it has sides. */
export interface Line {
  exerciseId: string;
  sets: number;
  seconds: number | null;
  reps: number | null;
  /** The coach's words for it. */
  text: string | null;
}

export const DEFAULT_SECONDS = 30;
const DEFAULT_REPS = 10;
/** Only used to estimate how long a routine takes. */
const SECONDS_PER_REP = 4;

export function lineFor(e: Exercise, item: Partial<Pick<PlanItem, 'sets' | 'duration_s' | 'reps' | 'text'>> = {}, seconds = DEFAULT_SECONDS): Line {
  const time = item.duration_s ?? (item.reps == null && e.measure !== 'reps' ? seconds : null);
  return { exerciseId: e.id!, sets: item.sets || 1, seconds: time, reps: time === null ? (item.reps ?? DEFAULT_REPS) : null, text: item.text ?? null };
}

export const lineSeconds = (l: Line, e: Exercise | undefined): number =>
  l.sets * (e?.unilateral ? 2 : 1) * (READY_S + (l.seconds ?? l.reps! * SECONDS_PER_REP));

/** e.g. "2 x 30 s each side". */
export function describeLine(l: Line, e: Exercise | undefined): string {
  const each = l.seconds !== null ? `${l.seconds} s` : `${l.reps} reps`;
  return `${l.sets > 1 ? `${l.sets} x ` : ''}${each}${e?.unilateral ? ' each side' : ''}`;
}

/**
 * The stretches of a plan or a saved routine that aren't logged yet, by part of the session. The first ones
 * in the list are ticked off first, so the same stretch may come up before and after.
 */
export function stretchesLeft(items: readonly PlanItem[], sets: readonly StrengthSet[], find: (id: string) => Exercise | undefined): Array<{ part: Part; line: Line }> {
  const done = new Map<string, number>();
  for (const id of new Set(sets.map((s) => s.exercise_id!))) {
    const mine = sets.filter((s) => s.exercise_id === id);
    const of = (side: string) => mine.filter((s) => s.side === side).length;
    // Left and right on their own rows are one round together.
    done.set(id, mine.length - of('left') - of('right') + Math.min(of('left'), of('right')));
  }
  return items.flatMap((i) => {
    const e = i.item_type === 'exercise' && i.exercise_id ? find(i.exercise_id) : undefined;
    if (!e || !isStretch(e)) return [];
    const line = lineFor(e, i);
    const had = Math.min(line.sets, done.get(e.id!) ?? 0);
    done.set(e.id!, (done.get(e.id!) ?? 0) - had);
    return had === line.sets ? [] : [{ part: partOf(i), line: { ...line, sets: line.sets - had } }];
  });
}

/** True when a session holds stretches and nothing else yet. */
export const onlyStretches = (sets: readonly StrengthSet[], find: (id: string) => Exercise | undefined): boolean =>
  sets.length > 0 && groupSets(sets).every((g) => isStretch(find(g.exerciseId)));

// ---------------------------------------------------------------------------
// Running
// ---------------------------------------------------------------------------

export interface Step {
  line: number;
  set: number;
  side: 'left' | 'right' | null;
}

/** One row to log. Its key stays the same when the second side turns "left" into "both sides". */
export interface Round {
  key: string;
  line: number;
  side: 'both' | 'left' | 'right' | null;
  seconds: number | null;
  reps: number | null;
}

/** Reps take as long as they take: he taps when he is done. */
const OPEN_S = 3600;
/** Shorter than this is a slip of the finger, not a stretch. */
const MIN_HELD_S = 5;

/** Get ready, stretch, and on to the next side, round or stretch, without a tap in between. */
export class StretchRun {
  readonly steps: Step[];
  readonly countdown: Countdown;
  /** Seconds held or reps done, by step. */
  private readonly got = new Map<number, number>();

  constructor(readonly lines: readonly Line[], hasSides: (exerciseId: string) => boolean, now: number) {
    this.steps = lines.flatMap((l, line) =>
      Array.from({ length: l.sets }, (_, set) => (hasSides(l.exerciseId) ? (['left', 'right'] as const) : [null]).map((side) => ({ line, set, side }))).flat(),
    );
    this.countdown = new Countdown(
      this.steps.flatMap((s): Phase[] => [{ kind: 'ready', seconds: READY_S }, { kind: 'work', seconds: lines[s.line]!.seconds ?? OPEN_S }]),
      now,
    );
  }

  get done(): boolean {
    return this.countdown.done;
  }

  private get at(): number {
    return Math.floor(this.countdown.view(0).index / 2);
  }

  get step(): Step | null {
    return this.steps[this.at] ?? null;
  }

  get line(): Line | null {
    return this.step && this.lines[this.step.line]!;
  }

  /** True once the clock has started on the stretch itself. */
  get stretching(): boolean {
    return this.countdown.current?.kind === 'work';
  }

  /** Step past what has ended. True if there is something new to log. */
  advance(now: number): boolean {
    let news = false;
    for (const phase of this.countdown.advance(now)) {
      if (phase % 2 === 0) continue;
      const line = this.lines[this.steps[(phase - 1) / 2]!.line]!;
      this.got.set((phase - 1) / 2, line.seconds ?? line.reps!);
      news = true;
    }
    return news;
  }

  /** Start the stretch without waiting for the countdown, or finish it now and go on to the next step. */
  next(now: number): void {
    const { at, line, stretching } = this;
    if (!line) return;
    const held = this.countdown.skip(now);
    if (!stretching) return;
    if (line.seconds === null) this.got.set(at, line.reps!);
    else if (held >= MIN_HELD_S) this.got.set(at, Math.min(held, line.seconds));
  }

  /** Leave out what is left of this stretch, all sides and rounds. */
  skipLine(now: number): void {
    const line = this.step?.line;
    while (!this.done && this.step!.line === line) this.countdown.skip(now);
  }

  end(now: number): void {
    // What he has held so far counts. Reps don't: nobody knows how many he did.
    if (this.stretching && this.line!.seconds !== null) this.next(now);
    while (!this.done) this.countdown.skip(now);
  }

  /** Everything done so far, as rows. Two sides held equally long make one row. */
  rounds(): Round[] {
    const out: Round[] = [];
    for (let i = 0; i < this.steps.length; ) {
      const { line, set, side } = this.steps[i]!;
      const key = `${line}/${set}`;
      const timed = this.lines[line]!.seconds !== null;
      const row = (k: string, s: Round['side'], n: number): Round => ({ key: k, line, side: s, seconds: timed ? n : null, reps: timed ? null : n });
      const [a, b] = [this.got.get(i), side ? this.got.get(i + 1) : undefined];
      if (a !== undefined && a === b) out.push(row(key, 'both', a));
      else {
        if (a !== undefined) out.push(row(key, side, a));
        if (b !== undefined) out.push(row(`${key}/right`, 'right', b));
      }
      i += side ? 2 : 1;
    }
    return out;
  }
}

// ---------------------------------------------------------------------------
// Cues
// ---------------------------------------------------------------------------

/** What to do, in a sentence, for the built-in stretches. The coach's words and Tyler's notes come first. */
const CUES: Record<string, string> = {
  'neck-side-stretch': 'Ear towards your shoulder, the other shoulder stays down. Your hand only rests.',
  'cross-body-shoulder-stretch': 'Pull your arm across at chest height, shoulder down.',
  'arm-circles': 'Start small and let the circles grow. Change direction halfway.',
  'shoulder-dislocate': 'Wide grip, straight arms, from your thighs over your head to your back.',
  'wall-slide': 'Back and arms on the wall. Slide up as far as they stay there.',
  'doorway-chest-stretch': 'Forearms or hands on the frame, step through until your chest opens.',
  'thread-the-needle': 'Slide one arm under you until that shoulder rests on the floor.',
  'open-book': 'Knees stay stacked. Open your top arm and follow your hand with your eyes.',
  'puppy-pose': 'Hips above your knees. Reach far forward and let your chest sink.',
  'childs-pose': 'Hips back to your heels, arms long, breathe into your back.',
  'knee-to-chest': 'Pull one knee in, the other leg stays long on the floor.',
  'supine-twist': 'Let your knee fall across, both shoulders stay on the floor.',
  'cat-cow': 'Slowly round your back, then let it sink. Move with your breath.',
  cobra: 'Hips stay on the floor. Press up only as far as your back likes it.',
  'side-bend': 'Reach up first, then over. Don’t lean forward.',
  'triceps-stretch': 'Elbow up beside your head. Press it back gently.',
  'hands-behind-back': 'Clasp your hands behind you, chest up, then lift your straight arms.',
  'wrist-flexor-stretch': 'Straight arm, palm away from you. Pull your fingers back gently.',
  'wrist-extensor-stretch': 'Straight arm, palm down. Press the back of your hand down gently.',
  'hip-flexor-stretch': 'Squeeze the glute of the back leg, then move your hips forward. Don’t arch.',
  'lizard-stretch': 'Both hands inside your front foot, back leg long, hips low.',
  'figure-four': 'Ankle on the other knee. Lean forward with a long back.',
  pigeon: 'Hips level. Lean forward over your front shin.',
  'hip-90-90': 'Turn both knees from side to side, chest tall.',
  'butterfly-stretch': 'Soles together. Sit tall, then lean forward from your hips.',
  'frog-stretch': 'Knees wide on the floor. Rock your hips back until your inner thighs stretch.',
  'deep-squat-hold': 'Heels down, elbows inside your knees, chest up.',
  'side-lunge-stretch': 'Bend one knee and sit towards it. The other leg stays straight.',
  'side-leg-swings': 'Hold on to something. Swing across your body and out, loose and controlled.',
  'quad-stretch': 'Heel to your bottom, knees together, hips forward.',
  'couch-stretch': 'Back shin up the wall. Squeeze that glute and lift your chest.',
  'hamstring-stretch': 'Leg almost straight, back long. Stop at a mild pull.',
  'seated-forward-fold': 'Fold from your hips and reach for your feet. Soft knees are fine.',
  'leg-swings': 'Hold on to something. Swing forward and back, a little higher each time.',
  inchworm: 'Walk your hands out to a plank, then back to your feet, legs almost straight.',
  'calf-stretch': 'Back leg straight, heel down, toes forward. Lean in.',
  'soleus-stretch': 'Bend both knees and keep your back heel down.',
  'knee-to-wall': 'Drive your knee to the wall over your toes. The heel stays down.',
  'downward-dog-pedal': 'Press one heel down while the other knee bends, then change.',
  'shin-stretch': 'Tops of your feet on the floor. Sit back on your heels slowly.',
  'ankle-circles': 'Big slow circles. Change direction halfway.',
  'worlds-greatest-stretch': 'Long lunge, hand down inside your foot, then turn and reach up.',
};

export const cueFor = (e: Exercise | undefined, text: string | null = null): string | null => text || e?.notes || CUES[e?.id?.replace(/^ex-/, '') ?? ''] || null;
export const CUED = Object.keys(CUES);
