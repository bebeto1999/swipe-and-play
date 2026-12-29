import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { startServers } from '../../tools/sap-check/src/server';

// `npx --no-install vite-node unity-games/tools/shaders.ts -- <public folder> <game id>[,<game id>...] <folder for pictures> [seconds of play, 6]`
// Reads every shader a built game really hands to the graphics chip, in normal Edge (no graphics switches), and looks for whole numbers
// that the compiler packed into a decimal (2 becomes 2.8e-45): the chip makes 0 of them, so a loop never runs or the wrong colour comes.
// The text inside data.bin is packed, so a search there finds only some of them. Leaves a picture of the preview and one of the run.
const [folder, ids, out, secs = '6'] = process.argv.slice(2).filter((a) => a !== '--');
if (!folder || !ids || !out) throw new Error('shaders.ts -- <public folder> <game id>[,<game id>...] <folder for pictures> [seconds]');
mkdirSync(out, { recursive: true }); const wait = (ms: number) => new Promise((done) => setTimeout(done, ms)); let bad = 0;
const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--disable-site-isolation-trials', '--disable-features=IsolateSandboxedIframes,IsolateOrigins,site-per-process'] });
type Host = { __sapCheck: { log: { messages: { data: { type: string } }[] }; send(m: unknown): void } };
for (const id of ids.split(',')) {
  const servers = await startServers(resolve(folder, 'builds', id), id, resolve(folder, 'assets')); const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 1 });
  await context.addInitScript(() => { const all: string[] = []; Object.assign(window, { __shaders: all }); const P = WebGL2RenderingContext.prototype, src = P.shaderSource; P.shaderSource = function (s, text) { all.push(text); return src.call(this, s, text); }; });
  const page = await context.newPage(); const errors: string[] = []; page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text().slice(0, 140)); });
  try {
    await page.goto(servers.hostUrl()); const said = (type: string) => page.evaluate((t) => (window as never as Host).__sapCheck.log.messages.some((m) => m.data.type === t), type); for (let i = 0; i < 1200 && !(await said('sap:ready')); i++) await wait(50); if (!(await said('sap:ready'))) throw new Error('not ready after 60 s');
    await wait(1500); await page.screenshot({ path: join(out, `${id}-preview.png`) }); await page.evaluate(() => (window as never as Host).__sapCheck.send({ type: 'sap:mode', mode: 'play' })); await wait(1200); await page.touchscreen.tap(195, 590); await wait(+secs * 1000); await page.screenshot({ path: join(out, `${id}-play.png`) });
    let texts: string[] = []; for (const f of page.frames()) texts = texts.concat(await f.evaluate(() => (window as never as { __shaders?: string[] }).__shaders ?? []).catch(() => [])); if (!texts.length) throw new Error('no shader seen');
    // 1.17549435e-38 is the smallest normal number, used on purpose in max(x, ...)
    const hits = new Set<string>(); for (const t of texts) for (const m of t.matchAll(/.{0,70}\d(?:\.\d+)?e-(?:3[89]|4\d).{0,30}/g)) if (!/1\.17549435e-38/.test(m[0]) || /e-(?:39|4\d)/.test(m[0])) hits.add(m[0].trim());
    if (hits.size) bad++; console.log(`${hits.size ? 'FAIL' : 'ok  '} ${id}: ${texts.length} shaders, ${hits.size} with a packed whole number${errors.length ? `; ${errors.length} errors: ${errors[0]}` : ''}`); for (const h of [...hits].slice(0, 5)) console.log(`     ${h}`);
  } catch (e) { bad++; console.log(`FAIL ${id}: ${(e as Error).message.split('\n')[0]}`); }
  await context.close(); await servers.close();
}
await browser.close(); process.exit(bad ? 1 : 0);
