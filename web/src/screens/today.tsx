import { addDays } from '../../../shared/dates';
import { showDate, today } from '../core/clock';
import { go, loaded, refreshing, sessions, unsavedSessions } from '../state';
import { SessionList } from '../ui/session-list';
import { Shell } from '../ui/shell';

export function Today() {
  const day = today();
  const all = sessions.value;
  const todays = all.filter((s) => s.date === day);
  const lastWeek = all.filter((s) => s.date! < day && s.date! >= addDays(day, -7));
  const waiting = unsavedSessions.value.length;
  return (
    <Shell title={showDate(day, { weekday: 'long', month: 'long', day: 'numeric' })}>
      {waiting > 0 && (
        <div class="notice warn" role="status">
          <p>{waiting === 1 ? '1 session is' : `${waiting} sessions are`} saved on this phone but not in the Sheet yet.</p>
        </div>
      )}
      <button type="button" class="primary" onClick={() => go('new')}>Log a session</button>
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
