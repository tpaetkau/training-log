import { useEffect, useState } from 'preact/hooks';
import type { AnyRow } from '../../../shared/api';
import { showDate, today } from '../core/clock';
import { blankRow } from '../core/rows';
import { ulid } from '../core/ulid';
import { checkinFor, drafts, goBack, type Checkin, useDraft } from '../state';
import { Choice, NumberField, scale, TextField, YES_NO } from '../ui/fields';
import { ProblemCard } from '../ui/problem';
import { FormTop } from '../ui/shell';

/** One screen, all taps, nothing required (SPEC.md 4.3). */
export function CheckinScreen({ date }: { date: string }) {
  // One check-in per date: carry on with today's if there is one.
  const [id] = useState(() => {
    const row = checkinFor(date) ?? { ...blankRow('Checkins'), id: ulid(), date };
    return drafts.open('Checkins', row as AnyRow).id;
  });
  useEffect(() => () => drafts.close(id), [id]);
  const { draft, state, problem } = useDraft(id);
  if (!draft) return null;
  const row = draft.row as Checkin;
  const set = (change: Partial<Checkin>) => drafts.edit(id, change as AnyRow);
  const drinks = row.alcohol_drinks;

  return (
    <>
      <FormTop state={state} isNew={row.updated_at === null} />
      <main class="form">
        <h1>{date === today() ? 'Check-in' : `Check-in, ${showDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}`}</h1>
        {problem && <ProblemCard draft={draft} problem={problem} />}
        <Choice label="Sleep last night" options={scale(1, 5)} value={row.sleep_quality} clearable ends={['Terrible', 'Great']} onChange={(v) => set({ sleep_quality: v })} />
        <Choice label="Energy" options={scale(1, 5)} value={row.energy} clearable ends={['Drained', 'Full']} onChange={(v) => set({ energy: v })} />
        <Choice
          label="Soreness"
          options={scale(1, 5)}
          value={row.soreness}
          clearable
          ends={['Very sore', 'None']}
          onChange={(v) => set(v === 5 ? { soreness: v, soreness_area: null } : { soreness: v })}
        />
        {row.soreness !== null && row.soreness < 5 && (
          <div class="nested"><TextField label="Sore where" value={row.soreness_area} onChange={(v) => set({ soreness_area: v })} /></div>
        )}
        <Choice label="Life stress" options={scale(1, 5)} value={row.stress} clearable ends={['Very stressed', 'None']} onChange={(v) => set({ stress: v })} />
        <Choice label="Motivation to train" options={scale(1, 5)} value={row.motivation} clearable ends={['None', 'High']} onChange={(v) => set({ motivation: v })} />
        <Choice
          label="Drinks last night"
          options={[...scale(0, 4), { value: 5, label: '5+' }]}
          value={drinks === null ? null : Math.min(5, drinks)}
          clearable
          onChange={(v) => set({ alcohol_drinks: v })}
        />
        {drinks !== null && drinks >= 5 && (
          <div class="nested"><NumberField label="How many" value={drinks} min={5} max={50} onChange={(v) => v !== null && set({ alcohol_drinks: v })} /></div>
        )}
        <Choice label="Ill" options={YES_NO} value={row.illness} clearable onChange={(v) => set({ illness: v })} />
        <PainFields row={row} set={set} />
        <TextField label="Note" value={row.notes} placeholder="Optional" onChange={(v) => set({ notes: v })} />
      </main>
      <footer class="finish"><button type="button" class="primary" onClick={goBack}>Done</button></footer>
    </>
  );
}

type Pain = Pick<Checkin, 'pain' | 'pain_area' | 'pain_score'>;

/** Pain, where, and how bad. Sessions and check-ins ask it the same way. */
export function PainFields({ row, set }: { row: Pain; set: (change: Partial<Pain>) => void }) {
  return (
    <>
      <Choice
        label="Pain"
        options={YES_NO}
        value={row.pain}
        clearable
        onChange={(v) => set(v ? { pain: v } : { pain: v, pain_area: null, pain_score: null })}
      />
      {row.pain && (
        <div class="nested">
          <TextField label="Pain where" value={row.pain_area} onChange={(v) => set({ pain_area: v })} />
          <Choice label="How bad" options={scale(0, 10)} value={row.pain_score} clearable ends={['None', 'Worst imaginable']} onChange={(v) => set({ pain_score: v })} />
        </div>
      )}
    </>
  );
}
