/** A gym session while it happens: big buttons, one hand, chalk on the fingers. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { AnyRow } from '../../../shared/api';
import type { GradeSystem } from '../../../shared/grades';
import { showDate, timeNow, today } from '../core/clock';
import { DISCIPLINE_LABEL, type Climb } from '../core/climbs';
import {
  addLap, addTry, endingsFor, fromProject, gradeWindow, newClimb, projectsAt, resultsFor, setResult, summarizeGym, YDS_NUMBERS, type Project, type RopeOrBoulder,
} from '../core/gym';
import { describeItem, itemTabs, missingWork, plannedClimb } from '../core/plan';
import { isStretch } from '../core/stretches';
import { ulid } from '../core/ulid';
import {
  bouldersAt, changePlace, deleteSession, dismissed, dismissProject, drafts, exercises, finishPlanned, go, goBack, history, itemsOf, leaveSession, live, loaded, locations,
  openDraft, plan, sessions, setBoulders, setLive, setting, useDraft, visit, type Session,
} from '../state';
import { Choice, Field, NumberField, scale, TextField } from '../ui/fields';
import { PlaceField } from '../ui/place';
import { PlanFacts } from '../ui/plan-card';
import { ProblemCard } from '../ui/problem';
import { FormTop } from '../ui/shell';
import { PainFields } from './checkin';
import { LoadDetails } from './session';
import { Stretching } from './stretch';

const DISCIPLINES: Array<{ value: RopeOrBoulder; label: string }> = [
  { value: 'lead', label: 'Lead' },
  { value: 'top_rope', label: 'Top rope' },
  { value: 'auto_belay', label: 'Auto belay' },
  { value: 'boulder', label: 'Boulder' },
];
const ANGLES = [{ value: 'slab', label: 'Slab' }, { value: 'vertical', label: 'Vert' }, { value: 'overhang', label: 'Steep' }, { value: 'roof', label: 'Roof' }] as const;

export function GymScreen({ id }: { id: string }) {
  const { draft, state, problem } = useDraft(id);
  const known = sessions.value.find((s) => s.id === id);
  const finished = useRef(false);
  const [open, setOpen] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const [undo, setUndo] = useState<{ words: string; climbs: Climb[] } | null>(null);

  useEffect(() => () => leaveSession(id, finished.current), [id]);
  useEffect(() => {
    if (!draft && known) openDraft(known);
  }, [draft, known]);

  const row = draft?.row as Session | undefined;
  const climbs = (draft?.children?.ClimbEntries ?? []) as Climb[];
  const place = locations.value.find((l) => l.id === row?.location_id);
  const wall = place?.wall_height_m ?? null;

  // The wall height may arrive after the first climbs.
  const waiting = wall !== null && climbs.some((c) => c.discipline !== 'boulder' && c.height_m === null);
  useEffect(() => {
    if (waiting) save(climbs.map((c) => (c.discipline !== 'boulder' && c.height_m === null ? { ...c, height_m: wall } : c)));
  }, [waiting]);

  if (!draft || !row) {
    return (
      <main>
        <p class="empty">{loaded.value ? 'This session is not in the log.' : 'Loading…'}</p>
        <button type="button" onClick={goBack}>Back</button>
      </main>
    );
  }

  const set = (change: Partial<Session>) => drafts.edit(id, change as AnyRow);
  function save(next: Climb[], change: Partial<Session> = {}) {
    drafts.edit(id, change as AnyRow, { ClimbEntries: next.map((c, i) => ({ ...c, order: i + 1 })) as AnyRow[] });
  }
  const started = live.value?.id === id && live.value.startedAt !== null;
  const start = () => {
    setLive({ id, startedAt: Date.now() });
    return { start_time: row.start_time ?? timeNow() };
  };

  /** Every tap can be undone, once. */
  function tap(words: string, next: Climb[]) {
    setUndo({ words, climbs });
    // Climbing before tapping Start is still climbing.
    save(next, started ? {} : start());
  }
  const change = (c: Climb, next: Climb, words: string) => tap(`${words} on ${c.grade}`, climbs.map((x) => (x.id === c.id ? next : x)));
  function add(c: Climb) {
    const made = { ...c, id: ulid() };
    tap(`${c.grade} added`, [...climbs, made]);
    setOpen(made.id);
  }

  const past = history.value.filter((h) => h.session.id !== id && h.session.location_id === row.location_id && h.children.ClimbEntries?.length);
  const here = past.map((h) => ({ date: h.session.date!, climbs: h.children.ClimbEntries as Climb[] }));
  const projects = row.location_id ? projectsAt(here, today(), dismissed.value, climbs) : [];
  const planned = plan.value.find((p) => p.id === row.plan_session_id);
  // The stretches are right here, so they are no reason to come back.
  const others = itemTabs(itemsOf(row.plan_session_id).filter((i) => !isStretch(exercises.value.find((e) => e.id === i.exercise_id)))).some((t) => t !== 'ClimbEntries');

  const finish = () => {
    if (drafts.get(id)!.rev === 0) drafts.edit(id, {});
    finishPlanned(id, missingWork(itemsOf(row.plan_session_id), draft.children ?? {}).length > 0);
    finished.current = true;
    setLive(null);
    goBack();
  };

  if (ending) {
    return (
      <>
        <FormTop state={state} isNew={row.updated_at === null} />
        <main class="form">
          <h1>How was it?</h1>
          {problem && <ProblemCard draft={draft} problem={problem} />}
          <Summary climbs={climbs} place={row.location_id} />
          <div class="pair">
            <Field label="Started">
              {(f) => <input id={f} type="time" value={row.start_time ?? ''} onInput={(e) => set({ start_time: e.currentTarget.value.slice(0, 5) || null })} />}
            </Field>
            <NumberField label="Duration (min)" value={row.duration_min} onChange={(v) => set({ duration_min: v })} />
          </div>
          <Choice label="Effort (RPE)" options={scale(1, 10)} value={row.rpe} clearable ends={['Very easy', 'Maximal']} onChange={(v) => set({ rpe: v })} />
          <Choice label="How you felt" options={scale(1, 5)} value={row.feel} clearable ends={['Awful', 'Great']} onChange={(v) => set({ feel: v })} />
          <PainFields row={row} set={set} />
          <Field label="Notes">
            {(f) => <textarea id={f} rows={3} value={row.notes ?? ''} onInput={(e) => set({ notes: e.currentTarget.value || null })} />}
          </Field>
          <button type="button" class="quiet" onClick={() => setEnding(false)}>Back to climbing</button>
        </main>
        <footer class="finish"><button type="button" class="primary" onClick={finish}>Save and finish</button></footer>
      </>
    );
  }

  return (
    <>
      <FormTop state={state} isNew={row.updated_at === null} />
      <main class="form">
        <h1>{row.title ?? 'At the gym'}</h1>
        {problem && <ProblemCard draft={draft} problem={problem} />}
        <PlaceField type="climb_indoor" value={row.location_id} onChange={(p) => changePlace(id, p)} />
        {planned && (
          <details class="card padded">
            <summary>The plan</summary>
            <div class="stack"><PlanFacts plan={planned} /></div>
          </details>
        )}
        <Stretching session={row} parts={['warmup', 'main']} />
        {!started && (
          <>
            <button type="button" class="primary" onClick={() => set(start())}>Start</button>
            <button
              type="button"
              class="quiet small"
              onClick={() => {
                setLive(null);
                go(`session/${id}`, true);
              }}
            >
              Already done? Use the form instead
            </button>
          </>
        )}
        {!draft.children ? (
          <LoadDetails row={row} />
        ) : (
          <>
            <FromPlan session={row} climbs={climbs} wall={wall} onAdd={add} />
            <AddClimb session={row} climbs={climbs} here={[...here].reverse().flatMap((h) => h.climbs)} wall={wall} onAdd={add} />
            {undo && (
              <button
                type="button"
                class="undo"
                onClick={() => {
                  save(undo.climbs);
                  setUndo(null);
                }}
              >
                Undo: {undo.words}
              </button>
            )}
            {climbs.length > 0 && (
              <section>
                <h2>Today’s climbs</h2>
                {[...climbs].reverse().map((c) => (
                  <ClimbCard
                    key={c.id}
                    climb={c}
                    open={open === c.id}
                    onOpen={() => setOpen(open === c.id ? null : c.id)}
                    onChange={(next, words) => change(c, next, words)}
                    onDetail={(next) => save(climbs.map((x) => (x.id === c.id ? next : x)))}
                    onDelete={() => tap(`${c.grade} deleted`, climbs.filter((x) => x.id !== c.id))}
                  />
                ))}
              </section>
            )}
            {projects.length > 0 && <Projects list={projects} onAdd={(p) => add(fromProject(p, wall, climbs.length + 1))} />}
            {climbs.length > 0 && <Summary climbs={climbs} place={row.location_id} />}
            <Stretching session={row} parts={['cooldown']} add />
            {others && <p class="hint">The plan also has other work. After you finish here, open this session again to log it.</p>}
          </>
        )}
        <button
          type="button"
          class="quiet small"
          onClick={() => {
            deleteSession(id);
            setLive(null);
            goBack();
          }}
        >
          Delete session
        </button>
      </main>
      <footer class="finish">
        <button
          type="button"
          class="soft"
          onClick={() => {
            const from = live.value?.id === id ? live.value.startedAt : null;
            if (from !== null && row.duration_min === null) set({ duration_min: Math.max(1, Math.round((Date.now() - from) / 60000)) });
            setEnding(true);
            scrollTo(0, 0);
          }}
        >
          Finish
        </button>
      </footer>
    </>
  );
}

/** The coach's climbs that aren't on today's list yet, one tap each. */
function FromPlan({ session, climbs, wall, onAdd }: { session: Session; climbs: Climb[]; wall: number | null; onAdd: (c: Climb) => void }) {
  const items = itemsOf(session.plan_session_id).filter((i) => i.item_type === 'climb');
  // Go by grade, so climbs he adds on his own don't tick off the coach's.
  const left = [...climbs];
  const todo = items.filter((i) => {
    const at = left.findIndex((c) => c.grade?.toLowerCase() === i.grade_target?.trim().toLowerCase());
    if (at !== -1) left.splice(at, 1);
    return at === -1;
  });
  if (!todo.length) return null;
  return (
    <section>
      <h2>From the plan</h2>
      <ul class="picks">
        {todo.map((item) => {
          const words = [describeItem(item, undefined, 'kg'), item.text].filter(Boolean).join('. ');
          const blank = { ...newClimb('lead', '', 'yds', wall, climbs.length + 1), discipline: climbs.at(-1)?.discipline ?? ('lead' as const) };
          const next = { ...plannedClimb(blank, item, setting('route_grade_system') as GradeSystem, bouldersAt(session.location_id)), laps: 0 };
          // A target such as "5.10a-b" is no single grade, so he picks one below.
          return <li key={item.id}>{next.grade ? <button type="button" class="pick" onClick={() => onAdd(next)}><strong>{words}</strong><span class="facts">Tap to add</span></button> : <p class="pick">{words}</p>}</li>;
        })}
      </ul>
    </section>
  );
}

/** Discipline, then grade. The grade's last tap adds the climb. `here` is everything climbed at this gym, oldest first. */
function AddClimb(props: { session: Session; climbs: Climb[]; here: Climb[]; wall: number | null; onAdd: (c: Climb) => void }) {
  const { session, climbs, here, wall } = props;
  const last = climbs.at(-1) ?? here.at(-1);
  const [discipline, setDiscipline] = useState<RopeOrBoulder>(DISCIPLINES.find((d) => d.value === last?.discipline)?.value ?? 'lead');
  const [number, setNumber] = useState<string | null>(null);
  const [shift, setShift] = useState(0);
  const boulders = bouldersAt(session.location_id);
  const system: GradeSystem = discipline === 'boulder' ? boulders : (setting('route_grade_system') as GradeSystem);
  const same = [...here, ...climbs].filter((c) => (c.discipline === 'boulder') === (discipline === 'boulder'));
  const add = (grade: string) => {
    props.onAdd(newClimb(discipline, grade, system, wall, climbs.length + 1));
    setNumber(null);
  };
  const usual = setting('boulder_grade_system') === 'font' ? ({ value: 'font', label: 'Font' } as const) : ({ value: 'v', label: 'V' } as const);
  const view = gradeWindow(system, same, 12, shift);

  return (
    <section>
      <Choice hideLabel label="Kind of climb" options={DISCIPLINES} value={discipline} onChange={(d) => { if (d) { setDiscipline(d); setNumber(null); setShift(0); } }} />
      {discipline === 'boulder' && session.location_id && (
        <Choice
          hideLabel
          label="How this gym grades boulders"
          options={[usual, { value: 'hex', label: 'Hex' }]}
          value={boulders === 'hex' ? 'hex' : usual.value}
          onChange={(s) => { if (s) { setBoulders(session.location_id!, s); setShift(0); } }}
        />
      )}
      {system === 'yds' ? (
        number === null ? (
          <div class="grades" role="group" aria-label="Grade">
            {YDS_NUMBERS.map((n) => <button type="button" onClick={() => setNumber(n)}>{n}</button>)}
          </div>
        ) : (
          <div class="grades" role="group" aria-label={`${number}, which one?`}>
            {endingsFor(number, [...same].slice(-40)).map((e) => <button type="button" onClick={() => add(number + e)}>{number}{e}</button>)}
            <button type="button" class="quiet" onClick={() => setNumber(null)}>Other grade</button>
          </div>
        )
      ) : (
        <>
          <div class="grades" role="group" aria-label="Grade">
            {view.grades.map((g) => <button type="button" onClick={() => add(g)}>{g}</button>)}
          </div>
          {(view.easier || view.harder) && (
            <div class="buttons">
              <button type="button" disabled={!view.easier} onClick={() => setShift(shift - 1)}>Easier</button>
              <button type="button" disabled={!view.harder} onClick={() => setShift(shift + 1)}>Harder</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function ClimbCard(props: { climb: Climb; open: boolean; onOpen: () => void; onChange: (next: Climb, words: string) => void; onDetail: (next: Climb) => void; onDelete: () => void }) {
  const { climb: c, open, onChange } = props;
  const label = resultsFor(c).find((r) => r.result === c.result)?.label ?? 'No result yet';
  const laps = c.laps ?? 0;
  return (
    <article class="card climb">
      <button type="button" class="card-head" aria-expanded={open} onClick={props.onOpen}>
        <strong>{c.grade}</strong>
        <span>
          <b>{label}</b>
          <span class="facts">
            {[DISCIPLINE_LABEL[c.discipline!], c.hold_color, c.wall, `${c.attempts} ${c.attempts === 1 ? 'try' : 'tries'}`, laps > 0 ? `${laps} ${laps === 1 ? 'lap' : 'laps'}` : null].filter(Boolean).join(', ')}
          </span>
        </span>
      </button>
      {open && (
        <div class="climb-body">
          <div class="big-buttons two">
            <button type="button" onClick={() => onChange(addTry(c), '+1 try')}>+1 try</button>
            <button type="button" onClick={() => onChange(addLap(c), '+1 lap')}>+1 lap</button>
          </div>
          <div class="big-buttons" role="group" aria-label={`Result of ${c.grade}`}>
            {resultsFor(c).map((r) => (
              <button type="button" aria-pressed={c.result === r.result} onClick={() => onChange(setResult(c, r.result), r.label)}>{r.label}</button>
            ))}
          </div>
          <details>
            <summary>Details</summary>
            <div class="stack">
              <div class="pair">
                <TextField label="Hold color" value={c.hold_color} onChange={(v) => props.onDetail({ ...c, hold_color: v })} />
                <TextField label="Wall" value={c.wall} onChange={(v) => props.onDetail({ ...c, wall: v })} />
              </div>
              <TextField label="Route name" value={c.route_name} onChange={(v) => props.onDetail({ ...c, route_name: v })} />
              <Choice label="Angle" options={[...ANGLES]} value={c.angle} clearable onChange={(v) => props.onDetail({ ...c, angle: v })} />
              <button type="button" class="danger" onClick={props.onDelete}>Delete this climb</button>
            </div>
          </details>
        </div>
      )}
    </article>
  );
}

function Projects({ list, onAdd }: { list: Project[]; onAdd: (p: Project) => void }) {
  return (
    <section>
      <h2>Projects here</h2>
      <ul class="picks">
        {list.map((p) => (
          <li key={p.root} class="logged">
            <button type="button" class="pick" onClick={() => onAdd(p)}>
              <strong>{[p.latest.grade, p.latest.hold_color, p.latest.route_name].filter(Boolean).join(', ')}</strong>
              <span class="facts">
                {p.tries} {p.tries === 1 ? 'try' : 'tries'} in {p.sessions} {p.sessions === 1 ? 'session' : 'sessions'}, last {showDate(p.lastTried, { month: 'short', day: 'numeric' })}. Tap to try again.
              </span>
            </button>
            <button type="button" class="quick" aria-label={`Put away ${p.latest.grade}`} onClick={() => dismissProject(p.root)}>Put away</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Summary({ climbs, place }: { climbs: Climb[]; place: string | null }) {
  const s = summarizeGym(climbs);
  const facts: Array<[string, string | number | null]> = [
    ['Hardest led', s.hardestLed],
    ['Hardest tried on lead', s.hardestAttempted],
    ['Hardest top rope', s.hardestTopRope],
    ['Hardest boulder', s.hardestBoulder],
    ['Climbs', s.climbs],
    ['Laps', s.laps],
    ['Tries', s.tries],
    ['Climbed, about', s.vert === null ? null : `${s.vert} m`],
  ];
  return (
    <section>
      <h2>So far</h2>
      <dl class="summary">
        {facts.filter(([, v]) => v !== null).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      {s.needsHeight && place && (
        <button type="button" class="quiet small" onClick={() => visit(`place/${place}`)}>Add this gym’s wall height</button>
      )}
    </section>
  );
}
