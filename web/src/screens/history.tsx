import { signal } from '@preact/signals';
import { addDays, mondayOf } from '../../../shared/dates';
import { SESSION_TYPES } from '../../../shared/schema';
import { showDate, today } from '../core/clock';
import { TYPE_LABEL, type SessionType } from '../labels';
import { go, loaded, refreshing, sessions, type Session } from '../state';
import { Choice, Field } from '../ui/fields';
import { SessionList } from '../ui/session-list';
import { Shell } from '../ui/shell';
import { Progress } from './progress';

// Kept outside the component, so coming back from a session shows the same view.
const view = signal<'list' | 'calendar' | 'progress'>('list');
const type = signal<SessionType | ''>('');
const month = signal(today().slice(0, 7));
const picked = signal<string | null>(null);
const shown = signal(100);

export function History() {
  const all = sessions.value;
  const used = SESSION_TYPES.filter((t) => t === type.value || all.some((s) => s.session_type === t));
  const rows = type.value ? all.filter((s) => s.session_type === type.value) : all;
  return (
    <Shell title="History">
      <Choice hideLabel label="View" options={[{ value: 'list', label: 'List' }, { value: 'calendar', label: 'Calendar' }, { value: 'progress', label: 'Progress' }]} value={view.value} onChange={(v) => v && (view.value = v)} />
      {view.value !== 'progress' && used.length > 1 && (
        <Field hideLabel label="Show">
          {(id) => (
            <select id={id} value={type.value} onChange={(e) => (type.value = e.currentTarget.value as SessionType | '')}>
              <option value="">All types</option>
              {used.map((t) => <option value={t}>{TYPE_LABEL[t]}</option>)}
            </select>
          )}
        </Field>
      )}
      {view.value === 'progress' ? (
        <Progress />
      ) : !all.length ? (
        <p class="empty">{loaded.value || !refreshing.value ? 'No sessions yet. Log one from Today.' : 'Loading…'}</p>
      ) : view.value === 'list' ? (
        <Months rows={rows} />
      ) : (
        <Calendar rows={rows} />
      )}
    </Shell>
  );
}

function Months({ rows }: { rows: Session[] }) {
  const months = new Map<string, Session[]>();
  for (const r of rows.slice(0, shown.value)) {
    const key = r.date!.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), r]);
  }
  return (
    <>
      {[...months].map(([key, list]) => (
        <section key={key}>
          <h2>{showDate(`${key}-01`, { month: 'long', year: 'numeric' })}</h2>
          <SessionList rows={list} />
        </section>
      ))}
      {rows.length > shown.value && <button type="button" onClick={() => (shown.value += 100)}>Show older</button>}
    </>
  );
}

function Calendar({ rows }: { rows: Session[] }) {
  const first = `${month.value}-01`;
  const start = mondayOf(first);
  const weeks = Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d))).filter((w) =>
    w.some((d) => d.startsWith(month.value)),
  );
  const move = (days: number) => {
    month.value = addDays(first, days).slice(0, 7);
    picked.value = null;
  };
  const onDay = picked.value ? rows.filter((r) => r.date === picked.value) : rows.filter((r) => r.date!.startsWith(month.value));
  return (
    <>
      <div class="month">
        <button type="button" aria-label="Earlier month" onClick={() => move(-1)}>‹</button>
        <h2>{showDate(first, { month: 'long', year: 'numeric' })}</h2>
        <button type="button" aria-label="Later month" onClick={() => move(31)}>›</button>
      </div>
      <div class="calendar">
        {weeks[0]!.map((d) => <span class="dow">{showDate(d, { weekday: 'short' })}</span>)}
        {weeks.flat().map((d) => {
          const n = rows.filter((r) => r.date === d).length;
          if (!d.startsWith(month.value)) return <span />;
          return (
            <button
              type="button"
              class={d === today() ? 'is-today' : ''}
              aria-pressed={d === picked.value}
              aria-label={`${showDate(d, { month: 'long', day: 'numeric' })}, ${n === 1 ? '1 session' : `${n} sessions`}`}
              onClick={() => (picked.value = d === picked.value ? null : d)}
            >
              {Number(d.slice(8))}
              <span class="dots" aria-hidden="true">{'•'.repeat(Math.min(n, 3))}</span>
            </button>
          );
        })}
      </div>
      {picked.value && picked.value <= today() && (
        <button type="button" onClick={() => go(`new/${picked.value}`)}>Add activity on {showDate(picked.value, { month: 'long', day: 'numeric' })}</button>
      )}
      {onDay.length ? <SessionList rows={onDay} /> : <p class="empty">{picked.value ? 'Nothing logged that day.' : 'Nothing logged this month.'}</p>}
    </>
  );
}
