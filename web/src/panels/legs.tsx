import { describeStairs, MODE_LABEL, newLeg, removeLeg, stairVert, sumOf, type Leg } from '../core/legs';
import { editSession, locations, setting, type Session } from '../state';
import { NumberField, Select, Stepper, TextField } from '../ui/fields';
import { LoadStepper } from '../ui/load';
import { RowLog } from '../ui/row-log';

/** Stair repeats: one row each. */
export function StairsPanel({ session, rows }: { session: Session; rows: Leg[] }) {
  const place = locations.value.find((l) => l.id === session.location_id);
  const height = place?.floor_height_m ?? Number(setting('default_floor_height_m'));
  const vert = sumOf(rows, 'vert_m');
  const withVert = (leg: Leg): Leg => ({ ...leg, vert_m: stairVert(leg, height) });
  return (
    <section>
      <h2>Repeats</h2>
      {rows.length > 0 && (
        <dl class="summary">
          <div><dt>Repeats</dt><dd>{rows.length}</dd></div>
          {sumOf(rows, 'floors') !== null && <div><dt>Floors</dt><dd>{sumOf(rows, 'floors')}</dd></div>}
          {vert !== null && <div><dt>Vert</dt><dd>{vert} m</dd></div>}
        </dl>
      )}
      <div class="card">
        <RowLog
          noun="repeat"
          rows={rows}
          suggest={() => {
            const last = rows[rows.length - 1];
            return withVert({ ...newLeg('stairs', rows.length + 1, last ? { floors: last.floors, steps: last.steps, vert_m: last.vert_m, duration_min: last.duration_min, pack_kg: last.pack_kg } : { floors: place?.floors ?? null }), id: null });
          }}
          describe={(l) => describeStairs(l) || 'Nothing entered'}
          missing={(l) => (l.floors === null && l.steps === null && l.vert_m === null ? 'Enter floors, steps or vert first.' : null)}
          onChange={(next) => editSession(session.id!, {}, next)}
          editor={(l, set) => (
            <>
              <div class="pair">
                <Stepper label="Floors" whole value={l.floors} onChange={(v) => set({ floors: v, vert_m: stairVert({ ...l, floors: v, vert_m: null }, height) })} />
                <Stepper label="Steps" whole step={10} value={l.steps} onChange={(v) => set({ steps: v })} />
              </div>
              {l.floors === null ? (
                <NumberField label="Vert (m)" value={l.vert_m} onChange={(v) => set({ vert_m: v })} />
              ) : (
                <p class="hint">{l.vert_m} m: {l.floors} floors of {height} m</p>
              )}
              <div class="pair">
                <Stepper label="Time (min)" value={l.duration_min} onChange={(v) => set({ duration_min: v })} />
                <LoadStepper label="Pack" kg={l.pack_kg} onChange={(kg) => set({ pack_kg: kg })} />
              </div>
            </>
          )}
        />
      </div>
    </section>
  );
}

/** Runs, rides, hikes and combos. One leg shares its numbers with the session; more legs add up to it. */
export function LegsPanel({ session, rows }: { session: Session; rows: Leg[] }) {
  const set = (id: string, change: Partial<Leg>) => editSession(session.id!, {}, rows.map((l) => (l.id === id ? { ...l, ...change } : l)));
  const several = rows.length > 1;
  return (
    <section>
      {several && <h2>Legs</h2>}
      {rows.map((leg, i) => (
        <article class={several ? 'card padded' : 'stack'} key={leg.id}>
          {several && (
            <>
              <Select label={`Leg ${i + 1}`} options={MODE_LABEL} value={leg.mode} onChange={(m) => m && set(leg.id!, { mode: m })} />
              <NumberField label="Leg time (min)" value={leg.duration_min} onChange={(v) => set(leg.id!, { duration_min: v })} />
              {session.no_watch && (
                <div class="pair">
                  <NumberField label="Leg distance (km)" value={leg.distance_km} onChange={(v) => set(leg.id!, { distance_km: v })} />
                  <NumberField label="Leg vert (m)" value={leg.vert_m} onChange={(v) => set(leg.id!, { vert_m: v })} />
                </div>
              )}
            </>
          )}
          <LoadStepper label="Pack" kg={leg.pack_kg} onChange={(kg) => set(leg.id!, { pack_kg: kg })} />
          <TextField label="Terrain" value={leg.terrain} placeholder="Road, trail, snow…" onChange={(v) => set(leg.id!, { terrain: v })} />
          {several && (
            <button
              type="button"
              class="quiet"
              onClick={() => {
                const left = removeLeg(rows, leg.id!);
                editSession(session.id!, left.session, left.legs);
              }}
            >
              Remove leg {i + 1}
            </button>
          )}
        </article>
      ))}
      <button type="button" onClick={() => editSession(session.id!, {}, [...rows, newLeg(rows[rows.length - 1]?.mode ?? 'other', rows.length + 1)])}>
        {rows.length ? 'Add another leg' : 'Add pack and terrain'}
      </button>
    </section>
  );
}
