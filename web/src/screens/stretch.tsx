/** Stretching: pick stretches, look them over, and let the timer lead through them. */
import { useEffect, useState } from 'preact/hooks';
import type { AnyRow } from '../../../shared/api';
import { MUSCLE_GROUPS } from '../../../shared/schema';
import { timeNow } from '../core/clock';
import { DEMOS } from '../core/demos';
import { prefs, setPref } from '../core/prefs';
import type { Exercise } from '../core/sets';
import { cueFor, describeLine, GROUP_LABEL, isStretch, lineFor, type Line, type MuscleGroup, type Part } from '../core/stretches';
import { showClock } from '../core/timer';
import { asTargets, newLine } from '../core/workouts';
import { TYPE_LABEL } from '../labels';
import {
  addWorkout, dayDone, drafts, exercises, go, goBack, leaveSession, linesOf, loaded, newSession, openDraft, plan, say, sessionFor, startPlanned, stretchesOpen, stretchesToDo, workouts,
  type Session,
} from '../state';
import { closeStretching, endStretching, nextStretch, pauseStretching, routine, skipStretch, startStretching, stretchBeat } from '../stretch-timer';
import { Demo, DemoSheet, Poses } from '../ui/demo';
import { Choice, Select, Stepper, TextField } from '../ui/fields';
import { SheetBadge } from '../ui/shell';
import { about, byPart, PART_BUTTON, PartButton } from '../ui/stretch-parts';

const find = (id: string) => exercises.value.find((e) => e.id === id);
const counted = (n: number) => (n === 1 ? '1 stretch' : `${n} stretches`);

/** Back to the top of the page, or of the sheet that lies over it. */
function toTop(): void {
  scrollTo(0, 0);
  document.querySelector('.sheet')?.scrollTo(0, 0);
}

// ---------------------------------------------------------------------------
// Choosing
// ---------------------------------------------------------------------------

const KINDS = [{ value: 'all', label: 'All' }, { value: 'dynamic', label: 'Moving' }, { value: 'static', label: 'Held' }] as const;
type Kind = (typeof KINDS)[number]['value'];

function Picker(props: { title: string; lines: Line[]; onChange: (lines: Line[]) => void; onNext: () => void; onBack: () => void }) {
  const { lines, onChange } = props;
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [kind, setKind] = useState<Kind>('all');
  const [look, setLook] = useState<Exercise | null>(null);
  const all = exercises.value.filter((e) => isStretch(e) && !e.archived);
  const shown = all.filter((e) => (!group || e.muscle_group === group) && (kind === 'all' || e.stretch_type === kind));
  // One he added himself may have no group yet. It still has to show up.
  const groups = [...MUSCLE_GROUPS.map((g) => ({ key: g as string, label: GROUP_LABEL[g], rows: shown.filter((e) => e.muscle_group === g) })), { key: 'other', label: 'Other', rows: shown.filter((e) => !e.muscle_group) }];
  const saved = workouts.value.filter((w) => w.session_type === 'mobility' && !w.archived);
  const { seconds, sets } = prefs.value.stretch;
  const toggle = (e: Exercise) =>
    onChange(lines.some((l) => l.exerciseId === e.id) ? lines.filter((l) => l.exerciseId !== e.id) : [...lines, lineFor(e, { sets }, seconds)]);
  return (
    <>
      <header class="top">
        <button type="button" class="quiet" onClick={props.onBack}>Back</button>
        <h1>{props.title}</h1>
        <SheetBadge />
      </header>
      <main>
        {saved.length > 0 && !lines.length && (
          <section>
            <h2>Saved routines</h2>
            <ul class="picks">
              {saved.map((w) => {
                const routineLines = asTargets(linesOf(w.id!)).flatMap((t) => (find(t.exercise_id!) ? [lineFor(find(t.exercise_id!)!, t)] : []));
                return (
                  <li key={w.id}>
                    <button type="button" class="pick" disabled={!routineLines.length} onClick={() => { onChange(routineLines); props.onNext(); }}>
                      <strong>{w.name}</strong>
                      <span class="facts">{routineLines.length ? `${routineLines.map((l) => find(l.exerciseId)!.name).join(', ')}. ${about(routineLines).replace('a', 'A')}.` : 'Empty'}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <div class="stack">
          <Select label="Muscle group" blank="All" options={Object.fromEntries(MUSCLE_GROUPS.filter((g) => all.some((e) => e.muscle_group === g)).map((g) => [g, GROUP_LABEL[g]])) as Partial<Record<MuscleGroup, string>>} value={group} onChange={setGroup} />
          <Choice label="Kind" hint="Moving stretches suit a warm-up. Held ones suit the time after training." options={[...KINDS]} value={kind} onChange={(k) => k && setKind(k)} />
        </div>
        {groups.filter((g) => g.rows.length).map((g) => (
          <section key={g.key}>
            <h2>{g.label}</h2>
            <ul class="picks">
              {g.rows.map((e) => {
                const at = lines.findIndex((l) => l.exerciseId === e.id);
                const picture = prefs.value.demos ? DEMOS.get(e.id!) : undefined;
                return (
                  <li key={e.id} class="logged stretch-row">
                    <button type="button" class="pick" aria-pressed={at !== -1} onClick={() => toggle(e)}>
                      <span class="tick" aria-hidden="true">{at === -1 ? '' : at + 1}</span>
                      {picture && <img class={picture.drawn ? 'drawn' : ''} src={`./${picture.files[picture.files.length - 1]}`} alt="" loading="lazy" decoding="async" />}
                      <span>
                        <strong>{e.name}</strong>
                        <span class="facts">{e.stretch_type === 'static' ? 'Held' : 'Moving'}{e.unilateral ? ', each side' : ''}</span>
                      </span>
                    </button>
                    <button type="button" class="quick" aria-label={`Show ${e.name}`} onClick={() => setLook(e)}>Show</button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {!shown.length && <p class="empty">{loaded.value ? 'No stretch matches.' : 'Loading…'}</p>}
        <p class="hint">To add your own, go to Library, then Exercises, and mark it as a stretch.</p>
        {look && <DemoSheet exercise={look} text={cueFor(look)} onClose={() => setLook(null)} />}
      </main>
      <footer class="finish">
        <button type="button" class="primary" disabled={!lines.length} onClick={props.onNext}>
          {lines.length ? `Next: ${counted(lines.length)}, ${about(lines)}` : 'Pick a stretch'}
        </button>
      </footer>
    </>
  );
}

// ---------------------------------------------------------------------------
// Looking it over
// ---------------------------------------------------------------------------

const same = <T,>(values: T[]): T | null => (values.length && values.every((v) => v === values[0]) ? values[0]! : null);

/** Changes here are for this time only, unless he saves them as a routine. */
export function StretchSetup(props: { title: string; lines: Line[]; note?: string | null; onStart: (lines: Line[]) => void; onBack: () => void; byHand?: () => void }) {
  const [lines, setLines] = useState(props.lines);
  const [picking, setPicking] = useState(!props.lines.length);
  const [open, setOpen] = useState<number | null>(null);
  const [name, setName] = useState<string | null>(null);
  const planned = props.lines.length > 0;
  if (picking) {
    return (
      <Picker
        title={planned ? 'Add or remove' : 'Pick stretches'}
        lines={lines}
        onChange={setLines}
        onNext={() => { setPicking(false); setOpen(null); toTop(); }}
        onBack={() => (planned ? setPicking(false) : props.onBack())}
      />
    );
  }
  const change = (i: number, c: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...c } : l)));
  const move = (i: number, by: number) => {
    const next = [...lines];
    next.splice(i + by, 0, ...next.splice(i, 1));
    setLines(next);
    setOpen(i + by);
  };
  const timed = lines.filter((l) => l.seconds !== null);
  return (
    <>
      <header class="top">
        <button type="button" class="quiet" onClick={() => (planned ? props.onBack() : setPicking(true))}>Back</button>
        <SheetBadge />
      </header>
      <main class="form">
        <h1>{props.title}</h1>
        {lines.length > 0 && <p class="targets"><span>{counted(lines.length)}</span><span>{about(lines)}</span></p>}
        {props.note && <p class="long"><b>From the coach:</b> {props.note}</p>}
        {timed.length > 0 && (
          <Choice
            label="Seconds for each"
            options={[15, 20, 30, 45, 60].map((n) => ({ value: n, label: String(n) }))}
            value={same(timed.map((l) => l.seconds!))}
            onChange={(n) => {
              if (!n) return;
              setLines(lines.map((l) => (l.seconds === null ? l : { ...l, seconds: n })));
              if (!planned) setPref({ stretch: { ...prefs.value.stretch, seconds: n } });
            }}
          />
        )}
        <Choice
          label="Rounds of each"
          options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
          value={same(lines.map((l) => l.sets))}
          onChange={(n) => {
            if (!n) return;
            setLines(lines.map((l) => ({ ...l, sets: n })));
            if (!planned) setPref({ stretch: { ...prefs.value.stretch, sets: n } });
          }}
        />
        <section>
          <h2>In this order</h2>
          {lines.map((l, i) => {
            const e = find(l.exerciseId);
            const cue = cueFor(e, l.text);
            return (
              <article class="card" key={`${l.exerciseId}/${i}`}>
                <button type="button" class="card-head" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                  <strong>{e?.name ?? 'Unknown stretch'}</strong>
                  <span class="facts">{describeLine(l, e)}</span>
                </button>
                {open === i && (
                  <>
                    {e && <Demo exercise={e} />}
                    {cue && <p class="cue">{cue}</p>}
                    <div class="editor next">
                      <div class="pair">
                        {l.seconds !== null ? (
                          <Stepper label="Seconds" step={5} min={5} value={l.seconds} onChange={(v) => v && change(i, { seconds: v })} />
                        ) : (
                          <Stepper label="Reps" whole min={1} value={l.reps} onChange={(v) => v && change(i, { reps: v })} />
                        )}
                        <Stepper label="Rounds" whole min={1} max={10} value={l.sets} onChange={(v) => v && change(i, { sets: v })} />
                      </div>
                    </div>
                    <div class="buttons">
                      <button type="button" class="quiet" disabled={i === 0} onClick={() => move(i, -1)}>Move up</button>
                      <button type="button" class="quiet" disabled={i === lines.length - 1} onClick={() => move(i, 1)}>Move down</button>
                      <button type="button" class="quiet" onClick={() => { setLines(lines.filter((_, j) => j !== i)); setOpen(null); }}>Remove</button>
                    </div>
                  </>
                )}
              </article>
            );
          })}
          <button type="button" onClick={() => { setPicking(true); toTop(); }}>Add or remove stretches</button>
        </section>
        {name === null ? (
          <button type="button" class="quiet small" disabled={!lines.length} onClick={() => setName('')}>Save as a routine</button>
        ) : (
          <div class="nested">
            <TextField label="Name of the routine" value={name} placeholder="e.g. After a run" onChange={(v) => setName(v ?? '')} />
            <div class="buttons">
              <button type="button" onClick={() => setName(null)}>Cancel</button>
              <button
                type="button"
                class="log"
                disabled={!name.trim()}
                onClick={() => {
                  addWorkout(name.trim(), 'mobility', lines.map((l, i) => newLine(l.exerciseId, i + 1, { sets: l.sets, duration_s: l.seconds, reps: l.reps, notes: l.text })));
                  say(`${name.trim()} saved. It waits under Stretch, and in the Library.`);
                  setName(null);
                }}
              >
                Save routine
              </button>
            </div>
          </div>
        )}
        {props.byHand && <button type="button" class="quiet small" onClick={props.byHand}>Log it without the timer</button>}
      </main>
      <footer class="finish"><button type="button" class="primary" disabled={!lines.length} onClick={() => props.onStart(lines)}>Start</button></footer>
    </>
  );
}

/** Stretching on its own, from Today. */
export function StretchScreen() {
  return (
    <StretchSetup
      title="Stretching"
      lines={[]}
      onBack={goBack}
      onStart={(lines) => {
        const id = newSession('mobility');
        // Only suggestions: a session without a single stretch is never saved.
        Object.assign(drafts.get(id)!.row, { title: 'Stretching', start_time: timeNow() } as AnyRow);
        startStretching(id, lines, (n, minutes) => {
          if (n) drafts.edit(id, { duration_min: minutes });
          go(n ? `session/${id}` : 'today', true);
        });
        go(`stretch-run/${id}`, true);
      }}
    />
  );
}

/** The stretches of a planned session: one part of it, or all of them when stretching is the session. */
export function StretchPlanScreen({ id, part }: { id: string; part: string }) {
  const p = plan.value.find((x) => x.id === id);
  // What it was when he opened it: it must not shrink under his hands.
  const [lines, setLines] = useState<Line[] | null>(null);
  const ready = !!p && loaded.value;
  useEffect(() => {
    if (ready && !lines) setLines(stretchesToDo(p).filter((l) => part === 'all' || l.part === part).map((l) => l.line));
  }, [ready]);
  if (!p || !lines?.length) {
    return (
      <main>
        <p class="empty">{!loaded.value || (p && !lines) ? 'Loading…' : 'There is nothing left to stretch here.'}</p>
        <button type="button" onClick={goBack}>Back</button>
      </main>
    );
  }
  const whole = part === 'all';
  return (
    <StretchSetup
      title={whole ? p.title! : `${PART_BUTTON[part as Part] ?? 'Stretches'}: ${p.title}`}
      lines={lines}
      note={whole ? p.coach_notes : null}
      onBack={goBack}
      {...(whole ? { byHand: () => go(`session/${startPlanned(p, dayDone(p))}`, true) } : {})}
      onStart={(chosen) => {
        // The rows go to the session he has logged for this plan, or to a new one that the main work joins later.
        const started = sessionFor(p);
        if (started) openDraft(started);
        const session = started?.id ?? newSession(p.session_type!, p);
        if (!drafts.get(session)?.children) {
          say('Open the session once first, so this phone knows what is in it.');
          return go(`session/${session}`, true);
        }
        if (whole && drafts.get(session)!.row.updated_at === null) drafts.get(session)!.row.start_time ??= timeNow();
        startStretching(session, chosen, (n, minutes) => {
          if (n && whole && drafts.get(session)!.row.duration_min === null) drafts.edit(session, { duration_min: minutes });
          if (!whole) say(n ? `${counted(n)} logged with ${p.title}.` : 'No stretch was logged.');
          go(n && whole ? `session/${session}` : 'today', true);
        });
        go(`stretch-run/${session}`, true);
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// Inside another session
// ---------------------------------------------------------------------------

/** A button per part of the plan, and the way to add more. The timer opens on top, so the form stays open. */
export function Stretching({ session, parts, add = false }: { session: Session; parts: Part[]; add?: boolean }) {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [title, setTitle] = useState('');
  const id = session.id!;
  // Without its rows, saving would overwrite the ones this phone doesn't know.
  if (!drafts.get(id)?.children) return null;
  const todo = byPart(stretchesOpen(session), parts);
  const open = (name: string, next: Line[]) => {
    setTitle(name);
    setLines(next);
  };
  const close = () => {
    closeStretching();
    setLines(null);
  };
  return (
    <>
      {todo.map((p) => <PartButton key={p.part} part={p.part} lines={p.lines} onClick={() => open(PART_BUTTON[p.part], p.lines)} />)}
      {add && <button type="button" onClick={() => open('Stretches', [])}>Add stretches</button>}
      {lines && (
        <div class="sheet" role="dialog" aria-modal="true" aria-label={title}>
          {routine.value?.session === id ? (
            <StretchRunning />
          ) : (
            <StretchSetup
              title={title}
              lines={lines}
              onBack={close}
              onStart={(chosen) =>
                startStretching(id, chosen, (n) => {
                  close();
                  say(n ? `${counted(n)} logged.` : 'No stretch was logged.');
                })
              }
            />
          )}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Running
// ---------------------------------------------------------------------------

export function StretchRunScreen({ id }: { id: string }) {
  const running = routine.value?.session === id;
  useEffect(() => {
    // The app was closed in the middle. Everything finished is in the session.
    if (!running) go(drafts.get(id) ? `session/${id}` : 'today', true);
    return () => {
      closeStretching();
      leaveSession(id);
    };
  }, [id]);
  return running ? <StretchRunning /> : null;
}

/** Fills the screen while the clock runs. Readable from the floor, and hands-free unless reps are counted. */
export function StretchRunning() {
  const r = routine.value;
  useEffect(() => () => closeStretching(), []);
  if (!r || !r.run.step) return null;
  const { run } = r;
  const v = run.countdown.view(stretchBeat.value);
  const step = run.step!;
  const line = run.line!;
  const e = find(line.exerciseId);
  const byReps = line.seconds === null;
  const stretching = run.stretching;
  const kind = stretching ? 'work' : 'ready';
  const pictures = prefs.value.demos ? DEMOS.get(line.exerciseId) : undefined;
  const cue = cueFor(e, line.text);
  const word = v.paused ? 'Paused' : !stretching ? 'Get ready' : v.fresh ? 'Go' : byReps || e?.stretch_type === 'dynamic' ? 'Move' : 'Hold';
  const where = [`Stretch ${step.line + 1} of ${run.lines.length}`, line.sets > 1 ? `Round ${step.set + 1} of ${line.sets}` : null].filter(Boolean).join(' · ');
  return (
    <div class={`hang-run stretch-run ${kind} ${stretching && byReps ? 'calm' : v.stage}`}>
      <button type="button" class="hang-face" aria-label={v.paused ? 'Go on' : 'Pause'} onClick={pauseStretching}>
        <span class="hang-where">{where}</span>
        <span class="stretch-name">{e?.name}</span>
        {step.side && <span class="stretch-side">{step.side === 'left' ? 'Left side' : 'Right side'}</span>}
        {pictures && <span class="stretch-picture"><Poses key={line.exerciseId} pictures={pictures} name={e!.name!} playing={!v.paused} /></span>}
        <span class="stretch-clock">
          <span class="hang-word">{word}</span>
          <span class="hang-digits" role="timer">{stretching && byReps ? line.reps : v.left >= 100 ? showClock(v.left) : v.left}</span>
          {stretching && byReps && <span class="hang-word">reps</span>}
        </span>
        {cue && <span class="stretch-cue">{cue}</span>}
        <small>{v.paused ? 'Tap the screen to go on' : 'Tap the screen to pause'}</small>
      </button>
      <div class="hang-controls">
        <button type="button" class="stretch-next" onClick={nextStretch}>{!stretching ? 'Start now' : byReps ? 'Done' : 'Next'}</button>
        <div class="buttons">
          <button type="button" onClick={skipStretch}>Skip this one</button>
          <button type="button" onClick={endStretching}>End</button>
        </div>
      </div>
    </div>
  );
}
