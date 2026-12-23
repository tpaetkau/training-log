/** Legs of endurance sessions and stair repeats, and how they add up to the session. */
import type { Row } from '../../../shared/schema';
import type { SessionType } from '../labels';
import { blankRow } from './rows';
import { ulid } from './ulid';

export type Leg = Row<'EnduranceLegs'>;
type Session = Row<'Sessions'>;
type Mode = NonNullable<Leg['mode']>;

/** The legs a new session of each type starts with. Types not listed have none. */
export const LEG_MODES_FOR: Partial<Record<SessionType, Mode[]>> = {
  run: ['run'],
  trail_run: ['run'],
  hike: ['hike'],
  alpine: ['hike'],
  bike: ['bike'],
  ski: ['ski'],
  run_bike: ['run', 'bike'],
};

export const MODE_LABEL: Record<Mode, string> = { run: 'Run', bike: 'Bike', hike: 'Hike', stairs: 'Stairs', ski: 'Ski', other: 'Other' };

export const isEndurance = (type: SessionType) => type in LEG_MODES_FOR;

export function newLeg(mode: Mode, order: number, from: Partial<Leg> = {}): Leg {
  return { ...blankRow('EnduranceLegs'), ...from, id: ulid(), mode, order };
}

export function firstLegs(type: SessionType): Leg[] {
  return (LEG_MODES_FOR[type] ?? []).map((mode, i) => newLeg(mode, i + 1));
}

export function sumOf(legs: readonly Leg[], key: 'duration_min' | 'distance_km' | 'vert_m' | 'floors'): number | null {
  const known = legs.map((l) => l[key]).filter((n): n is number => n !== null);
  return known.length ? Math.round(known.reduce((a, b) => a + b, 0) * 100) / 100 : null;
}

/**
 * Keep an endurance session and its legs in step. With one leg, Tyler fills in the session and the leg
 * copies it. With more, he fills in the legs and the session is their total. Distance and vert only
 * count when there was no watch.
 */
export function syncLegs(session: Session, legs: readonly Leg[]): { session: Partial<Session>; legs: Leg[] } {
  const noWatch = session.no_watch === true;
  let next = legs.map((l, i) => ({ ...l, order: i + 1, ...(noWatch ? {} : { distance_km: null, vert_m: null }) }));
  if (next.length === 1) {
    const mode = LEG_MODES_FOR[session.session_type!];
    next = [
      {
        ...next[0]!,
        mode: mode?.length === 1 ? mode[0]! : next[0]!.mode,
        duration_min: session.duration_min,
        distance_km: noWatch ? session.distance_km : null,
        vert_m: noWatch ? session.vert_m : null,
      },
    ];
    return { session: {}, legs: next };
  }
  if (!next.length) return { session: {}, legs: next };
  return {
    session: {
      duration_min: sumOf(next, 'duration_min'),
      distance_km: noWatch ? sumOf(next, 'distance_km') : null,
      vert_m: noWatch ? sumOf(next, 'vert_m') : null,
    },
    legs: next,
  };
}

/** Vert of a stair repeat: floors times floor height when floors are given, else what Tyler entered. */
export function stairVert(leg: Leg, floorHeight: number): number | null {
  return leg.floors === null ? leg.vert_m : Math.round(leg.floors * floorHeight * 10) / 10;
}

export function describeStairs(leg: Leg): string {
  return [
    leg.floors === null ? null : `${leg.floors} floors`,
    leg.steps === null ? null : `${leg.steps} steps`,
    leg.vert_m === null ? null : `${leg.vert_m} m`,
    leg.duration_min === null ? null : `${leg.duration_min} min`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** Take a leg out. When one is left, the session takes over that leg's numbers. */
export function removeLeg(legs: readonly Leg[], id: string): { session: Partial<Session>; legs: Leg[] } {
  const left = legs.filter((l) => l.id !== id);
  const only = left.length === 1 ? left[0]! : null;
  return { session: only ? { duration_min: only.duration_min, distance_km: only.distance_km, vert_m: only.vert_m } : {}, legs: left };
}
