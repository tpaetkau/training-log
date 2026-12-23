import { useRef } from 'preact/hooks';
import { SCHEMA_VERSION } from '../../../shared/schema';
import { connection, go, saveSetting, setting } from '../state';
import { Choice, NumberField } from '../ui/fields';
import { Shell } from '../ui/shell';

export function Settings() {
  const c = connection.value!;
  return (
    <Shell title="Settings">
      <Choice
        label="Show loads in"
        options={[{ value: 'lb', label: 'lb' }, { value: 'kg', label: 'kg' }]}
        value={setting('load_unit')}
        onChange={(v) => v && saveSetting('load_unit', v)}
      />
      <Choice
        label="Route grades"
        options={[{ value: 'yds', label: 'YDS (5.10a)' }, { value: 'french', label: 'French (6a)' }]}
        value={setting('route_grade_system')}
        onChange={(v) => v && saveSetting('route_grade_system', v)}
      />
      <Choice
        label="Boulder grades"
        options={[{ value: 'v', label: 'V scale (V4)' }, { value: 'font', label: 'Font (6B)' }]}
        value={setting('boulder_grade_system')}
        onChange={(v) => v && saveSetting('boulder_grade_system', v)}
      />
      <SettingNumber label="Rest between sets (seconds)" name="default_rest_s" min={0} max={1800} whole />
      <SettingNumber label="Floor height for stairs (m)" name="default_floor_height_m" min={1} max={10} />
      <section>
        <h2>Connection</h2>
        <p>Connected to <b>{c.sheet}</b>.</p>
        <button type="button" onClick={() => go('setup')}>Change address or token</button>
      </section>
      <p class="hint">App version {__BUILD__}, data version {SCHEMA_VERSION}.</p>
    </Shell>
  );
}

/** Saves when Tyler leaves the field, not on every digit. */
function SettingNumber(props: { label: string; name: 'default_rest_s' | 'default_floor_height_m'; min: number; max: number; whole?: boolean }) {
  const next = useRef<number | null>(null);
  return (
    <div onFocusOut={() => next.current !== null && saveSetting(props.name, String(next.current))}>
      <NumberField
        label={props.label}
        value={Number(setting(props.name))}
        min={props.min}
        max={props.max}
        {...(props.whole ? { whole: true } : {})}
        onChange={(v) => (next.current = v)}
      />
    </div>
  );
}
