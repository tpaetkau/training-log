/** Form controls. Every tap target is at least 44 px (SPEC.md 4.9). */
import { signal } from '@preact/signals';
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

/** The explanation that is open now. */
const help = signal<string | null>(null);

/** Where the text behind a "?" appears: in the flow, so it never covers a button. */
export function HelpText({ text }: { text: string }) {
  return help.value === text ? <p class="hint help-text" role="note">{text}</p> : null;
}

export function Field(props: { label: string; children: (id: string) => ComponentChildren; error?: string | null; hint?: string; hideLabel?: boolean; help?: string }) {
  const id = useId();
  const label = <label class={props.hideLabel ? 'unseen' : 'label'} for={id}>{props.label}</label>;
  return (
    <div class="field">
      {props.help ? (
        <div class="with-help">
          {label}
          <button type="button" class="help" aria-label={`What is ${props.label}?`} aria-expanded={help.value === props.help} onClick={() => (help.value = help.value === props.help ? null : props.help!)}>?</button>
        </div>
      ) : (
        label
      )}
      {props.hint && <span class="hint">{props.hint}</span>}
      {props.children(id)}
      {props.error && <span class="error" role="alert">{props.error}</span>}
    </div>
  );
}

/** Text that can't be blank or taken. Keeps the last good value until it is fine again. */
export function NameField(props: { label: string; value: string; onChange: (v: string) => void; taken?: (name: string) => boolean }) {
  const [text, setText] = useState<string | null>(null);
  const problem = (t: string) => (!t.trim() ? 'It needs a name. The last one is kept.' : props.taken?.(t.trim()) ? 'That name exists already. The last one is kept.' : null);
  const bad = text === null ? null : problem(text);
  return (
    <Field label={props.label} error={bad}>
      {(id) => (
        <input
          id={id}
          type="text"
          value={text ?? props.value}
          aria-invalid={!!bad}
          onInput={(e) => {
            const next = e.currentTarget.value;
            setText(next);
            if (!problem(next)) props.onChange(next.trim());
          }}
          onBlur={() => !bad && setText(null)}
        />
      )}
    </Field>
  );
}

export function TextField(props: { label: string; value: string | null; onChange: (v: string | null) => void; placeholder?: string; suggest?: string[] }) {
  return (
    <Field label={props.label}>
      {(id) => (
        <>
        <input id={id} type="text" value={props.value ?? ''} placeholder={props.placeholder} list={props.suggest ? `${id}-list` : undefined} onInput={(e) => props.onChange(e.currentTarget.value || null)} />
        {props.suggest && <datalist id={`${id}-list`}>{props.suggest.map((v) => <option value={v} />)}</datalist>}
        </>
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

interface NumberProps {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  whole?: boolean;
}

/** Input props for typing a number. Keeps the text as typed, so "7." doesn't jump back to "7" halfway through. */
function useNumberInput({ value, onChange, min = 0, max = 100000, whole = false }: NumberProps) {
  const [text, setText] = useState<string | null>(null);
  const bad = text !== null && parseNumber(text, min, max, whole) === undefined;
  const range = max < 100000 ? ` from ${min} to ${max}` : min === 0 ? ' of 0 or more' : '';
  return {
    error: bad ? `Enter a ${whole ? 'whole ' : ''}number${range}. The last good value is kept.` : null,
    reset: () => setText(null),
    input: {
      type: 'text' as const,
      inputMode: whole ? ('numeric' as const) : ('decimal' as const),
      autocomplete: 'off',
      value: text ?? (value === null ? '' : String(value)),
      'aria-invalid': bad,
      // Typing replaces the old number instead of adding to it.
      onFocus: (e: { currentTarget: HTMLInputElement }) => e.currentTarget.select(),
      onInput: (e: { currentTarget: HTMLInputElement }) => {
        const next = e.currentTarget.value;
        setText(next);
        const n = parseNumber(next, min, max, whole);
        if (n !== undefined) onChange(n);
      },
      onBlur: () => !bad && setText(null),
    },
  };
}

export function NumberField(props: NumberProps & { hint?: string }) {
  const { input, error } = useNumberInput(props);
  return (
    <Field label={props.label} {...(props.hint ? { hint: props.hint } : {})} error={error}>
      {(id) => <input id={id} {...input} />}
    </Field>
  );
}

/** A number with big - and + buttons. `signed` adds a button for a negative number, which the iPhone keypad can't type. */
export function Stepper(props: NumberProps & { step?: number; signed?: boolean }) {
  const { step = 1, signed, value } = props;
  const min = props.min ?? (signed ? -100000 : 0);
  const max = props.max ?? 100000;
  const { input, error, reset } = useNumberInput({ ...props, min, max });
  const to = (n: number) => {
    reset();
    props.onChange(Math.min(max, Math.max(min, Math.round(n * 100) / 100)));
  };
  return (
    <Field label={props.label} error={error}>
      {(id) => (
        <div class="stepper">
          <button type="button" aria-label={`Less: ${props.label}`} onClick={() => to((value ?? 0) - step)}>−</button>
          <input id={id} {...input} />
          <button type="button" aria-label={`More: ${props.label}`} onClick={() => to((value ?? 0) + step)}>+</button>
          {signed && <button type="button" aria-label={`Switch between added and assisted: ${props.label}`} onClick={() => value && to(-value)}>±</button>}
        </div>
      )}
    </Field>
  );
}

/** A dropdown over a map of labels. */
export function Select<T extends string>(props: {
  label: string;
  options: Partial<Record<T, string>>;
  value: T | null;
  onChange: (value: T | null) => void;
  /** Words for "not recorded". Leave out when a value is required. */
  blank?: string;
  /** Explains the label, behind a "?" button. */
  help?: string;
}) {
  return (
    <Field label={props.label} {...(props.help ? { help: props.help } : {})}>
      {(id) => (
        <select id={id} value={props.value ?? ''} onChange={(e) => props.onChange((e.currentTarget.value || null) as T | null)}>
          {(props.blank !== undefined || props.value === null) && <option value="">{props.blank ?? ''}</option>}
          {(Object.entries(props.options) as Array<[T, string]>).map(([value, label]) => <option value={value}>{label}</option>)}
        </select>
      )}
    </Field>
  );
}
