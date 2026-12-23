/** Everything the screens show: the connection, rows from the Sheet, drafts, and the current route. */
import { batch, computed, signal } from '@preact/signals';
import type { SavedUnit, SaveTab } from '../../shared/api';
import { headersOf, SETTINGS, type Row, type SettingKey } from '../../shared/schema';
import { today } from './core/clock';
import { makeCall, NoAnswer, Refused, type Call } from './core/api';
import { forgetConnection, loadConnection, sheetStorage, storeConnection, type Connection } from './core/connection';
import { Drafts, type Draft } from './core/drafts';
import { mergeRows, newestFirst, upsertRow } from './core/rows';
import type { KeyValue } from './core/storage';
import { ulid } from './core/ulid';

export type Session = Row<'Sessions'>;
type Library = { [N in 'Exercises' | 'Locations' | 'Templates' | 'TemplateItems']: Array<Row<N>> };

const NO_LIBRARY: Library = { Exercises: [], Locations: [], Templates: [], TemplateItems: [] };
/** Coming back to the app after this long fetches fresh data. */
const STALE_MS = 60000;

export const connection = signal<Connection | null>(null);
export const settings = signal<Array<Row<'Settings'>>>([]);
export const library = signal<Library>(NO_LIBRARY);
export const refreshing = signal(false);
export const refreshError = signal<string | null>(null);
/** False until this phone has seen the Sheet's data once. */
export const loaded = signal(false);
export const updateReady = signal(false);

const fetched = signal<Session[]>([]);
const draftsChanged = signal(0);
const hidden = signal<ReadonlySet<string>>(new Set());

let store: KeyValue;
let call: Call;
let lastRefresh = 0;
/** Goes up on every connect, so answers meant for an earlier connection are ignored. */
let era = 0;
export let drafts: Drafts;

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------

export function start(): void {
  const saved = loadConnection();
  if (saved) connect(saved);
  addEventListener('online', wake);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') wake();
    // iOS may freeze the app any moment now, so don't wait for the pause.
    else if (connection.value) drafts.flushAll();
  });
}

function wake(): void {
  if (!connection.value) return;
  drafts.flushAll();
  if (Date.now() - lastRefresh > STALE_MS) void refresh();
}

/** Check the URL and token, then use them. Throws with a message to show. */
export async function tryConnect(url: string, token: string): Promise<void> {
  const { sheet } = await makeCall({ url, token })('ping', {});
  const next = { url, token, sheet };
  if (!storeConnection(next)) throw new Error("This phone won't let the app store anything. Turn off private browsing and try again.");
  connect(next);
}

function connect(c: Connection): void {
  era++;
  store = sheetStorage(c);
  call = makeCall(c);
  drafts = new Drafts({
    storage: store,
    save: (payload) => call('save', payload),
    restore: (tab, id, updated_at) => call('setDeleted', { tab, id, updated_at, deleted: false }),
    onSaved: rowSaved,
    onChange: () => void draftsChanged.value++,
  });
  batch(() => {
    settings.value = store.get('settings') ?? [];
    library.value = { ...NO_LIBRARY, ...store.get<Library>('library') };
    fetched.value = store.get('sessions') ?? [];
    loaded.value = store.get('sessions') !== null;
    hidden.value = new Set();
    connection.value = c;
    draftsChanged.value++;
  });
  drafts.flushAll();
  void refresh();
}

/** Forget the URL and token. Unsaved drafts stay on the phone for when the same Sheet is connected again. */
export function disconnect(): void {
  forgetConnection();
  connection.value = null;
}

export async function refresh(): Promise<void> {
  if (refreshing.value) return;
  const mine = era;
  refreshing.value = true;
  try {
    const [boot, log] = await Promise.all([call('bootstrap', {}), call('read', { tabs: ['Sessions'] })]);
    if (mine !== era) return;
    batch(() => {
      settings.value = boot.settings;
      library.value = boot.tabs;
      fetched.value = mergeRows(fetched.value, log.tabs.Sessions ?? [], log.now);
      loaded.value = true;
      refreshError.value = null;
    });
    lastRefresh = Date.now();
    store.set('settings', settings.value);
    store.set('library', library.value);
    store.set('sessions', fetched.value);
  } catch (e) {
    if (mine === era) refreshError.value = messageOf(e);
  } finally {
    refreshing.value = false;
    // A new connection started while this ran, and its own refresh was skipped.
    if (mine !== era && connection.value) void refresh();
  }
}

function messageOf(e: unknown): string {
  if (e instanceof Refused && e.body.code === 'unauthorized') return 'The Sheet refused the token. Paste the current one in Settings.';
  return e instanceof Error ? e.message : String(e);
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

function keepSessions(rows: Session[]): void {
  fetched.value = rows;
  store.set('sessions', rows);
}

function rowSaved(tab: SaveTab, unit: SavedUnit): void {
  if (tab === 'Sessions') keepSessions(upsertRow(fetched.value, unit.row as Session));
}

/** Rows from the Sheet with this phone's drafts on top, newest first. */
export const sessions = computed<Session[]>(() => {
  draftsChanged.value;
  let rows = fetched.value;
  if (!connection.value) return [];
  for (const d of drafts.all()) if (d.tab === 'Sessions' && d.rev > 0) rows = upsertRow(rows, d.row as Session);
  return rows.filter((r) => !hidden.value.has(r.id!)).sort(newestFirst);
});

/** The draft for a row, kept current on screen. */
export function useDraft(id: string) {
  draftsChanged.value;
  const draft = drafts.get(id);
  return { draft, state: drafts.state(id), problem: drafts.problem(id), storageFull: drafts.storageFull };
}

export const unsavedSessions = computed(() => {
  draftsChanged.value;
  return connection.value ? drafts.unsaved().filter((d) => d.closed) : [];
});

function hide(id: string, on: boolean): void {
  const next = new Set(hidden.value);
  if (on) next.add(id);
  else next.delete(id);
  hidden.value = next;
}

/** Start a draft with every column present, so screens can treat it like a row from the Sheet. */
export function newSession(session_type: Session['session_type']): string {
  const blank = Object.fromEntries(headersOf('Sessions').map((c) => [c, null])) as unknown as Session;
  const id = ulid();
  drafts.open('Sessions', { ...blank, id, date: today(), session_type, source: 'app' });
  return id;
}

/** Put a draft back with its unsaved edits, and save it in the background. */
function reviveDraft(d: Draft, updated_at: string | null): void {
  drafts.open(d.tab, { ...d.row, updated_at }, d.children);
  drafts.edit(d.id, {});
  drafts.close(d.id);
}

/** Delete at once on screen, then in the Sheet. Undo works at any point. */
export function deleteSession(id: string): void {
  const take = (): Draft | undefined => {
    const d = drafts.get(id);
    if (d) drafts.discard(id);
    return d;
  };
  const first = drafts.get(id);
  // A save may be on its way, or may have arrived without an answer. That has to settle first.
  // Otherwise take the draft away now, so leaving the form can't save it again.
  const inDoubt = !!first && (first.unconfirmed.length > 0 || drafts.state(id) === 'saving');
  let draft = inDoubt ? undefined : take();
  const dirty = () => !!draft && draft.rev !== draft.savedRev;
  hide(id, true);

  /** The deleted row, or null if the Sheet never had it. */
  const work = (async (): Promise<SavedUnit | null> => {
    if (inDoubt) {
      await drafts.flush(id);
      if (drafts.get(id)?.unconfirmed.length) throw new NoAnswer("Can't reach the training log.");
      draft = take();
    }
    const base = (draft?.row ?? fetched.value.find((r) => r.id === id))?.updated_at as string | null | undefined;
    let unit: SavedUnit | null = null;
    if (base) {
      try {
        unit = await call('setDeleted', { tab: 'Sessions', id, updated_at: base, deleted: true });
      } catch (e) {
        if (dirty()) reviveDraft(draft!, base);
        throw e;
      }
    }
    keepSessions(fetched.value.filter((r) => r.id !== id));
    return unit;
  })();

  work.catch((e) => {
    hide(id, false);
    say(`Not deleted. ${messageOf(e)}`);
  });
  say('Session deleted.', {
    label: 'Undo',
    run: async () => {
      const unit = await work.catch(() => undefined);
      if (unit === undefined) return; // the delete failed, and the row is already back
      try {
        const back = unit && (await call('setDeleted', { tab: 'Sessions', id, updated_at: unit.row.updated_at as string, deleted: false }));
        if (back) rowSaved('Sessions', back);
        if (draft && (dirty() || !back)) reviveDraft(draft, (back?.row.updated_at as string | undefined) ?? null);
        hide(id, false);
      } catch (e) {
        say(`Not restored. ${messageOf(e)}`);
      }
    },
  });
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function setting(key: SettingKey): string {
  return settings.value.find((s) => s.key === key)?.value ?? SETTINGS.find((s) => s.key === key)!.default;
}

let settingsQueue: Promise<void> = Promise.resolve();

/** Shows the new value at once. If the save fails, puts the old one back and says so. */
export function saveSetting(key: SettingKey, value: string): void {
  if (setting(key) === value) return;
  const put = (row: Row<'Settings'>) => {
    settings.value = [...settings.value.filter((s) => s.key !== key), row];
    store.set('settings', settings.value);
  };
  const before = settings.value.find((s) => s.key === key);
  put({ key, value, created_at: before?.created_at ?? null, updated_at: before?.updated_at ?? null });
  // One at a time, so each save knows the updated_at of the one before.
  settingsQueue = settingsQueue.then(async () => {
    const updated_at = settings.value.find((s) => s.key === key)?.updated_at ?? null;
    try {
      const { settings: saved } = await call('saveSettings', { settings: [{ key, value, updated_at }] });
      const later = setting(key);
      put({ ...saved[0]!, value: later });
    } catch (e) {
      const current = e instanceof Refused ? (e.body.current?.row as Row<'Settings'> | undefined) : undefined;
      const now = settings.value.find((s) => s.key === key)!;
      put(current ?? { ...now, value: before?.value ?? null });
      say(`Setting not saved. ${messageOf(e)}`);
    }
  });
}

// ---------------------------------------------------------------------------
// Messages and routes
// ---------------------------------------------------------------------------

export interface Toast {
  text: string;
  action?: { label: string; run: () => void };
}
export const toast = signal<Toast | null>(null);
let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function say(text: string, action?: Toast['action']): void {
  clearTimeout(toastTimer);
  toast.value = { text, ...(action ? { action } : {}) };
  toastTimer = setTimeout(() => (toast.value = null), action ? 8000 : 5000);
}

const readRoute = () => location.hash.replace(/^#\/?/, '') || 'today';
export const route = signal(readRoute());
/** Where Back goes from a session. */
let lastTab = 'today';

export function go(path: string, replace = false): void {
  if (replace) location.replace(`#/${path}`);
  else location.hash = `/${path}`;
}

export function goBack(): void {
  go(lastTab, true);
}

addEventListener('hashchange', () => {
  route.value = readRoute();
  if (['today', 'history', 'settings'].includes(route.value)) lastTab = route.value;
  scrollTo(0, 0);
});
