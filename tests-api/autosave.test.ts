/** The app's own client and autosave engine against the real TEST API. */
import { expect, it } from 'vitest';
import type { AnyRow, SavedUnit } from '../shared/api';
import { makeCall, NoAnswer } from '../web/src/data/api';
import { Drafts } from '../web/src/data/drafts';
import type { KeyValue } from '../web/src/data/storage';
import { config } from './client';

it('autosave survives a lost answer on the real Sheet', async () => {
  const call = makeCall(config);
  expect((await call('ping', {})).sheet).toMatch(/-TEST$/);

  const data = new Map<string, unknown>();
  const storage: KeyValue = {
    get: <T>(k: string) => (data.get(k) as T | undefined) ?? null,
    set: (k, v) => (data.set(k, structuredClone(v)), true),
    remove: (k) => void data.delete(k),
    keys: (p) => [...data.keys()].filter((k) => k.startsWith(p)),
  };
  let loseAnswer = true;
  const saved: SavedUnit[] = [];
  const drafts = new Drafts({
    storage,
    async save(payload) {
      const unit = await call('save', payload);
      if (loseAnswer) throw new NoAnswer('lost');
      return unit;
    },
    restore: (tab, id, updated_at) => call('setDeleted', { tab, id, updated_at, deleted: false }),
    onSaved: (_tab, unit) => saved.push(unit),
    onChange: () => {},
  });

  const id = `it${Date.now().toString(36)}-auto`;
  const row: AnyRow = { id, date: '2020-01-01', session_type: 'mobility', updated_at: null };
  drafts.open('Sessions', row);
  drafts.edit(id, { duration_min: 20, notes: "'=first" });
  await drafts.flush(id);
  expect(drafts.problem(id)?.kind).toBe('retry');

  loseAnswer = false;
  drafts.edit(id, { duration_min: 25 });
  await drafts.flush(id);
  expect(drafts.state(id)).toBe('saved');
  expect(saved.at(-1)!.row).toMatchObject({ duration_min: 25, notes: "'=first" });

  await call('setDeleted', { tab: 'Sessions', id, updated_at: saved.at(-1)!.row.updated_at as string, deleted: true });
});
