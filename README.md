# Training log

Tyler's training log. An iPhone web app writes to a Google Sheet through an Apps Script API; a Claude coach project reads the logs and writes weekly plans into the same Sheet.

```
iPhone PWA  --POST JSON + token-->  Apps Script web app  -->  training-log-db (Google Sheet)
                                                                    ^
                                     Coach (Claude project) --------+  reads logs, writes plan
```

- Data model: `shared/schema.ts`. Coach guide: `COACH.md` (also in the Sheet's README tab).
- Status, decisions and conventions: `CLAUDE.md`.

Contents: [Publish a change](#publish-a-change) · [Rotate the token](#rotate-the-token) · [Undo and restore](#undo-and-restore) · [Export](#export) · [Try it on the iPhone](#try-it-on-the-iphone) · [If something is wrong](#if-something-is-wrong) · [One-time setup](#one-time-setup-tyler-on-the-mac) · [Everyday commands](#everyday-commands) · [Connect the app](#connect-the-app-on-the-iphone) · [Credits](#credits)

## Publish a change

There are two parts, and they publish separately. If a change touches both, publish the API first.

**The app** (`web/`, `shared/`): push to `main`. GitHub Actions runs the checks and the browser tests, then publishes to GitHub Pages. That takes about 2 to 4 minutes. If a check fails, nothing is published and the old version stays up. The app on the phone picks up the new version the next time it opens, and may show a **Reload** button.

**The API** (`apps-script/`, `shared/`):

```
npm run gas:deploy -- test
npm run test:api
npm run gas:deploy -- prod
```

Each deploy checks that requests without the right token are refused. The API address never changes, so the phone stays connected.

**The Sheet itself** (new tabs, columns or coach guide): deploy as above. Then open `training-log-db` on the Mac, make a copy (**File → Make a copy**), and choose **Training Log → Set up or repair sheet**. It never deletes or overwrites logged rows. How to change the schema is in `CLAUDE.md`.

To go back to an earlier version, run `git revert` on the change and publish again the same way.

## Rotate the token

The token is the only key to the data. Rotate it if a phone is lost, or if anyone else may have seen the token.

1. On the Mac, in `training-log-db`, choose **Training Log → Rotate token** and confirm. The old token stops working at once.
2. Click **Copy**.
3. On the iPhone, open **Settings → Change address or token** and paste into **API address**. Tap **Connect**.

Entries the phone had not sent yet stay on it, and go out after you connect. To clean a phone you still have, use **Settings → Disconnect this phone**.

## Undo and restore

**One entry.** Use **Undo** right after you delete it. Later, find the row in the Sheet's `Sessions` tab and note its `updated_at`. Set `deleted` to FALSE there, and on the rows in `StrengthSets`, `ClimbEntries`, `HangSets` and `EnduranceLegs` with the same session id and the same `updated_at`. Then tap **Refresh** in the app. The app never erases a row.

**The whole Sheet**, for example after a bad edit:

1. In the app, check that nothing says "Not saved". Then use **Settings → Export all data**, in case you need the newest rows again.
2. On the Mac, in `training-log-db`, choose **File → Version history → See version history**.
3. Pick a version from before the problem and look through its tabs.
4. Choose **Restore this version**. Everything logged or planned after that moment is gone from the Sheet, for you and the coach. If you only need a few rows, use the version's menu to **make a copy** instead, and copy those rows over by hand.
5. In the app, tap **Refresh**. The phone follows the Sheet.
6. If the app says the Sheet has a different schema version, the version you restored is older than the last schema change. Choose **Training Log → Set up or repair sheet**.

The restored version stays in the history too, so you can go back again. The script and the token are not part of version history, so the phone stays connected.

## Export

**Settings → Export all data** in the app gives you one JSON file, or a zip with one CSV per tab. Both hold every row, deleted ones too. On the iPhone, choose **Save to Files**. The files are private: never put them in this repo.

## Try it on the iPhone

Tests can't cover these. Try them after a big change, or after an iOS update:

- Log a strength set. The rest timer beeps over your music, and the screen stays on.
- Start a hang workout and lock the phone in the middle of a hang. When you come back, it asks whether you finished it.
- Tap **Stretch**, pick two, and lie down. The beeps lead you through both sides without a tap. Lock the phone: the clock waits.
- Start a body scan with music playing: the music stops and the voice begins, also in silent mode. Lock the phone and see whether the voice goes on. In a meditation, the screen goes dark after 20 seconds.
- In Week, tap **Add activity** on an earlier day and log a run. It shows up on that day.
- Log a climb at the gym, close the app fully, and open it again. The session is still there.
- Do a check-in, then find it in the Sheet's `Checkins` tab.
- Log a planned session and tap Finish. Its row in `PlanSessions` says `done`.
- Open **History → Progress** and slide along a chart.
- Export as JSON and save it to Files.

## If something is wrong

- **"The Sheet refused the token."** The token was rotated. Connect again with the new one.
- **"Not saved".** The entry is safe on the phone. The app tries again by itself, and tells you if it needs a decision.
- **A planned session is missing.** Look on Today and Week for a note about the coach's rows, such as a mistyped date. The app shows plans from 8 weeks back to 3 weeks ahead.
- **No beeps.** Turn silent mode off, and check the volume in Settings.
- **The app looks old.** Close it fully and open it again. Settings shows the version.

## One-time setup (Tyler, on the Mac)

You need Node 22.12 or later (`node -v`).

1. Turn on the Apps Script API: open https://script.google.com/home/usersettings and switch "Google Apps Script API" on.
2. In Terminal, in this folder:

   ```
   npm install
   npx clasp login
   ```

   A browser window asks you to sign in to Google and allow clasp. Your login is saved in `~/.clasprc.json`, outside this repo.
3. Create the test Sheet, push the code, and set it up:

   ```
   npm run gas:create -- test
   npm run gas:push:test
   ```

   Open the Sheet link it prints. Reload the page; a **Training Log** menu appears. Choose **Training Log → Set up or repair sheet** and approve the permissions. (Google warns that the app isn't verified; it's your own script, so choose Advanced → Go to training-log-db-TEST.) If nothing happens after approving, choose the menu item again.
4. Do the same for the real Sheet:

   ```
   npm run gas:create -- prod
   npm run gas:push:prod
   ```

   Then move `training-log-db` into the Drive folder "Ultra + Climbing Coach". Leave the TEST Sheet outside that folder so the coach never reads it.

Sheet and script links are saved in `apps-script/.sheets.local.json` (not committed).

## Everyday commands

```
npm run check           # privacy check, typecheck and unit tests
npm run dev             # the app at localhost:5173 with made-up data
npm run test:e2e        # build the app and test it in an iPhone-size browser
npm run gas:push:prod   # rebuild and push backend code to the real Sheet
npm run gas:deploy -- test   # push and publish the API for the TEST Sheet (or: prod)
npm run test:api        # check the TEST API end to end
```

`npm run test:api` needs the TEST token once: in `training-log-db-TEST` choose **Training Log → Show API token**, click **Copy only the token**, then run

```
printf 'TEST_API_TOKEN=%s\n' "$(pbpaste)" > .env.test.local
```

That file is not committed.

## Connect the app on the iPhone

1. In Safari, open the GitHub Pages address. Tap Share, then **Add to Home Screen**, and open the app from there.
2. On the Mac, in `training-log-db`, choose **Training Log → Show API token** and click **Copy**.
3. On the iPhone, paste into **API address**. That fills in the token too. Tap **Connect**.

Copying on the Mac and pasting on the iPhone needs both on the same Apple account, with Bluetooth, Wi-Fi and Handoff on.

## Credits

- [Exercise data by RepDB (repdb.co)](https://repdb.co): most exercise pictures, from the RepDB free set, resized. They may not be republished as a dataset or fed to image generators.
- Line drawings by [Bryl Lim and Everkinetic](https://github.com/bryllim/workout-guide), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), resized.
- The voice of the body scans and meditations is made by a computer: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), Apache 2.0. The words were written for this app (`voice/`).
- The other eighteen drawings, and the movements of the body scan, were made for this app (`scripts/draw-demos.mjs`).
