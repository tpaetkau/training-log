/**
 * API token (SPEC.md 3.1): at least 32 random bytes, kept in Script Properties, never in the repo.
 *
 * Apps Script has no crypto.getRandomValues. The entropy source is Utilities.getUuid()
 * (random v4 UUIDs, 122 random bits each). Four of them give 488 bits, hashed with
 * SHA-256 down to 32 bytes and encoded base64url (43 characters).
 */
const TOKEN_PROPERTY = 'API_TOKEN';

function props(): GoogleAppsScript.Properties.Properties {
  return PropertiesService.getScriptProperties();
}

export function generateToken(): string {
  const seed = [0, 1, 2, 3].map(() => Utilities.getUuid()).join(':');
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed, Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

export function getToken(): string | null {
  return props().getProperty(TOKEN_PROPERTY);
}

/** Returns the existing token, creating one if none exists. */
export function ensureToken(): { token: string; created: boolean } {
  const existing = getToken();
  if (existing) return { token: existing, created: false };
  const token = generateToken();
  props().setProperty(TOKEN_PROPERTY, token);
  return { token, created: true };
}

/** Replaces the token. The old one stops working at once. */
export function replaceToken(): string {
  const token = generateToken();
  props().setProperty(TOKEN_PROPERTY, token);
  return token;
}

/** Compare without returning early, so response time doesn't leak how much of a guess was right. */
export function tokensMatch(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
