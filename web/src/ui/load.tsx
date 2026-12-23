import { LOAD_STEP, showLoad, storeLoad } from '../../../shared/units';
import { loadUnit } from '../state';
import { Stepper } from './fields';

/** A load in Tyler's unit, stored in kg. `added` is for body-weight work: extra weight, or assistance below zero. */
export function LoadStepper(props: { kg: number | null; onChange: (kg: number | null) => void; added?: boolean; label?: string }) {
  const unit = loadUnit();
  const shown = props.kg === null ? null : showLoad(props.kg, unit);
  const label = props.label ?? (!props.added ? 'Load' : shown !== null && shown < 0 ? 'Assistance' : 'Added weight');
  return (
    <Stepper
      label={`${label} (${unit})`}
      value={shown}
      step={LOAD_STEP[unit]}
      {...(props.added ? { signed: true } : {})}
      onChange={(v) => props.onChange(v === null ? null : storeLoad(v, unit))}
    />
  );
}
