import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Browser, type Frame } from '@playwright/test';
import { startServers } from '../../tools/sap-check/src/server';

// `npx --no-install vite-node unity-games/tools/sounds-check.ts -- <game id> [<game id> ...]`
// Unity games with recorded sounds (data-kit) and a recorded track (data-music) in the real page (Microsoft Edge, muted), about 20 s a game: is every number
// played from the recording, is nothing heard before the run, does pause stop it, does "sound off" silence it, does the track take the place of the computed
// loop, and does a short real run start recorded sounds only? What happens when a file is missing or late: kit-check.ts, the code is the same for all games.
const ids = process.argv.slice(2).filter((a) => a !== '--'); if (!ids.length) throw new Error('sounds-check.ts -- <game id> ...');
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
type Start = { d: number; peak: number; loop: boolean };
type Game = { heard: Start[]; SapShell: { readyMs?: number; sndPlay(id: number, vol: number, pitch: number, pan: number): void } };
type Host = { __sapCheck: { send(m: unknown): void } };

async function check(browser: Browser, id: string): Promise<string[]> {
  const wrong: string[] = [], say = (ok: boolean, text: string) => { if (!ok) wrong.push(text); };
  const html = readFileSync(resolve('apps/games/public/builds', id, 'index.html'), 'utf8'); const at = /data-kit-at="([^"]*)"/.exec(html)?.[1], track = /data-loop="([^"]*)"/.exec(html)?.[1];
  if (!at) return ['the page names no kit']; const kit = at.split(',').map((s) => s.split(':').map(Number) as [number, number, number]);
  // numbers the recipe leaves to the computed sound on purpose
  const recipe = resolve('unity-games/sounds', id + '.json'), listed = resolve(process.env.SAP_SOUNDS ?? 'C:/Dev/SwipeAndPlay-unity/sounds', 'ref', id, 'list.json');
  const kept = existsSync(recipe) && existsSync(listed) ? (JSON.parse(readFileSync(listed, 'utf8')) as { id: number; secs: number }[]).filter((x) => (JSON.parse(readFileSync(recipe, 'utf8')) as { sounds: Record<string, { keep?: string }> }).sounds[x.id]?.keep).map((x) => x.secs) : [];
  const servers = await startServers(resolve('apps/games/public/builds', id), id, resolve('apps/games/public/assets'));
  const page = await (await browser.newContext({ viewport: { width: 412, height: 892 }, hasTouch: true, bypassCSP: true })).newPage(); const errors: string[] = [];
  try {
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(String(e))); const gone: string[] = []; page.on('response', (r) => { if (r.status() === 404 && !/favicon/.test(r.url())) gone.push(new URL(r.url()).pathname); });
    await page.addInitScript(() => { const w = window as never as { heard: unknown[]; ctxs: AudioContext[] }; w.heard = []; w.ctxs = []; const s = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...z: never[]) { const b = this.buffer; if (b) { const d = b.getChannelData(0); let p = 0; for (let i = 0; i < d.length; i += 3) p = Math.max(p, Math.abs(d[i]!)); w.heard.push({ d: b.duration, peak: p, loop: this.loop }); if (!w.ctxs.includes(this.context as AudioContext)) w.ctxs.push(this.context as AudioContext); } return s.apply(this, z); }; });
    await page.goto(servers.hostUrl()); let f: Frame | undefined;
    for (let i = 0; i < 400; i++) { f = page.frames().find((x) => x !== page.mainFrame()); if (f && await f.evaluate(() => !!(window as never as Game).SapShell?.readyMs).catch(() => false)) break; await wait(100); }
    const frame = f!, heard = (from = 0) => frame.evaluate((n) => (window as never as Game).heard.slice(n), from), send = (m: unknown) => page.evaluate((x) => (window as never as Host).__sapCheck.send(x), m);
    const play = (list: number[]) => frame.evaluate((l) => l.forEach((n) => (window as never as Game).SapShell.sndPlay(n, 0.5, 1, 0)), list); const near = (a: number, b: number) => Math.abs(a - b) < 0.004;
    await wait(1500); say((await heard()).length === 0, 'it sounds before the run');
    await send({ type: 'sap:mode', mode: 'play' }); await wait(400); await page.touchscreen.tap(206, 640); await wait(2200);
    // every number of the kit, a few at a time (the page plays at most 22 at once)
    for (let i = 0; i < kit.length; i += 5) { const part = kit.slice(i, i + 5).filter((k) => k[0] !== 0), n = (await heard()).length; await play(part.map((k) => k[0])); await wait(120); const h = await heard(n);
      for (const k of part) { const own = h.filter((x) => near(x.d, k[2])); say(own.length > 0, `number ${k[0]} does not come from the recording`); say(own.length === 0 || own.some((x) => x.peak > 0.02), `number ${k[0]} is empty`); } await wait(900); }
    // a short real run: touches all over the screen
    const n0 = (await heard()).length; for (let k = 0; k < 22; k++) { const x = 60 + ((k * 97) % 300), y = 330 + ((k * 151) % 440); await page.touchscreen.tap(x, y); await wait(170); }
    const run = (await heard(n0)).filter((x) => !x.loop), foreign = run.filter((x) => !kit.some((k) => near(k[2], x.d)) && !kept.some((d) => near(d, x.d))); say(!foreign.length, `${foreign.length} of ${run.length} sounds of a real run are computed (${foreign.slice(0, 3).map((x) => x.d.toFixed(3)).join(', ')} s)`);
    if (track) { const loops = (await heard()).filter((x) => x.loop); say(loops.some((x) => x.d > 14), 'the recorded track did not start'); }
    const state = () => frame.evaluate(() => (window as never as { ctxs: AudioContext[] }).ctxs.map((c) => c.state).join());
    await send({ type: 'sap:pause' }); await wait(500); say(/suspended/.test(await state()), `pause does not stop the sound (${await state()})`); await send({ type: 'sap:resume' }); await wait(500); say(/running/.test(await state()), 'the sound does not come back after a pause');
    await send({ type: 'sap:sound', on: false }); await wait(150); const n1 = (await heard()).length; await play([kit[0]![0]]); await wait(150); say((await heard(n1)).filter((x) => !x.loop).length === 0, 'it plays with the sound off');
    const e = errors.filter((x) => !/404/.test(x)); say(!e.length, `errors: ${e.slice(0, 2).join(' | ').slice(0, 200)}`); say(!gone.length, 'missing files: ' + gone.join(', '));
    if (!wrong.length) console.log(`ok   ${id}: ${kit.length} sounds, ${run.length} in a short run${track ? ', its own track' : ''}`);
  } catch (e) { wrong.push(String(e).split('\n')[0]!); } finally { await page.context().close().catch(() => {}); await servers.close(); }
  return wrong;
}
let bad = 0; for (const id of ids) { const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-angle=d3d11'] }); const w = await check(browser, id); await browser.close(); if (w.length) { bad++; console.log(`BAD  ${id}: ${w.join('; ')}`); } }
console.log(bad ? `${bad} of ${ids.length} games BAD` : `all ${ids.length} right`); process.exit(bad ? 1 : 0);
