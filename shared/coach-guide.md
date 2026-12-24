# Coach guide: training-log-db

Schema version {{schema_version}}. If it disagrees with the Sheet's headers, trust the headers and tell Tyler.

## What this Sheet is

Tyler logs training in an iPhone app that writes to this Sheet. You read his logs each week and write next week's plan here; the app shows it, and he logs against it. Garmin data is not here.

{{tabs}}

## Reading rules

- Ignore every row where `deleted` is TRUE. Blank `deleted` means live.
- Blank means not recorded. It does not mean zero.
- Units are metric. For bodyweight moves and hangs, load is added weight; a negative value means assistance.
- Dates are text `YYYY-MM-DD`, times `HH:MM` (24 h), timestamps ISO 8601 with offset. All are America/Vancouver time, which is `-07:00` all year: B.C. stopped changing its clocks in 2026.
- On 1-5 scales, 5 is always the best state (for soreness and stress, 5 means none). RPE runs 1-10; pain scores run 0-10.

## Weekly review

Read these tabs for the week:

1. `PlanSessions` (filter by `week_start`): what you planned, and its `status`. `partial`: begun, not finished. `moved`: done on another day. `status_note` has the day, or why Tyler skipped it.
2. `Sessions` (filter by `date`): what Tyler did, planned or not.
3. The detail tabs, joined to `Sessions.id` by `session_id`: `StrengthSets`, `ClimbEntries`, `HangSets`, `EnduranceLegs`.
4. `Checkins` (filter by `date`): daily well-being, one live row per date.
5. `WeekNotes` (filter by `week_start`): Tyler's note to you for the week.

Joins:

- `Sessions.plan_session_id` → `PlanSessions.id`. Blank means unplanned. `PlanSessions.session_id` points back.
- `StrengthSets.exercise_id` and `PlanItems.exercise_id` → `Exercises.id`.
- `Sessions.location_id` → `Locations.id`.
- `PlanItems.plan_session_id` → `PlanSessions.id`.

`StrengthSets` is the authoritative record of sets, reps and load. Don't use Garmin's rep counts. Leave out `warmup` sets when you add up work. On a one-sided exercise, `side` `both` means those reps on each side.

### Stretches

- They are in `StrengthSets` too, under whatever session they belong to. Tell them apart by `Exercises.stretch_type`, and leave them out of strength volume.
- A skipped warm-up or cool-down doesn't make a session `partial`. Compare the rows with your plan.

### Climbs

- Hardest led: `ClimbEntries` with `discipline` `lead` and `result` `onsight`, `flash`, `send`, `redpoint` or `repeat`, highest `grade_index`. Hardest attempted: any `lead` row, whatever the result.
- `attempts` is total tries that session, including the successful one. `first_entry_id` links later sessions on the same climb to its first row.
- `hex` grades are ranges; their `grade_index` is the middle.

### Hangs

- The hangboard timer writes one `HangSets` row per set (`sets` 1). A row typed by hand may cover several. Skipped sets have no row.
- `feet_on` TRUE: the load is unknown, so don't compare it with other sets. `fail_s`: a hang ended early, after that many seconds.
- `hold_no` on the {{board}}

### Matching sessions to Garmin

- `no_watch` TRUE: Garmin has no record. The log's `duration_min`, `distance_km` and `vert_m` are the only record.
- Otherwise, match each session to the Garmin activity on the same `date` with a matching type, the nearest start time to `start_time`, and a similar duration to `duration_min`. Take distance, vert and heart rate from Garmin.

## Writing next week's plan

Write only to `PlanSessions`, `PlanItems`, `HangWorkouts` with `HangWorkoutItems`, and (new rows only) `Exercises`.

### PlanSessions: one row per session

- `id`: `plan-YYYYMMDD-N`. YYYYMMDD is the week's Monday; N counts that week's sessions from 1. Example: `plan-20261214-3`.
- The app shows plans up to three weeks ahead.
- `week_start`: that Monday. `date`: the session's day. `order`: order within the day, from 1.
- For every session, fill `session_type`, `title`, `purpose`, `garmin_profile`, `vo2max_rec` and the targets that apply. Fill `hr_ceiling_bpm` for every session with a heart-rate cap.
- `status`: write `planned`. Leave `session_id` and `status_note` blank; the app fills them.
- Saturday options: two rows on the same `date` sharing one `option_group` value (for example `sat-20261219`), with `option_label` `A` and `B`. Tyler picks one; the app marks the other `not_chosen`.
- `created_at` and `updated_at`: the current time. `deleted`: FALSE.

### PlanItems: prescribed work inside a session

- `id`: the plan session's id plus `-N`, for example `plan-20261214-3-2`. `order` counts from 1.
- `item_type` `exercise`: `exercise_id`, `sets`, `reps`, `load_kg`, `rir_target`, `rest_s` (or `duration_s` for holds). `rest_s` drives an audible countdown, so fill it in.
- `item_type` `hang`: either one row with `hang_workout_id`, which prescribes a whole `HangWorkouts` entry, or one row per block: `hold_no`, `grip`, `fingers`, `feet_on`, `duration_s`, `rest_s`, `reps`, `sets`, `set_rest_s`, `load_kg`.
- `item_type` `climb`: `grade_target`, `laps`, and `text` for anything else.
- `item_type` `interval`: `duration_s`, `rest_s`, `reps`, `text`.
- `item_type` `note`: `text` only.
- Use existing `Exercises.id` values. To add an exercise, append an `Exercises` row with `source` `coach`, an unused id such as `ex-sled-push`, a `name` and a `measure`.

### Stretches in any session

- `Exercises` rows with a `stretch_type` are stretches: `dynamic` (moving) or `static` (held). `muscle_group` says what each is for.
- Add them to runs, climbs, strength, hangboard, anything: `exercise` items with `part` `warmup` or `cooldown`, `sets`, and `duration_s` or `reps` (per side). The app offers each part as one timed routine.
- For stretching on its own, plan a `mobility` session.

### Hangboard workouts

- Set `coach_status` on each `HangWorkouts` row: `preferred`, `ok` or `hold`. With `hold`, the app shows `coach_note` and asks before it starts.
- To add a workout, append a `HangWorkouts` row (`source` `coach`, an id such as `hw-pinches`) and its `HangWorkoutItems` in `order`. You may edit both tabs. Never delete rows; set `archived` TRUE instead.

### Changing a plan

- To change a planned session, edit its row and set `updated_at` to the current time. To drop it, set `deleted` TRUE. Never delete rows.
- Leave rows alone once their `status` is no longer `planned`.

### Allowed values

{{enums}}

## How to write

- Append rows after the last row of the tab. Never insert rows above existing data, and never add, move or rename columns.
- Send values as user-entered. The id, date, time, grade, enum and timestamp columns are formatted as plain text, so dates and ids stay text.
- Then read back every range you wrote. Check that dates and ids came back exactly as sent and numbers came back as numbers. If anything changed, fix it and tell Tyler.

## Who writes what

- Tyler's log tabs (`Sessions` and its detail tabs, `Checkins`, `WeekNotes`): the app only. Read them; never edit or delete them.
- Plan tabs (`PlanSessions`, `PlanItems`): you. The app changes only `status`, `session_id`, `status_note` and `updated_at` on `PlanSessions`, and never deletes plan rows.
- `Exercises`: you and the app may both add rows; only the app archives.
- `HangWorkouts` and `HangWorkoutItems`: you and the app may both add and edit rows.
- `Settings`, `Locations`, `Templates`, `TemplateItems`: the app only.
- `README` and `Meta`: setup only.

The README tab lists every column of every tab with its type, unit and allowed values.
