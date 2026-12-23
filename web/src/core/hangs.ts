/** Hangboard presets and wording. */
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

export const HANDS_LABEL: Record<NonNullable<Hang['hands']>, string> = { both: 'Both', left: 'Left', right: 'Right' };

/** Common starting points. Tyler's own last numbers replace them once he has some. */
const PRESETS: Record<Protocol, Partial<Hang>> = {
  max_hang: { edge_mm: 20, grip: 'half_crimp', hang_s: 10, rest_s: 180, reps: 1, sets: 5 },
  repeaters: { edge_mm: 20, grip: 'half_crimp', hang_s: 7, rest_s: 3, reps: 6, sets: 3 },
  min_edge: { edge_mm: 12, grip: 'half_crimp', hang_s: 10, rest_s: 180, reps: 1, sets: 5 },
  density: { edge_mm: 20, grip: 'half_crimp', hang_s: 30, rest_s: 120, reps: 1, sets: 3 },
  other: {},
};

const COPIED = ['edge_mm', 'grip', 'hands', 'added_load_kg', 'hang_s', 'rest_s', 'reps', 'sets'] as const;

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
