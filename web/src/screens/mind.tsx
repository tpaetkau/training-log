/** Body and mind: the habits, the library of recordings, the player, and the log behind them. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { AnyRow } from '../../../shared/api';
import { isDate } from '../../../shared/validate';
import { showDate, timeNow, today } from '../core/clock';
import { DEMOS } from '../core/demos';
import { COURSE, cueAt, dayFor, describeMind, GROUPS, HABITS, habitView, lengthNear, lengthsOf, nextInCourse, programOf, PROGRAMS, type MindRow, type Program } from '../core/mind';
import { prefs, setPref } from '../core/prefs';
import type { Scape } from '../core/soundscape';
import { showClock } from '../core/timer';
import { closeListening, finishListening, getRecording, listening, paused, position, seek, startListening, togglePlay, type Recording } from '../listen';
import { addMind, deleteRow, drafts, go, goBack, loaded, mindRows, say, useDraft } from '../state';
import { Choice, Field, NumberField, scale } from '../ui/fields';
import { activeHabits, streakWords } from '../ui/habits';
import { ProblemCard } from '../ui/problem';
import { FormTop, SheetBadge } from '../ui/shell';

const CALM: [string, string] = ['Tense', 'Calm'];
const minutesOf = (p: Program) => `${lengthsOf(p).join(', ').replace(/, (\d+)$/, ' or $1')} min`;

function Top({ title }: { title: string }) {
  return (
    <header class="top">
      <button type="button" class="quiet" onClick={goBack}>Back</button>
      <h1>{title}</h1>
      <SheetBadge />
    </header>
  );
}

// ---------------------------------------------------------------------------
// The hub
// ---------------------------------------------------------------------------

export function MindScreen() {
  const rows = mindRows.value;
  const next = nextInCourse(rows);
  const finished = new Set(rows.filter((r) => r.completed).map((r) => r.program));
  const inCourse = COURSE.filter((p) => finished.has(p.id)).length;
  return (
    <>
      <Top title="Body and mind" />
      <main>
        <Habits rows={rows} />
        <section>
          <h2>Body scan</h2>
          <Programs list={PROGRAMS.filter((p) => p.group === 'scan')} />
        </section>
        <section>
          <h2>Foundations, a 10-session course</h2>
          {next ? (
            <button type="button" class="part" onClick={() => go(`mind/${next.id}`)}>
              <strong>{COURSE.indexOf(next) + 1}. {next.title}</strong>
              <span class="facts">{next.summary}</span>
            </button>
          ) : (
            <p>You finished the course. Any session is worth doing again.</p>
          )}
          <details>
            <summary>All sessions, {inCourse} of {COURSE.length} done</summary>
            <Programs list={COURSE} numbered done={finished} />
          </details>
        </section>
        {GROUPS.map(({ group, label }) => (
          <section key={group}>
            <h2>{label}</h2>
            <Programs list={PROGRAMS.filter((p) => p.group === group)} />
          </section>
        ))}
        <Recent rows={rows} />
        <p class="hint">An app like this can’t remind you. If you want a nudge, set two daily reminders in the iPhone’s Reminders app.</p>
      </main>
    </>
  );
}

function Programs({ list, numbered = false, done }: { list: readonly Program[]; numbered?: boolean; done?: ReadonlySet<string | null> }) {
  return (
    <ul class="picks">
      {list.map((p, i) => (
        <li key={p.id}>
          <button type="button" class="pick" onClick={() => go(`mind/${p.id}`)}>
            <strong>{numbered ? `${i + 1}. ` : ''}{p.title}{done?.has(p.id) ? ' ✓' : ''}</strong>
            <span class="facts">{p.summary} {minutesOf(p)}.</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Four weeks of each habit, oldest day first. */
function Habits({ rows }: { rows: MindRow[] }) {
  const day = today();
  const habits = activeHabits();
  if (!habits.length) return null;
  return (
    <section class="card padded">
      {habits.map((h) => {
        const v = habitView(rows, h, day);
        return (
          <div class="track" key={h.key}>
            <div class="strip-head"><span>{h.label}</span><strong>{v.week} of 7 days</strong></div>
            <div class="track-days" role="img" aria-label={`${h.label}: ${v.days.filter((d) => d.done).length} of the last ${v.days.length} days${v.today ? ', today included' : ''}`}>
              {v.days.map((d) => <i key={d.date} class={d.done ? 'done' : ''} />)}
            </div>
            <span class="facts">{[v.today ? 'Done today' : 'Not yet today', streakWords(v.streak)].filter(Boolean).join(' · ')}</span>
          </div>
        );
      })}
      <p class="hint">The last four weeks. Today is on the right.</p>
    </section>
  );
}

function Recent({ rows }: { rows: MindRow[] }) {
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  return (
    <section>
      <h2>Your log</h2>
      {rows.length ? (
        <ul class="picks">
          {rows.slice(0, all ? 200 : 5).map((r) => (
            <li key={r.id}>
              <button type="button" class="pick" onClick={() => go(`mind-log/${r.id}`)}>
                <strong>{r.title}</strong>
                <span class="facts">{[showDate(r.date!, { weekday: 'short', month: 'short', day: 'numeric' }), describeMind(r)].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p class="empty">{loaded.value ? 'Nothing yet. Five minutes is a good start.' : 'Loading…'}</p>
      )}
      {rows.length > 5 && !all && <button type="button" class="quiet" onClick={() => setAll(true)}>Show more</button>}
      {adding ? <Without onClose={() => setAdding(false)} /> : <button type="button" onClick={() => setAdding(true)}>I did one without the app</button>}
    </section>
  );
}

/** For a meditation somewhere else, so the habit stays honest. */
function Without({ onClose }: { onClose: () => void }) {
  const [which, setWhich] = useState<string>('habit_meditation');
  const [minutes, setMinutes] = useState<number | null>(10);
  const [date, setDate] = useState(dayFor(null));
  const habit = HABITS.find((h) => h.key === which)!;
  return (
    <div class="nested">
      <Choice label="What did you do?" options={HABITS.map((h) => ({ value: h.key as string, label: h.label }))} value={which} onChange={(v) => v && setWhich(v)} />
      <div class="pair">
        <Field label="Day">
          {(f) => <input id={f} type="date" required max={today()} value={date} onInput={(e) => isDate(e.currentTarget.value) && setDate(e.currentTarget.value)} />}
        </Field>
        <NumberField label="Minutes" value={minutes} min={1} max={600} onChange={setMinutes} />
      </div>
      <div class="buttons">
        <button type="button" onClick={onClose}>Cancel</button>
        <button
          type="button"
          class="log"
          disabled={!minutes}
          onClick={() => {
            addMind({ date, start_time: date === today() ? timeNow() : null, kind: which === 'habit_meditation' ? 'meditation' : 'body_scan', title: habit.label, done_min: minutes, completed: true });
            say(`${habit.label} logged.`);
            onClose();
          }}
        >
          Log it
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Before
// ---------------------------------------------------------------------------

export function ProgramScreen({ id }: { id: string }) {
  const p = programOf(id);
  const [minutes, setMinutes] = useState(p ? lengthNear(p, prefs.value.mindMinutes) : 0);
  const [calm, setCalm] = useState<number | null>(null);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const used = useRef(false);

  useEffect(() => {
    if (!p) return;
    let gone = false;
    let mine: Recording | null = null;
    setRecording(null);
    setProblem(null);
    getRecording(p, minutes)
      .then((r) => {
        if (gone) return URL.revokeObjectURL(r.sound);
        setRecording((mine = r));
      })
      .catch((e: Error) => !gone && setProblem(e.message));
    return () => {
      gone = true;
      if (mine && !used.current) URL.revokeObjectURL(mine.sound);
    };
  }, [id, minutes, tries]);

  if (!p) return <Missing />;
  const before = mindRows.value.filter((r) => r.program === id && r.completed);
  const begin = () => {
    used.current = true;
    const row = startListening(p, minutes, recording!, calm, (r) => go(mindRows.value.some((x) => x.id === r) ? `mind-log/${r}` : 'mind', true));
    go(`listen/${row}`, true);
  };
  return (
    <>
      <header class="top">
        <button type="button" class="quiet" onClick={goBack}>Back</button>
        <SheetBadge />
      </header>
      <main class="form">
        <h1>{p.title}</h1>
        <p>{p.summary}</p>
        {before.length > 0 && <p class="hint">Done {before.length === 1 ? 'once' : `${before.length} times`}, last on {showDate(before[0]!.date!, { weekday: 'long', month: 'long', day: 'numeric' })}.</p>}
        <Choice
          label="Length (min)"
          options={lengthsOf(p).map((n) => ({ value: n, label: String(n) }))}
          value={minutes}
          onChange={(n) => {
            if (!n) return;
            setMinutes(n);
            setPref({ mindMinutes: n });
          }}
        />
        <Choice
          label={p.group === 'silent' ? 'Background sound' : 'Sound under the voice'}
          options={[{ value: 'none' as Scape, label: 'None' }, { value: 'waves' as Scape, label: 'Waves' }, { value: 'rain' as Scape, label: 'Rain' }]}
          value={prefs.value.scape}
          onChange={(scape) => scape && setPref({ scape })}
        />
        <Choice label="How calm are you right now?" hint="Optional. You’ll be asked again at the end." options={scale(1, 5)} value={calm} clearable ends={CALM} onChange={setCalm} />
        {p.kind === 'body_scan' ? (
          <p class="hint">Stand near a wall or a chair, and put the phone where you can see it. If you get dizzy or tired, sit down and go on from there. Nothing should hurt. Keep the app open while it plays.</p>
        ) : (
          <p class="hint">Keep the app open while it plays. The screen goes dark by itself.</p>
        )}
        {problem && (
          <div class="notice warn" role="alert">
            <p>{problem}</p>
            <button type="button" onClick={() => setTries(tries + 1)}>Try again</button>
          </div>
        )}
      </main>
      <footer class="finish">
        <button type="button" class="primary" disabled={!recording} onClick={begin}>{recording || problem ? 'Start' : 'Getting it ready…'}</button>
      </footer>
    </>
  );
}

function Missing() {
  return (
    <main>
      <p class="empty">{loaded.value ? 'This is not there any more.' : 'Loading…'}</p>
      <button type="button" onClick={() => go('mind', true)}>Back</button>
    </main>
  );
}

// ---------------------------------------------------------------------------
// While it plays
// ---------------------------------------------------------------------------

/** After this long without a touch, the screen goes dark. Not in a body scan: he stands, and may want to look. */
const DARK_AFTER_MS = 20000;
/** Slow enough for a breath. */
const POSE_MS = 3200;

export function ListenScreen({ id }: { id: string }) {
  const l = listening.value?.row === id ? listening.value : null;
  useEffect(() => {
    if (!l) go('mind', true); // the app was closed in the middle; what he heard is logged
    return () => {
      // Leaving by the phone's own back gesture counts like End.
      if (listening.value?.row === id) finishListening();
      closeListening();
      drafts.close(id);
    };
  }, [id]);
  return l ? <Player /> : null;
}

function Player() {
  const l = listening.value!;
  const [dark, setDark] = useState(false);
  const [touched, setTouched] = useState(0);
  const [ending, setEnding] = useState(false);
  useEffect(() => {
    setDark(false);
    if (paused.value || ending || l.program.kind === 'body_scan') return;
    const timer = setTimeout(() => setDark(true), DARK_AFTER_MS);
    return () => clearTimeout(timer);
  }, [touched, paused.value, ending]);

  const { text, look } = cueAt(l.cues, position.value);
  const left = Math.max(0, Math.ceil(l.minutes * 60 - position.value));
  const touch = () => setTouched(touched + 1);
  return (
    <div class={`player ${dark ? 'dark' : ''}`} onPointerDown={touch}>
      {dark && <button type="button" class="wake" aria-label="Show the screen" onClick={touch} />}
      <div class="player-top">
        <strong>{l.program.title}</strong>
        <span role="timer">{showClock(left)}</span>
      </div>
      <div class="player-view">{look === 'breath' ? <span class={`orb ${paused.value ? 'still' : ''}`} aria-hidden="true" /> : <Move key={look} name={look} />}</div>
      <p class="player-words" aria-live="off">{prefs.value.words ? text : ''}</p>
      <progress value={position.value} max={l.minutes * 60} aria-label="How far you are" />
      {ending ? (
        <div class="player-end">
          <p>End here? {position.value < 60 ? 'Under a minute isn’t logged.' : 'What you did so far is logged.'}</p>
          <div class="buttons">
            <button type="button" onClick={() => setEnding(false)}>Go on</button>
            <button type="button" onClick={finishListening}>End</button>
          </div>
        </div>
      ) : (
        <>
          <div class="player-buttons">
            <button type="button" aria-label="Back 15 seconds" onClick={() => seek(-15)}>−15</button>
            <button type="button" class="player-play" onClick={togglePlay}>{paused.value ? 'Go on' : 'Pause'}</button>
            <button type="button" aria-label="Forward 15 seconds" onClick={() => seek(15)}>+15</button>
          </div>
          <div class="player-more">
            <button type="button" aria-pressed={prefs.value.words} onClick={() => setPref({ words: !prefs.value.words })}>{prefs.value.words ? 'Hide words' : 'Show words'}</button>
            <button type="button" onClick={() => setEnding(true)}>End</button>
          </div>
        </>
      )}
    </div>
  );
}

const still = matchMedia('(prefers-reduced-motion: reduce)');
/** Drawings with three poses. The others have two, such as a body part that lights up and fades. */
const THREE = new Set(['mob-head-turn', 'mob-wrist-circles', 'mob-hip-circles']);
/** The files of a picture: the scan's own drawings, or an exercise demo. */
export const framesOf = (name: string): string[] => DEMOS.get(name)?.files ?? Array.from({ length: THREE.has(name) ? 3 : 2 }, (_, i) => `moves/${name}-${i + 1}.svg`);

function Move({ name }: { name: string }) {
  const files = framesOf(name);
  const loop = files.length === 3 ? [0, 1, 2, 1] : files.map((_, i) => i);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (still.matches || paused.value) return;
    const timer = setInterval(() => setStep((s) => (s + 1) % loop.length), POSE_MS);
    return () => clearInterval(timer);
  }, [paused.value]);
  return <span class="move" role="img" aria-label={name.startsWith('body-') ? `Your ${name.slice(5)}` : 'The movement'}>{files.map((f, i) => <img key={f} src={`./${f}`} alt="" class={loop[step] === i ? 'on' : ''} />)}</span>;
}

// ---------------------------------------------------------------------------
// After, and any entry of the log
// ---------------------------------------------------------------------------

export function MindLogScreen({ id }: { id: string }) {
  const { draft, state, problem } = useDraft(id);
  const known = mindRows.value.find((r) => r.id === id);
  useEffect(() => () => drafts.close(id), [id]);
  useEffect(() => {
    if ((!draft || draft.closed) && known) drafts.open('Mindfulness', known as AnyRow);
  }, [draft, known]);
  if (!draft) return <Missing />;
  const row = draft.row as MindRow;
  const set = (change: Partial<MindRow>) => drafts.edit(id, change as AnyRow);
  const habit = HABITS.find((h) => h.counts(row));
  const v = habit && habitView(mindRows.value, habit, today());
  const shift = row.calm_before !== null && row.calm_after !== null ? row.calm_after - row.calm_before : null;
  return (
    <>
      <FormTop state={state} isNew={row.updated_at === null} />
      <main class="form">
        <h1>{row.title}</h1>
        {problem && <ProblemCard draft={draft} problem={problem} />}
        <p>
          {showDate(row.date!, { weekday: 'long', month: 'long', day: 'numeric' })}{row.start_time ? `, ${row.start_time}` : ''}. {describeMind({ ...row, calm_before: null, calm_after: null })}.
          {row.completed && v?.today && v.streak > 1 ? ` That makes ${v.streak} days in a row.` : ''}
        </p>
        <Choice label="How calm are you now?" options={scale(1, 5)} value={row.calm_after} clearable ends={CALM} onChange={(n) => set({ calm_after: n })} />
        {shift !== null && <p class="hint">Before, it was {row.calm_before}. {shift > 0 ? 'That helped.' : shift === 0 ? 'The same, and that is fine.' : 'Some days are like that. It still counts.'}</p>}
        <Field label="Note">
          {(f) => <textarea id={f} rows={3} value={row.notes ?? ''} placeholder="Optional" onInput={(e) => set({ notes: e.currentTarget.value || null })} />}
        </Field>
        <button
          type="button"
          class="quiet small"
          onClick={() => {
            deleteRow('Mindfulness', id, row.title!);
            go('mind', true);
          }}
        >
          Delete this entry
        </button>
      </main>
      <footer class="finish"><button type="button" class="primary" onClick={() => go('today', true)}>Done</button></footer>
    </>
  );
}
