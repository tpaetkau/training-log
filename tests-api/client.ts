/** Calls the deployed TEST API. Never the real one: see the checks below and in api.test.ts. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ActionName, Actions, ApiErrorBody, ApiResponse } from '../shared/api';

const root = join(import.meta.dirname, '..');
const infoFile = join(root, 'apps-script/.sheets.local.json');
const tokenFile = join(root, '.env.test.local');

function load(): { url: string; token: string } {
  const info = existsSync(infoFile) ? JSON.parse(readFileSync(infoFile, 'utf8')) : {};
  const url: string | undefined = info.test?.apiUrl;
  if (!url) throw new Error('No TEST API yet. Run: npm run gas:deploy -- test');
  if (url === info.prod?.apiUrl) throw new Error('The TEST API URL is the real one. Stopping.');
  const token = existsSync(tokenFile) ? /^TEST_API_TOKEN=(\S+)\s*$/m.exec(readFileSync(tokenFile, 'utf8'))?.[1] : undefined;
  if (!token) {
    throw new Error('No TEST token. In training-log-db-TEST choose Training Log > Show API token, and save it in .env.test.local as TEST_API_TOKEN=...');
  }
  return { url, token };
}

export const config = load();

export async function post(body: string, contentType = 'text/plain;charset=utf-8'): Promise<{ response: Response; json: any }> {
  const response = await fetch(config.url, { method: 'POST', headers: { 'Content-Type': contentType }, body });
  const text = await response.text();
  try {
    return { response, json: JSON.parse(text) };
  } catch {
    throw new Error(`Not JSON (HTTP ${response.status}): ${text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 300)}`);
  }
}

export async function call<A extends ActionName>(action: A, payload: Actions[A]['payload']): Promise<ApiResponse<Actions[A]['data']>> {
  return (await post(JSON.stringify({ token: config.token, action, payload }))).json;
}

export async function ok<A extends ActionName>(action: A, payload: Actions[A]['payload']): Promise<Actions[A]['data']> {
  const r = await call(action, payload);
  if (!r.ok) throw new Error(`${action} failed: ${JSON.stringify(r.error)}`);
  return r.data;
}

export async function fail<A extends ActionName>(action: A, payload: Actions[A]['payload']): Promise<ApiErrorBody> {
  const r = await call(action, payload);
  if (r.ok) throw new Error(`${action} should have failed`);
  return r.error;
}
