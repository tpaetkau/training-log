import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SEED_EXERCISES } from '../../shared/seed';
import { beatOf, DEMOS, loopOf } from '../src/core/demos';
import { notesFor } from '../src/core/sound';
import { VIDEOS } from '../src/core/videos';

const root = join(import.meta.dirname, '../public');
const files = (readdirSync(join(root, 'demos'), { recursive: true }) as string[]).filter((f) => /\.(webp|svg)$/.test(f)).map((f) => `demos/${f}`);

describe('exercise demos', () => {
  it('every seeded exercise has a picture and a video, and nothing else does', () => {
    const ids = SEED_EXERCISES.map((e) => e.id).sort();
    expect([...DEMOS.keys()].sort()).toEqual(ids);
    expect(Object.keys(VIDEOS).sort()).toEqual(ids);
  });
  it('every file listed exists, and every file is listed', () => {
    expect([...DEMOS.values()].flatMap((d) => d.files).sort()).toEqual(files.sort());
    expect(files.reduce((n, f) => n + statSync(join(root, f)).size, 0)).toBeLessThan(1.5 * 1024 * 1024);
  });
  it('carries the licences next to the pictures', () => {
    expect(readFileSync(join(root, 'demos/repdb/LICENCE.txt'), 'utf8')).toContain('Exercise data by RepDB (https://repdb.co)');
    expect(readFileSync(join(root, 'demos/guide/LICENCE.txt'), 'utf8')).toMatch(/Bryl Lim and Everkinetic[\s\S]*CC BY-SA 4\.0/);
    expect(existsSync(join(root, 'demos/repdb/premium-samples'))).toBe(false);
  });
  it('drawings contain no scripts and load nothing', () => {
    for (const f of files.filter((x) => x.endsWith('.svg'))) expect(readFileSync(join(root, f), 'utf8'), f).not.toMatch(/<script|href|url\(|on\w+=/i);
  });
  it('loops there and back', () => {
    expect([loopOf(1), loopOf(2), loopOf(3)]).toEqual([[0], [0, 1], [0, 1, 2, 1]]);
    expect([beatOf(2), beatOf(3)]).toEqual([1000, 600]);
  });
});

describe('video links', () => {
  it('are plausible YouTube ids, each used once', () => {
    const ids = Object.values(VIDEOS).map(([id]) => id);
    for (const id of ids) expect(id).toMatch(/^[\w-]{11}$/);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("prefer the Sheet's link, but only a web link, and fall back to a search", async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, length: 0 });
    const { videoFor } = await import('../src/ui/demo');
    const squat = { id: 'ex-back-squat', name: 'Back squat', video_url: null };
    expect(videoFor(squat)).toBe(`https://www.youtube.com/watch?v=${VIDEOS['ex-back-squat']![0]}`);
    expect(videoFor({ ...squat, video_url: ' https://example.com/v ' })).toBe('https://example.com/v');
    expect(videoFor({ ...squat, video_url: 'javascript:alert(1)' })).toContain('youtube.com/watch');
    expect(videoFor({ id: 'x', name: 'Sled & drag', video_url: null })).toBe('https://www.youtube.com/results?search_query=how%20to%20Sled%20%26%20drag');
    vi.unstubAllGlobals();
  });
});

it('beeps are higher before work than before rest, and go rises while stop falls', () => {
  const hz = (sound: 'warn' | 'count' | 'go' | 'stop', into: 'work' | 'rest') => notesFor({ sound, into }).map((n) => n.hz);
  expect(hz('count', 'work')[0]!).toBeGreaterThan(hz('count', 'rest')[0]!);
  const [go, stop] = [hz('go', 'work'), hz('stop', 'rest')];
  expect(go[1]!).toBeGreaterThan(go[0]!);
  expect(stop[1]!).toBeLessThan(stop[0]!);
  expect(notesFor({ sound: 'warn', into: 'work' })[0]!.length).toBeGreaterThan(4 * notesFor({ sound: 'count', into: 'work' })[0]!.length);
});
