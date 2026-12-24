import { useState } from 'preact/hooks';
import type { Exercise, StrengthSet } from '../core/sets';
import { exerciseFacts, isStretch } from '../core/stretches';
import { addToLibrary, exercises, history } from '../state';
import { Choice, TextField, YES_NO } from '../ui/fields';

export const words = (s: string | null) => (s ?? '').toLowerCase().replace(/_/g, ' ');

/** Newest first, each exercise once. */
function recentIds(limit: number): string[] {
  const ids = new Set<string>();
  for (const { children } of history.value) {
    // Stretches have a screen of their own. Here they would crowd out the lifts.
    for (const s of (children.StrengthSets ?? []) as StrengthSet[]) if (!isStretch(exercises.value.find((e) => e.id === s.exercise_id))) ids.add(s.exercise_id!);
    if (ids.size >= limit) break;
  }
  return [...ids].slice(0, limit);
}

export function ExercisePicker(props: { onPick: (id: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const live = exercises.value.filter((e) => !e.archived).sort((a, b) => a.name!.localeCompare(b.name!));
  const terms = words(query).split(/\s+/).filter(Boolean);
  const found = live.filter((e) => terms.every((t) => `${words(e.name)} ${words(e.category)} ${words(e.equipment)} ${words(exerciseFacts(e))}`.includes(t)));
  const recent = terms.length ? [] : recentIds(8).map((id) => live.find((e) => e.id === id)).filter((e): e is Exercise => !!e);
  const row = (e: Exercise) => (
    <li>
      <button type="button" class="pick" onClick={() => props.onPick(e.id!)}>
        <strong>{e.name}</strong>
        <span class="facts">{exerciseFacts(e)}</span>
      </button>
    </li>
  );
  return (
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Pick an exercise">
      <header class="top">
        <button type="button" class="quiet" onClick={props.onClose}>Cancel</button>
        <h1>{adding ? 'New exercise' : 'Pick an exercise'}</h1>
      </header>
      <main>
        {adding ? (
          <NewExercise name={query} onAdd={props.onPick} />
        ) : (
          <>
            <TextField label="Search" value={query || null} placeholder="Name, muscle group or equipment" onChange={(v) => setQuery(v ?? '')} />
            {recent.length > 0 && (
              <section>
                <h2>Recent</h2>
                <ul class="picks">{recent.map(row)}</ul>
              </section>
            )}
            <section>
              {recent.length > 0 && <h2>All</h2>}
              {found.length ? <ul class="picks">{found.map(row)}</ul> : <p class="empty">No exercise matches.</p>}
            </section>
            <button type="button" onClick={() => setAdding(true)}>{query.trim() ? `Add “${query.trim()}”` : 'Add a new exercise'}</button>
          </>
        )}
      </main>
    </div>
  );
}

export function NewExercise(props: { name: string; onAdd: (id: string) => void }) {
  const [name, setName] = useState<string | null>(props.name.trim() || null);
  const [measure, setMeasure] = useState<'reps' | 'time' | 'distance'>('reps');
  const [unilateral, setUnilateral] = useState(false);
  const [bodyweight, setBodyweight] = useState(false);
  const twin = exercises.value.find((e) => e.name!.toLowerCase() === name?.trim().toLowerCase());
  return (
    <>
      <TextField label="Name" value={name} onChange={setName} />
      {twin && <p class="error" role="alert">{twin.archived ? 'This exists already, but it is archived.' : 'This exists already.'}</p>}
      <Choice
        label="A set counts"
        options={[{ value: 'reps', label: 'Reps' }, { value: 'time', label: 'Time' }, { value: 'distance', label: 'Distance' }]}
        value={measure}
        onChange={(v) => v && setMeasure(v)}
      />
      <Choice label="One side at a time?" options={YES_NO} value={unilateral} onChange={(v) => setUnilateral(!!v)} />
      <Choice label="Is body weight the load?" hint="Then the load you enter is added weight, or assistance" options={YES_NO} value={bodyweight} onChange={(v) => setBodyweight(!!v)} />
      <button
        type="button"
        class="primary"
        disabled={!name?.trim() || !!twin}
        onClick={() => props.onAdd(addToLibrary('Exercises', { name: name!.trim(), measure, unilateral, bodyweight, archived: false, source: 'tyler' }))}
      >
        Add exercise
      </button>
    </>
  );
}
