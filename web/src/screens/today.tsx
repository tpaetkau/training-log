import { addDays } from '../../../shared/dates';
import { showDate, today } from '../core/clock';
import { checkinFor, go, loaded, refreshing, sessions, useDraft, waiting } from '../state';
import { SessionList } from '../ui/session-list';
import { Shell } from '../ui/shell';

export function Today() {
  const day = today();
  const all = sessions.value;
  const todays = all.filter((s) => s.date === day);
  const lastWeek = all.filter((s) => s.date! < day && s.date! >= addDays(day, -7));
  const count = waiting.value.length;
  return (
    <Shell title={showDate(day, { weekday: 'long', month: 'long', day: 'numeric' })}>
      {count > 0 && (
        <div class="notice warn" role="status">
          <p>{count === 1 ? '1 entry is' : `${count} entries are`} saved on this phone but not in the Sheet yet.</p>
        </div>
      )}
      <button type="button" class="primary" onClick={() => go('new')}>Log a session</button>
      <CheckinCard day={day} />
      <section>
        <h2>Today</h2>
        {todays.length ? <SessionList rows={todays} /> : <p class="empty">{loaded.value || !refreshing.value ? 'Nothing logged yet.' : 'Loading…'}</p>}
      </section>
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
    <button type="button" class="quiet done" onClick={open}>
      Check-in done{state === 'problem' ? ', not in the Sheet yet' : ''}. Edit
    </button>
  );
}
