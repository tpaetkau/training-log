# CLAUDE.md

Notes for future Claude sessions on this repo. Read `SPEC.md` first; it is the source of requirements. It is git-ignored (this repo is public), so it exists only in the local folder and in the claude.ai project "Workout App Builder".

## What this is

Tyler's training log: a Google Sheet (`training-log-db`) as the database, a container-bound Apps Script web app as a JSON API, and an iPhone PWA on static hosting. A separate Claude project (the coach) reads logs and writes plans through the Google Sheets connector. The data model in `shared/schema.ts` is a contract with the coach.

## Layout

- `shared/` code used by both server and app
  - `schema.ts` every tab, column, type, enum, unit, description. Single source of truth.
  - `validate.ts` row validation derived from the schema.
  - `cells.ts` row object <-> Sheet cell array.
  - `seed.ts` seed exercise library.
  - `coach-guide.md` hand-written coach guide with `{{placeholders}}`; `docs.ts` renders it.
- `apps-script/` backend (clasp project)
  - `src/main.ts` bundle entry. `build.mjs` bundles to `dist/Code.js` with esbuild.
  - `src/setup-plan.ts` pure plan of tabs, formats, validation, seeds (unit-tested).
  - `src/setup.ts` applies the plan with SpreadsheetApp. Idempotent; never overwrites data.
  - `src/token.ts`, `src/ui.ts` API token and the "Training Log" Sheet menu.
  - `src/generated/readme-rows.json` generated; do not edit.
- `scripts/` `gen-docs.ts` (COACH.md + README tab rows), `gas-create.mjs` (create a Sheet + bound script).
- `tests/` vitest unit tests.
- `web/` the PWA (Milestone 2 onward).
- `COACH.md` generated. Edit `shared/coach-guide.md` or the schema, then `npm run docs`.

## Commands

```
npm test                 # unit tests
npm run typecheck        # tsc (TypeScript 7)
npm run check            # both
npm run docs             # regenerate COACH.md and README tab rows
npm run build:gas        # docs + bundle apps-script/dist
npm run gas:create -- test|prod   # create Sheet + bound script (Tyler's Google login)
npm run gas:push:test    # build and push to the TEST Sheet's script
npm run gas:push:prod    # build and push to the real Sheet's script
```

## Where things run

- Work in a local Claude Code session on Tyler's Mac, in `~/Developer/training-log`. clasp is logged in there (`~/.clasprc.json`), so you can run `gas:push:*` and deploys yourself. Cloud sessions can't: they don't have his login and can't reach script.googleapis.com.
- Before a push to the real Sheet's script, push to TEST and check it there.
- One Google account owns both Sheets, the scripts and the coach folder. `npx clasp show-authorized-user` shows it. Never write account emails, Sheet ids or script ids into a committed file; the ids are in `apps-script/.sheets.local.json`.
- To inspect a Sheet, use the Google Sheets connector if the session has it. Both Sheets are open to it.
- Never set a repo-local git identity; Tyler's global identity should author his commits.

## Conventions

- Schema change: follow SPEC.md 5.4. Bump `SCHEMA_VERSION`, add a migration, `npm run docs`, update the verbatim lists in `tests/schema.test.ts`, and end with a note telling Tyler the coach's project instructions need updating. New columns go at the right only.
- Apps Script runtime: esbuild targets es2019 syntax, but built-ins are not polyfilled. In `apps-script/src` and any `shared/` file it imports, avoid `replaceAll`, `Array.prototype.at`, `Object.hasOwn`, `structuredClone`, and similar post-2019 methods. `shared/docs.ts` runs only in Node, so it may use them.
- New top-level Apps Script functions (triggers, menu callbacks, `doPost`) must be exported from `src/main.ts` and listed in `GLOBALS` in `build.mjs`.
- All text-like columns (id, ref, text, date, time, timestamp, enum, grade) are formatted as plain text in the Sheet. Numbers and booleans are not.
- Vancouver is UTC-07:00 all year: B.C.'s last clock change was March 8, 2026. Devices and Node builds with older time zone data still say -08:00 in winter, so the server makes every timestamp; never compute an offset in the app.
- Timestamps: ISO 8601 with Vancouver offset and milliseconds (`nowIso()`); milliseconds keep `updated_at` conflict checks reliable.
- Writing style for anything Tyler or the coach reads: short, plain words, active voice, no em dashes.

## Safety rules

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

## Status

- [x] M0 code. TEST Sheet created, set up, and checked against the schema (Dec 23, 2026); coach-style append through the Sheets connector passed.
- [ ] M0 remaining: Tyler runs Training Log -> Set up or repair sheet on the real Sheet (created and in the coach folder, code pushed); then compare it with the schema: 16 tabs, headers, text formats, dropdowns, 73 exercises, README rows.
- [ ] Before M1: Tyler creates a public GitHub repo (or approves you creating it with `gh`) and turns on Pages with GitHub Actions as the source.
- [ ] M1 API
- [ ] M2 App shell
- [ ] M3 Loggers (stop for iPhone test)
- [ ] M4 Plan (stop for iPhone test)
- [ ] M5 Library
- [ ] M6 Progress, export, import (stop for iPhone test)
- [ ] M7 Handoff
