/** The daily habits as Today shows them: a circle to fill, and one tap to begin. */
import { today } from '../core/clock';
import { HABITS, habitView, nextInCourse, type Habit } from '../core/mind';
import { go, mindRows, setting } from '../state';

export const activeHabits = (): Habit[] => HABITS.filter((h) => setting(h.key) === 'on');

/** Where a habit leads: straight to its recording, or for meditation to the next course session. */
export function openHabit(h: Habit): void {
  if (h.key === 'habit_meditation') {
    const next = nextInCourse(mindRows.value);
    return go(next ? `mind/${next.id}` : 'mind');
  }
  go(`mind/${h.key === 'habit_morning_scan' ? 'scan-morning' : 'scan-evening'}`);
}

export const streakWords = (days: number) => (days < 2 ? null : `${days} days in a row`);

export function HabitCard() {
  const rows = mindRows.value;
  const habits = activeHabits();
  const day = today();
  if (!habits.length) return <button type="button" class="big" onClick={() => go('mind')}>Body scan and meditation</button>;
  return (
    <section class="card habits" aria-label="Body and mind">
      {habits.map((h) => {
        const v = habitView(rows, h, day);
        const next = h.key === 'habit_meditation' && !v.today ? nextInCourse(rows) : null;
        return (
          <button type="button" class="habit" key={h.key} aria-label={`${h.label}, ${v.today ? 'done today' : 'not done yet today'}`} onClick={() => openHabit(h)}>
            <span class={`circle ${v.today ? 'done' : ''}`} aria-hidden="true">{v.today ? '✓' : ''}</span>
            <span>
              <strong>{h.label}</strong>
              <span class="facts">{[v.today ? 'Done' : next ? `Next: ${next.title}` : null, streakWords(v.streak)].filter(Boolean).join(' · ') || 'Not yet today'}</span>
            </span>
          </button>
        );
      })}
      <button type="button" class="quiet" onClick={() => go('mind')}>All sessions and progress</button>
    </section>
  );
}
