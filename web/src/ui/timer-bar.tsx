import { showClock } from '../core/timer';
import { addRest, now, running, stopHold, stopTimer } from '../timers';

/** The running timer, large enough to read from the floor. Sits in the top bar, so it stays while he scrolls. */
export function TimerBar({ session }: { session: string }) {
  const r = running.value;
  if (!r || r.session !== session) return null;
  const v = r.countdown.view(now.value);
  const kind = v.phase?.kind ?? 'over';
  const word = !v.phase ? 'Go' : kind === 'ready' ? 'Get ready' : kind === 'work' ? (v.fresh ? 'Go' : 'Hold') : 'Rest';
  const side = v.phase?.label ? `, ${v.phase.label} side` : '';
  return (
    <div class={`timer ${kind} ${v.stage}`}>
      <div class="timer-face" role="timer" aria-label={r.title}>
        <span class="timer-word">{word}{side}</span>{' '}
        <b class="timer-digits">{!v.phase ? `+${showClock(v.over)}` : v.stage === 'count' ? v.left : showClock(v.left)}</b>
        {v.stage === 'warn' && <span class="timer-warn">10 seconds</span>}
      </div>
      <div class="timer-buttons">
        {r.kind === 'hold' ? (
          <button type="button" onClick={stopHold}>{kind === 'work' ? 'Stop' : 'Cancel'}</button>
        ) : (
          <>
            <button type="button" onClick={() => addRest(30)}>+30 s</button>
            <button type="button" onClick={stopTimer}>{v.phase ? 'Skip' : 'Close'}</button>
          </>
        )}
      </div>
    </div>
  );
}
