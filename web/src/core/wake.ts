/** Keeps the screen on while a timer runs. Home Screen apps can do this from iOS 18.4. */
let wanted = false;
let lock: WakeLockSentinel | null = null;
let onFail: (() => void) | null = null;

async function ask(): Promise<void> {
  if (!wanted || lock || document.visibilityState !== 'visible') return;
  try {
    if (!('wakeLock' in navigator)) throw new Error('not supported');
    const got = await navigator.wakeLock.request('screen');
    if (!wanted) return void got.release();
    lock = got;
    got.addEventListener('release', () => (lock = null));
  } catch {
    onFail?.();
    onFail = null; // once is enough
  }
}

export function stayAwake(on: boolean, failed?: () => void): void {
  wanted = on;
  if (failed && on) onFail ??= failed;
  if (on) void ask();
  else {
    void lock?.release().catch(() => {});
    lock = null;
  }
}

// The system lets go whenever the app is hidden.
document.addEventListener('visibilitychange', () => void ask());
