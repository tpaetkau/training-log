/** Progress: weeks, exercises, climbing and hangs over time. Shown inside History. */
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { today } from '../core/clock';
import {
  climbKindLabel, climbKinds, climbProgress, exerciseProgress, exercisesDone, gradeNear, gradeTicks, hangProgress, lastWeeks, ticksFor, weekTotals, type ClimbKind, type Measure,
} from '../core/progress';
import { systemFor, type GradeSystem } from '../../../shared/grades';
import { TYPE_LABEL } from '../labels';
import { isStretch } from '../core/stretches';
import { exercises, history, loaded, loadUnit, refreshing, sessions, setting } from '../state';
import { Choice, Select } from '../ui/fields';
import { ChartCard, MarkTable, Plot, shortDate } from '../ui/plot';

type Topic = 'weeks' | 'strength' | 'climbing' | 'hangs';

// Kept outside the components, so coming back shows the same view.
const topic = signal<Topic>('weeks');
const span = signal(12);
const measure = signal<Measure>('hours');
const exerciseId = signal<string | null>(null);
const kind = signal<ClimbKind | 'all' | null>(null);
const week = signal<number | null>(null);
const allHangs = signal(false);

export function Progress() {
  const weeks = lastWeeks(today(), span.value);
  return (
    <>
      <Choice
        hideLabel
        label="What"
        options={[{ value: 'weeks', label: 'Weeks' }, { value: 'strength', label: 'Strength' }, { value: 'climbing', label: 'Climbing' }, { value: 'hangs', label: 'Hangs' }]}
        value={topic.value}
        onChange={(v) => v && (topic.value = v)}
      />
      {topic.value === 'weeks' ? <Weeks weeks={weeks} /> : topic.value === 'strength' ? <Strength weeks={weeks} /> : topic.value === 'climbing' ? <Climbing weeks={weeks} /> : <Hangs weeks={weeks} />}
    </>
  );
}

/** One row of filters above the charts: the time, and what the topic needs. */
function Filters({ children }: { children?: ComponentChildren }) {
  return (
    <div class="filters">
      <Select
        label="How far back"
        options={{ '12': '12 weeks', '26': '6 months', '52': '1 year' }}
        value={String(span.value) as '12' | '26' | '52'}
        onChange={(v) => {
          span.value = Number(v);
          week.value = null;
        }}
      />
      {children}
    </div>
  );
}

const Nothing = ({ what }: { what: string }) => (
  <>
    <Filters />
    <p class="empty">{loaded.value || !refreshing.value ? `No ${what} in this time.` : 'Loading…'}</p>
  </>
);

/** One chart for the total and a small one per type, all on the same scale and showing the same week. */
function Weeks({ weeks }: { weeks: string[] }) {
  const t = weekTotals(sessions.value, weeks, measure.value);
  if (!t.byType.length) return <Nothing what="sessions" />;
  const at = Math.min(week.value ?? weeks.length - 1, weeks.length - 1);
  const pick = (i: number) => (week.value = i);
  const ticks = ticksFor(t.total.map((m) => m.value), { zero: true, whole: measure.value === 'sessions' });
  return (
    <>
      <Filters>
        <Select label="Count" options={{ hours: 'Hours', sessions: 'Sessions' }} value={measure.value} onChange={(v) => v && (measure.value = v)} />
      </Filters>
      <section class="chart">
        <h3>All training</h3>
        <p class="readout"><strong>{t.total[at]!.text}</strong><span>week of {shortDate(weeks[at]!)}</span></p>
        <Plot name="All training" kind="bars" marks={t.total} weeks={weeks} ticks={ticks} selected={at} onSelect={pick} />
        {t.byType.map(({ type, marks }) => (
          <div class="strip" key={type}>
            <p class="strip-head"><span>{TYPE_LABEL[type]}</span><strong>{marks[at]!.value ? marks[at]!.text : '–'}</strong></p>
            <Plot bare name={TYPE_LABEL[type]} kind="bars" marks={marks} weeks={weeks} ticks={ticks} height={44} selected={at} onSelect={pick} />
          </div>
        ))}
        {measure.value === 'hours' && t.untimed > 0 && (
          <p class="hint">{t.untimed === 1 ? '1 session has' : `${t.untimed} sessions have`} no duration, so {t.untimed === 1 ? 'it is' : 'they are'} missing here.</p>
        )}
        <MarkTable
          head="Week of"
          rows={weeks.map((date, i) => ({ date, text: t.byType.filter((b) => b.marks[i]!.value).map((b) => `${TYPE_LABEL[b.type]} ${b.marks[i]!.text}`).join(', ') || '–' }))}
        />
      </section>
    </>
  );
}

function Strength({ weeks }: { weeks: string[] }) {
  const done = exercisesDone(history.value, weeks[0]!)
    .map((id) => exercises.value.find((e) => e.id === id && !isStretch(e)))
    .filter((e) => e !== undefined);
  const exercise = done.find((e) => e.id === exerciseId.value) ?? done[0];
  if (!exercise) return <Nothing what="sets" />;
  const p = exerciseProgress(history.value, exercise, weeks, loadUnit());
  return (
    <>
      <Filters>
        <Select label="Exercise" options={Object.fromEntries(done.map((e) => [e.id!, e.name!]))} value={exercise.id!} onChange={(v) => (exerciseId.value = v)} />
      </Filters>
      {p.top.length > 0 && <ChartCard key={`${exercise.id}-top-${span.value}`} title={`Top set (${p.topUnit})`} kind="line" marks={p.top} weeks={weeks} />}
      <ChartCard
        key={`${exercise.id}-volume-${span.value}`}
        title={`Work per week (${p.volumeUnit})`}
        detail={p.repsOnly ? 'All reps without warm-ups. Body weight isn’t recorded, so load can’t be added up.' : p.volumeUnit === loadUnit() ? 'Reps times load, without warm-ups' : 'Without warm-ups'}
        kind="bars"
        marks={p.volume}
        weeks={weeks}
      />
    </>
  );
}

function Climbing({ weeks }: { weeks: string[] }) {
  const kinds = climbKinds(history.value, weeks[0]!);
  if (!kinds.length) return <Nothing what="climbs" />;
  const chosen = kind.value === 'all' || kinds.includes(kind.value as ClimbKind) ? kind.value! : kinds[0]!;
  const p = climbProgress(history.value, chosen, weeks);
  const system: GradeSystem = systemFor(chosen === 'all' ? 'lead' : chosen, setting('route_grade_system') as GradeSystem, setting('boulder_grade_system') as GradeSystem);
  const widest = Math.max(1, ...p.pyramid.map((g) => g.count));
  const key = `${chosen}-${span.value}`;
  return (
    <>
      <Filters>
        <Select
          label="Kind of climbing"
          options={{ ...Object.fromEntries(kinds.map((k) => [k, climbKindLabel(k)])), ...(kinds.length > 1 ? { all: 'All, without grades' } : {}) }}
          value={chosen}
          onChange={(v) => (kind.value = v as ClimbKind | 'all')}
        />
      </Filters>
      {p.hardest.length > 0 && (
        <ChartCard
          key={`${key}-hardest`}
          title={chosen === 'lead' ? 'Hardest led' : 'Hardest send'}
          kind="dots"
          marks={p.hardest}
          weeks={weeks}
          ticks={gradeTicks(p.hardest.map((m) => m.value))}
          tickText={(n) => gradeNear(n, system)}
          legend={p.hardest.some((m) => m.open) && <p class="legend"><span><i />Sent</span><span><i class="open" />Harder, tried but not sent</span></p>}
        />
      )}
      {p.pyramid.length > 0 && (
        <section class="chart">
          <h3>Grade pyramid<small>Climbs sent. The same climb counts once.</small></h3>
          <dl class="pyramid">
            {p.pyramid.map((g) => (
              <>
                <dt>{g.grade}</dt>
                <dd><i style={{ width: `${(g.count / widest) * 82}%` }} />{g.count}</dd>
              </>
            ))}
          </dl>
        </section>
      )}
      <ChartCard key={`${key}-laps`} title="Laps per week" kind="bars" marks={p.laps} weeks={weeks} ticks={ticksFor(p.laps.map((m) => m.value), { zero: true, whole: true })} />
      <ChartCard key={`${key}-sends`} title="Sends per week" kind="bars" marks={p.sends} weeks={weeks} ticks={ticksFor(p.sends.map((m) => m.value), { zero: true, whole: true })} />
    </>
  );
}

const HANGS_SHOWN = 4;

function Hangs({ weeks }: { weeks: string[] }) {
  const lines = hangProgress(history.value, weeks[0]!, loadUnit());
  if (!lines.length) return <Nothing what="hangs with a known load" />;
  const shown = allHangs.value ? lines : lines.slice(0, HANGS_SHOWN);
  return (
    <>
      <Filters />
      <p class="hint">Heaviest added load held each day, in {loadUnit()}. 0 is body weight, and less than 0 is help. Hangs with your feet on are left out, because their load is unknown.</p>
      {shown.map((l) => (
        <ChartCard key={`${l.key}-${span.value}`} title={l.title} detail={l.detail} kind="line" marks={l.marks} weeks={weeks} height={120} />
      ))}
      {lines.length > HANGS_SHOWN && <button type="button" onClick={() => (allHangs.value = !allHangs.value)}>{allHangs.value ? 'Show fewer' : `Show all ${lines.length}`}</button>}
    </>
  );
}
