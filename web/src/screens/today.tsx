import { addDays } from '../../../shared/dates';
import { showDate, today } from '../core/clock';
import { blocks, byPlanOrder, chosen, linked } from '../core/plan';
import { checkinFor, go, loaded, plan, refreshing, sessions, useDraft, waiting } from '../state';
import { PlanDay, PlanProblems } from '../ui/plan-card';
import { SessionList } from '../ui/session-list';
import { Shell } from '../ui/shell';

export function Today() {
  const day = today();
  const all = sessions.value;
  const todays = all.filter((s) => s.date === day);
  const lastWeek = all.filter((s) => s.date! < day && s.date! >= addDays(day, -7));
  const count = waiting.value.length;
  const planned = plan.value.filter((p) => p.date === day);
  const next = [1, 2].map((n) => addDays(day, n)).map((date) => ({ date, rows: plan.value.filter((p) => p.date === date).sort(byPlanOrder) }));
  // Sessions logged against today's plan already show on their card.
  const extra = todays.filter((s) => !planned.some((p) => linked(p, s)));
  return (
    <Shell title={showDate(day, { weekday: 'long', month: 'long', day: 'numeric' })}>
      {count > 0 && (
        <div class="notice warn" role="status">
          <p>{count === 1 ? '1 entry is' : `${count} entries are`} saved on this phone but not in the Sheet yet.</p>
        </div>
      )}
      <PlanProblems />
      <CheckinCard day={day} />
      {planned.length > 0 ? <PlanDay rows={planned} /> : loaded.value && <p class="empty">No plan for today.</p>}
      <button type="button" class={planned.length ? 'big' : 'primary'} onClick={() => go('new')}>{planned.length ? 'Log something else' : 'Log a session'}</button>
      {(extra.length > 0 || !planned.length) && (
        <section>
          <h2>{planned.length ? 'Also today' : 'Today'}</h2>
          {extra.length ? <SessionList rows={extra} /> : <p class="empty">{loaded.value || !refreshing.value ? 'Nothing logged yet.' : 'Loading…'}</p>}
        </section>
      )}
      {next.some((n) => n.rows.length > 0) && (
        <section>
          <h2>Coming up</h2>
          {next.filter((n) => n.rows.length).map(({ date, rows }) => (
            <details class="coming" key={date}>
              <summary>
                <span>
                  <b>{showDate(date, { weekday: 'long' })}</b>{' '}
                  {blocks(rows).map((o) => chosen(o)?.title ?? o.map((x) => x.title).join(' or ')).join(', ')}
                </span>
              </summary>
              <div class="stack"><PlanDay rows={rows} /></div>
            </details>
          ))}
        </section>
      )}
      {lastWeek.length > 0 && (
        <section>
          <h2>Last 7 days</h2>
          <SessionList rows={lastWeek} />
        </section>
      )}
    </Shell>
  );
}

function CheckinCard({ day }: { day: string }) {
  const row = checkinFor(day);
  const { state } = useDraft(row?.id ?? '');
  const open = () => go(`checkin/${day}`);
  if (!row) return <button type="button" class="big" onClick={open}>Daily check-in</button>;
  return (
    <button type="button" class="quiet small" onClick={open}>
      Check-in done{state === 'problem' ? ', not in the Sheet yet' : ''}. Edit
    </button>
  );
}
