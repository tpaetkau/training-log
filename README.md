# Training log

Tyler's training log. An iPhone web app writes to a Google Sheet through an Apps Script API; a Claude coach project reads the logs and writes weekly plans into the same Sheet.

```
iPhone PWA  --POST JSON + token-->  Apps Script web app  -->  training-log-db (Google Sheet)
                                                                    ^
                                     Coach (Claude project) --------+  reads logs, writes plan
```

- Data model: `shared/schema.ts`. Coach guide: `COACH.md` (also in the Sheet's README tab).
- Status and conventions: `CLAUDE.md`.

## Credits

- [Exercise data by RepDB (repdb.co)](https://repdb.co): most exercise pictures, from the RepDB free set, resized. They may not be republished as a dataset or fed to image generators.
- Line drawings by [Bryl Lim and Everkinetic](https://github.com/bryllim/workout-guide), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), resized.
- The other thirteen drawings were made for this app (`scripts/draw-demos.mjs`).

## One-time setup (Tyler, on the Mac)

You need Node 20 or later (`node -v`).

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
npm run check           # typecheck + unit tests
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

## Lost or replaced phone

In `training-log-db`, choose **Training Log → Rotate token**. The old token stops working at once, so a lost phone can no longer read or write anything. Then connect your new phone with the new token. To clean a phone you still have, use **Settings → Disconnect this phone** in the app.

A push to `main` that passes its checks publishes the app to GitHub Pages. Rotating the token and restoring from version history are covered as those parts are built.
