/**
 * Plays a recording and logs it. The voice is an <audio> element with a whole file behind it, not Web Audio
 * like the beeps: it plays in silent mode, shows on the lock screen, and has the best chance to go on there.
 */
import { signal } from '@preact/signals';
import type { AnyRow } from '../../shared/api';
import { timeNow } from './core/clock';
import { amountDone, dayFor, LOGGED_FROM_S, type Cue, type MindRow, type Program } from './core/mind';
import { prefs } from './core/prefs';
import { blankRow } from './core/rows';
import { holdScape, startScape, stopScape } from './core/soundscape';
import { ulid } from './core/ulid';
import { stayAwake } from './core/wake';
import { drafts, keepListening } from './state';
import { stopTimer } from './timers';

export interface Recording {
  sound: string;
  cues: Cue[];
}

export interface Listening {
  program: Program;
  minutes: number;
  cues: Cue[];
  /** Its row in the log. Saved once there is something to log. */
  row: string;
  audio: HTMLAudioElement;
  /** Seconds he really heard. Skipping ahead doesn't count. */
  heard: number;
}

export const listening = signal<Listening | null>(null);
export const position = signal(0);
export const paused = signal(false);

const CACHE = 'voice';
const cacheOf = async () => ('caches' in globalThis ? caches.open(CACHE).catch(() => null) : null);

/** A file from this phone, or else from the site, and then kept. */
async function file(name: string, version: string): Promise<Response> {
  const url = `./voice/${name}?v=${version}`;
  const cache = await cacheOf();
  const hit = await cache?.match(url);
  if (hit) return hit;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (cache) {
    // An older version of the same recording is of no use any more.
    for (const old of await cache.keys()) if (new URL(old.url).pathname.endsWith(`/${name}`)) await cache.delete(old);
    await cache.put(url, response.clone()).catch(() => {}); // full: it plays all the same
  }
  return response;
}

/** Fetch a recording before he taps Start, so it begins at once and plays to the end without signal. */
export async function getRecording(p: Program, minutes: number): Promise<Recording> {
  const { v } = p.files[minutes]!;
  try {
    const [sound, cues] = await Promise.all([file(`${p.id}-${minutes}.m4a`, v), file(`${p.id}-${minutes}.json`, v)]);
    return { sound: URL.createObjectURL(new Blob([await sound.arrayBuffer()], { type: 'audio/mp4' })), cues: await cues.json() };
  } catch {
    throw new Error('This recording is not on your phone yet, and it can’t be fetched right now. Check your signal and try again.');
  }
}

/** Bytes of recordings kept on this phone. */
export async function savedVoice(): Promise<number> {
  const cache = await cacheOf();
  let bytes = 0;
  for (const key of (await cache?.keys()) ?? []) bytes += (await (await cache!.match(key))!.blob()).size;
  return bytes;
}
export const forgetVoice = () => ('caches' in globalThis ? caches.delete(CACHE) : Promise.resolve(false));

const audioSession = () => (navigator as { audioSession?: { type: string } }).audioSession;

let ticker: ReturnType<typeof setInterval> | undefined;
/** The position at the last look. A jump he didn't make is sound that played while the page slept. */
let seen = 0;
let onEnd: () => void = () => {};

/** Call inside the tap on Start. Returns the id of the row it will log. */
export function startListening(p: Program, minutes: number, recording: Recording, calmBefore: number | null, done: (row: string) => void): string {
  stopTimer();
  closeListening();
  const session = audioSession();
  if (session) session.type = 'playback';
  const id = ulid();
  drafts.open('Mindfulness', {
    ...blankRow('Mindfulness'), id, date: dayFor(p.id), start_time: timeNow(), kind: p.kind, title: p.title, program: p.id, planned_min: minutes, calm_before: calmBefore,
  } as AnyRow);
  const audio = new Audio(recording.sound);
  audio.preload = 'auto';
  seen = 0;
  position.value = 0;
  paused.value = false;
  onEnd = () => done(id);
  listening.value = { program: p, minutes, cues: recording.cues, row: id, audio, heard: 0 };
  audio.addEventListener('play', () => { paused.value = false; holdScape(false); });
  // Also when a call comes in, or the phone stops the sound by itself.
  audio.addEventListener('pause', () => { if (!audio.ended) { paused.value = true; holdScape(true); } });
  audio.addEventListener('ended', () => { tick(); finishListening(); });
  void audio.play().catch(() => (paused.value = true));
  startScape(prefs.value.scape);
  stayAwake(true);
  controls(p);
  clearInterval(ticker);
  ticker = setInterval(tick, 250);
  return id;
}

/** Title and buttons for the lock screen and headphones. */
function controls(p: Program): void {
  const media = navigator.mediaSession;
  if (!media || typeof MediaMetadata === 'undefined') return;
  media.metadata = new MediaMetadata({ title: p.title, artist: 'Training Log', artwork: [{ src: './icon-512.png', sizes: '512x512', type: 'image/png' }] });
  const on = (action: MediaSessionAction, run: () => void) => {
    try {
      media.setActionHandler(action, run);
    } catch {
      // this phone doesn't know that button
    }
  };
  on('play', togglePlay);
  on('pause', togglePlay);
  on('seekbackward', () => seek(-15));
  on('seekforward', () => seek(15));
}

let kept = 0;
function tick(): void {
  const l = listening.value;
  if (!l) return clearInterval(ticker);
  const at = l.audio.currentTime;
  if (at > seen) l.heard += at - seen;
  seen = at;
  position.value = at;
  // If the app dies in the middle, the next start still knows about it.
  if (Math.abs(l.heard - kept) >= 5) keepListening({ row: drafts.get(l.row)?.row ?? {}, heard: (kept = l.heard) });
}

export function togglePlay(): void {
  const l = listening.value;
  if (!l) return;
  if (l.audio.paused) void l.audio.play().catch(() => {});
  else l.audio.pause();
}

export function seek(seconds: number): void {
  const l = listening.value;
  if (!l) return;
  tick();
  l.audio.currentTime = Math.max(0, Math.min(l.minutes * 60 - 1, l.audio.currentTime + seconds));
  seen = l.audio.currentTime;
  position.value = seen;
}

/** The recording is over, or he has had enough. Logs it if there was enough of it. */
export function finishListening(): void {
  const l = listening.value;
  if (!l) return;
  tick();
  const planned = l.minutes * 60;
  // The end of the file is the end, even if the phone's clock lost a few seconds on the way.
  const heard = l.audio.ended ? Math.max(l.heard, l.heard > planned * 0.7 ? planned : 0) : l.heard;
  if (heard >= LOGGED_FROM_S) drafts.edit(l.row, amountDone(heard, planned) as Partial<MindRow> as AnyRow);
  const end = onEnd;
  closeListening();
  end();
}

/** Stop everything that sounds. */
export function closeListening(): void {
  const l = listening.value;
  if (!l) return;
  clearInterval(ticker);
  listening.value = null;
  kept = 0;
  keepListening(null);
  stopScape(); // before the pause below, which would cut it off instead of fading it
  l.audio.pause();
  URL.revokeObjectURL(l.audio.src);
  stayAwake(false);
  if (navigator.mediaSession) navigator.mediaSession.metadata = null;
  const session = audioSession();
  if (session) session.type = 'auto'; // so his music may come back
}
