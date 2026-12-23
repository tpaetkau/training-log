/** The API URL and token. They live on the device only, never in the repo. */
import { browserStorage, type KeyValue } from './storage';

export interface Connection {
  url: string;
  token: string;
  /** Name of the Sheet, from ping. */
  sheet: string;
}

const device = () => browserStorage('tl:');
const KEY = 'connection';

export function loadConnection(): Connection | null {
  return device().get<Connection>(KEY);
}

export function storeConnection(c: Connection): boolean {
  return device().set(KEY, c);
}

/** Everything the app ever stored on this phone, for every Sheet, except choices like the beep volume. */
export function forgetEverything(): void {
  for (const key of device().keys('')) if (key !== 'prefs') device().remove(key);
}

/** Storage for one Sheet's data. Drafts made against the TEST Sheet can never reach the real one. */
export function sheetStorage(c: Connection): KeyValue {
  let hash = 5381;
  for (const ch of c.url) hash = ((hash * 33) ^ ch.charCodeAt(0)) >>> 0;
  return browserStorage(`tl:${hash.toString(36)}:`);
}

/** Only Apps Script addresses, so a mistyped or malicious URL never receives the token. */
export function checkUrl(input: string, pageHost = location.hostname): { url: string } | { error: string } {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return { error: 'That is not a full web address. It starts with https://script.google.com/' };
  }
  const local = pageHost === 'localhost' && url.protocol === 'http:' && url.hostname === 'localhost';
  if (!local) {
    if (url.protocol !== 'https:' || url.hostname !== 'script.google.com') return { error: 'The address must start with https://script.google.com/' };
    if (url.pathname.endsWith('/dev')) return { error: 'This is the test address of the script. Use the one that ends in /exec' };
    if (!/^\/macros\/s\/[\w-]+\/exec$/.test(url.pathname)) return { error: 'The address must end in /exec' };
  }
  return { url: url.origin + url.pathname };
}
