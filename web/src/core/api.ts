/** Calls to the Apps Script API. See shared/api.ts for the contract. */
import type { ActionName, Actions, ApiErrorBody, ApiResponse } from '../../../shared/api';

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
