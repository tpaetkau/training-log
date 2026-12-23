import { describe, expect, it } from 'vitest';
import { Countdown, cuesOf, holdPhases, showClock, totalSeconds, type Phase } from '../src/core/timer';

const T0 = 1_000_000;
const rest = (seconds: number): Phase => ({ kind: 'rest', seconds });
const work = (seconds: number): Phase => ({ kind: 'work', seconds });
const heard = (phase: Phase) => cuesOf(phase).map((c) => `${c.at / 1000} ${c.sound}`);

/** Run a countdown the way the screen does: a look every 100 ms, sound scheduled 250 ms ahead. */
function listen(phases: Phase[], act: Record<number, (c: Countdown, now: number) => void> = {}) {
  const c = new Countdown(phases, T0);
  const out: string[] = [];
  for (let ms = 0; ms <= 400_000 && !c.done; ms += 100) {
    act[ms]?.(c, T0 + ms);
    c.advance(T0 + ms);
    for (const q of c.cues(T0 + ms, 250)) out.push(`${(q.at - T0) / 1000} ${q.sound} ${q.into}`);
  }
  return out;
}

describe('what is heard', () => {
  it('a long rest: a warning at 10, then 3, 2, 1, go', () => {
    expect(heard(rest(120))).toEqual(['110 warn', '117 count', '118 count', '119 count', '120 go']);
    expect(cuesOf(rest(120)).every((c) => c.into === 'work')).toBe(true);
  });
  it('a hold ends the same way, with a stop and the lower pitch', () => {
    expect(heard(work(45))).toEqual(['35 warn', '42 count', '43 count', '44 count', '45 stop']);
    expect(cuesOf(work(45)).every((c) => c.into === 'rest')).toBe(true);
  });
  it('no warning in phases under 15 seconds', () => {
    expect(heard(rest(14))[0]).toBe('11 count');
    expect(heard(rest(15))[0]).toBe('5 warn');
    expect(heard(work(7))).toEqual(['4 count', '5 count', '6 count', '7 stop']);
  });
  it('in a 3-second rest the stop tone replaces the 3', () => {
    expect(heard(rest(3))).toEqual(['1 count', '2 count', '3 go']);
    expect(heard(rest(1))).toEqual(['1 go']);
    expect(listen([work(7), rest(3), work(7)]).slice(3, 8)).toEqual(['7 stop rest', '8 count work', '9 count work', '10 go work', '14 count rest']);
  });
  it('gives each cue exactly once, in order, whatever the timing of the looks', () => {
    const all = listen([{ kind: 'ready', seconds: 10 }, work(20), rest(30)]);
    expect(all).toEqual(['7 count work', '8 count work', '9 count work', '10 go work', '20 warn rest', '27 count rest', '28 count rest', '29 count rest', '30 stop rest', '50 warn work', '57 count work', '58 count work', '59 count work', '60 go work']);
  });
});

describe('what is seen', () => {
  it('counts whole seconds and names the stage', () => {
    const c = new Countdown([rest(60)], T0);
    const at = (s: number) => {
      const { left, stage } = c.view(T0 + s * 1000);
      return [left, stage];
    };
    expect([at(0), at(0.5), at(49.9), at(50), at(56.9), at(57), at(59.9)]).toEqual([[60, 'calm'], [60, 'calm'], [11, 'calm'], [10, 'warn'], [4, 'warn'], [3, 'count'], [1, 'count']]);
    c.advance(T0 + 65_000);
    expect(c.view(T0 + 65_000)).toMatchObject({ phase: null, left: 0, over: 5 });
  });
  it('flags the first second of the next phase', () => {
    const c = new Countdown([rest(5), work(5)], T0);
    expect(c.view(T0).fresh).toBe(false);
    c.advance(T0 + 5200);
    expect(c.view(T0 + 5200)).toMatchObject({ index: 1, left: 5, fresh: true });
    expect(c.view(T0 + 6100).fresh).toBe(false);
  });
});

describe('interruptions', () => {
  it('pause and resume lose no time and repeat no beep', () => {
    const cues = listen([rest(20)], { 5000: (c, now) => c.pause(now), 9000: (c, now) => c.resume(now) });
    expect(cues).toEqual(['14 warn work', '21 count work', '22 count work', '23 count work', '24 go work']);
  });
  it('skip ends a phase and tells how long it lasted', () => {
    const c = new Countdown([work(30), rest(60)], T0);
    expect(c.skip(T0 + 12_700)).toBe(12);
    expect(c.view(T0 + 12_700)).toMatchObject({ index: 1, left: 60 });
    c.pause(T0 + 20_000);
    expect(c.skip(T0 + 90_000)).toBe(7); // paused time doesn't count
    expect(c.done).toBe(true);
  });
  it('30 more seconds move every cue that is left', () => {
    expect(listen([rest(20)], { 12_000: (c, now) => c.extend(now, 30) })).toEqual(['10 warn work', '40 warn work', '47 count work', '48 count work', '49 count work', '50 go work']);
  });
  it('after a jump in time it is where it should be, without old beeps', () => {
    const c = new Countdown([work(10), rest(5), work(30)], T0);
    c.cues(T0, 250);
    expect(c.advance(T0 + 27_000)).toEqual([0, 1]);
    expect(c.view(T0 + 27_000)).toMatchObject({ index: 2, left: 18 });
    expect(c.cues(T0 + 27_000, 250)).toEqual([]);
    expect(c.cues(T0 + 34_900, 250)).toHaveLength(1);
  });
});

it('a one-sided hold gets ready again for the other side', () => {
  expect(holdPhases(45, ['left', 'right']).map((p) => `${p.kind} ${p.seconds} ${p.label}`)).toEqual(['ready 10 left', 'work 45 left', 'ready 10 right', 'work 45 right']);
  expect(totalSeconds(holdPhases(60))).toBe(70);
  expect([showClock(0), showClock(75), showClock(600)]).toEqual(['0:00', '1:15', '10:00']);
});
