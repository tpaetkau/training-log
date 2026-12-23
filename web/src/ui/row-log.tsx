/**
 * The heart of every logger: the rows logged so far, and one more ready to go. The next row is filled
 * in from the last one, so repeating it takes a single tap.
 */
import { useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { ulid } from '../core/ulid';
import { say } from '../state';

type SetRow<R> = (change: Partial<R>) => void;

export function RowLog<R extends { id: string | null }>(props: {
  /** What one row is called, e.g. "set". */
  noun: string;
  rows: R[];
  /** The next row, before Tyler changes anything. */
  suggest: () => R;
  describe: (row: R) => string;
  /** Shown large in front of the description. The row number if left out. */
  mark?: (row: R) => string;
  editor: (row: R, set: SetRow<R>) => ComponentChildren;
  /** Why the next row can't be logged yet, or null. */
  missing?: (row: R) => string | null;
  onChange: (rows: R[]) => void;
  onLog?: (row: R) => void;
  /** Another way to log, such as a timer. It hands over finished rows. */
  extra?: (next: R, add: (rows: R[]) => void) => ComponentChildren;
  /** How many rows the plan asks for. */
  total?: number;
  /** A one-tap change on a logged row, e.g. "+1 lap". */
  quick?: { label: string; change: (row: R) => Partial<R> };
}) {
  const { rows, noun, onChange } = props;
  const [edits, setEdits] = useState<Partial<R>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  // Undo runs later, so it must see the rows as they are then.
  const latest = useRef(props);
  latest.current = props;

  const next: R = { ...props.suggest(), ...edits };
  const change = (id: string | null, c: Partial<R>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...c } : r)));

  function log() {
    const why = props.missing?.(next) ?? null;
    setWarning(why);
    if (why) return;
    const row = { ...next, id: ulid() };
    onChange([...rows, row]);
    setEdits({});
    props.onLog?.(row);
  }

  /** From a timer, maybe minutes later, so go by the rows as they are then. */
  function add(more: R[]) {
    const p = latest.current;
    p.onChange([...p.rows, ...more.map((r) => ({ ...r, id: ulid() }))]);
    setEdits({});
    p.onLog?.(more[more.length - 1]!);
  }

  function remove(row: R, i: number) {
    onChange(rows.filter((r) => r.id !== row.id));
    setOpen(null);
    say(`Deleted ${noun} ${i + 1}.`, {
      label: 'Undo',
      run: () => {
        const now = latest.current.rows;
        latest.current.onChange([...now.slice(0, i), row, ...now.slice(i)]);
      },
    }, true);
  }

  return (
    <div class="row-log">
      {rows.length > 0 && (
        <ol>
          {rows.map((row, i) => (
            <li key={row.id}>
              <div class="logged">
                <button
                  type="button"
                  class="entry"
                  aria-expanded={open === row.id}
                  aria-label={`Edit ${noun} ${i + 1}: ${[props.mark?.(row), props.describe(row)].filter(Boolean).join(', ')}`}
                  onClick={() => setOpen(open === row.id ? null : row.id)}
                >
                  <b>{props.mark ? props.mark(row) : i + 1}</b>
                  <span>{props.describe(row)}</span>
                </button>
                {props.quick && (
                  <button type="button" class="quick" aria-label={`${props.quick.label}, ${noun} ${i + 1}`} onClick={() => change(row.id, props.quick!.change(row))}>
                    {props.quick.label}
                  </button>
                )}
              </div>
              {open === row.id && (
                <div class="editor">
                  {props.editor(row, (c) => change(row.id, c))}
                  <div class="buttons">
                    <button type="button" class="danger" onClick={() => remove(row, i)}>Delete {noun}</button>
                    <button type="button" onClick={() => setOpen(null)}>Done</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {open === null && (
        <div class="editor next">
          {props.editor(next, (c) => {
            setEdits({ ...edits, ...c });
            setWarning(null);
          })}
          {props.extra?.(next, add)}
          {warning && <p class="error" role="alert">{warning}</p>}
          <button type="button" class="log" onClick={log}>Log {noun} {rows.length + 1}{props.total && rows.length < props.total ? ` of ${props.total}` : ''}</button>
        </div>
      )}
    </div>
  );
}
