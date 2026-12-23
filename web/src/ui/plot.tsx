/** One small chart: bars per week, or dots by day. Tap it or slide along it to read a value. */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { addDays } from '../../../shared/dates';
import { showDate } from '../core/clock';
import { ticksFor, withCommas, type Mark } from '../core/progress';

const DAY = 86400000;
const daysFrom = (from: string, date: string) => (Date.parse(date) - Date.parse(from)) / DAY;
export const shortDate = (date: string) => showDate(date, { month: 'short', day: 'numeric' });

export interface PlotProps {
  /** For screen readers. */
  name: string;
  kind: 'bars' | 'line' | 'dots';
  marks: Mark[];
  /** The Mondays shown, oldest first. */
  weeks: string[];
  selected: number;
  onSelect: (index: number) => void;
  height?: number;
  ticks?: number[];
  tickText?: (n: number) => string;
  /** Bars without an axis, for a stack of charts that share the scale of `ticks`. */
  bare?: boolean;
}

export function Plot(props: PlotProps) {
  const { marks, weeks, kind, bare } = props;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(330);
  useLayoutEffect(() => {
    const see = () => box.current && setWidth(box.current.clientWidth || 330);
    see();
    const watch = new ResizeObserver(see);
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  const ticks = props.ticks ?? ticksFor(marks.map((m) => m.value), { zero: kind === 'bars', whole: kind === 'line' });
  const tickText = props.tickText ?? withCommas;
  const height = props.height ?? 150;
  const left = bare ? 0 : Math.max(...ticks.map((t) => tickText(t).length)) * 7 + 8;
  const top = bare ? 2 : 8;
  const bottom = bare ? 1 : 20;
  const lo = ticks[0]!;
  const hi = ticks.at(-1)!;
  const days = weeks.length * 7;
  const slot = (width - left) / weeks.length;
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo)) * (height - top - bottom);
  /** Week marks sit in the middle of their week, day marks on their day. */
  const x = (m: Mark) => left + ((daysFrom(weeks[0]!, m.date) + (kind === 'line' ? 0.5 : 3.5)) / days) * (width - left);

  const current = marks[props.selected];
  const pick = (clientX: number) => {
    const at = clientX - box.current!.getBoundingClientRect().left;
    let best = 0;
    marks.forEach((m, i) => {
      // Of two marks in one place, the later one: the send, not the try.
      if (Math.abs(x(m) - at) <= Math.abs(x(marks[best]!) - at)) best = i;
    });
    if (best !== props.selected) props.onSelect(best);
  };

  const barWidth = Math.max(2, Math.min(16, slot - 2));
  const bar = (m: Mark) => {
    const h = y(lo) - y(m.value);
    const r = Math.min(4, barWidth / 2, h);
    const l = x(m) - barWidth / 2;
    return `M${l} ${y(lo)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${barWidth - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`;
  };

  // A month name where each month starts, as long as there is room.
  const months: Array<{ at: number; text: string }> = [];
  for (const [i, w] of weeks.entries()) {
    const end = addDays(w, 6);
    const at = left + i * slot;
    if ((Number(end.slice(8)) <= 7 || i === 0) && at + 26 <= width && (!months.length || at - months.at(-1)!.at >= 34)) months.push({ at, text: showDate(end, { month: 'short' }) });
  }

  return (
    <div
      ref={box}
      class="plot"
      role="slider"
      tabIndex={0}
      aria-label={props.name}
      aria-valuemin={0}
      aria-valuemax={Math.max(0, marks.length - 1)}
      aria-valuenow={props.selected}
      aria-valuetext={current ? `${shortDate(current.date)}: ${current.text}` : 'Nothing'}
      onPointerDown={(e) => pick(e.clientX)}
      onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && pick(e.clientX)}
      onKeyDown={(e) => {
        const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
        if (!by) return;
        e.preventDefault();
        props.onSelect(Math.max(0, Math.min(marks.length - 1, props.selected + by)));
      }}
    >
      <svg viewBox={`0 0 ${width} ${height}`} height={height} aria-hidden="true">
        {current && kind === 'bars' && <rect class="wash" x={x(current) - Math.max(slot, 4) / 2} y={0} width={Math.max(slot, 4)} height={y(lo)} rx={2} />}
        {!bare && ticks.map((t) => (
          <>
            <line class="grid" x1={left} x2={width} y1={y(t)} y2={y(t)} />
            <text x={left - 6} y={y(t) + 4} text-anchor="end">{tickText(t)}</text>
          </>
        ))}
        {bare && <line class="grid" x1={0} x2={width} y1={y(lo)} y2={y(lo)} />}
        {!bare && months.map((m) => <text x={m.at} y={height - 4}>{m.text}</text>)}
        {current && kind !== 'bars' && <line class="cross" x1={x(current)} x2={x(current)} y1={top} y2={height - bottom} />}
        {kind === 'bars' && marks.map((m) => m.value > lo && <path class="bar" d={bar(m)} />)}
        {kind === 'line' && marks.length > 1 && <polyline class="line" points={marks.map((m) => `${x(m)},${y(m.value)}`).join(' ')} />}
        {kind !== 'bars' && marks.map((m, i) => <circle class={m.open ? 'ring' : 'dot'} cx={x(m)} cy={y(m.value)} r={i === props.selected ? 7 : 5} />)}
      </svg>
    </div>
  );
}

/** A chart with its title, the chosen value in words, and the same numbers as a table. */
export function ChartCard(props: Omit<PlotProps, 'selected' | 'onSelect' | 'name'> & { title: string; detail?: string; legend?: preact.ComponentChildren }) {
  const { title, detail, legend, ...plot } = props;
  const [chosen, setChosen] = useState<number | null>(null);
  const at = chosen !== null && chosen < plot.marks.length ? chosen : plot.marks.length - 1;
  const mark = plot.marks[at]!;
  const byWeek = plot.kind !== 'line';
  return (
    <section class="chart">
      <h3>{title}{detail && <small>{detail}</small>}</h3>
      <p class="readout"><strong>{mark.text}</strong><span>{byWeek ? `week of ${shortDate(mark.date)}` : shortDate(mark.date)}</span></p>
      <Plot {...plot} name={title} selected={at} onSelect={setChosen} />
      {legend}
      <MarkTable head={byWeek ? 'Week of' : 'Date'} rows={plot.marks.map((m) => ({ date: m.date, text: m.value === 0 && plot.kind === 'bars' ? '–' : m.text }))} />
    </section>
  );
}

export function MarkTable(props: { head: string; rows: Array<{ date: string; text: string }> }) {
  return (
    <details>
      <summary>Show the numbers</summary>
      <table class="data-table">
        <thead class="unseen"><tr><th>{props.head}</th><th>Value</th></tr></thead>
        <tbody>
          {[...props.rows].reverse().map((r) => <tr><th scope="row">{shortDate(r.date)}</th><td>{r.text}</td></tr>)}
        </tbody>
      </table>
    </details>
  );
}
