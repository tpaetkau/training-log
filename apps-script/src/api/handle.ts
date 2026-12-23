/**
 * One API request, start to finish: token, action, lock, writes, answer. No Google calls here, so
 * tests can run it against a fake Sheet.
 */
import type { ActionName, ApiErrorBody } from '../../../shared/api';
import { SCHEMA_VERSION } from '../../../shared/schema';
import { tokensMatch } from '../token';
import { Db, type Store } from './db';
import { ApiError } from './errors';
import { setPlanStatus } from './plan';
import { bootstrap, checkVersion, exportAll, read } from './read';
import { isRecord, save, setDeleted } from './save';
import { saveSettings } from './settings';

export interface Deps {
  token(): string | null;
  store(): Store;
  sheetName(): string;
  now(): string;
  /** Bring the Sheet up to this code's schema version. */
  upgrade(): string[];
  /** Runs fn while holding the script lock, and makes its writes permanent before letting go. */
  withLock<T>(fn: () => T): T;
  logError(e: unknown): void;
}

type Handler = (db: Db, now: string, payload: any, deps: Deps) => unknown;

const READS: Partial<Record<ActionName, Handler>> = {
  ping: (db, now, _payload, deps) => {
    checkVersion(db);
    return { sheet: deps.sheetName(), schema_version: SCHEMA_VERSION, now };
  },
  bootstrap,
  read,
  export: exportAll,
};
const WRITES: Partial<Record<ActionName, Handler>> = {
  save,
  setDeleted,
  setPlanStatus,
  saveSettings,
  upgrade: (_db, _now, _payload, deps) => {
    // On the real Sheet, Tyler does this from the menu, after making a copy.
    if (!/-TEST$/.test(deps.sheetName())) throw new ApiError('bad_request', 'Only the TEST Sheet can be upgraded this way.');
    return { log: deps.upgrade() };
  },
};

function own(handlers: Partial<Record<ActionName, Handler>>, action: unknown): Handler | undefined {
  return typeof action === 'string' && Object.prototype.hasOwnProperty.call(handlers, action) ? handlers[action as ActionName] : undefined;
}

function run(body: string, deps: Deps): unknown {
  let request: unknown;
  try {
    request = JSON.parse(body);
  } catch (_e) {
    throw new ApiError('bad_request', 'The request is not valid JSON.');
  }
  const token = isRecord(request) ? request.token : undefined;
  const expected = deps.token();
  if (!isRecord(request) || typeof token !== 'string' || !expected || !tokensMatch(token, expected)) {
    throw new ApiError('unauthorized', 'The API token is wrong or missing.');
  }

  const { action, payload = {} } = request;
  if (!isRecord(payload)) throw new ApiError('bad_request', 'payload must be an object.');
  const reader = own(READS, action);
  if (reader) return reader(new Db(deps.store()), deps.now(), payload, deps);
  const writer = own(WRITES, action);
  if (!writer) throw new ApiError('bad_request', `Unknown action: ${String(action)}.`);
  return deps.withLock(() => {
    // Read, check and stamp inside the lock, so nothing can change in between.
    const db = new Db(deps.store());
    const data = writer(db, deps.now(), payload, deps);
    db.commit();
    return data;
  });
}

export function handleRequest(body: string, deps: Deps): string {
  try {
    return JSON.stringify({ ok: true, data: run(body, deps) });
  } catch (e) {
    let error: ApiErrorBody;
    if (e instanceof ApiError) error = e.toBody();
    else {
      deps.logError(e);
      error = { code: 'server_error', message: `The server hit a problem: ${e instanceof Error ? e.message : String(e)}` };
    }
    return JSON.stringify({ ok: false, error });
  }
}
