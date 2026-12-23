import type { AnyRow, ChildTab } from '../../../shared/api';
import { sameValue } from '../../../shared/validate';
import type { Draft, Problem } from '../core/drafts';
import { FIELD_LABEL } from '../labels';
import { drafts, goBack } from '../state';

const CHILD_LABEL: Record<string, string> = { StrengthSets: 'Sets', ClimbEntries: 'Climbs', HangSets: 'Hangs', EnduranceLegs: 'Legs' };

/** What the form shows when a draft couldn't be saved. */
export function ProblemCard({ draft, problem }: { draft: Draft; problem: Problem }) {
  if (problem.kind !== 'conflict') {
    return (
      <div class="notice warn" role="alert">
        <p>
          {problem.message} What you entered is safe on this phone{problem.kind === 'retry' ? ', and the app keeps trying.' : '.'}
        </p>
        <button type="button" onClick={() => void drafts.flush(draft.id)}>Try now</button>
      </div>
    );
  }
  const gone = !problem.current || problem.current.row.deleted === true;
  const settle = (choice: 'mine' | 'theirs') => {
    void drafts.resolve(draft.id, choice);
    // The draft may move to another row, so leave this form either way unless it stays the same one.
    if (choice === 'theirs' || problem.current?.row.id !== draft.id) goBack();
  };
  return (
    <div class="notice bad" role="alert">
      <p><b>{problem.message}</b> Nothing was overwritten. Which version do you want to keep?</p>
      {!gone && <Differences draft={draft} problem={problem} />}
      <div class="buttons">
        <button type="button" onClick={() => settle('mine')}>Keep mine</button>
        <button type="button" onClick={() => settle('theirs')}>{gone ? 'Let it go' : "Use the Sheet's"}</button>
      </div>
    </div>
  );
}

function Differences({ draft, problem }: { draft: Draft; problem: Extract<Problem, { kind: 'conflict' }> }) {
  const { row, children = {} } = problem.current!;
  const show = (v: AnyRow[string] | undefined) => (v === null || v === undefined ? 'blank' : v === true ? 'yes' : v === false ? 'no' : String(v));
  const lines = Object.keys(FIELD_LABEL)
    .filter((k) => k in row && !sameValue(draft.row[k], row[k]))
    .map((k) => [FIELD_LABEL[k]!, show(draft.row[k]), show(row[k])]);
  for (const tab of Object.keys(draft.children ?? {}) as ChildTab[]) {
    const mine = draft.children![tab]!;
    const theirs = children[tab] ?? [];
    const same = mine.length === theirs.length && mine.every((m) => theirs.some((t) => Object.keys(m).every((k) => k.endsWith('_at') || k === 'deleted' || k === 'session_id' || sameValue(m[k], t[k]))));
    if (!same) lines.push([CHILD_LABEL[tab] ?? tab, `${mine.length} logged`, `${theirs.length} logged`]);
  }
  if (!lines.length) return null;
  return (
    <table>
      <thead><tr><th></th><th>Mine</th><th>Sheet</th></tr></thead>
      <tbody>{lines.map(([label, mine, theirs]) => <tr><th>{label}</th><td>{mine}</td><td>{theirs}</td></tr>)}</tbody>
    </table>
  );
}
