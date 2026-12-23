import type { AnyRow } from '../../../shared/api';
import { holdNo } from '../../../shared/board';
import { describeHang, GRIP_LABEL, HOLD_LABEL, HANDS_LABEL, presetHang, PROTOCOL_LABEL, type Hang } from '../core/hangs';
import { plannedHang } from '../core/plan';
import { drafts, history, itemsOf, loadUnit, type Session } from '../state';
import { Select, Stepper, TextField } from '../ui/fields';
import { LoadStepper } from '../ui/load';
import { RowLog } from '../ui/row-log';

const RPE = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [String(i + 1), String(i + 1)])) as Record<string, string>;

export function HangboardPanel({ session, rows }: { session: Session; rows: Hang[] }) {
  /** The last block of a protocol: today's first, then earlier sessions. */
  const last = (protocol: Hang['protocol']): Hang | undefined => {
    const today = [...rows].reverse().find((h) => h.protocol === protocol);
    if (today) return today;
    for (const { session: s, children } of history.value) {
      if (s.id === session.id) continue;
      const found = [...((children.HangSets ?? []) as Hang[])].reverse().find((h) => h.protocol === protocol);
      if (found) return found;
    }
    return undefined;
  };
  const latest = rows[rows.length - 1] ?? (history.value.find((h) => h.session.id !== session.id && h.children.HangSets?.length)?.children.HangSets!.at(-1) as Hang | undefined);
  const protocol = latest?.protocol ?? 'max_hang';
  const planned = itemsOf(session.plan_session_id).filter((i) => i.item_type === 'hang');
  const target = planned[rows.length];

  return (
    <section>
      <h2>Hangs</h2>
      <div class="card">
        <RowLog
          noun="block"
          rows={rows}
          {...(planned.length ? { total: planned.length } : {})}
          suggest={() => (target ? plannedHang(target) : presetHang(protocol, last(protocol)))}
          describe={(h) => [describeHang(h, loadUnit()), h.rpe === null ? null : `effort ${h.rpe}`].filter(Boolean).join(', ')}
          missing={(h) => (h.hang_s === null ? 'Enter the hang time first.' : null)}
          onChange={(next) => drafts.edit(session.id!, {}, { HangSets: next.map((h, i) => ({ ...h, order: i + 1 })) as AnyRow[] })}
          editor={(h, set) => (
            <>
              <Select
                label="Protocol"
                options={PROTOCOL_LABEL}
                value={h.protocol}
                onChange={(p) => {
                  if (!p) return;
                  const { id: _id, order: _order, session_id: _session, ...numbers } = presetHang(p, last(p));
                  set(h.id ? { protocol: p } : numbers);
                }}
              />
              <Select
                label="Hold"
                blank="Not on the list"
                options={HOLD_LABEL}
                value={h.hold_no === null ? null : String(h.hold_no)}
                onChange={(v) => set(v === null ? { hold_no: null } : { hold_no: Number(v), edge_mm: holdNo(Number(v))!.edge_mm })}
              />
              <div class="pair">
                <Stepper label="Edge (mm)" value={h.edge_mm} onChange={(v) => set({ edge_mm: v, hold_no: null })} />
                <Select label="Grip" blank="Not recorded" options={GRIP_LABEL} value={h.grip} onChange={(v) => set({ grip: v })} />
              </div>
              <LoadStepper kg={h.added_load_kg} added onChange={(kg) => set({ added_load_kg: kg })} />
              <div class="pair">
                <Stepper label="Hang (s)" value={h.hang_s} onChange={(v) => set({ hang_s: v })} />
                <Stepper label="Rest (s)" step={5} value={h.rest_s} onChange={(v) => set({ rest_s: v })} />
              </div>
              <div class="pair">
                <Stepper label="Hangs per set" whole value={h.reps} onChange={(v) => set({ reps: v })} />
                <Stepper label="Sets" whole value={h.sets} onChange={(v) => set({ sets: v })} />
              </div>
              <div class="pair">
                <Select label="Hands" options={HANDS_LABEL} value={h.hands} onChange={(v) => set({ hands: v })} />
                <Select label="Effort (RPE)" blank="–" options={RPE} value={h.rpe === null ? null : String(h.rpe)} onChange={(v) => set({ rpe: v === null ? null : Number(v) })} />
              </div>
              <details>
                <summary>Notes</summary>
                <TextField label="Notes on this block" value={h.notes} onChange={(v) => set({ notes: v })} />
              </details>
            </>
          )}
        />
      </div>
    </section>
  );
}
