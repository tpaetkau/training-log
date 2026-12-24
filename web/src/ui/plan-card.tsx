import { useState } from 'preact/hooks';
import { today } from '../core/clock';
import { blocks, choose, chosen, describeItem, STATUS_LABEL, targets, watchLine, type PlanItem, type PlanSession } from '../core/plan';
import { PART_LABEL, partOf, type Part } from '../core/stretches';
import { TYPE_LABEL } from '../labels';
import { exercises, go, hangWorkouts, itemsOf, loadUnit, logPlanned, planProblems, sessionFor, setPlan, stretchesToDo, useDraft } from '../state';
import { TextField } from './fields';
import { ProblemCard } from './problem';
import { byPart, PartButton } from './stretch-parts';

/** What the coach wrote. `within` a session, the loggers show the sets themselves, so they are left out here. */
export function PlanFacts({ plan, within = false }: { plan: PlanSession; within?: boolean }) {
  const items = itemsOf(plan.id).filter((i) => !within || i.item_type === 'interval' || i.item_type === 'note' || (i.item_type !== 'exercise' && i.text));
  const watch = watchLine(plan);
  const parts = (['warmup', 'main', 'cooldown'] as const).map((part) => ({ part, rows: items.filter((i) => partOf(i) === part) })).filter((p) => p.rows.length);
  return (
    <>
      {targets(plan).length > 0 && <p class="targets">{targets(plan).map((t) => <span>{t}</span>)}</p>}
      {watch && <p class="hint">{watch}</p>}
      {plan.purpose && <p>{plan.purpose}</p>}
      {parts.map(({ part, rows }) => (
        <div key={part}>
          {(parts.length > 1 || part !== 'main') && <h4>{PART_LABEL[part]}</h4>}
          <Items rows={rows} />
        </div>
      ))}
      {plan.details && <p class="long">{plan.details}</p>}
      {plan.coach_notes && <p class="long"><b>From the coach:</b> {plan.coach_notes}</p>}
    </>
  );
}

function Items({ rows }: { rows: PlanItem[] }) {
  return (
    <ul class="items">
      {rows.map((i) => {
        const exercise = exercises.value.find((e) => e.id === i.exercise_id);
        const words = describeItem(i, exercise, loadUnit());
        const name = i.item_type === 'exercise' ? (exercise?.name ?? i.exercise_id) : i.hang_workout_id ? (hangWorkouts.value.find((w) => w.id === i.hang_workout_id)?.name ?? i.hang_workout_id) : null;
        return (
          <li key={i.id}>
            {name && <b>{name} </b>}
            {[words, i.text].filter(Boolean).join('. ')}
          </li>
        );
      })}
    </ul>
  );
}

export function StatusChip({ plan }: { plan: PlanSession }) {
  return plan.status === 'planned' ? null : <span class={`chip ${plan.status}`}>{STATUS_LABEL[plan.status!]}</span>;
}

/** One planned session, with everything Tyler can do about it. */
export function PlanCard({ plan }: { plan: PlanSession }) {
  const [skipping, setSkipping] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const { draft, problem } = useDraft(plan.id!);
  const session = sessionFor(plan);
  // Stretches before and after. In a stretching session they are the session, and "Log this" starts them.
  const open = plan.status === 'planned' || ((plan.status === 'done' || plan.status === 'partial') && plan.date === today());
  const todo = open && plan.session_type !== 'mobility' ? stretchesToDo(plan) : [];
  const stretches = (...which: Part[]) => byPart(todo, which).map((p) => <PartButton key={p.part} part={p.part} lines={p.lines} onClick={() => go(`stretch/${plan.id}/${p.part}`)} />);
  return (
    <article class="card padded plan">
      <header>
        <div>
          <span class="facts">{TYPE_LABEL[plan.session_type!]}</span>
          <h3>{plan.title}</h3>
        </div>
        <StatusChip plan={plan} />
      </header>
      {draft && problem && <ProblemCard draft={draft} problem={problem} />}
      {plan.status_note && <p>{plan.status_note}</p>}
      <PlanFacts plan={plan} />
      {plan.status === 'planned' && !skipping && stretches('warmup')}
      {plan.status === 'planned' && !skipping && (
        <div class="buttons lead">
          <button type="button" class="primary" onClick={() => logPlanned(plan)}>{session ? 'Continue' : 'Log this'}</button>
          {!session && <button type="button" onClick={() => setSkipping(true)}>Skip</button>}
        </div>
      )}
      {!skipping && stretches('main', 'cooldown')}
      {skipping && plan.status === 'planned' && (
        <div class="nested">
          <TextField label="Why?" value={reason} placeholder="Optional. The coach reads this." onChange={setReason} />
          <div class="buttons">
            <button type="button" onClick={() => setSkipping(false)}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                setPlan(plan.id!, { status: 'skipped', session_id: null, status_note: reason });
                setSkipping(false);
              }}
            >
              Skip it
            </button>
          </div>
        </div>
      )}
      {plan.status === 'skipped' && (
        <button type="button" onClick={() => setPlan(plan.id!, { status: 'planned', session_id: null, status_note: null })}>Put it back</button>
      )}
      {session && plan.status !== 'planned' && <button type="button" onClick={() => logPlanned(plan)}>Open session</button>}
    </article>
  );
}

const pick = (options: PlanSession[], id: string) => {
  for (const { row, status } of choose(options, id)) setPlan(row.id!, { status, session_id: row.session_id, status_note: row.status_note });
};

/** The planned sessions of a day. Options stand side by side until Tyler picks one. */
export function PlanDay({ rows }: { rows: PlanSession[] }) {
  return (
    <>
      {blocks(rows).map((options) => {
        const picked = chosen(options);
        if (!picked) {
          return (
            <div class="options" key={options[0]!.id}>
              {options.map((o, i) => {
                const letter = o.option_label ?? String.fromCharCode(65 + i);
                return (
                  <article class="card padded plan" key={o.id}>
                    <span class="facts">{letter}: {TYPE_LABEL[o.session_type!]}</span>
                    <h3>{o.title}</h3>
                    <PlanFacts plan={o} />
                    <button type="button" class="log" onClick={() => pick(options, o.id!)}>Choose {letter}</button>
                  </article>
                );
              })}
            </div>
          );
        }
        const others = options.filter((o) => o.id !== picked.id);
        return (
          <div class="stack" key={options[0]!.id}>
            <PlanCard plan={picked} />
            {picked.status === 'planned' && !sessionFor(picked) && others.map((o) => (
              <button type="button" class="quiet" onClick={() => pick(options, o.id!)}>Switch to {o.option_label ? `${o.option_label}: ` : ''}{o.title}</button>
            ))}
          </div>
        );
      })}
    </>
  );
}

/** Slips in the coach's rows. A mistyped date would otherwise hide a session without a trace. */
export function PlanProblems() {
  const list = planProblems.value;
  if (!list.length) return null;
  return (
    <details class="notice warn">
      <summary>{list.length === 1 ? 'The plan has a slip' : `The plan has ${list.length} slips`} for the coach to fix</summary>
      <ul class="items">{list.map((p) => <li>{p}</li>)}</ul>
    </details>
  );
}
