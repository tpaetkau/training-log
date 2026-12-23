import { useState } from 'preact/hooks';
import type { LOCATION_TYPES } from '../../../shared/schema';
import type { SessionType } from '../labels';
import { addToLibrary, locations } from '../state';
import { Field, NumberField, Select, TextField } from './fields';

export type PlaceType = (typeof LOCATION_TYPES)[number];
export const PLACE_LABEL: Record<PlaceType, string> = {
  gym: 'Gym',
  climbing_gym: 'Climbing gym',
  crag: 'Crag',
  trail: 'Trail',
  stairwell: 'Stairwell',
  home: 'Home',
  other: 'Other',
};
const LIKELY: Partial<Record<SessionType, PlaceType>> = {
  climb_indoor: 'climbing_gym',
  climb_outdoor: 'crag',
  stairs: 'stairwell',
  strength: 'gym',
  trail_run: 'trail',
  hike: 'trail',
};
const NEW = '+';

/** Pick a place, or add one without leaving the session. */
export function PlaceField(props: { type: SessionType; value: string | null; onChange: (id: string | null) => void }) {
  const [adding, setAdding] = useState(false);
  const places = locations.value.filter((l) => !l.archived || l.id === props.value).sort((a, b) => a.name!.localeCompare(b.name!));
  return (
    <>
      <Field label="Place">
        {(id) => (
          <select
            id={id}
            value={adding ? NEW : (props.value ?? '')}
            onChange={(e) => {
              const v = e.currentTarget.value;
              setAdding(v === NEW);
              if (v !== NEW) props.onChange(v || null);
            }}
          >
            <option value="">Not set</option>
            {places.map((l) => <option value={l.id!}>{l.name}</option>)}
            <option value={NEW}>Add a place…</option>
          </select>
        )}
      </Field>
      {adding && (
        <NewPlace
          type={LIKELY[props.type] ?? 'other'}
          onDone={(id) => {
            setAdding(false);
            if (id) props.onChange(id);
          }}
        />
      )}
    </>
  );
}

export function NewPlace(props: { type: PlaceType; onDone: (id: string | null) => void }) {
  const [name, setName] = useState<string | null>(null);
  const [type, setType] = useState<PlaceType>(props.type);
  const [wall, setWall] = useState<number | null>(null);
  const [floorHeight, setFloorHeight] = useState<number | null>(null);
  const [floors, setFloors] = useState<number | null>(null);
  const climbing = type === 'climbing_gym' || type === 'crag';
  return (
    <div class="nested">
      <TextField label="Name of the place" value={name} onChange={setName} />
      <Select label="Kind of place" options={PLACE_LABEL} value={type} onChange={(t) => t && setType(t)} />
      {climbing && <NumberField label="Typical route height (m)" hint="Used to estimate how far you climbed" value={wall} max={2000} onChange={setWall} />}
      {type === 'stairwell' && (
        <div class="pair">
          <NumberField label="Floors" value={floors} whole max={300} onChange={setFloors} />
          <NumberField label="Floor height (m)" value={floorHeight} max={10} onChange={setFloorHeight} />
        </div>
      )}
      <div class="buttons">
        <button type="button" onClick={() => props.onDone(null)}>Cancel</button>
        <button
          type="button"
          class="log"
          disabled={!name?.trim()}
          onClick={() =>
            props.onDone(
              addToLibrary('Locations', {
                name: name!.trim(),
                type,
                wall_height_m: climbing ? wall : null,
                floor_height_m: type === 'stairwell' ? floorHeight : null,
                floors: type === 'stairwell' ? floors : null,
              }),
            )
          }
        >
          Add place
        </button>
      </div>
    </div>
  );
}
