/** Hangboard: choose a workout, look it over, run it, and close the session. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { AnyRow } from '../../../shared/api';
import { HANG_PROTOCOLS } from '../../../shared/schema';
import { today } from '../core/clock';
import { blockFrom, blocksFromPlan, itemFrom, setsOf, workoutSeconds, type Block } from '../core/hang-run';
import { PROTOCOL_LABEL, type Hang } from '../core/hangs';
import { missingWork, type PlanSession } from '../core/plan';
import { showClock } from '../core/timer';
import {
  answerHang, beat, cameOff, closeWorkout, correctLast, endWorkout, setNextLoad, skipNextSet, startWorkout, togglePause, workout, type Workout,
} from '../hang-timer';
import {
  addHangWorkout, archive, dayDone, deleteRow, deleteSession, drafts, finishPlanned, go, goBack, hangItemsOf, hangWorkouts, history, itemsOf, leaveSession, loaded,
  newSession, openDraft, openLibrary, plan, say, sessions, startPlanned, useDraft, type HangWorkout, type Session,
} from '../state';
import { BoardPicture } from '../ui/board';
import { Blocks, describeHold, holdName } from '../ui/blocks';
import { Choice, Field, NameField, NumberField, scale, Select, TextField, YES_NO } from '../ui/fields';
import { LoadStepper } from '../ui/load';
import { ProblemCard } from '../ui/problem';
import { FormTop, SheetBadge } from '../ui/shell';

const daysSince = (date: string): number => Math.round((Date.parse(today()) - Date.parse(date)) / 86400000);
const ago = (date: string): string => {
  const n = daysSince(date);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
};
const minutes = (seconds: number) => `${Math.max(1, Math.round(seconds / 60))} min`;
const blocksOf = (id: string): Block[] => hangItemsOf(id).map(blockFrom);

/** The last session with hangs, and the last one with this name. */
const lastHangs = (name?: string) => history.value.find((h) => h.children.HangSets?.length && (!name || h.session.title === name))?.session.date ?? null;

/** The load he used last on the same hold, grip and fingers. Sets with feet on don't count: their load is unknown. */
function lastLoad(b: Block): number | null {
  if (b.feet_on) return null;
  for (const { children } of history.value) {
    const found = ((children.HangSets ?? []) as Hang[]).findLast((h) => h.hold_no === b.hold_no && h.edge_mm === b.edge_mm && h.grip === b.grip && (h.fingers ?? 'four') === (b.fingers ?? 'four') && !h.feet_on);
    if (found) return found.added_load_kg ?? 0;
  }
  return null;
}

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------

const RANK = { preferred: 0, ok: 1, hold: 2 };

export function HangList() {
  const [putAway, setPutAway] = useState(false);
  const all = hangWorkouts.value;
  const shown = all
    .filter((w) => putAway || !w.archived)
    .sort((a, b) => RANK[a.coach_status ?? 'ok'] - RANK[b.coach_status ?? 'ok'] || a.name!.localeCompare(b.name!));
  const planned = plan.value.filter((p) => p.date === today() && p.session_type === 'hangboard' && p.status === 'planned');
  const last = lastHangs();
  const archived = all.filter((w) => w.archived).length;
  return (
    <>
      <header class="top">
        <button type="button" class="quiet" onClick={goBack}>Back</button>
        <h1>Hangboard</h1>
        <SheetBadge />
      </header>
      <main>
        <p>{last ? `Last hang session: ${ago(last)}.` : 'No hang sessions yet.'} Warm up before you start.</p>
        {planned.map((p) => (
          <button type="button" class="primary" key={p.id} onClick={() => go(`hang-plan/${p.id}`)}>Today’s plan: {p.title}</button>
        ))}
        {shown.length ? (
          <ul class="picks">
            {shown.map((w) => {
              const blocks = blocksOf(w.id!);
              const done = lastHangs(w.name!);
              const holds = [...new Set(blocks.map((b) => b.hold_no).filter((n) => n !== null))];
              return (
                <li key={w.id}>
                  <button type="button" class="pick" onClick={() => go(`hang/${w.id}`)}>
                    <strong>{w.name}</strong>
                    <span class="facts">
                      {[
                        w.archived ? 'Archived' : null,
                        minutes(workoutSeconds(blocks)),
                        holds.length ? `hold ${holds.join(', ')}` : null,
                        done ? `last ${ago(done)}` : 'not done yet',
                      ].filter(Boolean).join(' · ')}
                    </span>
                    {w.coach_status === 'preferred' && <span class="chip done">Coach’s pick</span>}
                    {w.coach_status === 'hold' && <span class="chip skipped">On hold{w.coach_note ? `: ${w.coach_note}` : ''}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p class="empty">{loaded.value ? 'No workouts yet.' : 'Loading…'}</p>
        )}
        <button
          type="button"
          onClick={() => {
            const blank: Block = { hold_no: 19, edge_mm: 23, grip: 'half_crimp', fingers: 'four', hands: 'both', feet_on: false, added_load_kg: null, hang_s: 10, rest_s: null, reps: 1, sets: 3, set_rest_s: 180, rest_after_s: null, effort: null };
            go(`hang-edit/${addHangWorkout({ name: 'New hang workout', protocol: 'other' }, [itemFrom(blank, 1)])}`);
          }}
        >
          New workout
        </button>
        <button type="button" class="quiet" onClick={() => go(`session/${newSession('hangboard')}`)}>Log hangs without the timer</button>
        {archived > 0 && <button type="button" class="quiet" onClick={() => setPutAway(!putAway)}>{putAway ? 'Hide archived' : `Show ${archived} archived`}</button>}
      </main>
    </>
  );
}

// ---------------------------------------------------------------------------
// The preview
// ---------------------------------------------------------------------------

export function HangPreview({ id }: { id: string }) {
  const w = hangWorkouts.value.find((x) => x.id === id);
  const blocks = blocksOf(id);
  if (!w || !blocks.length) return <Missing what="workout" />;
  return <Preview key={blocks.length} name={w.name!} protocol={w.protocol} blocks={blocks} saved={w} />;
}

export function HangPlanPreview({ id }: { id: string }) {
  const p = plan.value.find((x) => x.id === id);
  if (!p) return <Missing what="plan" />;
  const found = blocksFromPlan(itemsOf(id), (wid) => {
    const w = hangWorkouts.value.find((x) => x.id === wid);
    return w ? { protocol: w.protocol, items: hangItemsOf(wid) } : null;
  });
  return <Preview key={found.blocks.length} name={p.title!} protocol={found.protocol} blocks={found.blocks} assumed={found.assumed} planned={p} />;
}

function Missing({ what }: { what: string }) {
  return (
    <main>
      <p class="empty">{loaded.value ? `This ${what} is not there any more.` : 'Loading…'}</p>
      <button type="button" onClick={goBack}>Back</button>
    </main>
  );
}

function Preview(props: { name: string; protocol: Hang['protocol']; blocks: Block[]; saved?: HangWorkout; assumed?: string[]; planned?: PlanSession }) {
  const { name, protocol, saved, planned } = props;
  // Changes here are for today only, unless he saves them.
  const [blocks, setBlocks] = useState(props.blocks);
  const [sure, setSure] = useState(saved?.coach_status !== 'hold');
  const [asking, setAsking] = useState(false);
  const last = lastHangs();
  const begin = () => (sure ? startWorkout({ name, protocol, blocks, ...(planned ? { plan: planned } : {}) }) : setAsking(true));
  return (
    <>
      <header class="top">
        <button type="button" class="quiet" onClick={() => go('hang', true)}>Back</button>
        <SheetBadge />
      </header>
      <main class="form">
        <h1>{name}</h1>
        {blocks.length > 0 && <p class="targets"><span>{minutes(workoutSeconds(blocks))}</span>{protocol && protocol !== 'other' && <span>{PROTOCOL_LABEL[protocol]}</span>}<span>{setsOf(blocks).length} sets</span></p>}
        {saved?.coach_status === 'hold' && <div class="notice warn"><p><b>Your coach has this on hold.</b> {saved.coach_note}</p></div>}
        {saved?.coach_status !== 'hold' && saved?.coach_note && <p><b>From the coach:</b> {saved.coach_note}</p>}
        {planned?.coach_notes && <p><b>From the coach:</b> {planned.coach_notes}</p>}
        {saved?.summary && <p>{saved.summary}</p>}
        <p class="hint">Warm up first.{last ? ` Your last hang session was ${ago(last)}.` : ''}</p>
        <BoardPicture holds={blocks.map((b) => b.hold_no)} />
        {!!props.assumed?.length && <div class="notice"><p>The plan leaves this open, so I chose: {props.assumed.join('; ')}. Change it below if you like.</p></div>}
        <section>
          <h2>The work</h2>
          <Blocks blocks={blocks} onChange={setBlocks} lastLoad={lastLoad} />
        </section>
        <section>
          <button
            type="button"
            disabled={!blocks.length}
            onClick={() => {
              const mine = `${name} (mine)`;
              addHangWorkout({ name: mine, protocol, summary: saved?.summary ?? null, source_note: saved?.source_note ?? null }, blocks.map((b, i) => itemFrom(b, i + 1)));
              say(`Saved as “${mine}”.`);
            }}
          >
            Save as my own workout
          </button>
          {saved && <button type="button" onClick={() => go(`hang-edit/${saved.id}`)}>Edit this workout</button>}
          {planned && <button type="button" class="quiet" onClick={() => go(`session/${startPlanned(planned, dayDone(planned))}`, true)}>Log it without the timer</button>}
        </section>
        {saved?.source_note && <p class="hint">{saved.source_note}</p>}
      </main>
      <footer class="finish">
        {asking ? (
          <div class="buttons">
            <button type="button" onClick={() => setAsking(false)}>Not now</button>
            <button type="button" class="primary" onClick={() => { setSure(true); startWorkout({ name, protocol, blocks }); }}>Start anyway</button>
          </div>
        ) : (
          <button type="button" class="primary" disabled={!blocks.length} onClick={begin}>Start</button>
        )}
      </footer>
    </>
  );
}

// ---------------------------------------------------------------------------
// The editor
// ---------------------------------------------------------------------------

export function HangEdit({ id }: { id: string }) {
  const { draft, state, problem } = useDraft(id);
  const known = hangWorkouts.value.find((w) => w.id === id);
  useEffect(() => () => drafts.close(id), [id]);
  useEffect(() => {
    if (!draft && known) openLibrary('HangWorkouts', known as AnyRow);
  }, [draft, known]);
  if (!draft) return <Missing what="workout" />;
  const row = draft.row as HangWorkout;
  const set = (c: Partial<HangWorkout>) => drafts.edit(id, c as AnyRow);
  const items = hangItemsOf(id);
  const blocks = items.map(blockFrom);
  /** Keep the ids of rows that stay, so the Sheet updates them in place. */
  const save = (next: Block[]) => {
    const rows = next.map((b, i) => {
      const at = blocks.indexOf(b);
      const same = at !== -1 ? items[at] : next.length === blocks.length ? items[i] : undefined;
      return { ...itemFrom(b, i + 1), ...(same ? { id: same.id } : {}) };
    });
    drafts.edit(id, {}, { HangWorkoutItems: rows as AnyRow[] });
  };
  const used = plan.value.some((p) => itemsOf(p.id).some((i) => i.hang_workout_id === id));
  return (
    <>
      <FormTop state={state} isNew={row.updated_at === null} />
      <main class="form">
        <h1>{row.name}</h1>
        {problem && <ProblemCard draft={draft} problem={problem} />}
        <NameField label="Name" value={row.name!} onChange={(name) => set({ name })} />
        <Select label="Protocol" options={Object.fromEntries(HANG_PROTOCOLS.map((p) => [p, PROTOCOL_LABEL[p]])) as typeof PROTOCOL_LABEL} value={row.protocol} onChange={(p) => p && set({ protocol: p })} />
        <TextField label="Summary" value={row.summary} onChange={(summary) => set({ summary })} />
        <BoardPicture holds={blocks.map((b) => b.hold_no)} />
        <section>
          <h2>The work, {minutes(workoutSeconds(blocks))}</h2>
          <Blocks blocks={blocks} onChange={save} />
        </section>
        <section>
          <button type="button" onClick={() => go(`hang-edit/${addHangWorkout({ name: `${row.name} (copy)`, protocol: row.protocol, summary: row.summary, source_note: row.source_note }, blocks.map((b, i) => itemFrom(b, i + 1)))}`, true)}>Make a copy</button>
          <button type="button" onClick={() => archive('HangWorkouts', row, !row.archived)}>{row.archived ? 'Bring back' : 'Archive'}</button>
          {row.source === 'tyler' && !used && <button type="button" class="danger" onClick={() => { deleteRow('HangWorkouts', id, row.name!); go('hang', true); }}>Delete</button>}
        </section>
      </main>
      <footer class="finish"><button type="button" class="soft" onClick={() => go('hang', true)}>Done</button></footer>
    </>
  );
}

// ---------------------------------------------------------------------------
// Running
// ---------------------------------------------------------------------------

export function HangRunScreen({ id }: { id: string }) {
  const finished = useRef(false);
  const { draft } = useDraft(id);
  const known = sessions.value.find((s) => s.id === id);
  const w = workout.value?.session === id ? workout.value : null;
  useEffect(
    () => () => {
      // Leaving the screen can't leave him hanging: stop, and log what was done.
      if (workout.value?.session === id) {
        endWorkout();
        closeWorkout();
      }
      leaveSession(id, finished.current);
    },
    [id],
  );
  useEffect(() => {
    if (!draft && known) openDraft(known);
  }, [draft, known]);
  if (!draft) return <Missing what="session" />;
  beat.value; // follow the clock
  if (w && !w.run.done) return <Running w={w} />;
  return <End id={id} w={w} onFinish={() => (finished.current = true)} />;
}

function Running({ w }: { w: Workout }) {
  const { run } = w;
  const [menu, setMenu] = useState(false);
  const v = run.countdown.view(beat.value);
  const step = run.now!;
  const resting = step.what === 'rest' || step.what === 'set rest';
  const shown = step.what === 'hang' ? step : run.next!;
  const set = run.sets[shown.set]!;
  const last = run.lastHang;
  const kind = step.what === 'hang' ? 'work' : step.what === 'ready' ? 'ready' : 'rest';
  const word = v.paused ? 'Paused' : step.what === 'hang' ? (v.fresh ? 'Go' : 'Hang') : step.what === 'ready' ? 'Get ready' : 'Rest';

  if (run.asking) {
    return (
      <div class="hang-run rest">
        <div class="hang-ask" role="alertdialog" aria-label="Did you finish that hang?">
          <h1>Did you finish that hang?</h1>
          <p>The app was out of sight, so it stopped the clock.</p>
          <button type="button" onClick={() => answerHang(true)}>Yes, I held it</button>
          <button type="button" onClick={() => answerHang(false)}>No, I came off</button>
        </div>
      </div>
    );
  }
  return (
    <div class={`hang-run ${kind} ${v.stage} ${step.what === 'set rest' ? 'between' : ''}`}>
      <button type="button" class="hang-face" aria-label={v.paused ? 'Go on' : 'Pause'} onClick={togglePause}>
        <span class="hang-where">Set {shown.set + 1} of {run.sets.length}{set.of.reps > 1 ? ` · Hang ${shown.rep} of ${set.of.reps}` : ''}</span>
        <span class="hang-word">{word}</span>
        <span class={`hang-digits ${v.left >= 60 ? 'long' : ''}`} role="timer">{v.left >= 60 ? showClock(v.left) : v.left}</span>
        {v.stage === 'warn' && <span class="hang-soon">10 seconds</span>}
        <span class="hang-hold">
          {step.what !== 'hang' && <small>Next</small>}
          {holdName(set.of)}
          <small>{describeHold(set.of)}</small>
          {step.what !== 'hang' && set.of.effort && <small>{set.of.effort}</small>}
        </span>
        <BoardPicture holds={[set.of.hold_no]} />
        {step.what === 'ready' && <small>Tap the screen to pause</small>}
      </button>
      <div class="hang-controls">
        {step.what === 'hang' && <button type="button" class="came-off" onClick={cameOff}>Came off</button>}
        {resting && last && <LastHang {...last} />}
        {step.what === 'set rest' && !set.of.feet_on && <LoadStepper label="Load for the next set" kg={set.of.added_load_kg} added onChange={setNextLoad} />}
        {step.what === 'set rest' ? (
          <div class="buttons">
            <button type="button" onClick={skipNextSet}>Skip the next set</button>
            <button type="button" onClick={endWorkout}>End workout</button>
          </div>
        ) : (
          (v.paused || menu) && <button type="button" onClick={endWorkout}>End workout</button>
        )}
        {!v.paused && !menu && step.what !== 'set rest' && step.what !== 'hang' && <button type="button" class="hang-more" onClick={() => setMenu(true)}>More</button>}
      </div>
    </div>
  );
}

/** The clock can't see him come off, so the last hang can be put right afterwards. */
function LastHang({ seconds, target }: { seconds: number; target: number }) {
  return (
    <div class="hang-last">
      <span>Last hang: {seconds >= target ? 'held' : `${seconds} of ${target} s`}</span>
      {seconds < target && <button type="button" onClick={() => correctLast(target)}>I held it</button>}
      <button type="button" aria-label="Last hang: a second less" disabled={seconds <= 0} onClick={() => correctLast(seconds - 1)}>−1 s</button>
      <button type="button" aria-label="Last hang: a second more" disabled={seconds >= target} onClick={() => correctLast(seconds + 1)}>+1 s</button>
    </div>
  );
}

/** The last questions. Also where a session lands when the app was closed in the middle of a workout. */
function End({ id, w, onFinish }: { id: string; w: Workout | null; onFinish: () => void }) {
  const { draft, state, problem } = useDraft(id);
  const row = draft!.row as Session;
  const sets = (draft!.children?.HangSets ?? []) as Hang[];
  const set = (c: Partial<Session>) => drafts.edit(id, c as AnyRow);
  useEffect(() => {
    if (w && row.duration_min === null) set({ duration_min: Math.max(1, Math.round((Date.now() - w.startedAt) / 60000)) });
  }, []);
  const finish = () => {
    const short = (w ? w.run.skipped > 0 : false) || missingWork(itemsOf(row.plan_session_id), draft!.children ?? {}).length > 0;
    finishPlanned(id, short);
    onFinish();
    closeWorkout();
    go('today', true);
  };
  return (
    <>
      <FormTop state={state} isNew={row.updated_at === null} />
      <main class="form">
        <h1>{row.title ?? 'Hangboard'}</h1>
        {problem && <ProblemCard draft={draft!} problem={problem} />}
        {!w && <p class="hint">The timer stopped when the app closed. Every set you finished is here.</p>}
        {sets.length ? (
          <ol class="hang-sets">
            {sets.map((h) => (
              <li key={h.id}>
                {h.reps === 1 && h.fail_s === null ? `Held ${h.hang_s} s` : `${h.reps} ${h.reps === 1 ? 'hang' : 'hangs'} of ${h.hang_s} s`}
                {h.fail_s === null ? '' : `, came off at ${h.fail_s} s`}
                <span class="facts"> {describeHold({ ...h, feet_on: !!h.feet_on } as unknown as Block)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p class="empty">No set was logged.</p>
        )}
        {w?.run.lastHang && <LastHang {...w.run.lastHang} />}
        <NumberField label="Duration (min)" value={row.duration_min} onChange={(v) => set({ duration_min: v })} />
        <Choice label="Effort (RPE)" options={scale(1, 10)} value={row.rpe} clearable ends={['Very easy', 'Maximal']} onChange={(v) => set({ rpe: v })} />
        <Choice label="Finger pain?" options={YES_NO} value={row.pain} clearable onChange={(v) => set(v ? { pain: v } : { pain: v, pain_area: null, pain_score: null })} />
        {row.pain && (
          <div class="nested">
            <div class="notice warn"><p><b>Skip hanging until it settles, and tell your coach.</b></p></div>
            <TextField label="Where" value={row.pain_area} placeholder="e.g. left ring finger" onChange={(v) => set({ pain_area: v })} />
            <Choice label="How bad" options={scale(0, 10)} value={row.pain_score} clearable ends={['None', 'Worst imaginable']} onChange={(v) => set({ pain_score: v })} />
          </div>
        )}
        <Field label="Notes">
          {(f) => <textarea id={f} rows={3} value={row.notes ?? ''} onInput={(e) => set({ notes: e.currentTarget.value || null })} />}
        </Field>
        <button type="button" class="quiet small" onClick={() => { closeWorkout(); deleteSession(id); go('today', true); }}>Delete session</button>
      </main>
      <footer class="finish"><button type="button" class="primary" onClick={finish}>Save and finish</button></footer>
    </>
  );
}
