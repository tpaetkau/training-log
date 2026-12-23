import { useEffect } from 'preact/hooks';
import type { AnyRow, SavedUnit } from '../../../shared/api';
import { SESSION_TYPES } from '../../../shared/schema';
import { sameValue } from '../../../shared/validate';
import { timeNow } from '../core/clock';
import type { Problem } from '../core/drafts';
import { FIELD_LABEL, TYPE_LABEL, type SessionType } from '../labels';
import { deleteSession, drafts, goBack, library, loaded, sessions, type Session, useDraft } from '../state';
import { Choice, Field, NumberField, scale, TextField, YES_NO } from '../ui/fields';
import { SheetBadge } from '../ui/shell';

export function SessionScreen({ id }: { id: string }) {
  const { draft, state, problem, storageFull } = useDraft(id);
  const known = sessions.value.find((s) => s.id === id);

  useEffect(() => () => drafts.close(id), [id]);
  useEffect(() => {
    if (!draft && known) drafts.open('Sessions', known);
  }, [draft, known]);

  if (!draft) {
    return (
      <main>
        <p class="empty">{loaded.value ? 'This session is not in the log.' : 'Loading…'}</p>
        <button type="button" onClick={goBack}>Back</button>
      </main>
    );
  }

  const row = draft.row as Session;
  const set = (change: Partial<Session>) => drafts.edit(id, change as AnyRow);
  const isNew = row.updated_at === null;
  const places = library.value.Locations.filter((l) => !l.archived || l.id === row.location_id);
  const finish = () => {
    // Finishing an untouched new session still means it happened.
    if (isNew && draft.rev === 0) drafts.edit(id, {});
    goBack();
  };

  return (
    <>
      <header class="top">
        <button type="button" class="quiet" onClick={goBack}>Back</button>
        <SheetBadge />
        <span class={`state ${state}`} role="status">
          {state === 'saving' ? 'Saving…' : state === 'unsaved' ? 'Not saved yet' : state === 'problem' ? 'Not saved' : isNew ? '' : 'Saved'}
        </span>
      </header>
      <main class="form">
        <h1>{TYPE_LABEL[row.session_type!]}</h1>
        {storageFull && <div class="notice bad" role="alert"><p>This phone is out of storage, so edits are not kept if the app closes. Stay here until it says Saved.</p></div>}
        {problem && <ProblemCard id={id} problem={problem} mine={row} />}

        <div class="pair">
          <Field label="Date">
            {(f) => <input id={f} type="date" required value={row.date!} onInput={(e) => e.currentTarget.value && set({ date: e.currentTarget.value })} />}
          </Field>
          <Field label="Start time">
            {(f) => (
              <div class="with-button">
                <input id={f} type="time" value={row.start_time ?? ''} onInput={(e) => set({ start_time: e.currentTarget.value.slice(0, 5) || null })} />
                {!row.start_time && <button type="button" onClick={() => set({ start_time: timeNow() })}>Now</button>}
              </div>
            )}
          </Field>
        </div>
        <NumberField label="Duration (min)" value={row.duration_min} onChange={(v) => set({ duration_min: v })} />
        <TextField label="Title" value={row.title} placeholder="Optional" onChange={(v) => set({ title: v })} />
        {places.length > 0 && (
          <Field label="Location">
            {(f) => (
              <select id={f} value={row.location_id ?? ''} onChange={(e) => set({ location_id: e.currentTarget.value || null })}>
                <option value="">Not set</option>
                {places.map((l) => <option value={l.id!}>{l.name}</option>)}
              </select>
            )}
          </Field>
        )}
        <Choice label="Effort (RPE)" options={scale(1, 10)} value={row.rpe} clearable ends={['Very easy', 'Maximal']} onChange={(v) => set({ rpe: v })} />
        <Choice label="How you felt" options={scale(1, 5)} value={row.feel} clearable ends={['Awful', 'Great']} onChange={(v) => set({ feel: v })} />
        <Choice
          label="Pain"
          options={YES_NO}
          value={row.pain}
          clearable
          onChange={(v) => set(v ? { pain: v } : { pain: v, pain_area: null, pain_score: null })}
        />
        {row.pain && (
          <div class="nested">
            <TextField label="Where" value={row.pain_area} onChange={(v) => set({ pain_area: v })} />
            <Choice label="How bad" options={scale(0, 10)} value={row.pain_score} clearable ends={['None', 'Worst imaginable']} onChange={(v) => set({ pain_score: v })} />
          </div>
        )}
        <Choice
          label="Did your watch record it?"
          options={[{ value: false, label: 'Yes' }, { value: true, label: 'No' }]}
          value={row.no_watch}
          clearable
          onChange={(v) => set(v ? { no_watch: v } : { no_watch: v, distance_km: null, vert_m: null })}
        />
        {row.no_watch && (
          <div class="nested pair">
            <NumberField label="Distance (km)" value={row.distance_km} onChange={(v) => set({ distance_km: v })} />
            <NumberField label="Vert (m)" value={row.vert_m} onChange={(v) => set({ vert_m: v })} />
          </div>
        )}
        <Field label="Notes">
          {(f) => <textarea id={f} rows={4} value={row.notes ?? ''} onInput={(e) => set({ notes: e.currentTarget.value || null })} />}
        </Field>
        <Field label="Type">
          {(f) => (
            <select id={f} value={row.session_type!} onChange={(e) => set({ session_type: e.currentTarget.value as SessionType })}>
              {SESSION_TYPES.map((t) => <option value={t}>{TYPE_LABEL[t]}</option>)}
            </select>
          )}
        </Field>
        <button
          type="button"
          class="danger"
          onClick={() => {
            deleteSession(id);
            goBack();
          }}
        >
          Delete session
        </button>
      </main>
      <footer class="finish">
        <button type="button" class="primary" onClick={finish}>Finish</button>
      </footer>
    </>
  );
}

function ProblemCard({ id, problem, mine }: { id: string; problem: Problem; mine: AnyRow }) {
  if (problem.kind !== 'conflict') {
    return (
      <div class="notice warn" role="alert">
        <p>
          {problem.message} {problem.kind === 'retry' ? 'Your session is safe on this phone, and the app keeps trying.' : 'Your session is safe on this phone.'}
        </p>
        <button type="button" onClick={() => void drafts.flush(id)}>Try now</button>
      </div>
    );
  }
  const theirs = problem.current;
  return (
    <div class="notice bad" role="alert">
      <p><b>{problem.message}</b> Nothing was overwritten. Which version do you want to keep?</p>
      {theirs && theirs.row.deleted !== true && <Differences mine={mine} theirs={theirs} />}
      <div class="buttons">
        <button type="button" onClick={() => void drafts.resolve(id, 'mine')}>Keep mine</button>
        <button
          type="button"
          onClick={() => {
            void drafts.resolve(id, 'theirs');
            goBack();
          }}
        >
          {theirs && theirs.row.deleted !== true ? "Use the Sheet's" : 'Let it go'}
        </button>
      </div>
    </div>
  );
}

function Differences({ mine, theirs }: { mine: AnyRow; theirs: SavedUnit }) {
  const show = (v: AnyRow[string] | undefined) => (v === null || v === undefined ? 'blank' : v === true ? 'yes' : v === false ? 'no' : String(v));
  const keys = Object.keys(FIELD_LABEL).filter((k) => !sameValue(mine[k], theirs.row[k]));
  if (!keys.length) return null;
  return (
    <table>
      <thead><tr><th></th><th>Mine</th><th>Sheet</th></tr></thead>
      <tbody>
        {keys.map((k) => <tr><th>{FIELD_LABEL[k]}</th><td>{show(mine[k])}</td><td>{show(theirs.row[k])}</td></tr>)}
      </tbody>
    </table>
  );
}
