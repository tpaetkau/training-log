import { useState } from 'preact/hooks';
import { SESSION_TYPES } from '../../../shared/schema';
import { isDate } from '../../../shared/validate';
import { showDate, today } from '../core/clock';
import { TYPE_LABEL } from '../labels';
import { exercises, go, goBack, linesOf, newSession, startWorkout, workouts } from '../state';
import { Field } from '../ui/fields';

/** Pick a day, then a saved workout or a type. The session itself starts on the next screen. */
export function NewSession({ date }: { date?: string | undefined }) {
  const [day, setDay] = useState(date && isDate(date) ? date : today());
  const saved = workouts.value.filter((w) => !w.archived).sort((a, b) => a.name!.localeCompare(b.name!));
  return (
    <>
      <header class="top">
        <button type="button" class="quiet" onClick={goBack}>Cancel</button>
        <h1>What did you do?</h1>
      </header>
      <main>
        <Field label="Day" {...(day === today() ? {} : { hint: showDate(day, { weekday: 'long', month: 'long', day: 'numeric' }) })}>
          {(f) => <input id={f} type="date" required max={today()} value={day} onInput={(e) => isDate(e.currentTarget.value) && setDay(e.currentTarget.value)} />}
        </Field>
        {saved.length > 0 && (
          <section>
            <h2>Saved workouts</h2>
            <ul class="picks">
              {saved.map((w) => (
                <li key={w.id}>
                  <button type="button" class="pick" onClick={() => startWorkout(w, day)}>
                    <strong>{w.name}</strong>
                    <span class="facts">{linesOf(w.id!).map((l) => exercises.value.find((e) => e.id === l.exercise_id)?.name).filter(Boolean).join(', ') || TYPE_LABEL[w.session_type!]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section>
          {saved.length > 0 && <h2>Start empty</h2>}
          <div class="types">
            {SESSION_TYPES.map((type) => (
              <button type="button" onClick={() => go(`session/${newSession(type, undefined, day)}`, true)}>{TYPE_LABEL[type]}</button>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
