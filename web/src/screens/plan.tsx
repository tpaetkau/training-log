import { showDate } from '../core/clock';
import { goBack, plan } from '../state';
import { PlanDay } from '../ui/plan-card';
import { FormTop } from '../ui/shell';

/** One planned session (or its options) on its own, opened from the week. */
export function PlanScreen({ id }: { id: string }) {
  const row = plan.value.find((p) => p.id === id);
  const rows = row?.option_group ? plan.value.filter((p) => p.option_group === row.option_group) : row ? [row] : [];
  return (
    <>
      <FormTop state="saved" isNew />
      <main>
        {row ? (
          <>
            <h1>{showDate(row.date!, { weekday: 'long', month: 'long', day: 'numeric' })}</h1>
            <PlanDay rows={rows} />
          </>
        ) : (
          <>
            <p class="empty">This is no longer in the plan.</p>
            <button type="button" onClick={goBack}>Back</button>
          </>
        )}
      </main>
    </>
  );
}
