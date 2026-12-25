/** Everything the screens show: the connection, rows from the Sheet, drafts, and the current route. */
import { batch, computed, signal } from '@preact/signals';
import { CHILD_TABS, type AnyRow, type Children, type SavedUnit } from '../../shared/api';
import { addDays, mondayOf } from '../../shared/dates';
import { SETTINGS, type Row, type SettingKey } from '../../shared/schema';
import type { GradeSystem } from '../../shared/grades';
import type { LoadUnit } from '../../shared/units';
import { today } from './core/clock';
import { makeCall, NoAnswer, Refused, restoreRow, saveDraft, type Call } from './core/api';
import { forgetEverything, loadConnection, sheetStorage, storeConnection, type Connection } from './core/connection';
import { Drafts, type Draft, type DraftTab } from './core/drafts';
import { earned, itemTabs, NOT_DONE, onlyCoachChanged, type PlanChange, type PlanItem, type PlanSession } from './core/plan';
import type { Climb } from './core/climbs';
import { firstLegs, isEndurance, stairVert, sumOf, syncLegs, type Leg } from './core/legs';
import { blankRow, fillRow, mergeRows, newestFirst, savedAround, slimRow, upsertRow } from './core/rows';
import { groupSets, type Exercise, type StrengthSet } from './core/sets';
import { asTargets, byOrder, type Workout, type WorkoutLine } from './core/workouts';
import { amountDone, LOGGED_FROM_S, type MindRow } from './core/mind';
import { onlyStretches, stretchesLeft, type Line, type Part } from './core/stretches';
import type { KeyValue } from './core/storage';
import { ulid } from './core/ulid';
import type { SessionType } from './labels';

export type Session = Row<'Sessions'>;
export type Checkin = Row<'Checkins'>;
export type WeekNote = Row<'WeekNotes'>;
export type HangWorkout = Row<'HangWorkouts'>;
export type HangItem = Row<'HangWorkoutItems'>;
export type SessionChildTab = (typeof CHILD_TABS.Sessions)[number];
type Library = { [N in 'Exercises' | 'Locations' | 'Templates' | 'TemplateItems' | 'HangWorkouts' | 'HangWorkoutItems']: Array<Row<N>> };

const NO_LIBRARY: Library = { Exercises: [], Locations: [], Templates: [], TemplateItems: [], HangWorkouts: [], HangWorkoutItems: [] };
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
const fetchedMind = signal<MindRow[]>([]);
const details = signal<Record<string, Detail>>({});
const fetchedPlan = signal<PlanSession[]>([]);
const fetchedNotes = signal<WeekNote[]>([]);
const planItems = signal<PlanItem[]>([]);
/** Slips in the coach's rows, in plain words. */
export const planProblems = signal<string[]>([]);
/** Weeks of plan kept on the phone, before and after this one. */
export const PLAN_WEEKS = { back: 8, ahead: 3 };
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
    save: (payload) => saveDraft(call, payload),
    restore: (tab, id, updated_at) => restoreRow(call, tab, id, updated_at),
    onConflict(draft, current) {
      if (draft.tab !== 'PlanSessions') return 'ask';
      if (!current || current.row.deleted === true) {
        say(`The coach took “${draft.row.title}” out of the plan. What you logged is safe.`);
        fetchedPlan.value = fetchedPlan.value.filter((p) => p.id !== draft.id);
        return 'drop';
      }
      // The coach rewording a session is no reason to stop Tyler from finishing it.
      return onlyCoachChanged(draft.extra?.base as AnyRow, current.row) ? 'rebase' : 'ask';
    },
    onSaved: rowSaved,
    onChange: () => void draftsChanged.value++,
  });
  batch(() => {
    settings.value = store.get('settings') ?? [];
    library.value = { ...NO_LIBRARY, ...store.get<Library>('library') };
    fetched.value = store.get('sessions') ?? [];
    fetchedCheckins.value = store.get('checkins') ?? [];
    fetchedMind.value = store.get('mind') ?? [];
    details.value = readDetails();
    fetchedPlan.value = store.get('plan') ?? [];
    fetchedNotes.value = store.get('notes') ?? [];
    planItems.value = store.get('planItems') ?? [];
    live.value = store.get('live');
    dismissed.value = store.get('dismissed') ?? [];
    planProblems.value = [];
    loaded.value = store.get('sessions') !== null;
    hidden.value = new Set();
    connection.value = c;
    draftsChanged.value++;
  });
  recoverListening();
  // Forms that were open when the app was closed count as left, except the one on screen again now.
  const onScreen = route.value.split('/')[1];
  for (const d of drafts.all()) if (!d.closed && d.id !== onScreen) leaveSession(d.id);
  drafts.flushAll();
  void refresh();
}

/** Wipe this phone: address, token, cached data and drafts. Unsaved entries are gone for good, so ask first. */
export function disconnect(): void {
  era++;
  for (const d of drafts.all()) drafts.discard(d.id);
  clearTimeout(detailTimer);
  forgetEverything();
  batch(() => {
    connection.value = null;
    fetched.value = [];
    fetchedCheckins.value = [];
    fetchedMind.value = [];
    details.value = {};
    fetchedPlan.value = [];
    fetchedNotes.value = [];
    planItems.value = [];
    library.value = NO_LIBRARY;
    settings.value = [];
  });
}

/** Entries the Sheet doesn't have yet. */
export const unsavedCount = (): number => (connection.value ? drafts.unsaved().length : 0);

export async function refresh(): Promise<void> {
  if (refreshing.value) return;
  const mine = era;
  refreshing.value = true;
  try {
    const day = today();
    const week = mondayOf(day);
    const [boot, log, deep, plan] = await Promise.all([
      call('bootstrap', {}),
      call('read', { tabs: ['Sessions', 'Checkins', 'Mindfulness'] }),
      call('read', { tabs: ['Sessions', ...CHILD_TABS.Sessions], from: addDays(day, -DETAIL_DAYS), to: addDays(day, 7) }),
      call('read', { tabs: ['PlanSessions', 'PlanItems', 'WeekNotes'], from: addDays(week, -7 * PLAN_WEEKS.back), to: addDays(week, 7 * PLAN_WEEKS.ahead + 6) }),
    ]);
    if (mine !== era) return;
    batch(() => {
      settings.value = boot.settings;
      library.value = mergeLibrary(boot.tabs, boot.now);
      fetched.value = mergeRows(fetched.value, log.tabs.Sessions ?? [], log.now);
      fetchedCheckins.value = mergeRows(fetchedCheckins.value, log.tabs.Checkins ?? [], log.now);
      fetchedMind.value = mergeRows(fetchedMind.value, log.tabs.Mindfulness ?? [], log.now);
      const newer = Object.entries(details.value).filter(([id, d]) => savedAround(d.at, deep.now) && d.at === fetched.value.find((r) => r.id === id)?.updated_at);
      details.value = { ...detailsFrom(deep.tabs), ...Object.fromEntries(newer) };
      fetchedPlan.value = mergeRows(fetchedPlan.value, plan.tabs.PlanSessions ?? [], plan.now);
      fetchedNotes.value = mergeRows(fetchedNotes.value, plan.tabs.WeekNotes ?? [], plan.now);
      planItems.value = plan.tabs.PlanItems ?? [];
      planProblems.value = plan.problems;
      loaded.value = true;
      refreshError.value = null;
    });
    lastRefresh = Date.now();
    store.set('settings', settings.value);
    store.set('library', library.value);
    store.set('sessions', fetched.value);
    store.set('checkins', fetchedCheckins.value);
    store.set('mind', fetchedMind.value);
    store.set('plan', fetchedPlan.value);
    store.set('notes', fetchedNotes.value);
    store.set('planItems', planItems.value);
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

/** Fresh library rows, keeping anything this phone saved while the read was running. */
function mergeLibrary(fresh: Library, readAt: string): Library {
  const known = library.value;
  /** Parents and children together: a workout's lines come from the same version as the workout itself. */
  const pair = <P extends 'Templates' | 'HangWorkouts', C extends 'TemplateItems' | 'HangWorkoutItems'>(p: P, c: C, link: string) => {
    const parents = mergeRows(known[p] as AnyRow[], fresh[p] as AnyRow[], readAt);
    const mine = new Set(parents.filter((t) => (known[p] as AnyRow[]).includes(t)).map((t) => t.id));
    const from = (rows: AnyRow[], own: boolean) => rows.filter((l) => mine.has(l[link]!) === own);
    return { [p]: parents, [c]: [...from(fresh[c] as AnyRow[], false), ...from(known[c] as AnyRow[], true)] };
  };
  return {
    Exercises: mergeRows(known.Exercises, fresh.Exercises, readAt),
    Locations: mergeRows(known.Locations, fresh.Locations, readAt),
    ...pair('Templates', 'TemplateItems', 'template_id'),
    ...pair('HangWorkouts', 'HangWorkoutItems', 'workout_id'),
  } as Library;
}

function keepLibrary(next: Partial<Library>): void {
  library.value = { ...library.value, ...next };
  store.set('library', library.value);
}

function rowSaved(tab: DraftTab, unit: SavedUnit): void {
  const { row } = unit;
  if (tab === 'PlanSessions') {
    fetchedPlan.value = upsertRow(fetchedPlan.value, row as PlanSession);
    return void store.set('plan', fetchedPlan.value);
  }
  if (tab === 'WeekNotes') {
    fetchedNotes.value = upsertRow(fetchedNotes.value, row as WeekNote);
    return void store.set('notes', fetchedNotes.value);
  }
  if (tab === 'Mindfulness') {
    fetchedMind.value = upsertRow(fetchedMind.value, row as MindRow);
    return void store.set('mind', fetchedMind.value);
  }
  if (tab === 'Checkins') {
    fetchedCheckins.value = upsertRow(fetchedCheckins.value, row as Checkin);
    store.set('checkins', fetchedCheckins.value);
  } else if (tab === 'Exercises' || tab === 'Locations') {
    keepLibrary({ [tab]: upsertRow(library.value[tab] as AnyRow[], row) });
  } else if (tab === 'Templates' || tab === 'HangWorkouts') {
    const [items, link] = tab === 'Templates' ? (['TemplateItems', 'template_id'] as const) : (['HangWorkoutItems', 'workout_id'] as const);
    const lines = unit.children?.[items];
    keepLibrary({
      [tab]: upsertRow(library.value[tab] as AnyRow[], row),
      ...(lines ? { [items]: [...(library.value[items] as AnyRow[]).filter((l) => l[link] !== row.id), ...lines] } : {}),
    });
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
  if (type === 'strength' || type === 'mobility') return ['StrengthSets'];
  if (type === 'climb_indoor' || type === 'climb_outdoor') return ['ClimbEntries'];
  if (type === 'hangboard') return ['HangSets'];
  if (type === 'stairs' || isEndurance(type)) return ['EnduranceLegs'];
  return [];
}

/** The loggers this session shows: the ones for its type, and what the plan asks for on top. */
export function wantedTabs(row: Session): SessionChildTab[] {
  const wanted = new Set<SessionChildTab>([...tabsFor(row.session_type!), ...itemTabs(itemsOf(row.plan_session_id))]);
  return CHILD_TABS.Sessions.filter((t) => wanted.has(t));
}

/** The tabs worth editing: the wanted ones, and any that already hold rows. */
function editable(row: Session, children: Children): Children {
  const out: Children = {};
  const wanted = wantedTabs(row);
  for (const tab of CHILD_TABS.Sessions) {
    if (wanted.includes(tab) || children[tab]?.length) out[tab] = children[tab] ?? [];
  }
  return out;
}

/** Open a session for editing, with its child rows if this phone has them. */
export function openDraft(row: Session): void {
  const children = childrenOf(row);
  drafts.open('Sessions', row, children ? editable(row, children) : undefined);
  pickPlanned(row.id!);
}

/** What a session still has to go when Tyler leaves it without finishing. Kept on the phone only. */
interface Leftover {
  picked: string[];
  workout: string | null;
}

/** Leave the form. Without a Finish, exercises not started yet are waiting when he comes back. */
export function leaveSession(id: string, finished = false): void {
  const d = drafts.get(id);
  // Planned sessions find what is left in the plan itself.
  if (d?.tab === 'Sessions' && !d.row.plan_session_id) {
    const all = { ...store.get<Record<string, Leftover>>('leftovers') };
    const picked = (d.extra?.picked as string[] | undefined) ?? [];
    const workout = (d.extra?.workout as string | undefined) ?? null;
    delete all[id];
    if (!finished && (picked.length || workout)) all[id] = { picked, workout };
    // Only recent ones matter.
    store.set('leftovers', Object.fromEntries(Object.entries(all).slice(-10)));
  }
  drafts.close(id);
}

/** What a session was meant to hold: the coach's items, or the lines of the workout it started from. */
export function targetsOf(session: Session): PlanItem[] {
  if (session.plan_session_id) return itemsOf(session.plan_session_id);
  const workout = drafts.get(session.id!)?.extra?.workout as string | undefined;
  return workout ? asTargets(linesOf(workout)) : [];
}

/** Bring back the exercises Tyler hasn't started, when he returns to a session he didn't finish. */
function pickPlanned(id: string): void {
  const d = drafts.get(id);
  const left = store.get<Record<string, Leftover>>('leftovers')?.[id];
  if (d && left && !d.row.plan_session_id && !d.extra?.picked) return drafts.note(id, { ...left });
  const p = plan.value.find((x) => x.id === d?.row.plan_session_id);
  if (!d?.children || !p || (p.status !== 'planned' && p.status !== 'partial') || d.extra?.picked) return;
  const picked = itemsOf(p.id).filter((i) => i.item_type === 'exercise' && i.exercise_id).map((i) => i.exercise_id!);
  for (const g of groupSets((d.children.StrengthSets ?? []) as StrengthSet[])) {
    const at = picked.indexOf(g.exerciseId);
    if (at !== -1) picked.splice(at, 1);
  }
  drafts.note(id, { picked });
}

/** Give a draft its child rows, once they are known and match the version it was opened from. */
export function loadChildren(id: string): boolean {
  const d = drafts.get(id);
  if (!d || d.children) return true;
  const children = childrenOf(d.row as Session);
  if (children) {
    drafts.load(id, editable(d.row as Session, children));
    pickPlanned(id);
  }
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
function withDrafts<N extends 'Exercises' | 'Locations' | 'Templates' | 'HangWorkouts'>(tab: N): Array<Row<N>> {
  draftsChanged.value;
  let rows = library.value[tab] as Array<Row<N>>;
  if (connection.value) for (const d of drafts.all()) if (d.tab === tab && d.rev > 0) rows = upsertRow(rows as AnyRow[], d.row) as Array<Row<N>>;
  return rows.filter((r) => !hidden.value.has((r as AnyRow).id as string));
}
export const exercises = computed(() => withDrafts('Exercises'));
export const locations = computed(() => withDrafts('Locations'));
export const workouts = computed(() => withDrafts('Templates'));
export const hangWorkouts = computed(() => withDrafts('HangWorkouts'));

/** The blocks of a hangboard workout, this phone's draft first. */
export function hangItemsOf(workoutId: string): HangItem[] {
  draftsChanged.value;
  const draft = connection.value ? (drafts.get(workoutId)?.children?.HangWorkoutItems as HangItem[] | undefined) : undefined;
  return [...(draft ?? library.value.HangWorkoutItems.filter((l) => l.workout_id === workoutId))].sort(byOrder);
}

/** The lines of a saved workout, this phone's draft first. */
export function linesOf(workoutId: string): WorkoutLine[] {
  draftsChanged.value;
  const draft = connection.value ? (drafts.get(workoutId)?.children?.TemplateItems as WorkoutLine[] | undefined) : undefined;
  return [...(draft ?? library.value.TemplateItems.filter((l) => l.template_id === workoutId))].sort(byOrder);
}

/** The check-in for a date, this phone's draft first. */
export function checkinFor(date: string): Checkin | undefined {
  draftsChanged.value;
  const draft = drafts.all().find((d) => d.tab === 'Checkins' && d.row.date === date);
  return (draft?.row as Checkin | undefined) ?? fetchedCheckins.value.find((c) => c.date === date);
}

/** Body scans and meditations, this phone's own on top, newest first. */
export const mindRows = computed<MindRow[]>(() => {
  draftsChanged.value;
  let rows = fetchedMind.value;
  if (!connection.value) return [];
  for (const d of drafts.all()) if (d.tab === 'Mindfulness' && d.rev > 0) rows = upsertRow(rows, d.row as MindRow);
  return rows.filter((r) => !hidden.value.has(r.id!)).sort(newestFirst);
});

/** Log one, done with or without the app. Returns its id. */
export function addMind(values: Partial<MindRow>): string {
  const id = values.id ?? ulid();
  drafts.open('Mindfulness', { ...blankRow('Mindfulness'), ...values, id } as AnyRow);
  drafts.edit(id, {});
  drafts.close(id);
  return id;
}

interface Kept {
  row: AnyRow;
  /** Seconds he had heard. */
  heard: number;
}
/** Remember a recording that is playing, in case the phone closes the app. */
export const keepListening = (now: Kept | null): void => void (now ? store.set('listening', now) : store.remove('listening'));

/** The app was closed while a recording played. Log what he heard of it. */
function recoverListening(): void {
  const was = store.get<Kept>('listening');
  if (!was) return;
  store.remove('listening');
  if (drafts.get(was.row.id as string)) drafts.discard(was.row.id as string);
  if (was.heard >= LOGGED_FROM_S && was.row.planned_min) addMind({ ...(was.row as MindRow), ...amountDone(was.heard, Number(was.row.planned_min) * 60) });
}

/** Sessions on this phone and in the Sheet that have child rows, newest first. For "last time". */
export const history = computed(() =>
  [...fetched.value]
    .sort(newestFirst)
    .map((session) => ({ session, children: childrenOf(session) }))
    .filter((h): h is { session: Session; children: Children } => h.children !== null),
);

/** What Tyler has finished that couldn't be saved to the Sheet yet. */
export const waiting = computed(() => {
  draftsChanged.value;
  return connection.value ? drafts.unsaved().filter((d) => d.closed && drafts.problem(d.id)) : [];
});

function hide(id: string, on: boolean): void {
  const next = new Set(hidden.value);
  if (on) next.add(id);
  else next.delete(id);
  hidden.value = next;
}

/** Start a draft with every column present, so screens can treat it like a row from the Sheet. */
export function newSession(session_type: SessionType, p?: PlanSession, date = today()): string {
  const id = ulid();
  const row: Session = { ...blankRow('Sessions'), id, date, session_type, source: 'app' };
  if (p) Object.assign(row, { title: p.title, plan_session_id: p.id });
  drafts.open('Sessions', row, editable(row, isEndurance(session_type) ? { EnduranceLegs: firstLegs(session_type) } : {}));
  pickPlanned(id);
  return id;
}

/** Start a session from a saved workout, with every exercise waiting and its numbers filled in. */
export function startWorkout(w: Workout, date = today()): void {
  const id = ulid();
  const lines = linesOf(w.id!).filter((l) => l.exercise_id);
  const row: Session = { ...blankRow('Sessions'), id, date, session_type: w.session_type, title: w.name, source: 'app' };
  const legs = isEndurance(w.session_type!) ? { EnduranceLegs: firstLegs(w.session_type!) } : {};
  drafts.open('Sessions', row, { ...editable(row, legs), StrengthSets: [] });
  drafts.note(id, { picked: lines.map((l) => l.exercise_id!), workout: w.id });
  go(`session/${id}`, true);
}

/** Save a workout with its lines. Returns its id. */
export function addWorkout(name: string, session_type: SessionType, lines: WorkoutLine[]): string {
  const id = ulid();
  drafts.open('Templates', { ...blankRow('Templates'), id, name, session_type, archived: false } as AnyRow, { TemplateItems: lines as AnyRow[] });
  drafts.edit(id, {});
  drafts.close(id);
  return id;
}

/** A workout that is only saved once Tyler changes something. Returns its id. */
export function newWorkout(): string {
  const id = ulid();
  drafts.open('Templates', { ...blankRow('Templates'), id, name: 'New workout', session_type: 'strength', archived: false } as AnyRow, { TemplateItems: [] });
  return id;
}

/** Save a hangboard workout as his own. Returns its id. */
export function addHangWorkout(values: Partial<HangWorkout>, items: HangItem[]): string {
  const id = ulid();
  drafts.open('HangWorkouts', { ...blankRow('HangWorkouts'), coach_status: 'ok', archived: false, ...values, id, source: 'tyler' } as AnyRow, { HangWorkoutItems: items as AnyRow[] });
  drafts.edit(id, {});
  drafts.close(id);
  return id;
}

/** Open a library row for editing. */
export function openLibrary(tab: 'Exercises' | 'Locations' | 'Templates' | 'HangWorkouts', row: AnyRow): void {
  const id = row.id as string;
  drafts.open(tab, row, tab === 'Templates' ? { TemplateItems: linesOf(id) as AnyRow[] } : tab === 'HangWorkouts' ? { HangWorkoutItems: hangItemsOf(id) as AnyRow[] } : undefined);
}

/** True when this phone knows of a use. The server checks the whole Sheet before it deletes. */
export function isUsed(tab: 'Exercises' | 'Locations', id: string): boolean {
  if (tab === 'Locations') return sessions.value.some((s) => s.location_id === id);
  const inSets = (c: Children | undefined) => ((c?.StrengthSets ?? []) as StrengthSet[]).some((s) => s.exercise_id === id);
  return (
    planItems.value.some((i) => i.exercise_id === id) ||
    library.value.TemplateItems.some((l) => l.exercise_id === id) ||
    history.value.some((h) => inSets(h.children)) ||
    drafts.all().some((d) => inSets(d.children))
  );
}

/** What Tyler did the last time he trained this exercise, before the given session. */
export function lastTime(exerciseId: string, now?: Session): StrengthSet[] {
  for (const { session, children } of history.value) {
    if (now && (session.id === now.id || session.date! > now.date!)) continue;
    const sets = groupSets((children.StrengthSets ?? []) as StrengthSet[]).filter((g) => g.exerciseId === exerciseId).flatMap((g) => g.sets);
    if (sets.length) return sets;
  }
  return [];
}

/** Hide something from the pickers, or bring it back. Its history stays either way. */
export function archive(tab: 'Exercises' | 'Locations' | 'Templates' | 'HangWorkouts', row: { id: string | null; name: string | null }, archived: boolean): void {
  const set = (on: boolean) => {
    const known = drafts.get(row.id!);
    const fresh = library.value[tab].find((r) => r.id === row.id);
    if (!known && !fresh) return;
    const wasOpen = !!known && !known.closed;
    drafts.open(tab, (known?.row ?? fresh) as AnyRow);
    drafts.edit(row.id!, { archived: on });
    if (!wasOpen) drafts.close(row.id!);
  };
  set(archived);
  say(archived ? `${row.name} archived.` : `${row.name} is back.`, { label: 'Undo', run: () => set(!archived) });
}

// ---------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------

/** Plan rows with this phone's status changes on top. */
export const plan = computed<PlanSession[]>(() => {
  draftsChanged.value;
  if (!connection.value) return [];
  return fetchedPlan.value.map((p) => {
    const d = drafts.get(p.id!);
    return d ? { ...p, status: d.row.status as PlanSession['status'], session_id: d.row.session_id as string | null, status_note: d.row.status_note as string | null } : p;
  });
});

export function itemsOf(planId: string | null): PlanItem[] {
  return planId === null ? [] : planItems.value.filter((i) => i.plan_session_id === planId).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
}

/** The session logged against a plan row, finished or not. */
export function sessionFor(p: PlanSession): Session | undefined {
  return sessions.value.find((s) => s.id === p.session_id) ?? sessions.value.find((s) => s.plan_session_id === p.id);
}

/** Change the app's columns on a plan row. On screen at once, saved in the background. */
export function setPlan(id: string, change: PlanChange): void {
  const row = plan.value.find((p) => p.id === id);
  if (!row || (row.status === change.status && row.session_id === change.session_id && row.status_note === change.status_note)) return;
  const fresh = !drafts.get(id);
  drafts.open('PlanSessions', row as AnyRow);
  if (fresh) drafts.note(id, { base: { status: row.status, session_id: row.session_id, status_note: row.status_note } });
  drafts.edit(id, { ...change });
  drafts.close(id);
}

const findExercise = (id: string): Exercise | undefined => exercises.value.find((e) => e.id === id);

/** The rows of a session as this phone has them now, its draft first. */
const rowsNow = (s: Session): Children => drafts.get(s.id!)?.children ?? childrenOf(s) ?? {};

/** He has warmed up for a planned session, but the session itself has yet to begin. */
function onlyWarm(p: PlanSession, s: Session): boolean {
  const { StrengthSets = [], ClimbEntries = [], HangSets = [], EnduranceLegs = [] } = rowsNow(s);
  const begun = s.duration_min !== null || live.value?.id === s.id || ClimbEntries.length + HangSets.length > 0 || EnduranceLegs.some((l) => (l.duration_min ?? l.distance_km ?? l.floors ?? null) !== null);
  return p.status === 'planned' && !begun && onlyStretches(StrengthSets as StrengthSet[], findExercise);
}

/** A session for a plan row, open and ready: a new one, or the one that only has its warm-up so far. */
export function startPlanned(p: PlanSession, date = today()): string {
  const started = sessionFor(p);
  if (!started || !onlyWarm(p, started)) return newSession(p.session_type!, p, date);
  openDraft(started);
  return started.id!;
}

/** Open the session for a plan row: the one already started, or a new one filled in from the plan. */
export function logPlanned(p: PlanSession): void {
  const started = sessionFor(p);
  if (started && !onlyWarm(p, started)) return openLogged(started);
  // A gym session planned for today is most likely about to start.
  if (p.session_type === 'climb_indoor' && p.date === today()) return startGym(p);
  // A planned hangboard session runs on the timer, and so do stretches. The preview offers the form too.
  if (p.session_type === 'hangboard' && itemsOf(p.id).some((i) => i.item_type === 'hang')) return go(`hang-plan/${p.id}`);
  if (p.session_type === 'mobility' && !started && stretchesToDo(p).length) return go(`stretch/${p.id}/all`);
  go(`session/${startPlanned(p, dayDone(p))}`);
}

/** The day a planned session was most likely done when he logs it afterwards: its own, once that has passed. */
export const dayDone = (p: PlanSession): string => (p.date! < today() ? p.date! : today());

/** The stretches a plan row still asks for, by part of the session. */
export function stretchesToDo(p: PlanSession): Array<{ part: Part; line: Line }> {
  const s = sessionFor(p);
  return stretchesLeft(itemsOf(p.id), s ? ((rowsNow(s).StrengthSets ?? []) as StrengthSet[]) : [], findExercise);
}

/** The same for an open session, which may also come from a saved workout. */
export function stretchesOpen(s: Session): Array<{ part: Part; line: Line }> {
  return stretchesLeft(targetsOf(s), (rowsNow(s).StrengthSets ?? []) as StrengthSet[], findExercise);
}

// ---------------------------------------------------------------------------
// At the gym, live
// ---------------------------------------------------------------------------

export interface Live {
  /** The session that is going on. */
  id: string;
  /** When he tapped Start, on the phone's clock. */
  startedAt: number | null;
}
/** Survives closing the app, so the session is still open when he comes back. */
export const live = signal<Live | null>(null);

export function setLive(next: Live | null): void {
  live.value = next;
  store.set('live', next);
}

/** The gym he climbed at last. */
const lastGym = (): string | null => sessions.value.find((s) => s.session_type === 'climb_indoor' && s.location_id)?.location_id ?? null;

export function startGym(p?: PlanSession): void {
  const gym = lastGym();
  const id = p ? startPlanned(p) : newSession('climb_indoor');
  const { row } = drafts.get(id)!;
  if (gym) row.location_id ??= gym; // a suggestion, not an edit yet
  setLive({ id, startedAt: null });
  go(`gym/${id}`);
}

/** Open a session where it belongs: the live one at the gym, any other in its form. */
export function openLogged(row: Session): void {
  openDraft(row);
  go(`${live.value?.id === row.id ? 'gym' : 'session'}/${row.id}`);
}

/** Projects he has put away. Kept on this phone. */
export const dismissed = signal<string[]>([]);
export function dismissProject(root: string): void {
  dismissed.value = [...dismissed.value.slice(-199), root];
  store.set('dismissed', dismissed.value);
}

/** How a place grades boulders. Blank means Settings. */
export function bouldersAt(place: string | null): GradeSystem {
  return (locations.value.find((l) => l.id === place)?.boulder_grades as GradeSystem | null | undefined) ?? (setting('boulder_grade_system') as GradeSystem);
}

export function setBoulders(place: string, system: 'v' | 'font' | 'hex'): void {
  const row = locations.value.find((l) => l.id === place);
  if (!row || row.boulder_grades === system) return;
  drafts.open('Locations', row as AnyRow);
  drafts.edit(place, { boulder_grades: system });
  drafts.close(place);
}

/** Tell the plan its session is finished. */
export function finishPlanned(sessionId: string, partly: boolean): void {
  const session = drafts.get(sessionId)?.row as Session | undefined;
  const p = plan.value.find((x) => x.id === session?.plan_session_id);
  if (session && p) setPlan(p.id!, earned(p, session, partly));
}

export function noteFor(week: string): WeekNote | undefined {
  draftsChanged.value;
  const draft = drafts.all().find((d) => d.tab === 'WeekNotes' && d.row.week_start === week);
  return (draft?.row as WeekNote | undefined) ?? fetchedNotes.value.find((n) => n.week_start === week);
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

/** A new place brings its wall or floor height with it. */
export function changePlace(id: string, place: string | null): void {
  const d = drafts.get(id)!;
  const find = (l: string | null) => locations.value.find((x) => x.id === l);
  const before = find(d.row.location_id as string | null);
  const after = find(place);
  const climbs = d.children?.ClimbEntries as Climb[] | undefined;
  if (climbs?.length) {
    // Only heights that came from a place. One Tyler typed himself stays.
    const next = climbs.map((c) =>
      c.discipline !== 'boulder' && (c.height_m === null || c.height_m === before?.wall_height_m) ? { ...c, height_m: after?.wall_height_m ?? null } : c,
    );
    return drafts.edit(id, { location_id: place }, { ClimbEntries: next as AnyRow[] });
  }
  if (d.row.session_type === 'stairs' && d.children?.EnduranceLegs) {
    const height = after?.floor_height_m ?? Number(setting('default_floor_height_m'));
    const legs = (d.children.EnduranceLegs as Leg[]).map((l) => ({ ...l, vert_m: stairVert(l, height) }));
    return editSession(id, { location_id: place }, legs);
  }
  drafts.edit(id, { location_id: place });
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

type Deletable = 'Sessions' | 'Mindfulness' | 'Exercises' | 'Locations' | 'Templates' | 'HangWorkouts';

const knownRow = (tab: Deletable, id: string): AnyRow | undefined =>
  (tab === 'Sessions' ? (fetched.value as AnyRow[]) : tab === 'Mindfulness' ? (fetchedMind.value as AnyRow[]) : (library.value[tab] as AnyRow[])).find((r) => r.id === id);

function forget(tab: Deletable, id: string): void {
  if (tab === 'Sessions') keepSessions(fetched.value.filter((r) => r.id !== id));
  else if (tab === 'Mindfulness') store.set('mind', (fetchedMind.value = fetchedMind.value.filter((r) => r.id !== id)));
  else keepLibrary({ [tab]: (library.value[tab] as AnyRow[]).filter((r) => r.id !== id) });
}

/** Delete at once on screen, then in the Sheet. Undo works at any point. */
export function deleteRow(tab: Deletable, id: string, name: string, hooks: { deleted?: () => void; restored?: () => void } = {}): void {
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
    const base = (draft?.row ?? knownRow(tab, id))?.updated_at as string | null | undefined;
    let unit: SavedUnit | null = null;
    if (base) {
      try {
        unit = await call('setDeleted', { tab, id, updated_at: base, deleted: true });
      } catch (e) {
        if (dirty()) reviveDraft(draft!, base);
        throw e;
      }
    }
    forget(tab, id);
    hooks.deleted?.();
    return unit;
  })();

  work.catch((e) => {
    hide(id, false);
    say(`Not deleted. ${messageOf(e)}`);
  });
  say(`${name} deleted.`, {
    label: 'Undo',
    run: async () => {
      const unit = await work.catch(() => undefined);
      if (unit === undefined) return; // the delete failed, and the row is already back
      try {
        const back = unit && (await call('setDeleted', { tab, id, updated_at: unit.row.updated_at as string, deleted: false }));
        if (back) rowSaved(tab, back);
        if (draft && (dirty() || !back)) reviveDraft(draft, (back?.row.updated_at as string | undefined) ?? null);
        hide(id, false);
        hooks.restored?.();
      } catch (e) {
        say(`Not restored. ${messageOf(e)}`);
      }
    },
  });
}

export function deleteSession(id: string): void {
  // The plan row that says this session was done goes back to planned, and returns with an Undo.
  const planned = plan.value.find((p) => p.session_id === id);
  const was: PlanChange | null = planned ? { status: planned.status, session_id: id, status_note: planned.status_note } : null;
  deleteRow('Sessions', id, 'Session', {
    deleted: () => {
      if (planned) setPlan(planned.id!, NOT_DONE);
      if (live.value?.id === id) setLive(null);
    },
    restored: () => was && setPlan(planned!.id!, was),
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
/** Every row of every tab, deleted ones too. Throws with a message to show. */
export const fetchExport = () => call('export', {});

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
/** Set when one form opens another, so Back returns to the first. */
let returnTo: string | null = null;

export function go(path: string, replace = false): void {
  if (replace) location.replace(`#/${path}`);
  else location.hash = `/${path}`;
}

export function goBack(): void {
  const to = returnTo ?? lastTab;
  returnTo = null;
  go(to, true);
}

/** Open another screen, and come back here afterwards. */
export function visit(path: string): void {
  returnTo = route.value;
  go(path);
}

addEventListener('hashchange', () => {
  route.value = readRoute();
  if (['today', 'week', 'history', 'library', 'settings'].includes(route.value)) {
    lastTab = route.value;
    returnTo = null;
  }
  // An Undo for a set can't work once its form is closed.
  if (toast.value?.inForm) toast.value = null;
  scrollTo(0, 0);
});
