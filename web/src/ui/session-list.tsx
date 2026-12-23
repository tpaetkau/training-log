import { drafts, go, type Session, useDraft } from '../state';
import { showDate } from '../data/clock';
import { TYPE_LABEL } from '../labels';

export function openSession(row: Session): void {
  drafts.open('Sessions', row);
  go(`session/${row.id}`);
}

function facts(row: Session): string {
  return [
    row.title ? TYPE_LABEL[row.session_type!] : null,
    row.start_time,
    row.duration_min === null ? null : `${row.duration_min} min`,
    row.rpe === null ? null : `Effort ${row.rpe}`,
  ]
    .filter((f) => f !== null)
    .map((f) => f.replace(/ /g, '\u00a0')) // break lines between facts, never inside one
    .join(' · ');
}

function SessionRow({ row }: { row: Session }) {
  const { state, problem } = useDraft(row.id!);
  const note = state === 'problem' ? (problem!.kind === 'conflict' ? 'Needs a decision' : 'Not saved') : state === 'saved' ? null : 'Saving…';
  return (
    <li>
      <button type="button" class="session" onClick={() => openSession(row)}>
        <span class="day">
          <b>{showDate(row.date!, { day: 'numeric' })}</b>
          {showDate(row.date!, { weekday: 'short' })}
        </span>
        <span class="what">
          <strong>{row.title ?? TYPE_LABEL[row.session_type!]}</strong>
          <span class="facts">{facts(row)}</span>
        </span>
        {note && <span class={`state ${state}`}>{note}</span>}
      </button>
    </li>
  );
}

export function SessionList({ rows }: { rows: Session[] }) {
  return <ul class="sessions">{rows.map((r) => <SessionRow key={r.id} row={r} />)}</ul>;
}
