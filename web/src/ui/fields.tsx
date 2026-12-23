/** Form controls. Every tap target is at least 44 px (SPEC.md 4.9). */
import { useId, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';

interface Option<T> {
  value: T;
  label: string;
}

/** A row of buttons, one of them on. With `clearable`, a second tap means "not recorded" again. */
export function Choice<T extends string | number | boolean>(props: {
  label: string;
  options: Array<Option<T>>;
  value: T | null;
  onChange: (value: T | null) => void;
  clearable?: boolean;
  /** Words for the first and last option of a scale. */
  ends?: [string, string];
  hint?: string;
  /** Keep the label for screen readers only. */
  hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <div class="field" role="group" aria-labelledby={id}>
      <span class={props.hideLabel ? 'unseen' : 'label'} id={id}>{props.label}</span>
      {props.hint && <span class="hint">{props.hint}</span>}
      <div class={`choice of-${props.options.length}`}>
        {props.options.map((o) => {
          const on = o.value === props.value;
          return (
            <button type="button" aria-pressed={on} onClick={() => (on ? props.clearable && props.onChange(null) : props.onChange(o.value))}>
              {o.label}
            </button>
          );
        })}
      </div>
      {props.ends && (
        <div class="ends">
          <span>{props.ends[0]}</span>
          <span>{props.ends[1]}</span>
        </div>
      )}
    </div>
  );
}

export function scale(from: number, to: number): Array<Option<number>> {
  return Array.from({ length: to - from + 1 }, (_, i) => ({ value: from + i, label: String(from + i) }));
}

export const YES_NO: Array<Option<boolean>> = [
  { value: false, label: 'No' },
  { value: true, label: 'Yes' },
];

export function Field(props: { label: string; children: (id: string) => ComponentChildren; error?: string | null; hint?: string; hideLabel?: boolean }) {
  const id = useId();
  return (
    <div class="field">
      <label class={props.hideLabel ? 'unseen' : 'label'} for={id}>{props.label}</label>
      {props.hint && <span class="hint">{props.hint}</span>}
      {props.children(id)}
      {props.error && <span class="error" role="alert">{props.error}</span>}
    </div>
  );
}

export function TextField(props: { label: string; value: string | null; onChange: (v: string | null) => void; placeholder?: string }) {
  return (
    <Field label={props.label}>
      {(id) => (
        <input id={id} type="text" value={props.value ?? ''} placeholder={props.placeholder} onInput={(e) => props.onChange(e.currentTarget.value || null)} />
      )}
    </Field>
  );
}

/** Reads "7,5" as 7.5. Returns undefined for text that is not a number in range. */
export function parseNumber(text: string, min: number, max: number, whole = false): number | null | undefined {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= min && n <= max && (!whole || Number.isInteger(n)) ? n : undefined;
}

export function NumberField(props: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  whole?: boolean;
  hint?: string;
}) {
  const { min = 0, max = 100000, whole = false } = props;
  // Keep the text as typed, so "7." doesn't jump back to "7" halfway through.
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (props.value === null ? '' : String(props.value));
  const bad = text !== null && parseNumber(text, min, max, whole) === undefined;
  return (
    <Field
      label={props.label}
      {...(props.hint ? { hint: props.hint } : {})}
      error={bad ? `Enter a ${whole ? 'whole ' : ''}number${max < 100000 ? ` from ${min} to ${max}` : ` of ${min} or more`}. The last good value is kept.` : null}
    >
      {(id) => (
        <input
          id={id}
          type="text"
          inputMode={whole ? 'numeric' : 'decimal'}
          autocomplete="off"
          value={shown}
          aria-invalid={bad}
          onInput={(e) => {
            const next = e.currentTarget.value;
            setText(next);
            const n = parseNumber(next, min, max, whole);
            if (n !== undefined) props.onChange(n);
          }}
          onBlur={() => !bad && setText(null)}
        />
      )}
    </Field>
  );
}
