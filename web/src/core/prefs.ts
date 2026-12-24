/** Choices that belong to this phone, not to the Sheet: sound and pictures. */
import { signal } from '@preact/signals';
import { browserStorage } from './storage';

export type Volume = 'off' | 'low' | 'medium' | 'high';
export interface Prefs {
  volume: Volume;
  demos: boolean;
  /** The silent-mode hint has been shown. */
  hinted: boolean;
  /** How long and how often he last held the stretches he picked himself. */
  stretch: { seconds: number; sets: number };
}

const store = () => browserStorage('tl:');
const DEFAULTS: Prefs = { volume: 'high', demos: true, hinted: false, stretch: { seconds: 30, sets: 1 } };

export const prefs = signal<Prefs>({ ...DEFAULTS, ...store().get<Partial<Prefs>>('prefs') });

export function setPref(change: Partial<Prefs>): void {
  prefs.value = { ...prefs.value, ...change };
  store().set('prefs', prefs.value);
}
