/** Hangboard presets and wording. */
import { BOARD } from '../../../shared/board';
import type { Row } from '../../../shared/schema';
import { showLoad, type LoadUnit } from '../../../shared/units';
import { blankRow } from './rows';

export type Hang = Row<'HangSets'>;
type Protocol = NonNullable<Hang['protocol']>;

export const PROTOCOL_LABEL: Record<Protocol, string> = {
  max_hang: 'Max hangs',
  repeaters: 'Repeaters',
  min_edge: 'Minimum edge',
  density: 'Density',
  low_load: 'Low load',
  other: 'Other',
};

export const GRIP_LABEL: Record<NonNullable<Hang['grip']>, string> = {
  half_crimp: 'Half crimp',
  open_hand: 'Open hand',
  full_crimp: 'Full crimp',
  three_finger_drag: 'Three-finger drag',
  pinch: 'Pinch',
  sloper: 'Sloper',
  jug: 'Jug',
};

export const FINGERS_LABEL: Record<NonNullable<Hang['fingers']>, string> = {
  four: 'Four fingers',
  front_three: 'Front three',
  back_three: 'Back three',
  front_two: 'Front two',
  middle_two: 'Middle two',
  back_two: 'Back two',
};

export const HOLD_LABEL: Record<string, string> = Object.fromEntries(BOARD.holds.map((h) => [h.no, `${h.no}: ${h.name}`]));

export const HANDS_LABEL: Record<NonNullable<Hang['hands']>, string> = { both: 'Both', left: 'Left', right: 'Right' };

/** Common starting points, on edges the board has. Tyler's own last numbers replace them once he has some. */
const MAIN_EDGE = { hold_no: 19, edge_mm: 23, fingers: 'four' as const };
const SMALL_EDGE = { hold_no: 16, edge_mm: 15, fingers: 'four' as const };
const PRESETS: Record<Protocol, Partial<Hang>> = {
  max_hang: { ...MAIN_EDGE, grip: 'half_crimp', hang_s: 10, rest_s: 180, reps: 1, sets: 5 },
  repeaters: { ...MAIN_EDGE, grip: 'half_crimp', hang_s: 7, rest_s: 3, reps: 6, sets: 3 },
  min_edge: { ...SMALL_EDGE, grip: 'half_crimp', hang_s: 10, rest_s: 180, reps: 1, sets: 5 },
  density: { ...MAIN_EDGE, grip: 'half_crimp', hang_s: 30, rest_s: 120, reps: 1, sets: 3 },
  low_load: { ...MAIN_EDGE, grip: 'open_hand', hang_s: 10, rest_s: 20, reps: 6, sets: 1, feet_on: true },
  other: {},
};

const COPIED = ['hold_no', 'fingers', 'feet_on', 'set_rest_s', 'edge_mm', 'grip', 'hands', 'added_load_kg', 'hang_s', 'rest_s', 'reps', 'sets'] as const;

/** A block for this protocol, from the last time Tyler did it, or else from the preset. */
export function presetHang(protocol: Protocol, last: Hang | undefined): Hang {
  const base: Hang = { ...blankRow('HangSets'), protocol, hands: 'both' };
  if (!last) return { ...base, ...PRESETS[protocol] };
  return { ...base, ...Object.fromEntries(COPIED.map((k) => [k, last[k]])) };
}

/** e.g. "Max hangs: 5 x 10 s, 20 mm half crimp, +20 lb". */
export function describeHang(h: Hang, unit: LoadUnit): string {
  const reps = h.reps !== null && h.reps > 1 ? `${h.reps} x ` : '';
  const load = h.added_load_kg ? showLoad(h.added_load_kg, unit) : 0;
  const work = `${h.sets === null ? '' : `${h.sets} x `}${reps}${h.hang_s === null ? '?' : h.hang_s} s`;
  const hold = [h.edge_mm === null ? null : `${h.edge_mm} mm`, h.grip ? GRIP_LABEL[h.grip].toLowerCase() : null].filter(Boolean).join(' ');
  return [
    `${h.protocol ? `${PROTOCOL_LABEL[h.protocol]}: ` : ''}${work}`,
    hold,
    load ? `${load > 0 ? '+' : ''}${load} ${unit}` : null,
    h.hands && h.hands !== 'both' ? `${h.hands} hand` : null,
  ]
    .filter(Boolean)
    .join(', ');
}
