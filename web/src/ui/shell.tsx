import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { SaveState } from '../core/drafts';
import { connection, go, goBack, refresh, refreshError, refreshing, restFrom, route, setting, toast, updateReady } from '../state';

const TABS = [
  { path: 'today', label: 'Today', icon: 'M4 7h16v13H4zM4 11h16M8 4v4M16 4v4' },
  { path: 'week', label: 'Week', icon: 'M4 6h16v12H4zM9.3 6v12M14.6 6v12' },
  { path: 'history', label: 'History', icon: 'M4 6h16M4 12h16M4 18h10' },
  { path: 'library', label: 'Library', icon: 'M5 4v16M10 4v16M15 4l4 16' },
  { path: 'settings', label: 'Settings', icon: 'M4 8h9M19 8h1M4 16h1M11 16h9M16 5v6M8 13v6' },
];

/** A main screen: title, body, and the tab bar in reach of a thumb. */
export function Shell(props: { title: string; children: ComponentChildren }) {
  return (
    <>
      <header class="top">
        <h1>{props.title}</h1>
        <SheetBadge />
        <button type="button" class="quiet" disabled={refreshing.value} onClick={() => void refresh()}>
          {refreshing.value ? 'Updating…' : 'Refresh'}
        </button>
      </header>
      <main>
        {updateReady.value && (
          <div class="notice">
            <p>A new version of the app is ready.</p>
            <button type="button" onClick={() => location.reload()}>Reload</button>
          </div>
        )}
        {refreshError.value && !refreshing.value && (
          <div class="notice warn" role="status">
            <p>{refreshError.value} This is what the phone had last.</p>
            <button type="button" onClick={() => void refresh()}>Try again</button>
          </div>
        )}
        {props.children}
      </main>
      <nav class="tabs" aria-label="Main">
        {TABS.map((t) => (
          <button type="button" aria-current={route.value === t.path ? 'page' : undefined} onClick={() => go(t.path)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.icon} /></svg>
            {t.label}
          </button>
        ))}
      </nav>
    </>
  );
}

/** Impossible to miss when the app points at the TEST Sheet. */
export function SheetBadge() {
  return connection.value?.sheet.endsWith('-TEST') ? <span class="badge">TEST</span> : null;
}

export function ToastBar() {
  const t = toast.value;
  return (
    <div class="toast-area" role="status">
      {t && (
        <div class="toast">
          <span>{t.text}</span>
          {t.action && (
            <button
              type="button"
              onClick={() => {
                toast.value = null;
                t.action!.run();
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** The top of a form: the way back, and whether the Sheet has it yet. */
export function FormTop(props: { state: SaveState; isNew: boolean; session?: string }) {
  const { state } = props;
  return (
    <header class="top">
      <button type="button" class="quiet" onClick={goBack}>Back</button>
      <SheetBadge />
      {props.session && <RestClock session={props.session} />}
      <span class={`state ${state}`} role="status">
        {state === 'saving' ? 'Saving…' : state === 'unsaved' ? 'Not saved yet' : state === 'problem' ? 'Not saved' : props.isNew ? '' : 'Saved'}
      </span>
    </header>
  );
}

/** Counts down the default rest after each set, then counts up. Goes away after ten minutes. */
function RestClock({ session }: { session: string }) {
  const [now, setNow] = useState(Date.now());
  const mine = restFrom.value?.session === session ? restFrom.value : null;
  const from = mine?.at ?? null;
  useEffect(() => {
    if (from === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [from]);
  if (from === null) return null;
  const left = (mine!.rest ?? Number(setting('default_rest_s'))) - Math.max(0, Math.floor((now - from) / 1000));
  if (left < -600) return null;
  const clock = `${Math.floor(Math.abs(left) / 60)}:${String(Math.abs(left) % 60).padStart(2, '0')}`;
  return <span class={`rest ${left <= 0 ? 'over' : ''}`} role="timer">{left > 0 ? `Rest ${clock}` : `Go, +${clock}`}</span>;
}
