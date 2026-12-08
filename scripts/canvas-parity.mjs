// Canvas parity: `npm run canvas:parity -- <artboard> <live url> [options]` (docs/engine-v2/canvas/PARITY.md "How to compare").
// Screenshots an artboard of the owner's Design canvas (docs/engine-v2/canvas/<Name>.dc.html, opened as a file: the canvas
// runtime `support.js` is absent, so <x-dc>, <helmet> and <sc-if> are plain elements) at its 390x844 frame, and the live
// screen at 375x812 (a touch phone), and writes the two side by side into one PNG, plus each alone.
//
//   <artboard>   A1 to A7 or the file's name (AppCard, AppResult.dc.html...)
//   <live url>   a page of the running dev server (`npm run dev`), e.g. "http://localhost:5173/?g=…&tip=play&order=hand"
//   --state k=v  an artboard prop (repeatable; e.g. `--state beaten=true`): the artboard's own renderVals() runs on the props
//                (their `default`s first), and each <sc-if value="{{ x }}"> keeps its children when x is truthy, else goes
//   --name n     the files' prefix (default: parity-<artboard>), written as <n>.png (side by side), <n>-artboard.png, <n>-live.png
//   --out dir    where (default .parity/, git-ignored)
//   --wait sel   a selector the live page must show before the shot (repeatable)
//   --click sel  a selector to click on the live page before the shot (repeatable, in order, after the waits)
//   --settle ms  extra time after load and clicks (default 1200)
//   --scale n    device pixel ratio of both shots (default 2)
//
// Deterministic: the artboard's fonts are the app's own (Fontsource's files under node_modules, served for Google Fonts'
// request) and every other request from the artboard is refused; both pages render with reduced motion; the headless shell
// (Playwright's) is the browser, as for lint:design.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CANVAS = path.join(ROOT, 'docs', 'engine-v2', 'canvas');
const ARTBOARDS = { A1: 'AppCreate', A2: 'AppResult', A3: 'AppDiscover', A4: 'AppCard', A5: 'AppCreator', A6: 'AppActivity', A7: 'AppSettings' };
const ARTBOARD_SIZE = { width: 390, height: 844 };
const LIVE_SIZE = { width: 375, height: 812 };
const FONTS = {
  'Bowlby One SC': { 400: '@fontsource/bowlby-one-sc/files/bowlby-one-sc-latin-400-normal.woff2' },
  'Sofia Sans': {
    400: '@fontsource/sofia-sans/files/sofia-sans-latin-400-normal.woff2',
    600: '@fontsource/sofia-sans/files/sofia-sans-latin-600-normal.woff2',
    700: '@fontsource/sofia-sans/files/sofia-sans-latin-700-normal.woff2',
    800: '@fontsource/sofia-sans/files/sofia-sans-latin-800-normal.woff2',
  },
};
const FONT_HOST = 'https://fonts.gstatic.com/sap-local/';

function fail(message) {
  console.error(`canvas:parity: ${message}`);
  process.exit(2);
}

// ---- arguments
const positional = [];
const opts = { state: {}, wait: [], click: [], settle: 1200, scale: 2, out: path.join(ROOT, '.parity'), name: null };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const next = () => {
    const v = argv[++i];
    if (v === undefined) fail(`${a} needs a value`);
    return v;
  };
  if (a === '--state') {
    const [k, ...rest] = next().split('=');
    const v = rest.join('=');
    opts.state[k] = v === 'true' ? true : v === 'false' ? false : v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v;
  } else if (a === '--wait') opts.wait.push(next());
  else if (a === '--click') opts.click.push(next());
  else if (a === '--settle') opts.settle = Number(next());
  else if (a === '--scale') opts.scale = Number(next());
  else if (a === '--out') opts.out = path.resolve(next());
  else if (a === '--name') opts.name = next();
  else if (a.startsWith('--')) fail(`unknown option ${a}`);
  else positional.push(a);
}
if (positional.length !== 2) fail('usage: canvas-parity.mjs <artboard: A1..A7 | AppCard> <live url> [--state k=v] [--name n] [--out dir] [--wait sel] [--click sel] [--settle ms]');
const board = ARTBOARDS[positional[0].toUpperCase()] ?? positional[0].replace(/\.dc\.html$/, '');
const boardFile = path.join(CANVAS, `${board}.dc.html`);
if (!existsSync(boardFile)) fail(`no artboard at ${path.relative(ROOT, boardFile)}`);
const liveUrl = positional[1];
const name = opts.name ?? `parity-${board}`;
mkdirSync(opts.out, { recursive: true });

// ---- the browser: the headless shell, as lint:design (the full chrome.exe does not start on some Windows installs)
function headlessShell(full) {
  const browsers = path.dirname(path.dirname(path.dirname(full)));
  const rev = path.basename(path.dirname(path.dirname(full))).replace(/^chromium-/, '');
  const dir = path.join(browsers, `chromium_headless_shell-${rev}`);
  if (!existsSync(dir)) return null;
  const hit = readdirSync(dir, { recursive: true, withFileTypes: true }).find((e) => e.isFile() && /^chrome-headless-shell(\.exe)?$/.test(e.name));
  return hit ? path.join(hit.parentPath ?? hit.path, hit.name) : null;
}
const full = chromium.executablePath();
const executablePath = process.env.CHROME_PATH ?? headlessShell(full) ?? full;
const browser = await chromium.launch({ executablePath });

// The artboard's renderVals() on its props (defaults, then --state), and the <sc-if> pass. Runs in the page.
function applyState(state) {
  const script = document.querySelector('script[type="text/x-dc"]');
  const props = {};
  try {
    const declared = JSON.parse(script?.getAttribute('data-props') ?? '{}');
    for (const [k, v] of Object.entries(declared)) if (!k.startsWith('$') && v && typeof v === 'object' && 'default' in v) props[k] = v.default;
  } catch {}
  Object.assign(props, state);
  let vals = { ...props };
  if (script?.textContent?.includes('class Component')) {
    // The canvas runtime's base class, enough for renderVals(): `this.props`.
    const make = new Function('DCLogic', `${script.textContent}\nreturn Component;`);
    const Component = make(class DCLogic {});
    const c = new Component();
    c.props = props;
    if (typeof c.renderVals === 'function') vals = { ...props, ...c.renderVals() };
  }
  const read = (expr) => {
    const m = /^\{\{\s*(.+?)\s*\}\}$/.exec(expr ?? '');
    if (!m) return Boolean(expr);
    try {
      return new Function(...Object.keys(vals), `return (${m[1]});`)(...Object.values(vals));
    } catch {
      return false;
    }
  };
  const kept = [];
  for (const el of [...document.querySelectorAll('sc-if')].reverse()) {
    const on = read(el.getAttribute('value'));
    kept.push({ value: el.getAttribute('value'), on: Boolean(on) });
    if (on) el.replaceWith(...el.childNodes);
    else el.remove();
  }
  // The canvas wrappers lay out as blocks with no box of their own.
  for (const tag of ['x-dc', 'helmet']) for (const el of document.querySelectorAll(tag)) el.style.display = 'contents';
  return { vals, kept };
}

async function shootArtboard() {
  const context = await browser.newContext({ viewport: ARTBOARD_SIZE, deviceScaleFactor: opts.scale, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    if (url.startsWith('file:')) return url.endsWith('/support.js') ? route.fulfill({ status: 404, body: '' }) : route.continue();
    if (url.startsWith('https://fonts.googleapis.com/')) {
      const faces = Object.entries(FONTS).flatMap(([family, weights]) =>
        Object.entries(weights).map(([w, file]) => `@font-face{font-family:"${family}";font-style:normal;font-weight:${w};font-display:block;src:url(${FONT_HOST}${encodeURIComponent(file)}) format("woff2")}`),
      );
      return route.fulfill({ status: 200, contentType: 'text/css', body: faces.join('\n') });
    }
    if (url.startsWith(FONT_HOST)) {
      const file = path.join(ROOT, 'node_modules', decodeURIComponent(url.slice(FONT_HOST.length)));
      if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: 'font/woff2', body: readFileSync(file) });
    }
    return route.abort();
  });
  await page.goto(pathToFileURL(boardFile).href, { waitUntil: 'load' });
  const applied = await page.evaluate(applyState, opts.state);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const shot = await page.screenshot({ clip: { x: 0, y: 0, ...ARTBOARD_SIZE } });
  await context.close();
  return { shot, applied };
}

async function shootLive() {
  // No service worker: its one-time "works offline" note would lie on the screen.
  const context = await browser.newContext({ viewport: LIVE_SIZE, deviceScaleFactor: opts.scale, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await page.goto(liveUrl, { waitUntil: 'load', timeout: 30_000 });
  } catch (e) {
    fail(`the live page did not load (${liveUrl}): is the dev server running (npm run dev)?\n${e}`);
  }
  for (const sel of opts.wait) await page.locator(sel).first().waitFor({ state: 'visible', timeout: 15_000 });
  for (const sel of opts.click) {
    await page.locator(sel).first().click();
    await page.waitForTimeout(250);
  }
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(opts.settle);
  const shot = await page.screenshot();
  await context.close();
  return { shot, errors };
}

const art = await shootArtboard();
const live = await shootLive();

// Side by side: one small page with the two shots at their CSS sizes, labelled, screenshot at the same pixel ratio.
const pair = await browser.newContext({ viewport: { width: ARTBOARD_SIZE.width + LIVE_SIZE.width + 48, height: ARTBOARD_SIZE.height + 44 }, deviceScaleFactor: opts.scale });
const pairPage = await pair.newPage();
const img = (buf) => `data:image/png;base64,${buf.toString('base64')}`;
const stateWords = Object.entries(opts.state).map(([k, v]) => `${k}=${v}`).join(' ');
await pairPage.setContent(`<!doctype html><html><body style="margin:0;background:#2b2b2b;font:12px/1.2 ui-monospace,Consolas,monospace;color:#eee">
<div style="display:flex;gap:16px;padding:8px 16px;align-items:flex-start">
<figure style="margin:0"><figcaption style="height:22px;white-space:nowrap;overflow:hidden">${board} artboard 390x844 ${stateWords}</figcaption><img src="${img(art.shot)}" width="${ARTBOARD_SIZE.width}" height="${ARTBOARD_SIZE.height}" style="display:block"></figure>
<figure style="margin:0"><figcaption style="height:22px;white-space:nowrap;overflow:hidden">live 375x812</figcaption><img src="${img(live.shot)}" width="${LIVE_SIZE.width}" height="${LIVE_SIZE.height}" style="display:block"></figure>
</div></body></html>`);
await pairPage.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
const both = await pairPage.screenshot({ fullPage: true });
await browser.close();

const out = (suffix) => path.join(opts.out, `${name}${suffix}.png`);
writeFileSync(out('-artboard'), art.shot);
writeFileSync(out('-live'), live.shot);
writeFileSync(out(''), both);
console.log(`canvas:parity: ${board} ${JSON.stringify(art.applied.kept)} vs ${liveUrl}`);
console.log(`  ${out('')}\n  ${out('-artboard')}\n  ${out('-live')}`);
if (live.errors.length) console.log(`  live page errors:\n    ${live.errors.join('\n    ')}`);
