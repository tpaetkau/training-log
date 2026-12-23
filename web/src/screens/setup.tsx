import { useState } from 'preact/hooks';
import { checkUrl } from '../core/connection';
import { Refused } from '../core/api';
import { connection, go, tryConnect } from '../state';
import { Field } from '../ui/fields';

/** Safari and the Home Screen app keep separate storage, so setting up in Safari would be wasted. */
const inSafariTab = (navigator as { standalone?: boolean }).standalone === false;

export function Setup() {
  const old = connection.value;
  const [url, setUrl] = useState(old?.url ?? '');
  const [token, setToken] = useState('');
  const [error, setError] = useState<{ field: 'url' | 'token' | 'form'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  /** The Sheet's menu copies the address and the token together, so one paste fills in both. */
  function fillBoth(text: string): boolean {
    const both = /^\s*(https:\/\/\S+)\s+(\S{20,})\s*$/.exec(text);
    if (!both) return false;
    setUrl(both[1]!);
    setToken(both[2]!);
    return true;
  }
  /** Pasted text replaces the old address, wherever the cursor is. */
  const onPaste = (e: ClipboardEvent) => fillBoth(e.clipboardData?.getData('text') ?? '') && e.preventDefault();

  async function submit(event: Event) {
    event.preventDefault();
    const checked = checkUrl(url);
    if ('error' in checked) return setError({ field: 'url', text: checked.error });
    if (!token.trim()) return setError({ field: 'token', text: 'Paste the token.' });
    setError(null);
    setBusy(true);
    try {
      await tryConnect(checked.url, token.trim());
      go('today', true);
    } catch (e) {
      if (e instanceof Refused && e.body.code === 'unauthorized') setError({ field: 'token', text: 'The Sheet refused this token. Copy it again.' });
      else setError({ field: 'form', text: `${(e as Error).message} Check the address and your connection.` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main class="setup">
      <h1>{old ? 'Change the connection' : 'Connect your training log'}</h1>
      {inSafariTab && (
        <div class="notice">
          <p>
            Add this page to your Home Screen first: tap Share, then Add to Home Screen. Then open it from there and connect. The Home Screen app
            can't see what you enter here.
          </p>
        </div>
      )}
      <form onSubmit={submit}>
        <Field label="API address" hint="On the Mac, in the Sheet: Training Log, then Show API token. Copy both, and paste here." error={error?.field === 'url' ? error.text : null}>
          {(id) => (
            <input id={id} type="text" inputMode="url" value={url} autocomplete="off" autocapitalize="off" spellcheck={false} onPaste={onPaste} onInput={(e) => fillBoth(e.currentTarget.value) || setUrl(e.currentTarget.value)} />
          )}
        </Field>
        <Field label="Token" error={error?.field === 'token' ? error.text : null}>
          {(id) => (
            <input id={id} type="password" value={token} autocomplete="off" onPaste={onPaste} onInput={(e) => fillBoth(e.currentTarget.value) || setToken(e.currentTarget.value)} />
          )}
        </Field>
        {error?.field === 'form' && <p class="error" role="alert">{error.text}</p>}
        <button class="primary" disabled={busy}>{busy ? 'Checking…' : 'Connect'}</button>
        {old && <button type="button" class="quiet" onClick={() => go('settings', true)}>Cancel</button>}
      </form>
      <p class="hint">Both stay on this device.</p>
    </main>
  );
}
