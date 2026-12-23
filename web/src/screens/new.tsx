import { SESSION_TYPES } from '../../../shared/schema';
import { TYPE_LABEL } from '../labels';
import { go, goBack, newSession } from '../state';

/** Pick a type. The session itself starts on the next screen. */
export function NewSession() {
  return (
    <>
      <header class="top">
        <button type="button" class="quiet" onClick={goBack}>Cancel</button>
        <h1>What did you do?</h1>
      </header>
      <main>
        <div class="types">
          {SESSION_TYPES.map((type) => (
            <button type="button" onClick={() => go(`session/${newSession(type)}`, true)}>
              {TYPE_LABEL[type]}
            </button>
          ))}
        </div>
      </main>
    </>
  );
}
