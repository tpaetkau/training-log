/** A small looping picture of an exercise, and a way to a real video. */
import { useEffect, useState } from 'preact/hooks';
import { beatOf, DEMOS, loopOf, type Demo as Pictures } from '../core/demos';
import { prefs } from '../core/prefs';
import type { Exercise } from '../core/sets';
import { VIDEOS } from '../core/videos';

/** The Sheet's link, else the built-in one, else a search. */
export function videoFor(exercise: Pick<Exercise, 'id' | 'name' | 'video_url'>): string {
  // Only real web links: a cell could hold anything.
  if (/^https?:\/\/\S+$/i.test(exercise.video_url?.trim() ?? '')) return exercise.video_url!.trim();
  const known = VIDEOS[exercise.id!];
  if (known) return `https://www.youtube.com/watch?v=${known[0]}`;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`how to ${exercise.name}`)}`;
}

const still = matchMedia('(prefers-reduced-motion: reduce)');

export function Poses({ pictures, name, playing }: { pictures: Pictures; name: string; playing: boolean }) {
  const loop = loopOf(pictures.files.length);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!playing || loop.length < 2) return;
    const timer = setInterval(() => setStep((s) => (s + 1) % loop.length), beatOf(pictures.files.length));
    return () => clearInterval(timer);
  }, [playing, pictures]);
  // Reduced motion: every pose side by side, nothing moves.
  const side = still.matches && pictures.files.length > 1;
  return (
    <span class={`poses ${side ? 'side' : ''} ${pictures.drawn ? 'drawn' : ''}`} role="img" aria-label={`How to do it: ${name}`}>
      {pictures.files.map((file, i) => <img src={`./${file}`} alt="" decoding="async" class={side || loop[step] === i ? 'on' : ''} />)}
    </span>
  );
}

export function Demo({ exercise }: { exercise: Exercise }) {
  const pictures = prefs.value.demos ? DEMOS.get(exercise.id!) : undefined;
  const [playing, setPlaying] = useState(true);
  const [large, setLarge] = useState(false);
  const moves = !!pictures && pictures.files.length > 1 && !still.matches;
  const video = (
    <a class="button" href={videoFor(exercise)} target="_blank" rel="noreferrer">Watch video</a>
  );
  if (!pictures) return <div class="demo-links alone">{video}</div>;
  return (
    <div class="demo">
      <button
        type="button"
        class="demo-picture"
        aria-label={!moves ? `Picture of ${exercise.name}` : playing ? 'Pause the demo' : 'Play the demo'}
        onClick={() => (moves ? setPlaying(!playing) : setLarge(true))}
      >
        <Poses pictures={pictures} name={exercise.name!} playing={playing && !large} />
        {moves && !playing && <span class="paused" aria-hidden="true">▶</span>}
      </button>
      <div class="demo-links">
        {video}
        <button type="button" onClick={() => setLarge(true)}>Larger</button>
      </div>
      {pictures.caption && <p class="hint caption">{pictures.caption}</p>}
      {large && <DemoSheet exercise={exercise} onClose={() => setLarge(false)} />}
    </div>
  );
}

/** The pictures over the whole screen, with the video. */
export function DemoSheet({ exercise, text, onClose }: { exercise: Exercise; text?: string | null; onClose: () => void }) {
  const pictures = DEMOS.get(exercise.id!);
  return (
    <div class="sheet demo-large" role="dialog" aria-modal="true" aria-label={exercise.name!}>
      <header class="top">
        <h1>{exercise.name}</h1>
        <button type="button" class="quiet" onClick={onClose}>Close</button>
      </header>
      <main>
        {pictures && <Poses pictures={pictures} name={exercise.name!} playing />}
        {pictures?.caption && <p class="hint">{pictures.caption}</p>}
        {text && <p>{text}</p>}
        <a class="button" href={videoFor(exercise)} target="_blank" rel="noreferrer">Watch video</a>
      </main>
    </div>
  );
}
