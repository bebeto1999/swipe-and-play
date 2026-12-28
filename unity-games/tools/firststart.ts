import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { startServers } from '../../tools/sap-check/src/server';

// `npx --no-install vite-node unity-games/tools/firststart.ts -- <public folder> <game id>[,<game id>...] [runs, 1] [seconds of play, 40]`
// The very first start on a computer: Microsoft Edge with a new, empty profile each time and no graphics switches, so every shader is
// translated and compiled anew. Says when the page was ready and how long the picture stood still while somebody taps and drags about,
// and which shaders were compiled when (the same text again means the number of instances changed: see "One count" in the README).
const [folder, ids, runs = '1', secs = '40'] = process.argv.slice(2).filter((a) => a !== '--');
if (!folder || !ids) throw new Error('firststart.ts -- <public folder> <game id>[,<game id>...] [runs] [seconds]');
type Watch = { frames: number[]; sh: [number, number, number, string][]; links: [number, number][]; gpu: string };
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
for (const id of ids.split(',')) {
  const servers = await startServers(resolve(folder, 'builds', id), id, resolve(folder, 'assets'));
  for (let r = 0; r < +runs; r++) {
    const profile = mkdtempSync(join(tmpdir(), 'sap-first-'));
    const context = await chromium.launchPersistentContext(profile, { channel: 'msedge', args: ['--mute-audio', '--disable-site-isolation-trials', '--disable-features=IsolateSandboxedIframes,IsolateOrigins,site-per-process'], viewport: { width: 412, height: 892 }, hasTouch: true, deviceScaleFactor: 1 });
    await context.addInitScript(() => {
      const w: Watch = { frames: [], sh: [], links: [], gpu: '' }; Object.assign(window, { __first: w });
      const raf = window.requestAnimationFrame.bind(window); let last = -1; window.requestAnimationFrame = (f) => raf((t) => { if (t !== last) { last = t; w.frames.push(performance.now()); } f(t); });
      const P = WebGL2RenderingContext.prototype, src = P.shaderSource, kinds = new WeakMap<WebGLShader, number>(), make = P.createShader, link = P.linkProgram, par = P.getProgramParameter;
      P.createShader = function (k) { const s = make.call(this, k)!; kinds.set(s, k); if (!w.gpu) { const e = this.getExtension('WEBGL_debug_renderer_info'); w.gpu = e ? String(this.getParameter(e.UNMASKED_RENDERER_WEBGL)) : '?'; } return s; };
      P.shaderSource = function (s, text) { let h = 0; for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0; w.sh.push([performance.now(), kinds.get(s) === this.VERTEX_SHADER ? 0 : 1, text.length, (h >>> 0).toString(16)]); return src.call(this, s, text); };
      P.linkProgram = function (p) { const t = performance.now(); link.call(this, p); w.links.push([t, performance.now() - t]); };
      P.getProgramParameter = function (p, q) { const t = performance.now(), v = par.call(this, p, q), d = performance.now() - t; if (d > 5) w.links.push([t, d]); return v; };
    });
    const page = await context.newPage(), t0 = Date.now(); await page.goto(servers.hostUrl()); type Host = { __sapCheck: { log: { messages: { data: { type: string } }[] }; send(m: unknown): void } };
    await page.evaluate(() => new Promise<void>((done) => { const t = setInterval(() => { const c = (window as never as Host).__sapCheck; if (c.log.messages.some((m) => m.data.type === 'sap:ready')) { clearInterval(t); done(); } }, 20); })); const ready = (Date.now() - t0) / 1000;
    await page.evaluate(() => (window as never as Host).__sapCheck.send({ type: 'sap:mode', mode: 'play' }));
    const game = async () => { for (const f of page.frames()) { const w = await f.evaluate(() => { const w = (window as never as { __first?: Watch }).__first; return w && w.sh.length ? { ...w, now: performance.now() } : undefined; }).catch(() => undefined); if (w) return w; } return undefined; };
    const from = (await game())!.now, cdp = await context.newCDPSession(page), end = Date.now() + +secs * 1000; let k = 0;
    while (Date.now() < end) {
      const x = 90 + (k * 97) % 230, y = 480 + (k * 61) % 260, go = (type: string, px: number, py: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }] } as never).catch(() => undefined);
      await go('touchStart', x, y); if (k % 3) for (let i = 1; i <= 8; i++) { await go('touchMove', x + (k % 2 ? 9 : -9) * i, y - 14 * i); await wait(20); } await go('touchEnd', 0, 0); await wait(k % 4 ? 250 : 1500); k++;
    }
    const w = (await game())!, f = w.frames.filter((t) => t > from), gaps = f.slice(1).map((t, i) => [t - f[i]!, f[i]! - from] as const).filter((g) => g[0] > 250), all = f.slice(1).map((t, i) => t - f[i]!);
    const frag = w.sh.filter((s) => s[1] === 1), again = frag.filter((s, i) => frag.findIndex((o) => o[3] === s[3]) < i), late = w.sh.filter((s) => s[0] > from && s[1] === 1);
    console.log(`${id}: ready ${ready.toFixed(1)} s; longest stop in ${secs} s of play ${(Math.max(0, ...all) / 1000).toFixed(2)} s; stops over 0.25 s: ${gaps.map((g) => `${(g[0] / 1000).toFixed(1)} s at ${(g[1] / 1000).toFixed(1)}`).join(', ') || 'none'}`);
    console.log(`   ${frag.length} pixel shaders, ${again.length} of them again, ${late.length} during play (${late.map((s) => `${s[2]} characters at ${((s[0] - from) / 1000).toFixed(1)}`).join(', ') || '-'}); the largest ${Math.max(...frag.map((s) => s[2]))} characters; ${w.gpu.slice(0, 90)}`);
    console.log(`   waits for the compiler over 0.1 s: ${w.links.filter((l) => l[1] > 100).map((l) => `${(l[1] / 1000).toFixed(1)} s ${l[0] < from ? 'before' : 'in'} play`).join(', ') || 'none'}`);
    await context.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
  await servers.close();
}
