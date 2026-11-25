// The five proven loops' proof (v2.0 step 10a, `e2five0`; parts 10b and 10c add their games here): each loop at its dev
// URL in the headless shell at 390 by 844, deviceScaleFactor 2, played by a thumb IN the page (pointer events on the
// stage through the same input layer: a CDP finger is too slow to steer by): a screenshot mid-run (the flyer late, in the
// dark; the runner mid-jump), a strip of six frames (ffmpeg hstack), frames a second and the light pass's cost
// (`__sapRuntime().lightMs`), written to `--out <dir>` (default `test-results/loops-proof`, git-ignored) with a JSON report.
// Usage: start the game origin (`npm run dev -w @sap/games`, port 5174), then `node scripts/loops-proof.mjs [--out <dir>] [gpu]`
// (`gpu`: the GPU flags of HANDOFF.md's Known issues, the WebGL path, and the flyer again at 4x CPU throttling).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, devices } from '@playwright/test';
import FFMPEG from 'ffmpeg-static';

const at = process.argv.indexOf('--out');
const OUT = resolve(at > 0 && process.argv[at + 1] ? process.argv[at + 1] : 'test-results/loops-proof');
const gpu = process.argv.includes('gpu');
const ORIGIN = 'http://localhost:5174';
const url = (name) => `${ORIGIN}/play/?game=${encodeURIComponent(`/dev/decks/loops/${name}.json`)}&mode=play&debug=1`;
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: gpu ? ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] : [] });
const context = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const report = {};

async function measure(page) {
  const a = await page.evaluate(() => ({ f: window.__sapTicks ?? 0, t: performance.now() }));
  await page.waitForTimeout(3000);
  const b = await page.evaluate(() => ({ f: window.__sapTicks ?? 0, t: performance.now(), r: window.__sapRuntime?.() ?? {} }));
  return { fps: Math.round(((b.f - a.f) / (b.t - a.t)) * 1000 * 10) / 10, lightPath: b.r.lightPath, lightMs: b.r.lightMs, packArt: b.r.packArt, music: b.r.music };
}

async function strip(page, name, gapMs) {
  const files = [];
  for (let i = 0; i < 6; i += 1) {
    const file = join(OUT, `${gpu ? 'gpu-' : ''}${name}-strip-${i + 1}.png`);
    await page.screenshot({ path: file });
    files.push(file);
    await page.waitForTimeout(gapMs);
  }
  const inputs = files.flatMap((f) => ['-i', f]);
  const filter = files.map((_, i) => `[${i}:v]scale=260:-1[v${i}]`).join(';') + ';' + files.map((_, i) => `[v${i}]`).join('') + 'hstack=inputs=6';
  execFileSync(FFMPEG, ['-loglevel', 'error', '-y', ...inputs, '-filter_complex', filter, join(OUT, `${gpu ? 'gpu-' : ''}${name}-strip.png`)]);
}

// --- The flyer: a thumb in the page flaps under the next gap's middle (the towers' boxes from `__sapParts`). ---
{
  const page = await context.newPage();
  await page.goto(url('puff-flyer'));
  await page.waitForFunction(() => document.body.dataset.state === 'playing' && window.__sapRuntime?.().packArt === 'ready');
  await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'flyer-ready.png') });
  await page.evaluate(() => {
    const stage = document.querySelector('#stage');
    const box = stage.getBoundingClientRect();
    const at = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, pointerId: 9, isPrimary: true, pointerType: 'touch' };
    const flap = () => {
      stage.dispatchEvent(new PointerEvent('pointerdown', at));
      stage.dispatchEvent(new PointerEvent('pointerup', at));
    };
    flap();
    const fly = () => {
      const r = window.__sapRuntime?.() ?? {};
      if (r.state !== 'playing') return;
      const parts = window.__sapParts?.() ?? [];
      const hero = parts.find((p) => p.target.kind === 'part' && p.target.id === 'songbird');
      const towers = parts.filter((p) => p.target.kind === 'part' && p.target.id === 'tower').map((p) => p.box);
      if (hero) {
        const left = hero.box.x;
        const ahead = towers.filter((b) => b.x + b.w > left).sort((a, b) => a.x - b.x);
        const first = ahead[0];
        const pair = first ? ahead.filter((b) => Math.abs(b.x - first.x) < 2) : [];
        const top = pair.sort((a, b) => a.y - b.y)[0];
        const bottom = pair[1];
        const aim = top && bottom ? (top.y + top.h + bottom.y) / 2 + 6 : box.top + box.height * 0.47;
        const y = hero.box.y + hero.box.h / 2;
        if (y > aim && Number(r.heroVY) > -40) flap();
      }
      requestAnimationFrame(fly);
    };
    requestAnimationFrame(fly);
  });
  report.flyerEarly = await measure(page);
  await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'flyer-early.png') });
  // Late: wait for the dark (12 feathers: dark, night) and, when the thumb gets there, black (25).
  const late = await page.waitForFunction(() => Number(window.__sapRuntime?.().score) >= 25 || window.__sapRuntime?.().state !== 'playing', null, { timeout: 70_000 }).catch(() => null);
  const r = await page.evaluate(() => window.__sapRuntime?.() ?? {});
  report.flyerLate = { score: r.score, darkness: r.darkness, sky: r.sky, lights: r.lights, litThings: r.litThings, state: r.state, waited: late !== null };
  if (r.state === 'playing') {
    report.flyerLateFps = await measure(page);
    if (gpu) {
      // The step 5 budget's own condition: 4x CPU throttling, Darkness black.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      report.flyerLateThrottled4x = await measure(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    }
    await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'flyer-late-dark.png') });
    await strip(page, 'flyer', 110);
  }
  await page.close();
}

// --- The runner: a thumb in the page taps on every beat of the deck's track (its card clock). ---
{
  const page = await context.newPage();
  await page.goto(url('neon-rhythm-run'));
  await page.waitForFunction(() => document.body.dataset.state === 'playing' && window.__sapRuntime?.().packArt === 'ready');
  await page.evaluate(async () => {
    const deck = await (await fetch('/dev/decks/loops/neon-rhythm-run.json')).json();
    const taps = deck.beats[0].taps.map((t) => t.t / 1000 + 0.02);
    const stage = document.querySelector('#stage');
    const box = stage.getBoundingClientRect();
    const at = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, pointerId: 9, isPrimary: true, pointerType: 'touch' };
    let next = 0;
    let attempt = 1;
    const beat = () => {
      const r = window.__sapRuntime?.() ?? {};
      if (r.state !== 'playing') return;
      if (Number(r.attempt) !== attempt) {
        attempt = Number(r.attempt);
        next = 0;
      }
      const t = Number(r.cardTime);
      while (next < taps.length && taps[next] < t - 0.1) next += 1;
      if (next < taps.length && t >= taps[next]) {
        stage.dispatchEvent(new PointerEvent('pointerdown', at));
        stage.dispatchEvent(new PointerEvent('pointerup', at));
        next += 1;
      }
      requestAnimationFrame(beat);
    };
    requestAnimationFrame(beat);
  });
  report.runner = await measure(page);
  // Mid-jump, a third of the way in.
  await page.waitForFunction(() => {
    const r = window.__sapRuntime?.() ?? {};
    return Number(r['count:progress']) >= 30 && r.grounded === false && Number(r.heroVY) > -200 && Number(r.heroVY) < 60;
  }, null, { timeout: 30_000 });
  await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'runner-mid-jump.png') });
  await page.waitForFunction(() => Number(window.__sapRuntime?.()['count:progress']) >= 50 && window.__sapRuntime?.().grounded === true, null, { timeout: 30_000 });
  await strip(page, 'runner', 90);
  const end = await page.waitForFunction(() => window.__sapRuntime?.().state !== 'playing', null, { timeout: 30_000 }).then(() => true, () => false);
  const r = await page.evaluate(() => window.__sapRuntime?.() ?? {});
  report.runnerEnd = { ended: end, state: r.state, won: r.won, score: r.score, attempt: r.attempt };
  if (end) await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'runner-complete.png') });
  await page.close();
}

await browser.close();
writeFileSync(join(OUT, gpu ? 'proof-gpu.json' : 'proof.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
