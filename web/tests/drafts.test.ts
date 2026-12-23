import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeApi } from '../../tests/fake-sheet';
import type { Actions, AnyRow, SavedUnit, SaveTab } from '../../shared/api';
import { NoAnswer, Refused } from '../src/core/api';
import { DEBOUNCE_MS, Drafts, type SavePayload } from '../src/core/drafts';
import { blankRow } from '../src/core/rows';
import type { KeyValue } from '../src/core/storage';

type Trouble = 'none' | 'never arrives' | 'answer lost';

function memory(): KeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: (k) => (data.has(k) ? JSON.parse(data.get(k)!) : null),
    set: (k, v) => (data.set(k, JSON.stringify(v)), true),
    remove: (k) => void data.delete(k),
    keys: (p) => [...data.keys()].filter((k) => k.startsWith(p)),
  };
}

/** Drafts wired to the real server code over a fake Sheet, with a line that can fail. */
function setup() {
  const api = makeApi();
  const storage = memory();
  const net = { trouble: 'none' as Trouble, delay: 0, sent: [] as SavePayload[] };
  const saved: SavedUnit[] = [];
  const unwrap = (r: any) => {
    if (!r.ok) throw new Refused(r.error);
    return r.data;
  };
  const make = () =>
    new Drafts({
      storage,
      async save(payload) {
        net.sent.push(structuredClone(payload));
        const { trouble, delay } = net;
        if (delay) await new Promise((r) => setTimeout(r, delay));
        if (trouble === 'never arrives') throw new NoAnswer("Can't reach the training log.");
        const answer = api.call('save', payload as Actions['save']['payload']);
        if (trouble === 'answer lost') throw new NoAnswer("Can't reach the training log.");
        return unwrap(answer);
      },
      restore: async (tab, id, updated_at) => unwrap(api.call('setDeleted', { tab: tab as SaveTab, id, updated_at, deleted: false })),
      onSaved: (_tab, unit) => saved.push(unit),
      onChange: () => {},
    });
  return { api, storage, net, saved, make, drafts: make() };
}

const NEW: AnyRow = { id: 's1', date: '2026-12-14', session_type: 'strength', updated_at: null };
const settle = (ms = DEBOUNCE_MS) => vi.advanceTimersByTimeAsync(ms);
let t: ReturnType<typeof setup>;
const inSheet = () => t.api.sheet.row('Sessions', 's1');

beforeEach(() => {
  vi.useFakeTimers();
  t = setup();
});
afterEach(() => vi.useRealTimers());

describe('autosave', () => {
  it('stores each edit on the phone at once, and saves once after a pause', async () => {
    t.drafts.open('Sessions', NEW);
    for (const notes of ['G', 'Go', 'Good']) t.drafts.edit('s1', { notes });
    expect(t.storage.get<any>('draft:s1').row.notes).toBe('Good');
    expect(t.drafts.state('s1')).toBe('unsaved');
    expect(t.net.sent).toHaveLength(0);
    await settle();
    expect(t.net.sent).toHaveLength(1);
    expect(inSheet().notes).toBe('Good');
    expect(t.drafts.state('s1')).toBe('saved');
  });

  it('saves edits made while a save is running, without a false conflict', async () => {
    t.net.delay = 3000;
    t.drafts.open('Sessions', NEW);
    t.drafts.edit('s1', { rpe: 6 });
    await settle(DEBOUNCE_MS + 1000);
    expect(t.drafts.state('s1')).toBe('saving');
    t.drafts.edit('s1', { rpe: 7 });
    await settle(20000);
    expect(inSheet().rpe).toBe(7);
    expect(t.net.sent).toHaveLength(2);
    expect(t.drafts.state('s1')).toBe('saved');
  });

  it('drops a new session nobody touched, and never sends it', async () => {
    t.drafts.open('Sessions', NEW);
    t.drafts.close('s1');
    await settle();
    expect(t.drafts.all()).toEqual([]);
    expect(t.storage.data.size).toBe(0);
    expect(t.net.sent).toEqual([]);
  });

  it('saves at once on close, then forgets the draft', async () => {
    t.drafts.open('Sessions', NEW);
    t.drafts.edit('s1', { rpe: 5 });
    t.drafts.close('s1');
    await settle(0);
    expect(inSheet().rpe).toBe(5);
    expect(t.storage.data.size).toBe(0);
    expect(t.saved.at(-1)!.row.rpe).toBe(5);
  });
});

describe('bad connections', () => {
  it('keeps the draft, says so, and retries by itself', async () => {
    t.net.trouble = 'never arrives';
    t.drafts.open('Sessions', NEW);
    t.drafts.edit('s1', { rpe: 5 });
    t.drafts.close('s1');
    await settle(0);
    expect(t.drafts.problem('s1')).toEqual({ kind: 'retry', message: "Can't reach the training log." });
    expect(t.storage.data.size).toBe(1);
    t.net.trouble = 'none';
    await settle(5000);
    expect(inSheet().rpe).toBe(5);
    expect(t.storage.data.size).toBe(0);
  });

  it('picks up unsaved drafts after the app was closed', async () => {
    t.net.trouble = 'never arrives';
    t.drafts.open('Sessions', NEW);
    t.drafts.edit('s1', { rpe: 5 });
    t.net.trouble = 'none';
    vi.clearAllTimers(); // the app is gone before the pause ends
    const next = t.make();
    expect(next.unsaved()).toHaveLength(1);
    next.flushAll();
    await settle(0);
    expect(inSheet().rpe).toBe(5);
  });

  it('carries on after a lost answer, even with new edits and a restart in between', async () => {
    t.net.trouble = 'answer lost';
    t.drafts.open('Sessions', NEW, { StrengthSets: [] });
    // A full row, as the loggers make it: blank session_id and all.
    const set = { ...(blankRow('StrengthSets') as AnyRow), id: 'a', exercise_id: 'ex-back-squat', exercise_order: 1, set_no: 1, reps: 5, load_kg: 185 * 0.45359237 };
    t.drafts.edit('s1', { rpe: 5 }, { StrengthSets: [set] });
    await settle();
    expect(inSheet().rpe).toBe(5); // it did arrive
    expect(t.drafts.state('s1')).toBe('problem');
    vi.clearAllTimers();
    t.net.trouble = 'none';
    const next = t.make();
    next.edit('s1', { rpe: 8 }, { StrengthSets: [set, { ...set, id: 'b', set_no: 2 }] });
    await settle();
    expect(next.state('s1')).toBe('saved');
    expect(inSheet().rpe).toBe(8);
    expect(t.api.sheet.rows('StrengthSets')).toHaveLength(2);
  });

  it('does not retry what cannot work, until something changes', async () => {
    t.drafts.open('Sessions', NEW);
    t.drafts.edit('s1', { rpe: 11 });
    await settle(200000);
    expect(t.drafts.problem('s1')!.kind).toBe('fix');
    expect(t.net.sent).toHaveLength(1);
    t.drafts.edit('s1', { rpe: 10 });
    await settle();
    expect(t.drafts.state('s1')).toBe('saved');
  });

  it('reports a phone that is out of space', () => {
    t.storage.set = () => false;
    t.drafts.open('Sessions', NEW);
    expect(t.drafts.storageFull).toBe(true);
  });
});

describe('new exercises', () => {
  const squat = { id: 'ex-new', name: 'Sled push', measure: 'reps', updated_at: null };
  const sets = [{ id: 'a', exercise_id: 'ex-new', exercise_order: 1, set_no: 1, reps: 5 }];
  function log() {
    t.drafts.open('Exercises', squat);
    t.drafts.edit('ex-new', {});
    t.drafts.close('ex-new');
    t.drafts.open('Sessions', NEW);
    t.drafts.edit('s1', {}, { StrengthSets: sets });
  }

  it('reach the Sheet before the sets that use them, even when slow', async () => {
    t.net.delay = 5000;
    log();
    void t.drafts.flush('s1');
    await settle(20000);
    expect(t.net.sent.map((p) => p.tab)).toEqual(['Exercises', 'Sessions']);
    expect(t.api.sheet.rows('StrengthSets')).toHaveLength(1);
  });

  it('hold the session back, on the phone, until they are saved', async () => {
    t.net.trouble = 'never arrives';
    log();
    await settle();
    expect(t.drafts.problem('s1')).toMatchObject({ kind: 'retry', message: expect.stringContaining('Sled push') });
    expect(t.net.sent.every((p) => p.tab === 'Exercises')).toBe(true);
    t.net.trouble = 'none';
    await settle(60000);
    expect(t.drafts.unsaved()).toEqual([]);
    expect(t.api.sheet.rows('StrengthSets')).toHaveLength(1);
  });
});

it('a second check-in for a day goes into the first one, when Tyler keeps his', async () => {
  t.api.ok('save', { tab: 'Checkins', row: { id: 'c1', date: '2026-12-14', energy: 2, notes: 'Early', updated_at: null } });
  t.drafts.open('Checkins', { id: 'c2', date: '2026-12-14', energy: null, notes: null, updated_at: null });
  t.drafts.edit('c2', { energy: 4 });
  await settle();
  expect(t.drafts.problem('c2')).toMatchObject({ kind: 'conflict', message: 'There is already a check-in for 2026-12-14.' });
  await t.drafts.resolve('c2', 'mine');
  const rows = t.api.sheet.rows('Checkins');
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ id: 'c1', energy: 4, notes: null });
  expect(t.drafts.unsaved()).toEqual([]);
});

describe('real conflicts', () => {
  /** Tyler has the session open while another device changes it. */
  async function conflict(change: (row: AnyRow) => void) {
    const { row } = t.api.ok('save', { tab: 'Sessions', row: { ...NEW, notes: 'First' } });
    t.drafts.open('Sessions', row);
    change(row);
    t.drafts.edit('s1', { rpe: 9 });
    await settle();
    expect(t.drafts.problem('s1')!.kind).toBe('conflict');
  }
  const elsewhere = (row: AnyRow) => void t.api.ok('save', { tab: 'Sessions', row: { ...row, notes: 'Other phone' } });

  it('never overwrites by itself', async () => {
    await conflict(elsewhere);
    t.drafts.edit('s1', { rpe: 10 });
    t.drafts.flushAll();
    await settle(200000);
    expect(inSheet()).toMatchObject({ notes: 'Other phone', rpe: null });
    expect(t.net.sent).toHaveLength(1);
    expect(t.storage.get<any>('draft:s1').row.rpe).toBe(10);
  });

  it('keeps mine', async () => {
    await conflict(elsewhere);
    await t.drafts.resolve('s1', 'mine');
    expect(inSheet()).toMatchObject({ notes: 'First', rpe: 9 });
    expect(t.drafts.state('s1')).toBe('saved');
  });

  it("takes the Sheet's", async () => {
    await conflict(elsewhere);
    await t.drafts.resolve('s1', 'theirs');
    expect(t.drafts.get('s1')).toBeUndefined();
    expect(t.saved.at(-1)!.row.notes).toBe('Other phone');
    expect(inSheet().rpe).toBeNull();
  });

  it('keeps mine after a delete elsewhere, by restoring it first', async () => {
    await conflict((row) => void t.api.ok('setDeleted', { tab: 'Sessions', id: 's1', updated_at: row.updated_at as string, deleted: true }));
    await t.drafts.resolve('s1', 'mine');
    expect(inSheet()).toMatchObject({ rpe: 9, deleted: false });
  });

  it('keeps mine after the row was removed from the Sheet by hand', async () => {
    await conflict(() => void t.api.sheet.tabs.get('Sessions')!.splice(1, 1));
    await t.drafts.resolve('s1', 'mine');
    expect(inSheet().rpe).toBe(9);
  });
});
