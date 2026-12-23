import type { AnyRow } from '../../../shared/api';
import { gradesOf, systemFor, type GradeSystem } from '../../../shared/grades';
import { describeClimb, DISCIPLINE_LABEL, RESULT_LABEL, summarize, withGrade, type Climb } from '../core/climbs';
import { blankRow } from '../core/rows';
import { plannedClimb } from '../core/plan';
import { bouldersAt, drafts, history, itemsOf, locations, setting, type Session } from '../state';
import { Field, Select, Stepper, TextField } from '../ui/fields';
import { RowLog } from '../ui/row-log';

const systemAt = (place: string | null) => (d: Climb['discipline']): GradeSystem =>
  systemFor(d ?? 'lead', setting('route_grade_system') as GradeSystem, bouldersAt(place));

const ANGLES = { slab: 'Slab', vertical: 'Vertical', overhang: 'Overhang', roof: 'Roof' };

export function ClimbingPanel({ session, rows }: { session: Session; rows: Climb[] }) {
  const wall = locations.value.find((l) => l.id === session.location_id)?.wall_height_m ?? null;
  const systemOf = systemAt(session.location_id);
  const total = summarize(rows);
  const planned = itemsOf(session.plan_session_id).filter((i) => i.item_type === 'climb');

  function suggest(): Climb {
    const last = rows[rows.length - 1] ?? (history.value.find((h) => h.session.id !== session.id && h.children.ClimbEntries?.length)?.children.ClimbEntries!.at(-1) as Climb | undefined);
    const discipline = last?.discipline ?? (session.session_type === 'climb_outdoor' ? 'lead' : 'top_rope');
    const system = systemOf(discipline);
    const grade = rows.length && last?.grade_system === system ? last.grade : null;
    const next: Climb = { ...blankRow('ClimbEntries'), discipline, ...withGrade(grade, system), result: 'send', attempts: 1, laps: 1, height_m: discipline === 'boulder' ? null : wall };
    const target = planned[rows.length];
    return target ? plannedClimb(next, target, setting('route_grade_system') as GradeSystem, bouldersAt(session.location_id)) : next;
  }

  return (
    <section>
      <h2>Routes and problems</h2>
      {rows.length > 0 && (
        <dl class="summary">
          <div><dt>Climbs</dt><dd>{total.climbs}</dd></div>
          <div><dt>Laps</dt><dd>{total.laps}</dd></div>
          <div><dt>Sends</dt><dd>{total.sends}</dd></div>
          {total.hardest.length > 0 && <div><dt>Hardest</dt><dd>{total.hardest.join(', ')}</dd></div>}
          {total.vert !== null && <div><dt>About</dt><dd>{total.vert} m</dd></div>}
        </dl>
      )}
      <div class="card">
        <RowLog
          noun="climb"
          {...(planned.length ? { total: planned.length } : {})}
          rows={rows}
          suggest={suggest}
          mark={(c) => c.grade ?? '–'}
          describe={(c) => [c.route_name, describeClimb(c)].filter(Boolean).join(': ')}
          quick={{ label: '+1 lap', change: (c) => ({ laps: (c.laps ?? 1) + 1 }) }}
          onChange={(next) => drafts.edit(session.id!, {}, { ClimbEntries: next.map((c, i) => ({ ...c, order: i + 1 })) as AnyRow[] })}
          editor={(c, set) => (
            <>
              <Select
                label="Style"
                options={DISCIPLINE_LABEL}
                value={c.discipline}
                onChange={(d) => {
                  if (!d) return;
                  const system = systemOf(d);
                  set({ discipline: d, height_m: d === 'boulder' ? null : (c.height_m ?? wall), ...(c.grade_system === system ? {} : withGrade(null, system)) });
                }}
              />
              <GradeField climb={c} system={systemOf(c.discipline)} onChange={(g) => set(g)} />
              <Select label="Result" blank="Not recorded" options={RESULT_LABEL} value={c.result} onChange={(r) => set({ result: r, ...(r === 'flash' || r === 'onsight' ? { attempts: 1 } : {}) })} />
              <div class="pair">
                <Stepper label="Attempts" whole value={c.attempts} onChange={(v) => set({ attempts: v })} />
                <Stepper label="Laps" whole value={c.laps} onChange={(v) => set({ laps: v })} />
              </div>
              <details>
                <summary>Name, color, wall and height</summary>
                <div class="stack">
                <div class="pair">
                  <TextField label="Hold color" value={c.hold_color} onChange={(v) => set({ hold_color: v })} />
                  <TextField label="Wall" value={c.wall} onChange={(v) => set({ wall: v })} />
                </div>
                <TextField label="Route name" value={c.route_name} onChange={(v) => set({ route_name: v })} />
                <div class="pair">
                  <Select label="Angle" blank="Not recorded" options={ANGLES} value={c.angle} onChange={(v) => set({ angle: v })} />
                  <Stepper label="Height (m)" value={c.height_m} onChange={(v) => set({ height_m: v })} />
                </div>
                </div>
              </details>
            </>
          )}
        />
      </div>
    </section>
  );
}

const OTHER = '…';

/** A grade from the list, with one-step buttons on both sides. "Other" takes any text. */
function GradeField({ climb, system, onChange }: { climb: Climb; system: GradeSystem; onChange: (change: Partial<Climb>) => void }) {
  // Climbs logged in another system keep it until the grade is changed.
  const used = climb.grade_system && climb.grade_system !== 'other' ? climb.grade_system : system;
  const list = gradesOf(used);
  const other = climb.grade_system === 'other';
  const at = climb.grade === null ? -1 : list.indexOf(climb.grade);
  const middle = Math.floor(list.length / 3);
  const step = (by: number) => onChange(withGrade(list[at === -1 ? middle : Math.min(list.length - 1, Math.max(0, at + by))]!, used));
  return (
    <>
      <Field label="Grade">
        {(id) => (
          <div class="stepper">
            <button type="button" aria-label="Easier grade" onClick={() => step(-1)}>−</button>
            <select
              id={id}
              value={other ? OTHER : (climb.grade ?? '')}
              onChange={(e) => {
                const v = e.currentTarget.value;
                onChange(v === OTHER ? { grade: '', grade_system: 'other', grade_index: null } : withGrade(v || null, used));
              }}
            >
              <option value="">No grade</option>
              {list.map((g) => <option value={g}>{g}</option>)}
              <option value={OTHER}>Other…</option>
            </select>
            <button type="button" aria-label="Harder grade" onClick={() => step(1)}>+</button>
          </div>
        )}
      </Field>
      {other && <TextField label="Grade as written" value={climb.grade} placeholder="e.g. 5.10+ or blue" onChange={(v) => onChange({ grade: v ?? '', grade_system: 'other', grade_index: null })} />}
    </>
  );
}
