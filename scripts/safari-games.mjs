// Games in Safari's own engine, in the app's locked frame (docs/game-host.md "Safari"): opens each one as the feed does, plays it with touches, and says what
// Safari refused. Chrome shows none of this: on 2026-12-29 no game started on any iPhone while every check, all in Chrome's engine, was fine.
//
//   node scripts/safari-games.mjs [--built] [--pictures=<folder>] [--part=1/4] [ids...]      no ids: every game of the catalog
//
// The live games site is opened (its pages only: no app, no account, no score). --built puts this checkout's built pages and policy
// (apps/games/dist-deploy, made by `node scripts/deploy.mjs --dry-run --only=games`) in front of the live files, to try a change before it goes up.
// The engine: Playwright's WebKit for Windows, unpacked once into C:/Dev/SwipeAndPlay-unity/test-safari/webkit (SAP_SAFARI names another program). It has no
// Web Audio, so sound is a silent stand-in here: listen on a real iPhone.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from 'playwright-core';

process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = JSON.parse(readFileSync(path.join(ROOT, 'infra/deploy.json'), 'utf8'));
const GAMES = CONFIG.games.origin;
const HOST = `${CONFIG.server.origin}/__host`;
const DIST = path.join(ROOT, CONFIG.games.dist);
const args = process.argv.slice(2);
const option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const built = args.includes('--built');
const pictures = option('pictures');
if (pictures) mkdirSync(pictures, { recursive: true });
const [part = 1, parts = 1] = (option('part') ?? '1/1').split('/').map(Number);
const named = args.filter((a) => !a.startsWith('--'));
const all = named.length ? named : JSON.parse(readFileSync(path.join(ROOT, 'apps/web/public/catalog/index.json'), 'utf8')).games.map((g) => g.id);
const ids = all.filter((_, i) => i % parts === part - 1);
const policy = built && /^\/builds\/\*$[\s\S]*?Content-Security-Policy: (.*)$/m.exec(readFileSync(path.join(DIST, '_headers'), 'utf8').replace(/\r/g, ''))[1];

const browser = await webkit.launch({ headless: true, executablePath: process.env.SAP_SAFARI ?? 'C:/Dev/SwipeAndPlay-unity/test-safari/webkit/Playwright.exe' });
let failed = 0;
for (const id of ids) {
  const context = await browser.newContext({ viewport: { width: 393, height: 700 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const said = [];
  page.on('console', (m) => (m.type() === 'error' || /refused|blocked|insecure/i.test(m.text())) && said.push(m.text().trim().slice(0, 170)));
  page.on('pageerror', (e) => said.push(`! ${String(e).slice(0, 170)}`));
  await page.addInitScript(() => {
    self.AudioBuffer ??= class {
      constructor(o) {
        Object.assign(this, { length: o.length, sampleRate: o.sampleRate, numberOfChannels: o.numberOfChannels ?? 1, duration: o.length / o.sampleRate });
        this.data = Array.from({ length: this.numberOfChannels }, () => new Float32Array(o.length));
      }
      getChannelData(i) { return this.data[i]; }
      copyToChannel(from, i, at = 0) { this.data[i].set(from, at); }
      copyFromChannel(to, i, at = 0) { to.set(this.data[i].subarray(at, at + to.length)); }
    };
    for (const name of ['AudioNode', 'AudioParam', 'GainNode', 'AudioBufferSourceNode', 'PannerNode']) self[name] ??= class {};
  });
  if (built) {
    const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
    await page.route((u) => u.origin === GAMES && /^\/(builds\/[a-z0-9-]+\/|assets\/sap-[a-z]+-[0-9a-f]{8}\.js)$/.test(u.pathname), async (route) => {
      const at = new URL(route.request().url()).pathname;
      const file = path.join(DIST, at.endsWith('/') ? `${at}index.html` : at);
      if (!existsSync(file)) return route.continue();
      await route.fulfill({ body: readFileSync(file), headers: { 'content-type': mime[path.extname(file)], 'access-control-allow-origin': '*', 'content-security-policy': policy } });
    });
  }
  const frame = `<iframe id="f" sandbox="allow-scripts" allow="accelerometer; gyroscope; autoplay" style="border:0;width:100vw;height:100vh" src="${GAMES}/builds/${id}/"></iframe>`;
  const listen = "window.log=[];addEventListener('message',(e)=>log.push(JSON.stringify(e.data).slice(0,200)))";
  await page.route(HOST, (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#000">${frame}<script>${listen}</script>` }));
  const log = () => page.evaluate(() => window.log.join('\n'));
  const say = (message) => page.evaluate((m) => document.getElementById('f').contentWindow.postMessage(m, '*'), message);
  let heard = '';
  let ready = 0;
  try {
    await page.goto(HOST);
    const start = Date.now();
    while (Date.now() - start < 30_000) {
      heard = await log();
      if (/load-error/.test(heard) || (/sap:ready/.test(heard) && (!/"coming":true/.test(heard) || /"coming":false/.test(heard)))) break;
      await page.waitForTimeout(150);
    }
    ready = (Date.now() - start) / 1000;
    await say({ type: 'sap:sound', on: true });
    await say({ type: 'sap:mode', mode: 'play' });
    await page.waitForTimeout(3000);
    for (let i = 0; i < 4; i++) {
      await page.touchscreen.tap(i % 2 ? 236 : 156, 430);
      await page.waitForTimeout(450);
    }
    heard = await log();
    const before = said.length; // the picture itself makes the engine complain once
    if (pictures) await page.screenshot({ path: path.join(pictures, `${id}.png`) });
    said.length = before;
  } catch (error) {
    said.push(`script: ${String(error).slice(0, 170)}`);
  }
  // Two of our Unity games print this at their start, in every browser; nothing misses it.
  const wrong = [...new Set(said)].filter((line) => !/^Can't add component because class '\w+Collider' doesn't exist!$/.test(line));
  const first = /first-?frame/i.test(heard);
  const ok = !/load-error/.test(heard) && first && wrong.length === 0;
  if (!ok) failed++;
  console.log(`${ok ? 'ok    ' : 'WRONG '} ${id.padEnd(14)} ready ${ready.toFixed(1)} s${first ? '' : ', no picture came'}${/load-error[^\n]*/.exec(heard)?.[0] ?? ''} ${wrong.slice(0, 3).join(' | ')}`);
  await context.close();
}
await browser.close();
console.log(`${ids.length - failed} of ${ids.length} right in Safari's engine`);
process.exitCode = failed ? 1 : 0;
