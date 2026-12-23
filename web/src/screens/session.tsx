import { useEffect, useRef, useState } from 'preact/hooks';
import type { AnyRow } from '../../../shared/api';
import { SESSION_TYPES } from '../../../shared/schema';
import { timeNow } from '../core/clock';
import type { Climb } from '../core/climbs';
import type { Hang } from '../core/hangs';
import { isEndurance, stairVert, type Leg } from '../core/legs';
import { unfinished } from '../core/plan';
import type { StrengthSet } from '../core/sets';
import { TYPE_LABEL } from '../labels';
import { ClimbingPanel } from '../panels/climbing';
import { HangboardPanel } from '../panels/hangboard';
import { LegsPanel, StairsPanel } from '../panels/legs';
import { StrengthPanel } from '../panels/strength';
import {
  addWorkout, changeType, childrenOf, deleteSession, drafts, editSession, exercises, fetchChildren, finishPlanned, goBack, itemsOf, leaveSession, loadChildren, loaded, locations, openDraft, plan,
  say, sessions, setting, useDraft, wantedTabs, type Session,
} from '../state';
import { running, stopTimer } from '../timers';
import { Choice, Field, NumberField, scale, Select, TextField } from '../ui/fields';
import { PlaceField } from '../ui/place';
import { PlanFacts } from '../ui/plan-card';
import { ProblemCard } from '../ui/problem';
import { FormTop } from '../ui/shell';
import { linesFrom } from '../core/workouts';
import { PainFields } from './checkin';

export function SessionScreen({ id }: { id: string }) {
  const { draft, state, problem, storageFull } = useDraft(id);
  const known = sessions.value.find((s) => s.id === id);
  const wasShort = useRef(false);

  const finished = useRef(false);
  useEffect(
    () => () => {
      // A rest may go on while he looks around. A hold can't: its form is gone.
      if (running.value?.session === id && (finished.current || running.value.kind === 'hold')) stopTimer();
      leaveSession(id, finished.current);
    },
    [id],
  );
  useEffect(() => {
    if (!draft && known) openDraft(known);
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
  const type = row.session_type!;
  const set = (change: Partial<Session>) => editSession(id, change);
  const isNew = row.updated_at === null;
  const children = draft.children;
  const legs = children?.EnduranceLegs as Leg[] | undefined;
  const endurance = isEndurance(type);
  const totalled = endurance && (legs?.length ?? 0) > 1;
  const covers = endurance || type === 'other' || type === 'climb_outdoor';

  const planned = plan.value.find((p) => p.id === row.plan_session_id);
  // Until Tyler says otherwise, go by what he logged, so the coach never reads "done" for half a session.
  const missing = planned && children ? unfinished(itemsOf(planned.id), children) : [];
  // A partly done session that he completes now becomes done. One he called partial himself stays so.
  if (missing.length) wasShort.current = true;
  const partly = (draft.extra?.partly as boolean | undefined) ?? (missing.length ? planned!.status === 'planned' || planned!.status === 'partial' : planned?.status === 'partial' && !wasShort.current);
  const missingNames = missing.map((i) => exercises.value.find((e) => e.id === i.exercise_id)?.name ?? (i.item_type === 'climb' ? 'climbs' : 'hangs'));

  const finish = () => {
    // Finishing an untouched new session still means it happened.
    if (isNew && draft.rev === 0) drafts.edit(id, {});
    finishPlanned(id, partly);
    finished.current = true;
    goBack();
  };

  return (
    <>
      <FormTop state={state} isNew={isNew} session={id} />
      <main class="form">
        <h1>{TYPE_LABEL[type]}</h1>
        {storageFull && <div class="notice bad" role="alert"><p>This phone is out of storage, so edits are not kept if the app closes. Stay here until it says Saved.</p></div>}
        {problem && <ProblemCard draft={draft} problem={problem} />}

        {planned && (
          <details class="card padded" open={isNew}>
            <summary>The plan</summary>
            <div class="stack"><PlanFacts plan={planned} within /></div>
          </details>
        )}
        <div class="pair when">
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
        <PlaceField type={type} value={row.location_id} onChange={(place) => changePlace(id, place)} />

        {!children && wantedTabs(row).length > 0 && <LoadDetails row={row} />}
        {children?.StrengthSets && <StrengthPanel session={row} rows={children.StrengthSets as StrengthSet[]} picked={(draft.extra?.picked as string[] | undefined) ?? []} />}
        {!!children?.StrengthSets?.length && <SaveAsWorkout session={row} sets={children.StrengthSets as StrengthSet[]} />}
        {children?.ClimbEntries && <ClimbingPanel session={row} rows={children.ClimbEntries as Climb[]} />}
        {children?.HangSets && <HangboardPanel session={row} rows={children.HangSets as Hang[]} />}
        {legs && type === 'stairs' && <StairsPanel session={row} rows={legs} />}

        <h2 class="divider">The whole session</h2>
        {planned && (
          <Choice
            label="Did you do what was planned?"
            {...(missing.length ? { hint: `Not logged in full: ${[...new Set(missingNames)].join(', ')}` } : {})}
            options={[{ value: false, label: 'All of it' }, { value: true, label: 'Part of it' }]}
            value={partly}
            onChange={(v) => {
              drafts.note(id, { partly: v });
              // Already finished once, so the plan can follow at once.
              if (planned.session_id === id) finishPlanned(id, !!v);
            }}
          />
        )}
        {totalled ? (
          <p>Total time: <b>{row.duration_min === null ? 'not entered' : `${row.duration_min} min`}</b></p>
        ) : (
          <NumberField label="Duration (min)" value={row.duration_min} onChange={(v) => set({ duration_min: v })} />
        )}
        <Choice
          label="Did your watch record it?"
          options={[{ value: false, label: 'Yes' }, { value: true, label: 'No' }]}
          value={row.no_watch}
          clearable
          onChange={(v) => set(v ? { no_watch: v } : { no_watch: v, distance_km: null, vert_m: null })}
        />
        {row.no_watch && covers && !totalled && (
          <div class="nested pair">
            <NumberField label="Distance (km)" value={row.distance_km} onChange={(v) => set({ distance_km: v })} />
            <NumberField label="Vert (m)" value={row.vert_m} onChange={(v) => set({ vert_m: v })} />
          </div>
        )}
        {legs && type !== 'stairs' && (endurance || legs.length > 0) && <LegsPanel session={row} rows={legs} />}
        <Choice label="Effort (RPE)" options={scale(1, 10)} value={row.rpe} clearable ends={['Very easy', 'Maximal']} onChange={(v) => set({ rpe: v })} />
        <Choice label="How you felt" options={scale(1, 5)} value={row.feel} clearable ends={['Awful', 'Great']} onChange={(v) => set({ feel: v })} />
        <PainFields row={row} set={set} />
        {covers && <FuelFields row={row} set={set} />}
        {covers && <TextField label="Conditions" value={row.conditions} placeholder="Weather, snow, trail" onChange={(v) => set({ conditions: v })} />}
        <Field label="Notes">
          {(f) => <textarea id={f} rows={4} value={row.notes ?? ''} onInput={(e) => set({ notes: e.currentTarget.value || null })} />}
        </Field>
        <TextField label="Title" value={row.title} placeholder="Optional" onChange={(v) => set({ title: v })} />
        <Select label="Type" options={Object.fromEntries(SESSION_TYPES.map((t) => [t, TYPE_LABEL[t]])) as typeof TYPE_LABEL} value={type} onChange={(t) => t && changeType(id, t)} />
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
      <footer class="finish"><button type="button" class="soft" onClick={finish}>Finish</button></footer>
    </>
  );
}

/** A new place brings its wall or floor height with it. */
function changePlace(id: string, place: string | null): void {
  const d = drafts.get(id)!;
  const find = (l: string | null) => locations.value.find((x) => x.id === l);
  const before = find(d.row.location_id as string | null);
  const after = find(place);
  const climbs = d.children?.ClimbEntries as Climb[] | undefined;
  if (climbs?.length) {
    // Only heights that came from a place. One Tyler typed himself stays.
    const next = climbs.map((c) =>
      c.discipline !== 'boulder' && (c.height_m === null || c.height_m === before?.wall_height_m) ? { ...c, height_m: after?.wall_height_m ?? null } : c,
    );
    return drafts.edit(id, { location_id: place }, { ClimbEntries: next as AnyRow[] });
  }
  if (d.row.session_type === 'stairs' && d.children?.EnduranceLegs) {
    const height = after?.floor_height_m ?? Number(setting('default_floor_height_m'));
    const legs = (d.children.EnduranceLegs as Leg[]).map((l) => ({ ...l, vert_m: stairVert(l, height) }));
    return editSession(id, { location_id: place }, legs);
  }
  drafts.edit(id, { location_id: place });
}

/** Sets of an older session, fetched when it is opened. */
function LoadDetails({ row }: { row: Session }) {
  const [error, setError] = useState<string | null>(null);
  const ready = childrenOf(row) !== null;
  const load = () => {
    setError(null);
    fetchChildren(row)
      .then(() => childrenOf(row) ?? setError('This session changed in the Sheet since you opened it.'))
      .catch((e: Error) => setError(e.message));
  };
  useEffect(() => {
    if (ready) loadChildren(row.id!);
    else load();
  }, [ready]);
  if (!error) return <p class="empty">Loading what you logged…</p>;
  return (
    <div class="notice warn" role="alert">
      <p>{error} The rest of the session can still be edited.</p>
      <button type="button" onClick={load}>Try again</button>
    </div>
  );
}

function FuelFields({ row, set }: { row: Session; set: (change: Partial<Session>) => void }) {
  const used = row.fuel_carbs_g !== null || row.fuel_fluid_ml !== null || row.fuel_notes !== null;
  return (
    <details open={used || (row.duration_min ?? 0) > 90}>
      <summary>Food and drink</summary>
      <div class="stack">
      <div class="pair">
        <NumberField label="Carbs (g)" value={row.fuel_carbs_g} onChange={(v) => set({ fuel_carbs_g: v })} />
        <NumberField label="Fluid (ml)" value={row.fuel_fluid_ml} onChange={(v) => set({ fuel_fluid_ml: v })} />
      </div>
      <TextField label="Products and notes" value={row.fuel_notes} onChange={(v) => set({ fuel_notes: v })} />
      </div>
    </details>
  );
}

/** Keep the exercises of this session, to start from them another time. */
function SaveAsWorkout({ session, sets }: { session: Session; sets: StrengthSet[] }) {
  const [name, setName] = useState<string | null>(null);
  if (name === null) return <button type="button" class="quiet small" onClick={() => setName(session.title ?? '')}>Save as a workout</button>;
  return (
    <div class="nested">
      <TextField label="Name of the workout" value={name} onChange={(v) => setName(v ?? '')} />
      <div class="buttons">
        <button type="button" onClick={() => setName(null)}>Cancel</button>
        <button
          type="button"
          class="log"
          disabled={!name.trim()}
          onClick={() => {
            addWorkout(name.trim(), session.session_type!, linesFrom(sets));
            say(`${name.trim()} saved. Find it under Library, or when you log a session.`);
            setName(null);
          }}
        >
          Save workout
        </button>
      </div>
    </div>
  );
}
