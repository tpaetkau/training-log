/**
 * Sheet menu: "Training Log" with Show API token, Rotate token, and Set up or repair sheet.
 */
import { runSetup } from './setup';
import { ensureToken, replaceToken } from './token';

/** The address of the deployed API, or '' before the first deploy. build.mjs fills it in. */
declare const __API_URL__: string;

/** getUi() throws when a function runs from the script editor or a trigger with no Sheet open. */
function tryUi(): GoogleAppsScript.Base.Ui | null {
  try {
    return SpreadsheetApp.getUi();
  } catch (_e) {
    return null;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

/** The app's setup screen takes the address and the token in one paste. */
function showTokenDialog(ui: GoogleAppsScript.Base.Ui, token: string, heading: string): void {
  const sheetName = escapeHtml(SpreadsheetApp.getActiveSpreadsheet().getName());
  const both = __API_URL__ ? `${__API_URL__} ${token}` : token;
  const what = __API_URL__ ? 'API address and token' : 'Token';
  const html = `
<div style="font:14px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#202124">
  <p style="margin-top:0">${what} for <b>${sheetName}</b>. Copy, then paste into the first box of the app's setup screen. Treat it like a password.</p>
  <textarea id="t" readonly rows="4" onclick="this.select()"
    style="width:100%;box-sizing:border-box;font:13px ui-monospace,Menlo,monospace;padding:8px">${escapeHtml(both)}</textarea>
  <p><button id="b" style="padding:6px 14px">Copy</button> <button id="k" style="padding:6px 14px">Copy only the token</button> <span id="m" style="color:#188038"></span></p>
</div>
<script>
  var t = document.getElementById('t');
  function copy(from) {
    t.focus();
    t.setSelectionRange(from, t.value.length);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    document.getElementById('m').textContent = ok ? 'Copied.' : 'Selected. Press Cmd+C to copy.';
  }
  document.getElementById('b').onclick = function () { copy(0); };
  document.getElementById('k').onclick = function () { copy(t.value.lastIndexOf(' ') + 1); };
</script>`;
  ui.showModalDialog(HtmlService.createHtmlOutput(html).setWidth(520).setHeight(240), heading);
}

export function onOpen(): void {
  const ui = tryUi();
  if (!ui) return;
  ui.createMenu('Training Log')
    .addItem('Show API token', 'showApiToken')
    .addItem('Rotate token', 'rotateApiToken')
    .addSeparator()
    .addItem('Set up or repair sheet', 'setupSheet')
    .addToUi();
}

export function setupSheet(): void {
  const ui = tryUi();
  try {
    const result = runSetup(SpreadsheetApp.getActiveSpreadsheet());
    const body =
      (result.log.length ? result.log.join('\n') : 'Everything was already in place.') +
      (result.tokenCreated ? '\n\nNext: Training Log → Show API token, and paste it into the app.' : '');
    if (ui) ui.alert('Setup finished', body, ui.ButtonSet.OK);
    else console.log(body);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (ui) ui.alert('Setup stopped', message, ui.ButtonSet.OK);
    throw e;
  }
}

export function showApiToken(): void {
  const ui = tryUi();
  const { token } = ensureToken();
  if (ui) showTokenDialog(ui, token, 'API token');
}

export function rotateApiToken(): void {
  const ui = tryUi();
  if (!ui) throw new Error('Run Rotate token from the Training Log menu in the Sheet.');
  const answer = ui.alert(
    'Rotate token?',
    'The current token stops working at once. The app will ask for the new one until you paste it in. Continue?',
    ui.ButtonSet.YES_NO,
  );
  if (answer !== ui.Button.YES) return;
  showTokenDialog(ui, replaceToken(), 'New API token');
}
