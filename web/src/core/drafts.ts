/**
 * Drafts and autosave (SPEC.md 3.2). Every edit goes to local storage at once and to the API after a
 * short pause. A draft leaves the device only when the Sheet has confirmed it, so a reload, a dead
 * connection or a closed app never loses a set.
 *
 * Lost answers: a save can reach the Sheet while its answer gets lost. The draft keeps what it sent
 * until an answer arrives. If the next save then conflicts with exactly that content, the "other"
 * version is our own, so the draft carries on from it instead of bothering Tyler.
 */
import { PARENT_OF, type Actions, type AnyRow, type Children, type ChildTab, type SavedUnit, type SaveTab } from '../../../shared/api';
import { sameValue } from '../../../shared/validate';
import { Refused } from './api';
import type { KeyValue } from './storage';

/** Plan rows are drafts too, but go out through setPlanStatus. */
export type DraftTab = SaveTab | 'PlanSessions';
export type SavePayload = Omit<Actions['save']['payload'], 'tab'> & { tab: DraftTab };

export interface Draft {
  id: string;
  tab: DraftTab;
  /** The content. row.updated_at is the version it builds on: null until the Sheet has the row. */
  row: AnyRow;
  children?: Children;
  /** Goes up with every edit. */
  rev: number;
  /** The last edit the Sheet has. */
  savedRev: number;
  /** Saves sent without an answer yet, oldest first. */
  unconfirmed: SavePayload[];
  /** Tyler has left the form. The draft goes away once it is saved. */
  closed: boolean;
  /** Screen state that isn't part of the row yet, such as an exercise picked but not done. Never sent. */
  extra?: Record<string, unknown>;
}

export type Problem =
  /** No answer, or the server was busy. Tried again by itself. */
  | { kind: 'retry'; message: string }
  /** Trying again won't help until something changes. */
  | { kind: 'fix'; message: string }
  /** Someone changed or deleted it. Tyler decides. */
  | { kind: 'conflict'; message: string; current: SavedUnit | null };

export type SaveState = 'saved' | 'unsaved' | 'saving' | 'problem';

export interface DraftDeps {
  storage: KeyValue;
  save(payload: SavePayload): Promise<SavedUnit>;
  /** Bring back a deleted row, so it can be saved again. */
  restore(tab: DraftTab, id: string, updatedAt: string | null): Promise<SavedUnit>;
  onSaved(tab: DraftTab, unit: SavedUnit): void;
  /** Settle a conflict without asking: carry on from the Sheet's version, or forget the draft. */
  onConflict?(draft: Draft, current: SavedUnit | null): 'rebase' | 'drop' | 'ask';
  /** Something about this draft changed. */
  onChange(id: string): void;
}

export const DEBOUNCE_MS = 2000;
const RETRY_MS = [5000, 15000, 60000];
const PREFIX = 'draft:';
const MANAGED = new Set(['created_at', 'updated_at', 'deleted']);

/** True when the Sheet holds everything this payload asked for. The server fills in the link to the parent row. */
export function holds(current: SavedUnit, sent: SavePayload): boolean {
  const matches = (want: AnyRow, have: AnyRow, link?: string) => Object.keys(want).every((k) => MANAGED.has(k) || k === link || sameValue(want[k], have[k]));
  if (current.row.deleted === true || !matches(sent.row, current.row)) return false;
  return (Object.keys(sent.children ?? {}) as ChildTab[]).every((tab) => {
    const want = sent.children![tab]!;
    const have = new Map((current.children?.[tab] ?? []).map((r) => [r.id, r]));
    return want.length === have.size && want.every((r) => have.has(r.id!) && matches(r, have.get(r.id!)!, PARENT_OF[tab].column));
  });
}

export class Drafts {
  private readonly drafts = new Map<string, Draft>();
  private readonly problems = new Map<string, Problem>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly running = new Map<string, Promise<void>>();
  private readonly failures = new Map<string, number>();
  /** Don't wait for the pause after the save that is running now. */
  private readonly urgent = new Set<string>();
  /** The phone refused to store the last edit. */
  storageFull = false;

  constructor(private readonly deps: DraftDeps) {
    for (const key of deps.storage.keys(PREFIX)) {
      const d = deps.storage.get<Draft>(key);
      if (d) this.drafts.set(d.id, d);
    }
  }

  get(id: string): Draft | undefined {
    return this.drafts.get(id);
  }

  all(): Draft[] {
    return [...this.drafts.values()];
  }

  problem(id: string): Problem | undefined {
    return this.problems.get(id);
  }

  state(id: string): SaveState {
    const d = this.drafts.get(id);
    if (this.problems.has(id)) return 'problem';
    if (this.running.has(id)) return 'saving';
    return d && d.rev !== d.savedRev ? 'unsaved' : 'saved';
  }

  unsaved(): Draft[] {
    return this.all().filter((d) => d.rev !== d.savedRev);
  }

  /** Start editing a row, or carry on with the draft already on this phone. */
  open(tab: DraftTab, row: AnyRow, children?: Children): Draft {
    const id = row.id as string;
    let d = this.drafts.get(id);
    if (d) d.closed = false;
    else {
      d = { id, tab, row: { ...row }, ...(children ? { children } : {}), rev: 0, savedRev: 0, unconfirmed: [], closed: false };
      this.drafts.set(id, d);
    }
    this.changed(d);
    return d;
  }

  edit(id: string, change: AnyRow, children?: Children): void {
    const d = this.drafts.get(id);
    if (!d) return;
    d.row = { ...d.row, ...change };
    if (children) d.children = { ...d.children, ...children };
    d.rev++;
    if (this.problems.get(id)?.kind !== 'conflict') {
      this.problems.delete(id);
      this.schedule(id, DEBOUNCE_MS);
    }
    this.changed(d);
  }

  /** Add child rows read from the Sheet after the draft was opened. Not an edit. */
  load(id: string, children: Children): void {
    const d = this.drafts.get(id);
    if (!d) return;
    d.children = { ...children, ...d.children };
    this.changed(d);
  }

  /** Remember screen state with the draft. Not an edit. */
  note(id: string, extra: Record<string, unknown>): void {
    const d = this.drafts.get(id);
    if (!d) return;
    d.extra = { ...d.extra, ...extra };
    this.changed(d);
  }

  /** Save now instead of after the pause. Resolves when the attempt is over, whatever came of it. */
  flush(id: string): Promise<void> {
    if (this.problems.get(id)?.kind === 'conflict') return Promise.resolve();
    this.cancel(id);
    this.urgent.add(id);
    return this.run(id);
  }

  /** After a start, a reconnect, or coming back to the app. */
  flushAll(): void {
    for (const d of this.unsaved()) if (this.problems.get(d.id)?.kind !== 'fix') void this.flush(d.id);
    for (const d of this.all()) if (d.closed) this.dropIfDone(d);
  }

  /** Leave the form. A new row nobody touched is dropped; anything else stays until it is saved. */
  close(id: string): void {
    const d = this.drafts.get(id);
    if (!d) return;
    d.closed = true;
    if (!this.dropIfDone(d)) {
      this.changed(d);
      void this.flush(id);
    }
  }

  /** Forget the draft, saved or not. */
  discard(id: string): void {
    this.cancel(id);
    this.drafts.delete(id);
    this.problems.delete(id);
    this.failures.delete(id);
    this.deps.storage.remove(PREFIX + id);
    this.deps.onChange(id);
  }

  /** Settle a conflict: keep this phone's version, or take the one in the Sheet. */
  async resolve(id: string, choice: 'mine' | 'theirs'): Promise<void> {
    const d = this.drafts.get(id);
    const p = this.problems.get(id);
    if (!d || p?.kind !== 'conflict') return;
    if (choice === 'theirs') {
      if (p.current && p.current.row.deleted !== true) this.deps.onSaved(d.tab, p.current);
      return this.discard(id);
    }
    let base = p.current?.row.updated_at ?? null;
    if (p.current?.row.deleted === true) {
      try {
        base = (await this.deps.restore(d.tab, id, base as string | null)).row.updated_at!;
      } catch (e) {
        return this.fail(d, e);
      }
    }
    const theirId = p.current?.row.id as string | undefined;
    if (theirId && theirId !== id) {
      // The Sheet has another row for the same day (a check-in or week note). Put this content there.
      this.discard(id);
      this.open(d.tab, { ...d.row, id: theirId, updated_at: base });
      this.edit(theirId, {});
      return this.flush(theirId);
    }
    d.row = { ...d.row, updated_at: base };
    this.problems.delete(id);
    this.changed(d);
    return this.flush(id);
  }

  /**
   * The server refuses links to rows it doesn't know, so save those first: new exercises and places before
   * a session, a new session before its plan row. Plan rows are always in the Sheet, so nothing waits for
   * them; if a session did, the two would wait for each other forever. Returns what went wrong, or null.
   */
  private async saveReferences(d: Draft): Promise<string | null> {
    const rows = [d.row, ...Object.values(d.children ?? {}).flat()];
    const ids = new Set(rows.flatMap((r) => Object.keys(r).filter((k) => k.endsWith('_id')).map((k) => r[k])));
    const waiting = [...ids].map((id) => this.drafts.get(String(id))).filter((o) => !!o && o !== d && o.tab !== 'PlanSessions' && o.rev !== o.savedRev);
    await Promise.all(waiting.map((o) => this.flush(o!.id)));
    const stuck = waiting.find((o) => this.drafts.has(o!.id) && o!.rev !== o!.savedRev);
    return stuck ? `${stuck.row.name ?? 'The session'} isn't saved yet. ${this.problems.get(stuck.id)?.message ?? ''}`.trim() : null;
  }

  private run(id: string): Promise<void> {
    let p = this.running.get(id);
    if (!p) {
      p = this.saveLoop(id).finally(() => {
        this.running.delete(id);
        this.urgent.delete(id);
        const d = this.drafts.get(id);
        if (d && !this.dropIfDone(d)) this.deps.onChange(id);
      });
      this.running.set(id, p);
      this.deps.onChange(id);
    }
    return p;
  }

  private async saveLoop(id: string): Promise<void> {
    for (;;) {
      const d = this.drafts.get(id);
      if (!d || d.rev === d.savedRev) return;
      const missing = await this.saveReferences(d);
      if (this.drafts.get(id) !== d) return;
      if (missing) return this.fail(d, new Error(missing));
      const rev = d.rev;
      const payload: SavePayload = { tab: d.tab, row: { ...d.row }, ...(d.children ? { children: d.children } : {}) };
      this.problems.delete(id);
      d.unconfirmed = [...d.unconfirmed, payload].slice(-5);
      this.store(d);

      let unit: SavedUnit;
      try {
        unit = await this.deps.save(payload);
      } catch (e) {
        if (this.drafts.get(id) !== d) return; // discarded meanwhile
        const body = e instanceof Refused ? e.body : null;
        const earlier = d.unconfirmed.slice(0, -1);
        // A clear no means nothing was written. After no answer, or a crash, we can't know.
        if (body && body.code !== 'server_error') d.unconfirmed = earlier;
        if (body?.code === 'conflict' && body.current && earlier.some((sent) => holds(body.current!, sent))) {
          d.row = { ...d.row, updated_at: body.current.row.updated_at! };
          d.unconfirmed = [];
          this.store(d);
          continue;
        }
        if (body?.code === 'conflict' || body?.code === 'not_found') {
          const current = body.current ?? null;
          const verdict = this.deps.onConflict?.(d, current) ?? 'ask';
          if (verdict === 'drop') return this.discard(id);
          if (verdict === 'rebase' && current) {
            d.row = { ...d.row, updated_at: current.row.updated_at! };
            this.store(d);
            continue;
          }
        }
        return this.fail(d, e);
      }

      if (this.drafts.get(id) !== d) return;
      d.savedRev = rev;
      d.unconfirmed = [];
      // Keep what Tyler typed since; take only the columns the server owns.
      d.row = { ...d.row, created_at: unit.row.created_at!, updated_at: unit.row.updated_at! };
      this.failures.delete(id);
      this.changed(d);
      this.deps.onSaved(d.tab, unit);
      if (d.rev !== rev && !this.urgent.has(id)) return this.schedule(id, DEBOUNCE_MS);
    }
  }

  private fail(d: Draft, e: unknown): void {
    const body = e instanceof Refused ? e.body : null;
    const message = e instanceof Error ? e.message : String(e);
    if (body?.code === 'conflict') this.problems.set(d.id, { kind: 'conflict', message, current: body.current ?? null });
    else if (body?.code === 'not_found') this.problems.set(d.id, { kind: 'conflict', message, current: null });
    else if (!body || body.code === 'busy' || body.code === 'server_error') {
      const n = this.failures.get(d.id) ?? 0;
      this.failures.set(d.id, n + 1);
      this.problems.set(d.id, { kind: 'retry', message });
      this.schedule(d.id, RETRY_MS[Math.min(n, RETRY_MS.length - 1)]!);
    } else this.problems.set(d.id, { kind: 'fix', message });
    this.changed(d);
  }

  private dropIfDone(d: Draft): boolean {
    if (!d.closed || d.rev !== d.savedRev || this.running.has(d.id)) return false;
    this.discard(d.id);
    return true;
  }

  private schedule(id: string, ms: number): void {
    this.cancel(id);
    this.timers.set(
      id,
      setTimeout(() => {
        this.timers.delete(id);
        void this.run(id);
      }, ms),
    );
  }

  private cancel(id: string): void {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
  }

  private store(d: Draft): void {
    this.storageFull = !this.deps.storage.set(PREFIX + d.id, d);
  }

  private changed(d: Draft): void {
    this.store(d);
    this.deps.onChange(d.id);
  }
}
