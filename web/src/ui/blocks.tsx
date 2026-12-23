/** Hangboard blocks, folded or open for editing. The preview and the workout editor share them. */
import { useState } from 'preact/hooks';
import { holdNo } from '../../../shared/board';
import { showLoad } from '../../../shared/units';
import type { Block } from '../core/hang-run';
import { FINGERS_LABEL, GRIP_LABEL, HANDS_LABEL, HOLD_LABEL } from '../core/hangs';
import { loadUnit } from '../state';
import { Choice, Select, Stepper, TextField, YES_NO } from './fields';
import { LoadStepper } from './load';

export const showKg = (kg: number): string => `${kg > 0 ? '+' : ''}${showLoad(kg, loadUnit())} ${loadUnit()}`;

/** e.g. "3 x 6 hangs of 7 s, 3 s rest, 3 min between sets". */
export function describeWork(b: Block): string {
  const hangs = b.reps === 1 ? `${b.hang_s} s` : `${b.reps} hangs of ${b.hang_s} s`;
  return [
    b.sets > 1 ? `${b.sets} x ${hangs}` : hangs,
    b.reps > 1 && b.rest_s ? `${b.rest_s} s rest` : null,
    b.sets > 1 && b.set_rest_s ? `${b.set_rest_s >= 60 && b.set_rest_s % 60 === 0 ? `${b.set_rest_s / 60} min` : `${b.set_rest_s} s`} between sets` : null,
  ].filter(Boolean).join(', ');
}

/** e.g. "Half crimp, front three, feet on, +20 lb". */
export function describeHold(b: Block): string {
  return [
    b.grip ? GRIP_LABEL[b.grip] : null,
    b.fingers ? FINGERS_LABEL[b.fingers].toLowerCase() : null,
    b.hands && b.hands !== 'both' ? `${HANDS_LABEL[b.hands].toLowerCase()} hand` : null,
    b.feet_on ? 'feet on' : null,
    b.added_load_kg ? showKg(b.added_load_kg) : null,
  ].filter(Boolean).join(', ');
}

export const holdName = (b: Pick<Block, 'hold_no' | 'edge_mm'>): string => (b.hold_no !== null ? `Hold ${b.hold_no}, ${holdNo(b.hold_no)?.name ?? ''}` : b.edge_mm !== null ? `${b.edge_mm} mm edge` : 'Any hold');

export function Blocks(props: { blocks: Block[]; onChange: (blocks: Block[]) => void; lastLoad?: (b: Block) => number | null }) {
  const { blocks, onChange } = props;
  const [open, setOpen] = useState<number | null>(null);
  const change = (i: number, c: Partial<Block>) => onChange(blocks.map((b, j) => (j === i ? { ...b, ...c } : b)));
  const move = (i: number, by: number) => {
    const next = [...blocks];
    next.splice(i + by, 0, ...next.splice(i, 1));
    onChange(next);
    setOpen(i + by);
  };
  return (
    <>
      {blocks.map((b, i) => {
        const last = props.lastLoad?.(b) ?? null;
        const isOpen = open === i;
        return (
          <article class="card" key={i}>
            <button type="button" class="card-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : i)}>
              <strong>{describeWork(b)}</strong>
              <span>{holdName(b)}</span>
              <span class="facts">{describeHold(b)}</span>
              {b.effort && <span class="facts">{b.effort}</span>}
            </button>
            {last !== null && last !== b.added_load_kg && (
              <button type="button" class="quiet small last-load" onClick={() => change(i, { added_load_kg: last })}>Last time {last === 0 ? 'body weight' : showKg(last)}. Use it</button>
            )}
            {isOpen && (
              <>
                <div class="editor next">
                  <Select label="Hold" options={HOLD_LABEL} blank="Any hold" value={b.hold_no === null ? null : String(b.hold_no)} onChange={(v) => change(i, { hold_no: v === null ? null : Number(v), edge_mm: v === null ? null : holdNo(Number(v))!.edge_mm })} />
                  <div class="pair">
                    <Select label="Grip" blank="Not set" options={GRIP_LABEL} value={b.grip} onChange={(v) => change(i, { grip: v })} />
                    <Select label="Fingers" blank="Not set" options={FINGERS_LABEL} value={b.fingers} onChange={(v) => change(i, { fingers: v })} />
                  </div>
                  <LoadStepper kg={b.added_load_kg} added onChange={(kg) => change(i, { added_load_kg: kg })} />
                  <div class="pair">
                    <Stepper label="Hang (s)" whole min={1} max={600} value={b.hang_s} onChange={(v) => v !== null && change(i, { hang_s: v })} />
                    <Stepper label="Rest (s)" whole max={600} value={b.rest_s} onChange={(v) => change(i, { rest_s: v })} />
                    <Stepper label="Hangs per set" whole min={1} max={50} value={b.reps} onChange={(v) => v !== null && change(i, { reps: v })} />
                    <Stepper label="Sets" whole min={1} max={20} value={b.sets} onChange={(v) => v !== null && change(i, { sets: v })} />
                    <Stepper label="Between sets (s)" whole step={15} max={1800} value={b.set_rest_s} onChange={(v) => change(i, { set_rest_s: v })} />
                    <Stepper label="After it (s)" whole step={15} max={1800} value={b.rest_after_s} onChange={(v) => change(i, { rest_after_s: v })} />
                  </div>
                  <Select label="Hands" options={HANDS_LABEL} value={b.hands} onChange={(v) => change(i, { hands: v })} />
                  <Choice label="Feet help?" hint="Then the load is unknown, so it isn’t compared with other sets" options={YES_NO} value={b.feet_on} onChange={(v) => change(i, { feet_on: !!v })} />
                  <TextField label="Cue" value={b.effort} placeholder="e.g. Stop 3 s before failure" onChange={(v) => change(i, { effort: v })} />
                </div>
                <div class="buttons">
                  <button type="button" class="quiet" disabled={i === 0} onClick={() => move(i, -1)}>Move up</button>
                  <button type="button" class="quiet" disabled={i === blocks.length - 1} onClick={() => move(i, 1)}>Move down</button>
                  <button type="button" class="quiet" disabled={blocks.length === 1} onClick={() => { onChange(blocks.filter((_, j) => j !== i)); setOpen(null); }}>Remove</button>
                </div>
              </>
            )}
          </article>
        );
      })}
      <button
        type="button"
        onClick={() => {
          const last = blocks.at(-1);
          onChange([...blocks, last ? { ...last } : { hold_no: 19, edge_mm: 23, grip: 'half_crimp', fingers: 'four', hands: 'both', feet_on: false, added_load_kg: null, hang_s: 10, rest_s: null, reps: 1, sets: 3, set_rest_s: 180, rest_after_s: null, effort: null }]);
          setOpen(blocks.length);
        }}
      >
        Add hangs
      </button>
    </>
  );
}
