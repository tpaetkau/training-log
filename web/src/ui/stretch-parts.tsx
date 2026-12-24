/** The button that starts the stretches of one part of a session. */
import { describeLine, lineSeconds, type Line, type Part } from '../core/stretches';
import { exercises } from '../state';

const find = (id: string) => exercises.value.find((e) => e.id === id);
export const about = (lines: readonly Line[]) => `about ${Math.max(1, Math.round(lines.reduce((n, l) => n + lineSeconds(l, find(l.exerciseId)), 0) / 60))} min`;
export const PART_BUTTON: Record<Part, string> = { warmup: 'Warm-up stretches', main: 'Stretches', cooldown: 'Cool-down stretches' };

/** What a tap will start: "Warm-up stretches", and below it how many and how long. */
export function PartButton({ part, lines, onClick }: { part: Part; lines: Line[]; onClick: () => void }) {
  return (
    <button type="button" class="part" onClick={onClick}>
      <strong>{PART_BUTTON[part]}</strong>
      <span class="facts">
        {lines.length === 1 ? `${find(lines[0]!.exerciseId)?.name}, ${describeLine(lines[0]!, find(lines[0]!.exerciseId))}` : `${lines.length} stretches, ${about(lines)}`}
      </span>
    </button>
  );
}

/** Lines of a plan row or a session, gathered by part. */
export const byPart = (left: ReadonlyArray<{ part: Part; line: Line }>, parts: readonly Part[]) =>
  parts.map((part) => ({ part, lines: left.filter((l) => l.part === part).map((l) => l.line) })).filter((p) => p.lines.length);
