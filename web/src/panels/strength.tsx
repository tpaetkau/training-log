import { useRef, useState } from 'preact/hooks';
import type { AnyRow } from '../../../shared/api';
import { describeSet, describeSets, groupSets, nextSet, SET_TYPE_LABEL, ungroup, type Exercise, type Group, type StrengthSet } from '../core/sets';
import { describeItem, plannedSet } from '../core/plan';
import { DEFAULT_SECONDS, isStretch } from '../core/stretches';
import { drafts, exercises, lastTime, loadUnit, say, setting, targetsOf, type Session } from '../state';
import { HelpText, Select, Stepper } from '../ui/fields';
import { LoadStepper } from '../ui/load';
import { RowLog } from '../ui/row-log';
import { running, startHold, startRest } from '../timers';
import { Demo } from '../ui/demo';
import { ExercisePicker } from './exercise-picker';

const RIR: Record<string, string> = Object.fromEntries([0, 1, 2, 3, 4, 5].map((n) => [n, String(n)]));

const RIR_HELP =
  'RIR means reps in reserve: how many more good reps you could have done when you stopped. 0 means none left. 2 means you stopped about two short. An honest guess is fine.';

/** Run a timed set, then log what was held. "Each side" runs left, then right, and rests after both. */
function timeSet(session: string, exercise: Exercise, next: StrengthSet, add: (rows: StrengthSet[]) => void): void {
  const sides = next.side === 'both' ? ['left', 'right'] : next.side ? [next.side] : [];
  startHold({
    session,
    title: exercise.name!,
    seconds: next.duration_s!,
    sides,
    done(held) {
      const both = sides.length === 2 && held.length === 2 && held[0] === held[1];
      add(both || sides.length < 2 ? [{ ...next, duration_s: held[0]! }] : held.map((seconds, i) => ({ ...next, side: sides[i] as 'left', duration_s: seconds })));
    },
  });
}

const SideSelect = ({ value, onChange }: { value: StrengthSet['side']; onChange: (v: StrengthSet['side']) => void }) => (
  <Select label="Side" options={{ both: 'Each', left: 'Left', right: 'Right' }} value={value} onChange={onChange} />
);

export function StrengthPanel({ session, rows, picked }: { session: Session; rows: StrengthSet[]; picked: string[] }) {
  const [picking, setPicking] = useState(false);
  // One card per exercise; the ones picked but not started yet come last.
  const cards: Group[] = [...groupSets(rows), ...picked.map((exerciseId) => ({ exerciseId, sets: [] }))];
  const keys = cards.map((c, i) => `${c.exerciseId}/${cards.slice(0, i).filter((o) => o.exerciseId === c.exerciseId).length}`);
  /** The target for a card, from the plan or a saved workout: the first squat card gets the first squat line, and so on. */
  const items = targetsOf(session).filter((i) => i.item_type === 'exercise');
  const goal = session.plan_session_id ? 'Plan' : 'Workout';
  const targetOf = (i: number) => items.filter((t) => t.exercise_id === cards[i]!.exerciseId)[Number(keys[i]!.split('/').pop())];
  const stretchesOnly = cards.length ? cards.every((c) => isStretch(exercises.value.find((e) => e.id === c.exerciseId))) : session.session_type === 'mobility';
  // The card being timed has to stay open: its set is logged when the time is up.
  const holding = running.value?.kind === 'hold';
  // Undo runs later, so it must see the cards as they are then.
  const latest = useRef(cards);
  latest.current = cards;
  const [open, setOpen] = useState<string | null>(() => {
    // Start at the first planned exercise that isn't finished; without a plan, at the last one.
    const next = cards.findIndex((c, i) => targetOf(i) && c.sets.length < (targetOf(i)!.sets ?? 1));
    return keys[next === -1 ? keys.length - 1 : next] ?? null;
  });

  const commit = (next: Group[]) => {
    drafts.note(session.id!, { picked: next.filter((c) => !c.sets.length).map((c) => c.exerciseId) });
    drafts.edit(session.id!, {}, { StrengthSets: ungroup(next) as AnyRow[] });
  };
  const move = (i: number, by: number) => {
    const next = [...cards];
    next.splice(i + by, 0, ...next.splice(i, 1));
    commit(next);
  };
  const remove = (i: number) => {
    const card = cards[i]!;
    commit(cards.filter((_, j) => j !== i));
    if (!card.sets.length) return;
    say('Exercise removed.', { label: 'Undo', run: () => commit([...latest.current.slice(0, i), card, ...latest.current.slice(i)]) }, true);
  };

  return (
    <section>
      <h2>{stretchesOnly ? 'Stretches' : 'Exercises'}</h2>
      {cards.map((card, i) => {
        const exercise = exercises.value.find((e) => e.id === card.exerciseId);
        const last = lastTime(card.exerciseId, session);
        const target = targetOf(i);
        const isOpen = open === keys[i];
        const stretch = isStretch(exercise);
        const isLast = !cards[i + 1]?.sets.length;
        return (
          <article class="card" key={keys[i]}>
            <button type="button" class="card-head" aria-expanded={isOpen} disabled={holding} onClick={() => setOpen(isOpen ? null : keys[i]!)}>
              <strong>{exercise?.name ?? 'Unknown exercise'}</strong>
              {!isOpen && <span class="facts">{card.sets.length ? describeSets(card.sets, exercise, loadUnit()) : target ? `${goal}: ${describeItem(target, exercise, loadUnit())}` : 'Not started'}</span>}
              {isOpen && target && <span class="target">{goal}: {describeItem(target, exercise, loadUnit())}{target.text ? `. ${target.text}` : ''}</span>}
              {isOpen && last.length > 0 && <span class="facts">Last: {describeSets(last, exercise, loadUnit())}</span>}
            </button>
            {isOpen && (
              <>
                {exercise && <Demo exercise={exercise} />}
                <RowLog
                  noun="set"
                  rows={card.sets}
                  {...(target?.sets ? { total: target.sets } : {})}
                  suggest={() => {
                    const next = nextSet(exercise, card.exerciseId, card.sets, last);
                    if (stretch && exercise!.measure === 'time') next.duration_s ??= DEFAULT_SECONDS;
                    return target && !card.sets.length ? plannedSet(next, target) : next;
                  }}
                  describe={(s) => describeSet(s, exercise, loadUnit())}
                  missing={(s) => {
                    if (exercise?.measure === 'time') return s.duration_s === null ? 'Enter the time first.' : null;
                    if (exercise?.measure === 'distance') return s.distance_m === null ? 'Enter the distance first.' : null;
                    return s.reps === null ? 'Enter the reps first.' : null;
                  }}
                  onChange={(sets) => commit(cards.map((c, j) => (j === i ? { ...c, sets } : c)))}
                  onLog={() => startRest(session.id!, target?.rest_s ?? (stretch ? 0 : Number(setting('default_rest_s'))))}
                  {...(exercise?.measure === 'time'
                    ? {
                        extra: (next: StrengthSet, add: (rows: StrengthSet[]) => void) => (
                          <button
                            type="button"
                            class="start"
                            disabled={!next.duration_s || holding}
                            onClick={() => timeSet(session.id!, exercise, next, add)}
                          >
                            {next.duration_s ? `Start ${next.duration_s} s timer` : 'Enter the seconds to use the timer'}
                          </button>
                        ),
                      }
                    : {})}
                  editor={(s, set) => (
                    <>
                      <div class={exercise?.bodyweight || (stretch && !exercise!.unilateral && s.load_kg === null) ? 'stack' : 'pair'}>
                        {exercise?.measure === 'time' ? (
                          <Stepper label="Seconds" step={5} value={s.duration_s} onChange={(v) => set({ duration_s: v })} />
                        ) : exercise?.measure === 'distance' ? (
                          <Stepper label="Metres" step={5} value={s.distance_m} onChange={(v) => set({ distance_m: v })} />
                        ) : (
                          <Stepper label="Reps" whole value={s.reps} onChange={(v) => set({ reps: v })} />
                        )}
                        {stretch && s.load_kg === null
                          ? exercise!.unilateral && <SideSelect value={s.side} onChange={(side) => set({ side })} />
                          : <LoadStepper kg={s.load_kg} added={!!exercise?.bodyweight} onChange={(kg) => set({ load_kg: kg })} />}
                      </div>
                      {/* A stretch has no load, no reps in reserve and no kind. */}
                      {!(stretch && s.load_kg === null) && <><div class={exercise?.unilateral ? 'trio' : 'pair'}>
                        <Select
                          label="RIR"
                          help={RIR_HELP}
                          blank="–"
                          options={RIR}
                          value={s.rir === null ? null : String(s.rir)}
                          onChange={(v) => set({ rir: v === null ? null : Number(v) })}
                        />
                        <Select label="Kind" options={SET_TYPE_LABEL} value={s.set_type} onChange={(v) => v && set({ set_type: v })} />
                        {exercise?.unilateral && (
                          <SideSelect value={s.side} onChange={(side) => set({ side })} />
                        )}
                      </div>
                      <HelpText text={RIR_HELP} /></>}
                    </>
                  )}
                />
                <div class="buttons">
                  <button type="button" class="quiet" disabled={i === 0 || !card.sets.length} onClick={() => move(i, -1)}>Move up</button>
                  <button type="button" class="quiet" disabled={isLast || !card.sets.length} onClick={() => move(i, 1)}>Move down</button>
                  <button type="button" class="quiet" onClick={() => remove(i)}>Remove</button>
                </div>
              </>
            )}
          </article>
        );
      })}
      <button type="button" disabled={holding} onClick={() => setPicking(true)}>Add exercise</button>
      {picking && (
        <ExercisePicker
          onClose={() => setPicking(false)}
          onPick={(id) => {
            drafts.note(session.id!, { picked: [...picked, id] });
            setOpen(`${id}/${cards.filter((c) => c.exerciseId === id).length}`);
            setPicking(false);
          }}
        />
      )}
    </section>
  );
}
