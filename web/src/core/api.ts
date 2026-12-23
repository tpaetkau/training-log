/** Calls to the Apps Script API. See shared/api.ts for the contract. */
import type { ActionName, Actions, ApiErrorBody, ApiResponse, PlanStatusUpdate, SavedUnit, SaveTab } from '../../../shared/api';
import type { DraftTab, SavePayload } from './drafts';

/** The server may wait 20 s for its lock, so give it longer than that. */
const TIMEOUT_MS = 40000;

/** No usable answer. The server may or may not have done the work. */
export class NoAnswer extends Error {}

/** The server said no. */
export class Refused extends Error {
  constructor(readonly body: ApiErrorBody) {
    super(body.message);
  }
}

export type Call = <A extends ActionName>(action: A, payload: Actions[A]['payload']) => Promise<Actions[A]['data']>;

export function makeCall({ url, token }: { url: string; token: string }): Call {
  return async (action, payload) => {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    let answer: ApiResponse<Actions[typeof action]['data']>;
    try {
      const response = await fetch(url, {
        method: 'POST',
        // Any other content type triggers a CORS preflight, which Apps Script does not answer.
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token, action, payload }),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        signal: abort.signal,
      });
      answer = await response.json();
    } catch {
      throw new NoAnswer(navigator.onLine === false ? "You're offline." : "Can't reach the training log.");
    } finally {
      clearTimeout(timer);
    }
    if (answer.ok) return answer.data;
    throw new Refused(answer.error);
  };
}

/** Save a draft. Plan rows go through setPlanStatus, which takes nothing but the app's own columns. */
export async function saveDraft(call: Call, payload: SavePayload): Promise<SavedUnit> {
  if (payload.tab !== 'PlanSessions') return call('save', { ...payload, tab: payload.tab });
  const { id, updated_at, status, session_id, status_note } = payload.row as unknown as Required<PlanStatusUpdate>;
  const { rows } = await call('setPlanStatus', { updates: [{ id, updated_at, status, session_id, status_note }] });
  return { row: rows[0]! };
}

export function restoreRow(call: Call, tab: DraftTab, id: string, updated_at: string | null): Promise<SavedUnit> {
  return call('setDeleted', { tab: tab as SaveTab, id, updated_at, deleted: false });
}
