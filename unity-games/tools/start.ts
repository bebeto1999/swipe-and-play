import { resolve } from 'node:path';
import { chromium, devices } from '@playwright/test';
import { startServers } from '../../tools/sap-check/src/server';

// `npx --no-install vite-node unity-games/tools/start.ts -- <public folder> <game id>[,<game id>...] [runs, 3] [times slower, 4]`
// How does a game begin on a weak phone? Microsoft Edge with the processor slowed, Play sent the moment the page says ready. The page
// works its sounds out while the player already plays: says how long after Play the last sound came, how many frames passed until then
// and how long the longest of them stood still. Compare games only with each other, in one go: the numbers belong to this computer.
const [folder, ids, runs = '3', slow = '4'] = process.argv.slice(2).filter((a) => a !== '--');
if (!folder || !ids) throw new Error('start.ts -- <public folder> <game id>[,<game id>...] [runs] [times slower]');
type Watch = { loads: [number, number][]; frames: number[]; play: number };
type Shell = { sndLoad(id: number, ...rest: unknown[]): unknown };
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--disable-site-isolation-trials', '--disable-features=IsolateSandboxedIframes,IsolateOrigins,site-per-process'] });
for (const id of ids.split(',')) {
  const servers = await startServers(resolve(folder, 'builds', id), id, resolve(folder, 'assets')), rows: number[][] = [];
  for (let r = 0; r < +runs; r++) {
    const context = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 412, height: 892 }, deviceScaleFactor: 1 });
    await context.addInitScript(() => {
      const w: Watch = { loads: [], frames: [], play: 0 }; let shell: Shell | undefined; Object.assign(window, { __start: w });
      Object.defineProperty(window, 'SapShell', { configurable: true, get: () => shell, set: (s: Shell) => { shell = s; const real = s.sndLoad; s.sndLoad = function (id, ...rest) { w.loads.push([id, performance.now()]); return real.call(this, id, ...rest); }; } });
      const raf = window.requestAnimationFrame.bind(window); let last = -1; window.requestAnimationFrame = (f) => raf((t) => { if (t !== last) { last = t; w.frames.push(performance.now()); } f(t); });
      window.addEventListener('message', (e: MessageEvent) => { if ((e.data as { type?: string; mode?: string })?.type === 'sap:mode' && (e.data as { mode?: string }).mode === 'play') w.play = performance.now(); }, true);
    });
    const page = await context.newPage(), cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +slow });
    await page.goto(servers.hostUrl()); type Host = { __sapCheck: { log: { messages: { data: { type: string } }[] }; send(m: unknown): void } };
    await page.evaluate(() => new Promise<void>((done) => { const t = setInterval(() => { const c = (window as never as Host).__sapCheck; if (c.log.messages.some((m) => m.data.type === 'sap:ready')) { clearInterval(t); c.send({ type: 'sap:mode', mode: 'play' }); done(); } }, 20); }));
    const game = async () => { for (const f of page.frames()) { const w = await f.evaluate(() => (window as never as { __start?: Watch }).__start).catch(() => undefined); if (w?.play) return w; } return undefined; };
    let w: Watch | undefined; for (let n = -1, still = 0, i = 0; i < 60 && still < 8; i++) { await wait(500); w = await game(); const now = w?.loads.length ?? 0; still = now && now === n ? still + 1 : 0; n = now; }
    if (!w) { console.log(`${id}: no play message seen`); await context.close(); continue; }
    const end = Math.max(...w.loads.map((l) => l[1])), f = w.frames.filter((t) => t >= w!.play && t <= Math.max(end, w!.play + 1000)), gaps = f.slice(1).map((t, i) => t - f[i]!), after = w.frames.filter((t) => t > end + 200), ag = after.slice(1).map((t, i) => t - after[i]!); const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
    const first = [...w.loads].sort((a, b) => a[1] - b[1]), half = first[Math.floor(first.length / 2)]![1]; rows.push([(end - w.play) / 1000, mean(gaps), Math.max(0, ...gaps), mean(ag), w.loads.length, (half - w.play) / 1000]); await context.close();
  }
  console.log(`${id}: half of the sounds ${rows.map((r) => r[5]!.toFixed(1)).join(', ')} s, the last ${rows.map((r) => r[0]!.toFixed(1)).join(', ')} s after Play; until then a frame every ${rows.map((r) => r[1]!.toFixed(0)).join(', ')} ms, the longest ${rows.map((r) => r[2]!.toFixed(0)).join(', ')} ms; afterwards every ${rows.map((r) => r[3]!.toFixed(0)).join(', ')} ms (${rows[0]?.[4]} sounds)`);
  await servers.close();
}
await browser.close();
