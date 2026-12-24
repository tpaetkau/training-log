/** Editing one exercise, place or saved workout. Saves by itself, like a session. */
import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { AnyRow } from '../../../shared/api';
import { MUSCLE_GROUPS, SESSION_TYPES, type Row } from '../../../shared/schema';
import type { SaveState } from '../core/drafts';
import { describeItem } from '../core/plan';
import type { Exercise } from '../core/sets';
import { GROUP_LABEL } from '../core/stretches';
import { asTargets, linesFrom, newLine, renumber, type Workout, type WorkoutLine } from '../core/workouts';
import { PATTERN_LABEL, TYPE_LABEL } from '../labels';
import { ExercisePicker, words } from '../panels/exercise-picker';
import {
  archive, deleteRow, drafts, exercises, goBack, isUsed, lastTime, linesOf, loaded, loadUnit, locations, openLibrary, startWorkout, useDraft, workouts,
} from '../state';
import { Choice, NameField, NumberField, Select, Stepper, TextField, YES_NO } from '../ui/fields';
import { Demo } from '../ui/demo';
import { LoadStepper } from '../ui/load';
import { PLACE_LABEL } from '../ui/place';
import { ProblemCard } from '../ui/problem';
import { FormTop } from '../ui/shell';

type Tab = 'Exercises' | 'Locations' | 'Templates';

/** The draft of a library row, opened when the screen opens and closed when it closes. */
function useLibraryRow<T>(tab: Tab, id: string, known: T | undefined) {
  const { draft, state, problem } = useDraft(id);
  useEffect(() => () => drafts.close(id), [id]);
  useEffect(() => {
    if (!draft && known) openLibrary(tab, known as AnyRow);
  }, [draft, known]);
  return { draft, state, problem, row: draft?.row as T | undefined, set: (change: Partial<T>) => drafts.edit(id, change as AnyRow) };
}

function Gone({ what }: { what: string }) {
  return (
    <main>
      <p class="empty">{loaded.value ? `This ${what} is not in the library.` : 'Loading…'}</p>
      <button type="button" onClick={goBack}>Back</button>
    </main>
  );
}

/** Archive, and delete where nothing depends on it. */
function PutAway(props: { tab: Tab; row: { id: string | null; name: string | null; archived: boolean | null }; what: string; used: boolean }) {
  const { tab, row, what } = props;
  return (
    <section>
      <h2 class="divider">Put away</h2>
      <p class="hint">
        {row.archived ? `This ${what} is archived, so it doesn't show when you log.` : `Archiving hides this ${what} when you log. Its history stays.`}
        {props.used ? ' Your log or plan uses it, so it can’t be deleted.' : ''}
      </p>
      <div class="buttons">
        <button type="button" onClick={() => archive(tab, row, !row.archived)}>{row.archived ? 'Bring back' : 'Archive'}</button>
        {!props.used && (
          <button
            type="button"
            class="danger"
            onClick={() => {
              deleteRow(tab, row.id!, row.name!);
              goBack();
            }}
          >
            Delete
          </button>
        )}
      </div>
    </section>
  );
}

function EditScreen(props: { title: string; state: SaveState; isNew: boolean; problem: ComponentChildren; children: ComponentChildren }) {
  return (
    <>
      <FormTop state={props.state} isNew={props.isNew} />
      <main class="form">
        <h1>{props.title}</h1>
        {props.problem}
        {props.children}
      </main>
      <footer class="finish"><button type="button" class="soft" onClick={goBack}>Done</button></footer>
    </>
  );
}

const distinct = (values: Array<string | null>) => [...new Set(values.filter((v): v is string => !!v))].sort();

export function ExerciseScreen({ id }: { id: string }) {
  const { draft, state, problem, row, set } = useLibraryRow<Exercise>('Exercises', id, exercises.value.find((e) => e.id === id));
  if (!draft || !row) return <Gone what="exercise" />;
  const used = isUsed('Exercises', id);
  return (
    <EditScreen title="Exercise" state={state} isNew={row.updated_at === null} problem={problem && <ProblemCard draft={draft} problem={problem} />}>
      <NameField label="Name" value={row.name!} taken={(n) => exercises.value.some((e) => e.id !== id && e.name!.toLowerCase() === n.toLowerCase())} onChange={(name) => set({ name })} />
      <TextField label="Category" value={row.category === null ? null : words(row.category)} suggest={distinct(exercises.value.map((e) => words(e.category)))} onChange={(v) => set({ category: v && v.toLowerCase().replace(/ /g, '_') })} />
      <TextField label="Equipment" value={row.equipment} suggest={distinct(exercises.value.map((e) => e.equipment))} onChange={(v) => set({ equipment: v })} />
      <Choice
        label="A set counts"
        {...(used ? { hint: 'Sets you already logged keep the numbers they have' } : {})}
        options={[{ value: 'reps', label: 'Reps' }, { value: 'time', label: 'Time' }, { value: 'distance', label: 'Distance' }]}
        value={row.measure}
        onChange={(v) => v && set({ measure: v })}
      />
      <Choice label="One side at a time?" options={YES_NO} value={row.unilateral ?? false} onChange={(v) => set({ unilateral: !!v })} />
      <Choice
        label="Is it a stretch?"
        hint="Then it shows under Stretch"
        options={[{ value: 'no', label: 'No' }, { value: 'static', label: 'Held' }, { value: 'dynamic', label: 'Moving' }]}
        value={row.stretch_type ?? 'no'}
        onChange={(v) => set(v === 'static' || v === 'dynamic' ? { stretch_type: v, pattern: null } : { stretch_type: null })}
      />
      {!row.stretch_type && <Select label="Movement" blank="Not set" options={PATTERN_LABEL} value={row.pattern ?? null} onChange={(pattern) => set({ pattern })} />}
      <Select label="Muscle group" blank="Not set" options={Object.fromEntries(MUSCLE_GROUPS.map((g) => [g, GROUP_LABEL[g]])) as typeof GROUP_LABEL} value={row.muscle_group ?? null} onChange={(muscle_group) => set({ muscle_group })} />
      <Choice label="Is body weight the load?" hint="Then the load you enter is added weight, or assistance" options={YES_NO} value={row.bodyweight ?? false} onChange={(v) => set({ bodyweight: !!v })} />
      <Demo exercise={row} />
      <TextField label="Your own video link" value={row.video_url} placeholder="https://… replaces the built-in one" onChange={(v) => set({ video_url: v })} />
      <TextField label="Notes" value={row.notes} onChange={(v) => set({ notes: v })} />
      <PutAway tab="Exercises" row={row} what="exercise" used={used} />
    </EditScreen>
  );
}

export function PlaceScreen({ id }: { id: string }) {
  const { draft, state, problem, row, set } = useLibraryRow<Row<'Locations'>>('Locations', id, locations.value.find((l) => l.id === id));
  if (!draft || !row) return <Gone what="place" />;
  return (
    <EditScreen title="Place" state={state} isNew={row.updated_at === null} problem={problem && <ProblemCard draft={draft} problem={problem} />}>
      <NameField label="Name" value={row.name!} onChange={(name) => set({ name })} />
      <Select label="Kind of place" options={PLACE_LABEL} value={row.type} onChange={(t) => t && set({ type: t })} />
      {(row.type === 'climbing_gym' || row.type === 'crag' || row.wall_height_m !== null) && (
        <NumberField label="Typical route height (m)" hint="Used to estimate how far you climbed" value={row.wall_height_m} max={2000} onChange={(v) => set({ wall_height_m: v })} />
      )}
      {(row.type === 'stairwell' || row.floors !== null || row.floor_height_m !== null) && (
        <div class="pair">
          <NumberField label="Floors" value={row.floors} whole max={300} onChange={(v) => set({ floors: v })} />
          <NumberField label="Floor height (m)" value={row.floor_height_m} max={10} onChange={(v) => set({ floor_height_m: v })} />
        </div>
      )}
      <TextField label="Notes" value={row.notes} onChange={(v) => set({ notes: v })} />
      <PutAway tab="Locations" row={row} what="place" used={isUsed('Locations', id)} />
    </EditScreen>
  );
}

export function WorkoutScreen({ id }: { id: string }) {
  const { draft, state, problem, row, set } = useLibraryRow<Workout>('Templates', id, workouts.value.find((w) => w.id === id));
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  if (!draft || !row) return <Gone what="workout" />;

  const lines = linesOf(id);
  const setLines = (next: WorkoutLine[]) => drafts.edit(id, {}, { TemplateItems: renumber(next) as AnyRow[] });
  const move = (i: number, by: number) => {
    const next = [...lines];
    next.splice(i + by, 0, ...next.splice(i, 1));
    setLines(next);
  };

  return (
    <EditScreen title={row.name!} state={state} isNew={row.updated_at === null} problem={problem && <ProblemCard draft={draft} problem={problem} />}>
      {lines.length > 0 && <button type="button" class="primary" onClick={() => startWorkout(row)}>Start this workout</button>}
      <NameField label="Name" value={row.name!} onChange={(name) => set({ name })} />
      <Select label="Type of session" options={Object.fromEntries(SESSION_TYPES.map((t) => [t, TYPE_LABEL[t]])) as typeof TYPE_LABEL} value={row.session_type} onChange={(t) => t && set({ session_type: t })} />
      <section>
        <h2>Exercises</h2>
        {lines.map((line, i) => {
          const exercise = exercises.value.find((e) => e.id === line.exercise_id);
          const change = (c: Partial<WorkoutLine>) => setLines(lines.map((l) => (l.id === line.id ? { ...l, ...c } : l)));
          const isOpen = open === line.id;
          return (
            <article class="card" key={line.id}>
              <button type="button" class="card-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : line.id)}>
                <strong>{exercise?.name ?? 'Unknown exercise'}</strong>
                <span class="facts">{describeItem(asTargets([line])[0]!, exercise, loadUnit()) || 'No numbers yet'}</span>
              </button>
              {isOpen && (
                <>
                  <div class="editor next">
                    <div class="pair">
                      <Stepper label="Sets" whole value={line.sets} onChange={(v) => change({ sets: v })} />
                      {exercise?.measure === 'time' ? (
                        <Stepper label="Seconds" step={5} value={line.duration_s} onChange={(v) => change({ duration_s: v })} />
                      ) : (
                        <Stepper label="Reps" whole value={line.reps} onChange={(v) => change({ reps: v })} />
                      )}
                    </div>
                    <LoadStepper kg={line.load_kg} added={!!exercise?.bodyweight} onChange={(kg) => change({ load_kg: kg })} />
                    <Stepper label="Rest (s)" step={15} value={line.rest_s} onChange={(v) => change({ rest_s: v })} />
                    <TextField label="Note" value={line.notes} onChange={(v) => change({ notes: v })} />
                  </div>
                  <div class="buttons">
                    <button type="button" class="quiet" disabled={i === 0} onClick={() => move(i, -1)}>Move up</button>
                    <button type="button" class="quiet" disabled={i === lines.length - 1} onClick={() => move(i, 1)}>Move down</button>
                    <button type="button" class="quiet" onClick={() => setLines(lines.filter((l) => l.id !== line.id))}>Remove</button>
                  </div>
                </>
              )}
            </article>
          );
        })}
        <button type="button" onClick={() => setPicking(true)}>Add exercise</button>
      </section>
      <PutAway tab="Templates" row={row} what="workout" used={false} />
      {picking && (
        <ExercisePicker
          onClose={() => setPicking(false)}
          onPick={(exerciseId) => {
            // Start from what he did last time, if he has done it.
            const [last] = linesFrom(lastTime(exerciseId));
            const line = newLine(exerciseId, lines.length + 1, last ?? {});
            setLines([...lines, line]);
            setOpen(line.id);
            setPicking(false);
          }}
        />
      )}
    </EditScreen>
  );
}
