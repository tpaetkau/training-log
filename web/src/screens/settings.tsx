import { useEffect, useRef, useState } from 'preact/hooks';
import { SCHEMA_VERSION } from '../../../shared/schema';
import { prefs, setPref } from '../core/prefs';
import { play, wakeSound } from '../core/sound';
import { HABITS } from '../core/mind';
import { forgetVoice, savedVoice } from '../listen';
import { csvZip, jsonFile, type Export } from '../core/export';
import { connection, disconnect, fetchExport, go, saveSetting, setting, unsavedCount } from '../state';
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
        <h2>Timers</h2>
        <Choice
          label="Beep volume"
          hint="Turn silent mode off to hear the beeps. They play over your music."
          options={[{ value: 'off', label: 'Off' }, { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }]}
          value={prefs.value.volume}
          onChange={(v) => v && setPref({ volume: v })}
        />
        <button
          type="button"
          onClick={() => {
            wakeSound();
            // The sound may need a moment to wake up the first time.
            setTimeout(() => {
              play({ sound: 'count', into: 'work' }, 0, prefs.value.volume);
              play({ sound: 'count', into: 'work' }, 500, prefs.value.volume);
              play({ sound: 'go', into: 'work' }, 1000, prefs.value.volume);
            }, 150);
          }}
        >
          Test beep
        </button>
      </section>
      <section>
        <h2>Exercise demos</h2>
        <Choice
          label="Show pictures of exercises"
          options={[{ value: true, label: 'On' }, { value: false, label: 'Off' }]}
          value={prefs.value.demos}
          onChange={(v) => v !== null && setPref({ demos: v })}
        />
        <p class="hint">
          <a href="https://repdb.co" target="_blank" rel="noreferrer">Exercise data by RepDB (repdb.co)</a>. Line drawings by{' '}
          <a href="https://github.com/bryllim/workout-guide" target="_blank" rel="noreferrer">Bryl Lim and Everkinetic</a>,{' '}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>, resized. Eighteen drawings
          were made for this app. The videos are other people's; nobody has checked them for you.
        </p>
      </section>
      <section>
        <h2>Daily habits</h2>
        {HABITS.map((h) => (
          <Choice key={h.key} label={h.label} options={[{ value: 'on', label: 'Track it' }, { value: 'off', label: 'Off' }]} value={setting(h.key)} onChange={(v) => v && saveSetting(h.key, v)} />
        ))}
        <SavedVoice />
        <p class="hint">
          The voice is made by a computer, with the free <a href="https://huggingface.co/hexgrad/Kokoro-82M" target="_blank" rel="noreferrer">Kokoro</a> model
          (Apache 2.0). The words were written for this app. They are no substitute for medical or psychological care.
        </p>
      </section>
      <ExportData />
      <section>
        <h2>Connection</h2>
        <p>Connected to <b>{c.sheet}</b>.</p>
        <button type="button" onClick={() => go('setup')}>Change address or token</button>
        <Disconnect />
      </section>
      <p class="hint">App version {__BUILD__}, data version {SCHEMA_VERSION}.</p>
    </Shell>
  );
}

/** Recordings stay on the phone once he has opened them, so they play without signal. */
function SavedVoice() {
  const [bytes, setBytes] = useState(0);
  useEffect(() => void savedVoice().then(setBytes).catch(() => {}), []);
  if (!bytes) return null;
  return (
    <div class="with-button">
      <p>Recordings on this phone: {Math.max(1, Math.round(bytes / 1e6))} MB</p>
      <button type="button" onClick={() => void forgetVoice().then(() => setBytes(0))}>Remove</button>
    </div>
  );
}

/** Two taps: iOS only opens the share sheet right after a tap, and fetching everything takes a few seconds. */
function ExportData() {
  const [data, setData] = useState<Export | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const get = async () => {
    setBusy(true);
    setProblem(null);
    try {
      setData(await fetchExport());
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };
  const unsaved = unsavedCount();
  return (
    <section>
      <h2>Export</h2>
      {data ? (
        <>
          <p>Everything in the Sheet as of {data.exported_at.slice(11, 16)}, deleted rows included.</p>
          <div class="buttons">
            <button type="button" onClick={() => void saveFile(jsonFile(data))}>Save as JSON</button>
            <button type="button" onClick={() => void saveFile(csvZip(data))}>Save as CSV (zip)</button>
          </div>
        </>
      ) : (
        <button type="button" disabled={busy} onClick={() => void get()}>{busy ? 'Getting your data…' : 'Export all data'}</button>
      )}
      {unsaved > 0 && <p class="hint">{unsaved === 1 ? '1 entry is' : `${unsaved} entries are`} not in the Sheet yet, so {unsaved === 1 ? 'it is' : 'they are'} missing from the export.</p>}
      {problem && <p class="error" role="alert">{problem}</p>}
    </section>
  );
}

/** The share sheet on a phone (choose "Save to Files"), a normal download elsewhere. */
async function saveFile(file: File): Promise<void> {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return; // he closed the sheet
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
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

/** For a phone he sells or lends. A lost phone is locked out from the Sheet instead, with Rotate token. */
function Disconnect() {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" class="danger" onClick={() => setAsking(true)}>Disconnect this phone</button>;
  const unsaved = unsavedCount();
  return (
    <div class="notice bad" role="alert">
      <p>
        {unsaved > 0 && <b>{unsaved === 1 ? '1 entry is' : `${unsaved} entries are`} not in the Sheet yet and would be lost. </b>}
        This removes the address, the token and all data from this phone. Your Sheet stays as it is.
      </p>
      <div class="buttons">
        <button type="button" onClick={() => setAsking(false)}>Cancel</button>
        <button type="button" class="danger" onClick={() => { disconnect(); go('setup', true); }}>{unsaved > 0 ? 'Lose them and disconnect' : 'Disconnect'}</button>
      </div>
    </div>
  );
}
