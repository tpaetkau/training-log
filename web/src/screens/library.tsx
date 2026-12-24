import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { exerciseFacts } from '../core/stretches';
import { TYPE_LABEL } from '../labels';
import { NewExercise, words } from '../panels/exercise-picker';
import { archive, exercises, go, linesOf, loaded, locations, newWorkout, workouts } from '../state';
import { Choice, TextField } from '../ui/fields';
import { NewPlace, PLACE_LABEL } from '../ui/place';
import { Shell } from '../ui/shell';

type Kind = 'workouts' | 'exercises' | 'places';

// Kept outside the component, so coming back from an item shows the same list.
const kind = signal<Kind>('workouts');
const query = signal('');
const tidying = signal(false);
const archived = signal(false);
const adding = signal(false);

interface Item {
  row: { id: string | null; name: string | null; archived: boolean | null };
  facts: string;
}

const show = (next: Kind) => {
  kind.value = next;
  query.value = '';
  tidying.value = false;
  archived.value = false;
  adding.value = false;
};

export function Library() {
  return (
    <Shell title="Library">
      <Choice
        hideLabel
        label="Show"
        options={[{ value: 'workouts', label: 'Workouts' }, { value: 'exercises', label: 'Exercises' }, { value: 'places', label: 'Places' }]}
        value={kind.value}
        onChange={(v) => v && show(v)}
      />
      {kind.value === 'workouts' ? <Workouts /> : kind.value === 'exercises' ? <Exercises /> : <Places />}
    </Shell>
  );
}

function Workouts() {
  const items = workouts.value.map((row) => {
    const n = linesOf(row.id!).length;
    return { row, facts: `${TYPE_LABEL[row.session_type!]}, ${n === 1 ? '1 exercise' : `${n} exercises`}` };
  });
  return (
    <Items tab="Templates" path="workout" items={items} empty="No saved workouts yet. Make one here, or save a strength session as a workout.">
      <button type="button" class="big" onClick={() => go(`workout/${newWorkout()}`)}>New workout</button>
    </Items>
  );
}

function Exercises() {
  const terms = words(query.value).split(/\s+/).filter(Boolean);
  const items = exercises.value
    .map((row) => ({ row, facts: exerciseFacts(row) }))
    .filter(({ row, facts }) => terms.every((t) => `${words(row.name)} ${words(row.category)} ${words(row.equipment)} ${words(facts)}`.includes(t)));
  if (adding.value) {
    return (
      <div class="nested">
        <NewExercise name={query.value} onAdd={(id) => { adding.value = false; go(`exercise/${id}`); }} />
        <button type="button" onClick={() => (adding.value = false)}>Cancel</button>
      </div>
    );
  }
  return (
    <Items tab="Exercises" path="exercise" items={items} empty="No exercise matches." search>
      <button type="button" class="big" onClick={() => (adding.value = true)}>New exercise</button>
    </Items>
  );
}

function Places() {
  const items = locations.value.map((row) => ({
    row,
    facts: [
      PLACE_LABEL[row.type!],
      row.wall_height_m === null ? null : `routes ${row.wall_height_m} m`,
      row.floors === null ? null : `${row.floors} floors`,
    ].filter(Boolean).join(', '),
  }));
  if (adding.value) return <NewPlace type="gym" onDone={() => (adding.value = false)} />;
  return (
    <Items tab="Locations" path="place" items={items} empty="No places yet. Add your gym with its wall height, or a stairwell with its floors.">
      <button type="button" class="big" onClick={() => (adding.value = true)}>New place</button>
    </Items>
  );
}

function Items(props: { tab: 'Exercises' | 'Locations' | 'Templates'; path: string; items: Item[]; empty: string; search?: boolean; children: ComponentChildren }) {
  const sorted = [...props.items].sort((a, b) => a.row.name!.localeCompare(b.row.name!));
  const hiddenCount = sorted.filter((i) => i.row.archived).length;
  const shown = sorted.filter((i) => archived.value || !i.row.archived);
  return (
    <>
      {props.children}
      {props.search && <TextField label="Search" value={query.value || null} placeholder="Name, muscle group or equipment" onChange={(v) => (query.value = v ?? '')} />}
      {sorted.length > 0 && (
        <div class="list-tools">
          {shown.length > 0 && <button type="button" class="quiet" aria-pressed={tidying.value} onClick={() => (tidying.value = !tidying.value)}>{tidying.value ? 'Done tidying' : 'Tidy up'}</button>}
          {hiddenCount > 0 && <button type="button" class="quiet" onClick={() => (archived.value = !archived.value)}>{archived.value ? 'Hide archived' : `Show ${hiddenCount} archived`}</button>}
        </div>
      )}
      {shown.length ? (
        <ul class="picks">
          {shown.map(({ row, facts }) => (
            <li key={row.id} class="logged">
              <button type="button" class="pick" onClick={() => go(`${props.path}/${row.id}`)}>
                <strong>{row.name}</strong>
                <span class="facts">{row.archived ? `Archived. ${facts}` : facts}</span>
              </button>
              {tidying.value && (
                <button type="button" class="quick" aria-label={`${row.archived ? 'Bring back' : 'Archive'} ${row.name}`} onClick={() => archive(props.tab, row, !row.archived)}>
                  {row.archived ? 'Bring back' : 'Archive'}
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p class="empty">{loaded.value ? props.empty : 'Loading…'}</p>
      )}
    </>
  );
}
