import { useRef, useState } from 'preact/hooks';
import type { AnyRow } from '../../../shared/api';
import { describeSet, describeSets, groupSets, nextSet, SET_TYPE_LABEL, ungroup, type Group, type StrengthSet } from '../core/sets';
import { describeItem, plannedSet } from '../core/plan';
import { drafts, exercises, history, itemsOf, loadUnit, restFrom, say, type Session } from '../state';
import { Select, Stepper } from '../ui/fields';
import { LoadStepper } from '../ui/load';
import { RowLog } from '../ui/row-log';
import { ExercisePicker } from './exercise-picker';

/** What Tyler did the last time he trained this exercise, before this session. */
function lastTime(exerciseId: string, now: Session): { date: string; sets: StrengthSet[] } | null {
  for (const { session, children } of history.value) {
    if (session.id === now.id || session.date! > now.date!) continue;
    const sets = groupSets((children.StrengthSets ?? []) as StrengthSet[]).filter((g) => g.exerciseId === exerciseId).flatMap((g) => g.sets);
    if (sets.length) return { date: session.date!, sets };
  }
  return null;
}

const RIR: Record<string, string> = Object.fromEntries([0, 1, 2, 3, 4, 5].map((n) => [n, String(n)]));

export function StrengthPanel({ session, rows, picked }: { session: Session; rows: StrengthSet[]; picked: string[] }) {
  const [picking, setPicking] = useState(false);
  // One card per exercise; the ones picked but not started yet come last.
  const cards: Group[] = [...groupSets(rows), ...picked.map((exerciseId) => ({ exerciseId, sets: [] }))];
  const keys = cards.map((c, i) => `${c.exerciseId}/${cards.slice(0, i).filter((o) => o.exerciseId === c.exerciseId).length}`);
  /** The plan's item for a card: the first squat card gets the plan's first squat item, and so on. */
  const items = itemsOf(session.plan_session_id).filter((i) => i.item_type === 'exercise');
  const targetOf = (i: number) => items.filter((t) => t.exercise_id === cards[i]!.exerciseId)[Number(keys[i]!.split('/').pop())];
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
      <h2>Exercises</h2>
      {cards.map((card, i) => {
        const exercise = exercises.value.find((e) => e.id === card.exerciseId);
        const last = lastTime(card.exerciseId, session);
        const target = targetOf(i);
        const isOpen = open === keys[i];
        const isLast = !cards[i + 1]?.sets.length;
        return (
          <article class="card" key={keys[i]}>
            <button type="button" class="card-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : keys[i]!)}>
              <strong>{exercise?.name ?? 'Unknown exercise'}</strong>
              {!isOpen && <span class="facts">{card.sets.length ? describeSets(card.sets, exercise, loadUnit()) : target ? `Plan: ${describeItem(target, exercise, loadUnit())}` : 'Not started'}</span>}
              {isOpen && target && <span class="target">Plan: {describeItem(target, exercise, loadUnit())}{target.text ? `. ${target.text}` : ''}</span>}
              {isOpen && last && <span class="facts">Last: {describeSets(last.sets, exercise, loadUnit())}</span>}
            </button>
            {isOpen && (
              <>
                <RowLog
                  noun="set"
                  rows={card.sets}
                  {...(target?.sets ? { total: target.sets } : {})}
                  suggest={() => {
                    const next = nextSet(exercise, card.exerciseId, card.sets, last?.sets ?? []);
                    return target && !card.sets.length ? plannedSet(next, target) : next;
                  }}
                  describe={(s) => describeSet(s, exercise, loadUnit())}
                  missing={(s) => {
                    if (exercise?.measure === 'time') return s.duration_s === null ? 'Enter the time first.' : null;
                    if (exercise?.measure === 'distance') return s.distance_m === null ? 'Enter the distance first.' : null;
                    return s.reps === null ? 'Enter the reps first.' : null;
                  }}
                  onChange={(sets) => commit(cards.map((c, j) => (j === i ? { ...c, sets } : c)))}
                  onLog={() => (restFrom.value = { session: session.id!, at: Date.now(), rest: target?.rest_s ?? null })}
                  editor={(s, set) => (
                    <>
                      <div class={exercise?.bodyweight ? 'stack' : 'pair'}>
                        {exercise?.measure === 'time' ? (
                          <Stepper label="Seconds" step={5} value={s.duration_s} onChange={(v) => set({ duration_s: v })} />
                        ) : exercise?.measure === 'distance' ? (
                          <Stepper label="Metres" step={5} value={s.distance_m} onChange={(v) => set({ distance_m: v })} />
                        ) : (
                          <Stepper label="Reps" whole value={s.reps} onChange={(v) => set({ reps: v })} />
                        )}
                        <LoadStepper kg={s.load_kg} added={!!exercise?.bodyweight} onChange={(kg) => set({ load_kg: kg })} />
                      </div>
                      <div class={exercise?.unilateral ? 'trio' : 'pair'}>
                        <Select
                          label="RIR"
                          blank="–"
                          options={RIR}
                          value={s.rir === null ? null : String(s.rir)}
                          onChange={(v) => set({ rir: v === null ? null : Number(v) })}
                        />
                        <Select label="Kind" options={SET_TYPE_LABEL} value={s.set_type} onChange={(v) => v && set({ set_type: v })} />
                        {exercise?.unilateral && (
                          <Select label="Side" options={{ both: 'Each', left: 'Left', right: 'Right' }} value={s.side} onChange={(v) => set({ side: v })} />
                        )}
                      </div>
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
      <button type="button" onClick={() => setPicking(true)}>Add exercise</button>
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
