/** Everything the screens show: the connection, rows from the Sheet, drafts, and the current route. */
import { batch, computed, signal } from '@preact/signals';
import { CHILD_TABS, type AnyRow, type Children, type SavedUnit, type SaveTab } from '../../shared/api';
import { addDays } from '../../shared/dates';
import { SETTINGS, type Row, type SettingKey } from '../../shared/schema';
import type { LoadUnit } from '../../shared/units';
import { today } from './core/clock';
import { makeCall, NoAnswer, Refused, type Call } from './core/api';
import { forgetConnection, loadConnection, sheetStorage, storeConnection, type Connection } from './core/connection';
import { Drafts, type Draft } from './core/drafts';
import { firstLegs, isEndurance, sumOf, syncLegs, type Leg } from './core/legs';
import { blankRow, fillRow, mergeRows, newestFirst, savedAround, slimRow, upsertRow } from './core/rows';
import type { KeyValue } from './core/storage';
import { ulid } from './core/ulid';
import type { SessionType } from './labels';

export type Session = Row<'Sessions'>;
export type Checkin = Row<'Checkins'>;
export type SessionChildTab = (typeof CHILD_TABS.Sessions)[number];
type Library = { [N in 'Exercises' | 'Locations' | 'Templates' | 'TemplateItems']: Array<Row<N>> };

const NO_LIBRARY: Library = { Exercises: [], Locations: [], Templates: [], TemplateItems: [] };
/** Sets, climbs, hangs and legs of one session, as of the session's updated_at. */
interface Detail {
  at: string;
  children: Children;
}
/** How far back details are kept on the phone. Older sessions load theirs when opened. */
const DETAIL_DAYS = 365;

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
const fetchedCheckins = signal<Checkin[]>([]);
const details = signal<Record<string, Detail>>({});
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
    fetchedCheckins.value = store.get('checkins') ?? [];
    details.value = readDetails();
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
    const day = today();
    const [boot, log, deep] = await Promise.all([
      call('bootstrap', {}),
      call('read', { tabs: ['Sessions', 'Checkins'] }),
      call('read', { tabs: ['Sessions', ...CHILD_TABS.Sessions], from: addDays(day, -DETAIL_DAYS), to: addDays(day, 7) }),
    ]);
    if (mine !== era) return;
    batch(() => {
      settings.value = boot.settings;
      library.value = boot.tabs;
      fetched.value = mergeRows(fetched.value, log.tabs.Sessions ?? [], log.now);
      fetchedCheckins.value = mergeRows(fetchedCheckins.value, log.tabs.Checkins ?? [], log.now);
      const newer = Object.entries(details.value).filter(([id, d]) => savedAround(d.at, deep.now) && d.at === fetched.value.find((r) => r.id === id)?.updated_at);
      details.value = { ...detailsFrom(deep.tabs), ...Object.fromEntries(newer) };
      loaded.value = true;
      refreshError.value = null;
    });
    lastRefresh = Date.now();
    store.set('settings', settings.value);
    store.set('library', library.value);
    store.set('sessions', fetched.value);
    store.set('checkins', fetchedCheckins.value);
    writeDetails();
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

function detailsFrom(tabs: Partial<Record<string, AnyRow[]>>): Record<string, Detail> {
  const out: Record<string, Detail> = {};
  for (const s of tabs.Sessions ?? []) out[s.id as string] = { at: s.updated_at as string, children: {} };
  for (const tab of CHILD_TABS.Sessions) {
    for (const row of tabs[tab] ?? []) {
      const children = out[row.session_id as string]?.children;
      if (children) (children[tab] ??= []).push(row);
    }
  }
  return out;
}

const eachRow = (d: Record<string, Detail>, change: (tab: SessionChildTab, row: AnyRow) => AnyRow): Record<string, Detail> =>
  Object.fromEntries(
    Object.entries(d).map(([id, { at, children }]) => [
      id,
      { at, children: Object.fromEntries(Object.entries(children).map(([tab, rows]) => [tab, rows.map((r) => change(tab as SessionChildTab, r))])) },
    ]),
  );

function readDetails(): Record<string, Detail> {
  return eachRow(store.get<Record<string, Detail>>('details') ?? {}, (tab, row) => fillRow(tab, row));
}

let detailTimer: ReturnType<typeof setTimeout> | undefined;
/** A year of sets is a lot to write, so wait for a quiet moment. */
function writeDetails(): void {
  const target = store;
  clearTimeout(detailTimer);
  detailTimer = setTimeout(() => target.set('details', eachRow(details.value, (_tab, row) => slimRow(row))), 1500);
}

function rowSaved(tab: SaveTab, unit: SavedUnit): void {
  const { row } = unit;
  if (tab === 'Checkins') {
    fetchedCheckins.value = upsertRow(fetchedCheckins.value, row as Checkin);
    store.set('checkins', fetchedCheckins.value);
  } else if (tab === 'Exercises' || tab === 'Locations') {
    library.value = { ...library.value, [tab]: upsertRow(library.value[tab] as AnyRow[], row) };
    store.set('library', library.value);
  } else if (tab === 'Sessions') {
    const id = row.id as string;
    const before = fetched.value.find((r) => r.id === id);
    const known = details.value[id];
    // The answer only has the tabs that were sent. Add them to what we knew of the version before.
    const next = { ...details.value };
    if (!before || known?.at === before.updated_at) next[id] = { at: row.updated_at as string, children: { ...known?.children, ...unit.children } };
    else delete next[id];
    batch(() => {
      details.value = next;
      keepSessions(upsertRow(fetched.value, row as Session));
    });
    writeDetails();
  }
}

/** Child rows of a session as the Sheet has them, or null when this phone doesn't know them yet. */
export function childrenOf(row: Session): Children | null {
  const d = details.value[row.id!];
  return d && d.at === row.updated_at ? d.children : null;
}

/** Fetch the child rows of one session. Throws with a message to show. */
export async function fetchChildren(row: Session): Promise<void> {
  const { tabs } = await call('read', { tabs: ['Sessions', ...CHILD_TABS.Sessions], from: row.date!, to: row.date! });
  const found = detailsFrom(tabs)[row.id!];
  if (!found) throw new Error('This session is no longer in the Sheet.');
  batch(() => {
    details.value = { ...details.value, [row.id!]: found };
    // Changed in the Sheet since this phone last looked. With no edits yet, start again from the new version.
    if (found.at !== row.updated_at && !drafts.get(row.id!)?.rev) {
      keepSessions(upsertRow(fetched.value, tabs.Sessions!.find((s) => s.id === row.id)!));
      drafts.discard(row.id!);
    }
  });
}

/** The loggers a session type shows. */
export function tabsFor(type: SessionType): SessionChildTab[] {
  if (type === 'strength') return ['StrengthSets'];
  if (type === 'climb_indoor' || type === 'climb_outdoor') return ['ClimbEntries'];
  if (type === 'hangboard') return ['HangSets'];
  if (type === 'stairs' || isEndurance(type)) return ['EnduranceLegs'];
  return [];
}

/** The tabs worth editing: the ones for this type, and any that already hold rows. */
function editable(type: SessionType, children: Children): Children {
  const out: Children = {};
  for (const tab of CHILD_TABS.Sessions) {
    if (tabsFor(type).includes(tab) || children[tab]?.length) out[tab] = children[tab] ?? [];
  }
  return out;
}

/** Open a session for editing, with its child rows if this phone has them. */
export function openDraft(row: Session): void {
  const children = childrenOf(row);
  drafts.open('Sessions', row, children ? editable(row.session_type!, children) : undefined);
}

/** Give a draft its child rows, once they are known and match the version it was opened from. */
export function loadChildren(id: string): boolean {
  const d = drafts.get(id);
  if (!d || d.children) return true;
  const children = childrenOf(d.row as Session);
  if (children) drafts.load(id, editable(d.row.session_type as SessionType, children));
  return !!children;
}

/** Change the type, keeping rows logged under the old one. */
export function changeType(id: string, type: SessionType): void {
  const d = drafts.get(id)!;
  const empty = Object.fromEntries(tabsFor(type).filter((t) => d.children && !d.children[t]).map((t) => [t, []]));
  drafts.edit(id, { session_type: type }, Object.keys(empty).length ? empty : undefined);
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

/** Library rows with new ones on top that are still on their way to the Sheet. */
function withDrafts<N extends 'Exercises' | 'Locations'>(tab: N): Array<Row<N>> {
  draftsChanged.value;
  let rows = library.value[tab] as Array<Row<N>>;
  if (connection.value) for (const d of drafts.all()) if (d.tab === tab) rows = upsertRow(rows as AnyRow[], d.row) as Array<Row<N>>;
  return rows;
}
export const exercises = computed(() => withDrafts('Exercises'));
export const locations = computed(() => withDrafts('Locations'));

/** The check-in for a date, this phone's draft first. */
export function checkinFor(date: string): Checkin | undefined {
  draftsChanged.value;
  const draft = drafts.all().find((d) => d.tab === 'Checkins' && d.row.date === date);
  return (draft?.row as Checkin | undefined) ?? fetchedCheckins.value.find((c) => c.date === date);
}

/** Sessions on this phone and in the Sheet that have child rows, newest first. For "last time". */
export const history = computed(() =>
  [...fetched.value]
    .sort(newestFirst)
    .map((session) => ({ session, children: childrenOf(session) }))
    .filter((h): h is { session: Session; children: Children } => h.children !== null),
);

/** Sessions and check-ins Tyler has finished that the Sheet doesn't have yet. */
export const waiting = computed(() => {
  draftsChanged.value;
  return connection.value ? drafts.unsaved().filter((d) => d.closed && (d.tab === 'Sessions' || d.tab === 'Checkins')) : [];
});

function hide(id: string, on: boolean): void {
  const next = new Set(hidden.value);
  if (on) next.add(id);
  else next.delete(id);
  hidden.value = next;
}

/** Start a draft with every column present, so screens can treat it like a row from the Sheet. */
export function newSession(session_type: Session['session_type']): string {
  const id = ulid();
  const children = editable(session_type!, isEndurance(session_type!) ? { EnduranceLegs: firstLegs(session_type!) } : {});
  drafts.open('Sessions', { ...blankRow('Sessions'), id, date: today(), session_type, source: 'app' }, children);
  return id;
}

/** Edit a session, keeping its legs and totals in step. */
export function editSession(id: string, change: Partial<Session>, legs?: Leg[]): void {
  const d = drafts.get(id);
  if (!d) return;
  const session = { ...d.row, ...change } as Session;
  const all = legs ?? (d.children?.EnduranceLegs as Leg[] | undefined);
  if (all && isEndurance(session.session_type!)) {
    const synced = syncLegs(session, all);
    drafts.edit(id, { ...change, ...synced.session }, { EnduranceLegs: synced.legs });
  } else if (all && session.session_type === 'stairs') {
    drafts.edit(id, { ...change, vert_m: session.no_watch ? sumOf(all, 'vert_m') : null }, { EnduranceLegs: all.map((l, i) => ({ ...l, order: i + 1 })) });
  } else drafts.edit(id, change);
}

/** Add an exercise or a place. It is on screen at once and saved in the background. Returns its id. */
export function addToLibrary<N extends 'Exercises' | 'Locations'>(tab: N, values: Partial<Row<N>>): string {
  const id = ulid();
  drafts.open(tab, { ...blankRow(tab), ...values, id } as AnyRow);
  drafts.edit(id, {});
  drafts.close(id);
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

export const loadUnit = (): LoadUnit => setting('load_unit') as LoadUnit;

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
  /** Its Undo only makes sense while the form is open. */
  inForm?: boolean;
}
export const toast = signal<Toast | null>(null);

/** When the last set was logged and in which session, for the rest clock. */
export const restFrom = signal<{ session: string; at: number } | null>(null);
let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function say(text: string, action?: Toast['action'], inForm = false): void {
  clearTimeout(toastTimer);
  toast.value = { text, inForm, ...(action ? { action } : {}) };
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
  // An Undo for a set can't work once its form is closed.
  if (toast.value?.inForm) toast.value = null;
  scrollTo(0, 0);
});
