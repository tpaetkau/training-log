import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import type { AnyRow } from '../../../shared/api';
import { addDays, mondayOf } from '../../../shared/dates';
import { showDate, today } from '../core/clock';
import { byPlanOrder, linked, targets, type PlanSession } from '../core/plan';
import { blankRow } from '../core/rows';
import { ulid } from '../core/ulid';
import { TYPE_LABEL } from '../labels';
import { checkinFor, drafts, go, noteFor, openLogged, plan, PLAN_WEEKS, sessions, useDraft, type Session, type WeekNote } from '../state';
import { Field } from '../ui/fields';
import { PlanProblems, StatusChip } from '../ui/plan-card';
import { ProblemCard } from '../ui/problem';
import { Shell } from '../ui/shell';

// Kept outside the component, so coming back from a session shows the same week. null is this week.
const shown = signal<string | null>(null);

export function Week() {
  const now = mondayOf(today());
  const week = shown.value ?? now;
  const sunday = addDays(week, 6);
  const planned = plan.value.filter((p) => p.date! >= week && p.date! <= sunday).sort(byPlanOrder);
  const logged = sessions.value.filter((s) => s.date! >= week && s.date! <= sunday).reverse();
  const move = (weeks: number) => {
    const next = addDays(week, weeks * 7);
    shown.value = next === now ? null : next;
  };
  const offset = Math.round((Date.parse(week) - Date.parse(now)) / (7 * 86400000));
  return (
    <Shell title="Week">
      <div class="month">
        <button type="button" aria-label="Earlier week" disabled={offset <= -PLAN_WEEKS.back} onClick={() => move(-1)}>‹</button>
        <h2>{offset === 0 ? 'This week' : offset === 1 ? 'Next week' : `Week of ${showDate(week, { month: 'long', day: 'numeric' })}`}</h2>
        <button type="button" aria-label="Later week" disabled={offset >= PLAN_WEEKS.ahead} onClick={() => move(1)}>›</button>
      </div>
      <PlanProblems />
      <div class="week">
        {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((day) => (
          <Day key={day} day={day} planned={planned.filter((p) => p.date === day)} logged={logged.filter((s) => s.date === day)} all={planned} />
        ))}
      </div>
      <NoteToCoach key={week} week={week} />
    </Shell>
  );
}

function Day({ day, planned, logged, all }: { day: string; planned: PlanSession[]; logged: Session[]; all: PlanSession[] }) {
  const isToday = day === today();
  // Sessions that belong to a plan row show under that row, unless they happened on another day.
  const extra = logged.filter((s) => !planned.some((p) => linked(p, s)));
  const checkin = checkinFor(day);
  return (
    <section class={`week-day ${isToday ? 'is-today' : ''}`} aria-label={showDate(day, { weekday: 'long' })}>
      <span class="day"><b>{showDate(day, { day: 'numeric' })}</b>{showDate(day, { weekday: 'short' })}</span>
      <div>
        {planned.map((p) => (
          <button type="button" class={`week-row ${p.status}`} key={p.id} onClick={() => go(`plan/${p.id}`)}>
            <span class="what">
              <strong>{p.option_label && p.status === 'planned' ? `${p.option_label}: ` : ''}{p.title}</strong>
              <span class="facts">{[TYPE_LABEL[p.session_type!], ...targets(p).slice(0, 2)].join(' · ')}</span>
              {p.status_note && <span class="facts">{p.status_note}</span>}
            </span>
            <StatusChip plan={p} />
          </button>
        ))}
        {extra.map((s) => (
          <button type="button" class="week-row" key={s.id} onClick={() => openLogged(s)}>
            <span class="what">
              <strong>{s.title ?? TYPE_LABEL[s.session_type!]}</strong>
              <span class="facts">{[TYPE_LABEL[s.session_type!], s.duration_min === null ? null : `${s.duration_min} min`].filter(Boolean).join(' · ')}</span>
            </span>
            <span class="chip">{all.some((p) => linked(p, s)) ? 'Moved here' : 'Unplanned'}</span>
          </button>
        ))}
        {!planned.length && !extra.length && <p class="empty">{day > today() ? 'Nothing planned' : 'Nothing logged'}</p>}
        {day <= today() && (
          <div class="adds">
            <button type="button" class="quiet small" onClick={() => go(`new/${day}`)}>Add activity</button>
            <button type="button" class="quiet small" onClick={() => go(`checkin/${day}`)}>{checkin ? 'Check-in done' : 'Add check-in'}</button>
          </div>
        )}
      </div>
    </section>
  );
}

function NoteToCoach({ week }: { week: string }) {
  const [id] = useState(() => {
    const row = noteFor(week) ?? { ...blankRow('WeekNotes'), id: ulid(), week_start: week };
    return drafts.open('WeekNotes', row as AnyRow).id;
  });
  useEffect(() => () => drafts.close(id), [id]);
  const { draft, state, problem } = useDraft(id);
  if (!draft) return null;
  const row = draft.row as WeekNote;
  return (
    <section>
      {problem && <ProblemCard draft={draft} problem={problem} />}
      <Field label="Note to coach" hint="Travel, work stress, anything else about this week">
        {(f) => <textarea id={f} rows={3} value={row.note ?? ''} onInput={(e) => drafts.edit(id, { note: e.currentTarget.value || null })} />}
      </Field>
      <span class={`state ${state}`} role="status">{state === 'saving' ? 'Saving…' : state === 'unsaved' ? 'Not saved yet' : state === 'saved' && row.updated_at ? 'Saved' : ''}</span>
    </section>
  );
}
