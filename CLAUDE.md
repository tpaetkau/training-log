# CLAUDE.md

Notes for future Claude sessions on this repo. Milestones 0 to 7 are built; `README.md` covers publishing, the token and restoring. Read `SPEC.md` first, then `private/SPEC-ADDENDUM-1.md`; they are the source of requirements, and where they differ the addendum wins. Both are git-ignored (this repo is public), so it exists only in the local folder and in the claude.ai project "Workout App Builder".

## What this is

Tyler's training log: a Google Sheet (`training-log-db`) as the database, a container-bound Apps Script web app as a JSON API, and an iPhone PWA on static hosting. A separate Claude project (the coach) reads logs and writes plans through the Google Sheets connector. The data model in `shared/schema.ts` is a contract with the coach.

## Layout

- `shared/` code used by both server and app
  - `schema.ts` every tab, column, type, enum, unit, description. Single source of truth.
  - `validate.ts` row validation derived from the schema.
  - `cells.ts` row object <-> Sheet cell array.
  - `api.ts` the API contract: actions, payloads, answers, error codes. Types and names only.
  - `board.ts` the hangboard's holds. `seed-hangs.ts` hangboard workouts to start with.
  - `units.ts` kg and lb. `grades.ts` climbing grades and `grade_index`.
  - `dates.ts` calendar math on YYYY-MM-DD text.
  - `seed.ts` seed exercise library, stretches included.
  - `coach-guide.md` hand-written coach guide with `{{placeholders}}`; `docs.ts` renders it.
- `apps-script/` backend (clasp project)
  - `src/main.ts` bundle entry. `build.mjs` bundles to `dist/Code.js` with esbuild.
  - `src/setup-plan.ts` pure plan of tabs, formats, validation, seeds (unit-tested).
  - `src/setup.ts` applies the plan with SpreadsheetApp. Idempotent; never overwrites data.
  - `src/migrations.ts` the steps between schema versions. Setup runs them; the version is written last.
  - `src/token.ts`, `src/ui.ts` API token and the "Training Log" Sheet menu.
  - `src/api/` the JSON API. `gas.ts` is the only file that calls Google (`doPost`, the lock, the Sheet store); `handle.ts` (token, dispatch), `save.ts`, `plan.ts`, `settings.ts`, `read.ts` and `db.ts` are pure and unit-tested.
  - `src/generated/readme-rows.json` generated; do not edit.
- `scripts/` `gen-docs.ts` (COACH.md + README tab rows), `gas-create.mjs` (create a Sheet + bound script), `gas-deploy.mjs` (push + publish the web app), `gen-icons.mjs` (app icons), `check-privacy.ts` (part of `npm run check`), `build-demos.mjs` and `draw-demos.mjs` (exercise pictures).
- `voice/` the scripts of the body scans and meditations, and the recorder. Read its README before changing a word.
- `tests/` vitest unit tests; `fake-sheet.ts` is an in-memory Sheet that runs the real request path.
- `tests-api/` integration tests against the TEST Sheet. `plan.test.ts` needs the sample week of 2026-12-21 and the run of 2026-12-28 there; don't edit those rows.
- `web/` the PWA: Preact, signals, Vite. Hash routes, one bundle, no router library.
  - `src/core/drafts.ts` drafts and autosave; read its header before touching saves. `api.ts` client, `connection.ts` URL and token, `rows.ts`, `storage.ts`, `clock.ts`.
  - `src/state.ts` everything the screens show, and the actions they call. `src/screens/`, `src/panels/` (one logger per kind of session), `src/ui/`, `src/style.css`.
  - `src/core/timer.ts` the pure countdown behind every timer. `src/timers.ts` runs it, with `core/sound.ts` and `core/wake.ts`. Drive tests with a fake clock.
  - `src/core/gym.ts` and `src/screens/gym.tsx` the live gym screen. The session form edits the same rows afterwards.
  - `src/core/hang-run.ts` a hangboard workout while it runs, pure; `src/hang-timer.ts` drives it (beeps, screen lock, a save after every set); `src/screens/hang.tsx` list, preview, editor, timer and end screen; `src/ui/board.tsx` the board picture (our own drawing), `src/ui/blocks.tsx` the hangs editor.
  - `src/core/progress.ts` what the Progress charts show, pure; `src/screens/progress.tsx` (inside History) and `src/ui/plot.tsx`, the one chart component. `src/core/export.ts` CSV, and a zip without a library.
  - `src/core/demos.ts`, `videos.ts`, `src/ui/demo.tsx` exercise pictures and video links. Pictures have their own cache in `sw.js`, outside the app shell.
  - `src/core/stretches.ts` stretches: wording, cues, what a plan still asks for, and a routine while it runs, pure. `src/stretch-timer.ts` drives it, `src/screens/stretch.tsx` has the picker, the preview, the running screen and the buttons inside other sessions. `src/ready.ts` is what every timer does as it starts.
  - `src/core/mind.ts` body scans and meditations: programs, habits, the log, pure. `src/listen.ts` plays a recording and logs it; `src/core/soundscape.ts` makes waves and rain; `src/screens/mind.tsx` and `src/ui/habits.tsx` the screens. `public/voice/` and `src/core/voice-index.json` are made by `voice/record.py`; `public/moves/` by `draw-demos.mjs`.
  - `src/ui/row-log.tsx` the control every logger shares: rows logged so far, and the next one filled in from the last.
  - `src/core/sets.ts`, `climbs.ts`, `hangs.ts`, `legs.ts`, `plan.ts`, `workouts.ts` the rules behind the loggers, the plan and saved workouts, without any screen.
  - `sw.js` the service worker; `vite.config.ts` fills in its file list and adds the content security policy.
  - `tests/` unit tests (part of `npm test`). `e2e/` Playwright in WebKit at iPhone size, over the real API code and an in-memory Sheet.
  - `dev/fake-api.ts` made-up data for `npm run dev`; connect with the address and token in that file.
- `COACH.md` generated. Edit `shared/coach-guide.md` or the schema, then `npm run docs`.

## Commands

```
npm test                 # unit tests
npm run typecheck        # tsc (TypeScript 7)
npm run check            # privacy check, then both
npm run docs             # regenerate COACH.md and README tab rows
npm run build:gas        # docs + bundle apps-script/dist
npm run gas:create -- test|prod   # create Sheet + bound script (Tyler's Google login)
npm run gas:push:test    # build and push to the TEST Sheet's script
npm run gas:push:prod    # build and push to the real Sheet's script
npm run gas:deploy -- test|prod   # push, then publish the web app (the API URL never changes)
npm run dev              # the app at localhost:5173 with made-up data
npm run test:e2e         # build the app and run the browser tests
npm run test:api         # integration tests, TEST Sheet only; needs .env.test.local
```

## Where things run

- Work in a local Claude Code session on Tyler's Mac, in `~/Developer/training-log`. clasp is logged in there (`~/.clasprc.json`), so you can run `gas:push:*` and deploys yourself. Cloud sessions can't: they don't have his login and can't reach script.googleapis.com.
- Before a push to the real Sheet's script, push to TEST and check it there.
- One Google account owns both Sheets, the scripts and the coach folder. `npx clasp show-authorized-user` shows it. Never write account emails, Sheet ids or script ids into a committed file; the ids and API URLs are in `apps-script/.sheets.local.json`.
- A push alone does not change the live API; `gas:deploy` does. The TEST token goes in `.env.test.local` (git-ignored) as `TEST_API_TOKEN=...`; Tyler copies it from the TEST Sheet's menu.
- To inspect a Sheet, use the Google Sheets connector if the session has it. Both Sheets are open to it.
- Never set a repo-local git identity; Tyler's global identity should author his commits.

## Conventions

- Schema change: follow SPEC.md 5.4. Add a step to `migrations.ts` even when there is no data to change. Tyler copies the real Sheet first (File > Make a copy), then runs Training Log > Set up or repair sheet, which applies it. On TEST, the API action `upgrade` does the same. Then deploy the API, then merge the app. Bump `SCHEMA_VERSION`, add a migration, `npm run docs`, update the verbatim lists in `tests/schema.test.ts`, and end with a note telling Tyler the coach's project instructions need updating. New columns go at the right only, after `deleted`.
- Apps Script runtime: esbuild targets es2019 syntax, but built-ins are not polyfilled. In `apps-script/src` and any `shared/` file it imports, avoid `replaceAll`, `Array.prototype.at`, `Object.hasOwn`, `structuredClone`, and similar post-2019 methods. `shared/docs.ts` runs only in Node, so it may use them.
- New top-level Apps Script functions (triggers, menu callbacks, `doPost`) must be exported from `src/main.ts` and listed in `GLOBALS` in `build.mjs`.
- All text-like columns (id, ref, text, date, time, timestamp, enum, grade) are formatted as plain text in the Sheet. Numbers and booleans are not.
- Vancouver is UTC-07:00 all year: B.C.'s last clock change was March 8, 2026. Devices and Node builds with older time zone data still say -08:00 in winter, so the server makes every timestamp; never compute an offset in the app.
- Timestamps: ISO 8601 with Vancouver offset and milliseconds (`nowIso()`); milliseconds keep `updated_at` conflict checks reliable.
- Writes from a script skip the Sheet's dropdowns and range checks, so the API's own validation is the only guard. Text starting with `=` or `'` must go through `escapeCell`, or Sheets runs it as a formula or trims it.
- Each SpreadsheetApp call takes 0.1 to 0.4 s. Read a tab once per request, and split big reads into parallel API calls.
- Tap targets are at least 44 px; an e2e test checks every screen. A new screen or control must pass it.
- The page may only connect to Google Apps Script (content security policy in `web/vite.config.ts`). No inline scripts, fonts or images from elsewhere.
- Dates and times in forms come from the phone's clock (`clock.ts`). Timestamps come from the server.
- Writing style for anything Tyler or the coach reads: short, plain words, active voice, no em dashes.

## Safety rules

- The repo and the site are public; the data is not. Never put anything about Tyler's ability, injuries, gyms or the coach's rulings in code, comments, tests, seeds or commit messages. Sample data uses invented names.
- After every `gas:deploy`, the script checks that requests without the right token are refused. Never send the real script anything else.
- RepDB pictures must never be an input or reference for an image generator, and the repo may not become a dataset of them. Keep the licence notes and the credits in Settings and README.md.
- `.gitignore` ignores every folder named `data`, `private` or `exports`. Never give a source folder one of those names: git skips it without a word.
- Never commit: `.clasprc.json`, `apps-script/.clasp.*.json`, `apps-script/.sheets.local.json`, `.env*`, `SPEC.md`, `private/` (import sources), exports, Tyler's Word doc. See `.gitignore`.
- Integration tests run against `training-log-db-TEST` only. Never point a test at the real Sheet.
- Don't do the steps in SPEC.md section 8 for Tyler; walk him through them.

## Decisions log

- M0: Meta and Settings carry `created_at, updated_at` after `key, value` (SPEC 5.1 says every data row has them; 5.2 lists only key, value).
- M0: `vo2max_rec` is a boolean: TRUE means the watch should record a VO2 max estimate (Tyler confirmed).
- M0: Default `load_unit` is lb (Tyler's choice). Storage stays kg.
- M0: Hosting is a public GitHub repo with GitHub Pages (Tyler's choice).
- M0: stair "repeats" are stored as one EnduranceLegs row per repeat (like +1 lap), so no extra column.
- M0: `ClimbEntries.grade_system` is an enum: yds, french, v, font, wi, m, other.
- M0: COACH.md holds the guide (under 1,500 words); the README tab holds the same guide plus the full column reference.
- M0: Booleans use a custom-formula validation (blank, TRUE or FALSE), not checkboxes, because a blank checkbox looks like FALSE and blank means "not recorded".
- M0: Data tabs keep 1,000 spare pre-formatted rows so rows the coach appends land in plain-text cells.
- M0: The token comes from four `Utilities.getUuid()` values hashed with SHA-256 (Apps Script has no crypto RNG API).
- M1: The app saves through one generic `save` action (row + child rows) and `setDeleted`, not one action per tab. Rules are in the header of `shared/api.ts`.
- M1: Child rows are matched by id. Rows left out of a save are soft-deleted, so no log row is ever erased. Child rows are written before their parent, so a save that fails halfway can be sent again.
- M1: A repeat of a save the Sheet already holds answers ok, not conflict, so the app can retry when an answer gets lost.
- M1: Restoring a session brings back only the child rows deleted with it (same `updated_at`), not sets Tyler had removed earlier.
- M1: The script keeps the narrow `spreadsheets.currentonly` permission. The advanced Sheets service would read all tabs in one fast call but needs access to every spreadsheet Tyler owns.
- M2: Each API URL gets its own storage on the phone, so drafts made against TEST can never reach the real Sheet.
- M2: A draft keeps every payload sent without an answer. If a save then conflicts with exactly that content, it was our own save, and the draft carries on. Any other conflict goes to Tyler: keep mine, or use the Sheet's.
- M2: A new session is not sent until Tyler changes something or taps Finish.
- M2: Start time is left blank with a "Now" button. A wrong default would break the coach's matching to Garmin.
- M2: The common session form is built (it is what autosave runs on). M3 adds the type panels to it.
- M3: Loads are stored in kg rounded to 0.01, which brings back every 0.1 lb exactly.
- M3: Routes (YDS, French) share one `grade_index` scale and boulders (V, Font) another. A plain 5.10 sits in the middle of 5.10a to d.
- M3: One leg copies the session's duration, distance and vert; with more legs, the session is their total (`syncLegs`).
- M3: A new exercise or place is saved before the session that uses it, because the server refuses unknown ids.
- M3: The phone keeps a year of sets for "last time". Older sessions load theirs when opened. If the phone's copy and the Sheet differ, the Sheet wins unless the phone saved within a minute of the read; so restoring the Sheet from version history works.
- M3: The rest clock counts down `default_rest_s` after each logged set. (Replaced: it now beeps; see A1.)
- M3: The Sheet's token dialog copies the API address and token together, and the setup screen takes both in one paste.
- M4: Plan rows are drafts too, sent through `setPlanStatus`. A plan row waits for its new session to be saved, never the other way round, or both would wait forever.
- M4: If the coach edits a plan row while Tyler finishes it, the status is saved on top of the coach's new version without asking. The app asks only if the status itself changed elsewhere.
- M4: Finish sets the status: done, partial if planned sets, climbs or hangs are missing (Tyler can overrule it), or moved (with a note) when the session's date differs from the plan's. Back leaves it planned, and the card offers Continue.
- M4: Deleting a logged session sets its plan row back to planned. Undo restores both.
- M4: `PlanItems` has no protocol column, so the app guesses it for hangs: repeaters for short rests, density for hangs of 20 s or more, else max hangs. Tyler can change it.
- M4: The app shows slips in the coach's rows (such as a mistyped date, which would hide a session) on Today and Week.
- M5: The API refuses to delete an exercise or place that live logs, workouts or plans use. The phone only knows a year of sets, so the server decides. Archive those instead.
- M5: A saved workout's lines are shown to the loggers as plan items (`asTargets`), so the plan and workouts share one path. The link from a session to its workout stays on the phone; `Sessions` has no column for it.
- M5: Exercises picked but not started survive leaving an unfinished session (`leftovers` in the phone's storage, last 10 sessions). Finish clears them.
- A1 (addendum 1): Timers beep with Web Audio in the `ambient` audio session, so they mix with music and never pause it. The price is that silent mode mutes them, which a page can't detect. No sound while the app is hidden or the phone locked.
- A1: Every timed phase ends the same way (`cuesOf` in `timer.ts`): a warning at 10 s if the phase is 15 s or longer, then 3, 2, 1, then a go or stop tone. Higher pitch leads into work.
- A1: Beep volume and the demo switch live on the phone (`core/prefs.ts`), not in the Sheet's Settings.
- A1: "Each side" timed sets run left, then right, and log one row if both were held equally long, else one row per side.
- A1: `attempts` means total tries, including the successful one.
- A1: Pallof press, deadlift, trap bar deadlift and farmer carry skip a Workout Guide frame that is much fainter or bolder than the others.

- A1: A planned `climb_indoor` for today opens the gym screen, and a planned hangboard session with hang items opens the timer's preview. Both keep a way to the plain form.
- A1: The hangboard timer runs on its own `Countdown`, not on `timers.ts`; starting one stops the other timer.
- A1: Hidden during a hang: the clock stops and the app asks if he finished it. Hidden during a rest: the rest goes on, and if it ran out, a new 10 s "get ready" comes before the next hang.
- A1: Changes in a workout's preview are for that day only, unless he saves them as his own workout (`source: tyler`). Only his own workouts can be deleted; the others can be archived.
- A1: "Last time" loads skip sets with feet on, because their load is unknown.
- A1: The last hang can be corrected on the end screen too, because no rest follows it.
- A1: A planned hang without `hold_no` gets the edge closest to `edge_mm` (pockets are left out), and one without `set_rest_s` gets 180 s. The preview says so.

- M6: Progress lives in History, not in a sixth tab. It uses the year of details the phone keeps, so it opens at once and only counts what the Sheet has.
- M6: One color in every chart. Session types get a small chart each on one shared scale, since 14 colors can't be told apart. Tap or slide to read a value; each chart also has a table.
- M6: Warm-ups never count. Volume is reps times load; bodyweight moves count reps, because body weight isn't recorded. A set of "both sides" of a one-sided move counts twice.
- M6: Grades are only compared within one discipline; auto belay counts as top rope. The pyramid counts a climb once, through `first_entry_id`.
- M6: Hang loads are split by edge, grip, fingers, hands, protocol and hang time. Sets with feet on, or without one full hang, are left out.
- M6: No import. Tyler chose to keep his old Word log and workbook as an archive (Dec 23, 2026); the app replaces both from here on. `source: import` stays in the schema, unused.
- M6: Export takes two taps, because iOS opens the share sheet only right after a tap. It holds every tab but README, deleted rows included.
- M7: `COACH.md` is close to its limit of 1,500 words (a unit test checks it). Cut something before you add to it.

- S (stretches, Dec 24, 2026): A stretch is an `Exercises` row with a `stretch_type`, and its sets are `StrengthSets` rows in whatever session it belongs to. So pictures, videos, plans, saved workouts and "last time" work without a second set of tabs.
- S: `PlanItems.part` says warm-up, main or cool-down. Missing warm-up or cool-down work never makes a session `partial` (`missingWork`).
- S: Schema version 3 adds the new stretches to a Sheet in use (`addStretches` in `migrations.ts`), because seeding only fills empty tabs.
- S: Warming up starts the planned session. As long as it holds only stretches (`onlyWarm` in `state.ts`), "Continue" still opens the gym screen or the hangboard timer, in that same session.
- S: The stretch clock pauses when the app is hidden, since no beep could tell him to change sides. Stretches counted in reps wait for a tap.
- S: Progress and "Recent" exercises leave stretches out. A stretch logged by hand starts no rest unless the plan has one.
- S: Pictures come from the same two sets as before, plus five own drawings. Workout Guide frames run from the start position into the stretch.
- S: In browser tests with a fake clock, use `pass()` from `fixtures.ts` for long jumps. A single big jump runs into the app's 40 s limit on a save.

- B (body and mind, Dec 24, 2026): Tyler chose a recorded computer voice (Kokoro `af_heart`, Apache 2.0) over the phone's own. Never use the Mac's system voices: Apple's licence forbids publishing them.
- B: One file per program and length, because an `<audio>` element with a whole file has the best chance to play on a locked iPhone. WebKit is known to stop sound in home-screen apps, so the app keeps the screen on and turns it dark instead.
- B: The page fetches recordings and keeps them in the cache `voice`; the service worker leaves them alone. They play from a blob, so Safari's range requests don't matter.
- B: `Mindfulness` rows are not `Sessions`: they would count as training. A habit counts at 80% heard; skipping ahead doesn't count as hearing. Under a minute isn't logged. Until 4:00 an evening belongs to the day before.
- B: The body scans are done standing (Tyler, Dec 25, 2026), and are first of all about letting go of tension, one part of the body after another. Mobility such as wrist and ankle circles comes second. The part in question lights up on a standing figure (`body-*` in `public/moves/`). The screen stays on and bright in a scan; it goes dark only in meditations.
- B: No push reminders: they need a server.
- B: Groundwork for strength plans: every exercise has a `pattern` and a `muscle_group`, and `PlanItems.reps_max` gives rep ranges. Tyler will log one or two weeks of strength as a baseline, then the coach writes regular plans that build on it and fill the gaps. He will give the details then.

- L (logging later, Dec 25, 2026): Any activity can go on an earlier day: `new/<date>`, from Week, from History's calendar, or by changing the day after "Log a session". A planned session whose day has passed is logged on that day, and one tap says he did it today instead. Timers always log on today.

## Status

- [x] M0. Both Sheets are set up and checked against the schema (Dec 23, 2026): tabs, headers, text formats, dropdowns, 73 exercises, README rows. A coach-style append through the Sheets connector passed on TEST.
- [x] Public GitHub repo, with Pages deploying from GitHub Actions (`.github/workflows/deploy.yml`): every push runs `npm run check`, and a push to `main` that passes publishes `web/`.
- [x] M1 API. Unit tests, integration tests on TEST, and the browser check from GitHub Pages all pass (Dec 23, 2026).
- [x] M2 App shell: setup, Today, session form, History (list and calendar), Settings, autosave, offline shell, Pages deploy.
- [x] M3 Loggers and check-in. Tyler tried them on his iPhone (Dec 23, 2026). The Sheet's menu does not work in the iPhone Sheets app, so he copies the address and token on the Mac.
- [x] M4 Plan. Tyler logged a planned session from his iPhone against the sample week in the TEST Sheet (Dec 23, 2026); the rows arrived correctly.
- [x] M5 Library: exercises, places and saved workouts, with archive, delete and undo; start a session from a workout, or save one as a workout.
- [x] Addendum 1, steps A to C: schema version 2, countdowns, exercise demos. Published, the real Sheet is at version 2, and Tyler's iPhone test passed (Dec 23, 2026). He can still check `private/demo-review.html`; remove any drawing or video he rejects.
- [x] Addendum 1, steps D and E: gym climbing screen, hangboard timer. Tyler's iPhone test passed (Dec 23, 2026).
- [ ] Stretches, body scans, meditation. Published, and the real Sheet is at version 4 (Dec 24, 2026). Waiting for Tyler's iPhone test: the voice, and whether it goes on when the phone is locked.
- [ ] The coach. Tyler wants one update at the end, as a clean new version of the project instructions, once his changes are in (Dec 24, 2026). Until then don't hand him pieces to paste. Before that update, push the script and have him run setup once: the README tab still calls the body scan "slow mobility".
- [ ] M6 Progress and export. Published (Dec 23, 2026). Waiting for Tyler's iPhone test. The import was dropped.
- [ ] M7 Handoff. Guides done, and the real Sheet's README tab is current (Dec 23, 2026). Open for Tyler: update the coach's project instructions.
