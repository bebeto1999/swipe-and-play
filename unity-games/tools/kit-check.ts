import { resolve } from 'node:path';
import { chromium, type Frame } from '@playwright/test';
import { startServers } from '../../tools/sap-check/src/server';

// `npx --no-install vite-node unity-games/tools/kit-check.ts -- <game id> [public folder]`
// A Unity game with recorded instruments (data-kit) in the real page (Microsoft Edge, muted): does every sound of the kit take the place of the
// computed one, on time and as long as the page says; does the melody ring on; and does the game still sound when the file does not come?
const [id, folder = 'apps/games/public'] = process.argv.slice(2).filter((a) => a !== '--');
if (!id) throw new Error('kit-check.ts -- <game id> [public folder]');
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
type Host = { __sapCheck: { log: { messages: { data: { type: string } }[] }; send(m: unknown): void } };
let bad = 0; const say = (ok: boolean, text: string) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', text); };
const servers = await startServers(resolve(folder, 'builds', id), id, resolve(folder, 'assets'));

async function run(kit: 'there' | 'missing' | 'late') {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-angle=d3d11'] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 412, height: 892 }, hasTouch: true, bypassCSP: true })).newPage(); const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(String(e)));
    // what is started, and on which buffer: written down at the browser's own door
    await page.addInitScript(() => { const w = window as never as Record<string, unknown>; const heard: [number, number, number, number][] = []; w.heard = heard; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...a: [number?, number?, number?]) { const d = this.buffer!.getChannelData(0); let sum = 0; for (let i = 0; i < Math.min(d.length, 4000); i++) sum += Math.abs(d[i]!); heard.push([a[0] ?? 0, this.buffer!.duration, this.playbackRate.value, sum]); return s.apply(this, a as [number]); }; let delays = 0; const cd = BaseAudioContext.prototype.createDelay; BaseAudioContext.prototype.createDelay = function (n?: number) { w.delays = ++delays; return cd.call(this, n); }; });
    await page.route(/kit-[^/]*\.mp3/, async (r) => { if (kit === 'missing') return r.fulfill({ status: 404, body: '' }); if (kit === 'late') await wait(9000); await r.continue().catch(() => {}); });
    await page.goto(servers.hostUrl()); let f: Frame | undefined;
    for (let i = 0; i < 300; i++) { f = page.frames().find((x) => x !== page.mainFrame()); if (f && await f.evaluate(() => !!(window as never as { SapShell?: { readyMs?: number } }).SapShell?.readyMs).catch(() => false)) break; await wait(100); }
    const frame = f!; await wait(1200); const quiet = await frame.evaluate(() => (window as never as { heard: unknown[] }).heard.length);
    await page.evaluate(() => (window as never as Host).__sapCheck.send({ type: 'sap:mode', mode: 'play' })); await wait(300); await page.touchscreen.tap(206, 700); const until = Date.now() + 9000; let k = 0;
    while (Date.now() < until) { await page.touchscreen.tap(58 + 99 * (k++ % 4), 750); await wait(60); }
    return { errors, quiet, ...(await frame.evaluate(() => { const w = window as never as { heard: [number, number, number, number][]; delays?: number }; const at = document.getElementById('load')!.dataset.kitAt ?? ''; return { heard: w.heard, delays: w.delays ?? 0, at }; })), said: await page.evaluate(() => (window as never as Host).__sapCheck.log.messages.map((m) => m.data.type)) };
  } finally { await browser.close(); }
}
const [a, b, c] = await Promise.all([run('there'), run('missing'), run('late')]); const lens = a.at.split(',').map((s) => Number(s.split(':')[2]));
const near = (d: number) => lens.some((l) => Math.abs(l - d) < .002); const share = (r: typeof a) => r.heard.filter((h) => near(h[1])).length;
const kinds = new Set(a.heard.filter((h) => near(h[1])).map((h) => h[1].toFixed(3))); console.log(`kit: ${lens.length} sounds; run with it ${a.heard.length} sounds started, without ${b.heard.length}, late ${c.heard.length}`);
say(a.heard.length > 20 && share(a) === a.heard.length, `with the kit ${share(a)} of ${a.heard.length} sounds come from it (${kinds.size} different ones)`);
say(a.heard.every((h) => h[3] > 0.5), 'none of them is empty'); say(a.delays === 1, `the melody rings on (${a.delays} echo)`);
// a computed sound may be just as long as a recorded one: length and content together tell them apart
const key = (h: number[]) => `${h[1]!.toFixed(3)}/${h[3]!.toFixed(2)}`, own = new Set(a.heard.map(key)), alike = (r: typeof a) => r.heard.filter((h) => own.has(key(h))).length;
say(b.heard.length > 20 && alike(b) === 0, `the file is missing: ${b.heard.length} computed sounds instead, ${alike(b)} recorded`); const first = c.heard.findIndex((h) => own.has(key(h)));
say(first > 3 && alike(c) > 3 && c.heard.slice(first).every((h) => near(h[1])), `the file is late: ${first} computed sounds, then ${c.heard.length - first} recorded`);
for (const [n, r] of [['with', a], ['missing', b], ['late', c]] as const) { say(r.quiet === 0, `${n}: silent before the run`); const e = r.errors.filter((x) => !/404/.test(x)); say(!e.length, `${n}: no errors ${e.slice(0, 2).join(' | ')}`); }
console.log(a.said.join(' ').slice(0, 200)); await servers.close?.(); console.log(bad ? `${bad} BAD` : 'all right'); process.exit(bad ? 1 : 0);
