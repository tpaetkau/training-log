/** What every timer does as it starts: keep the screen on, and say once how to hear the beeps. */
import { prefs, setPref } from './core/prefs';
import { stayAwake } from './core/wake';
import { say } from './state';

export function readyPhone(): void {
  const hinting = !prefs.value.hinted && prefs.value.volume !== 'off';
  // Not at the same time as the other hint, or he would only see one of them.
  stayAwake(true, () => setTimeout(() => say('This phone may turn its screen off. In the iPhone’s Settings, set Auto-Lock to Never while you train.'), hinting ? 9000 : 0));
  if (!hinting) return;
  setPref({ hinted: true });
  say('Turn silent mode off to hear the beeps. They play over your music.');
}
