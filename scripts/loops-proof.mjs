// The five proven loops' proof (v2.0 step 10a, `e2five0`; parts 10b and 10c add their games here): each loop at its dev
// URL in the headless shell at 390 by 844, deviceScaleFactor 2, played by a thumb IN the page (pointer events on the
// stage through the same input layer: a CDP finger is too slow to steer by): a screenshot mid-run (the flyer late, in the
// dark; the runner mid-jump), a strip of six frames (ffmpeg hstack), frames a second and the light pass's cost
// (`__sapRuntime().lightMs`), written to `--out <dir>` (default `test-results/loops-proof`, git-ignored) with a JSON report.
// (v2.0 step 19: Glow Road, `glow`, the sixth: the lighting showcase.)
// Usage: start the game origin (`npm run dev -w @sap/games`, port 5174), then `node scripts/loops-proof.mjs [--out <dir>] [--only <names>] [gpu]`
// (`gpu`: the GPU flags of HANDOFF.md's Known issues, the WebGL path, and the flyer again at 4x CPU throttling).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, devices } from '@playwright/test';
import FFMPEG from 'ffmpeg-static';

const at = process.argv.indexOf('--out');
const OUT = resolve(at > 0 && process.argv[at + 1] ? process.argv[at + 1] : 'test-results/loops-proof');
const gpu = process.argv.includes('gpu');
// v2.0 step 10b: `--only flyer,runner,buggy,sling` plays some of them (all by default).
const onlyAt = process.argv.indexOf('--only');
const only = onlyAt > 0 && process.argv[onlyAt + 1] ? process.argv[onlyAt + 1].split(',') : null;
const wants = (name) => !only || only.includes(name);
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
if (wants('flyer')) {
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
if (wants('runner')) {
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

// --- v2.0 step 10b. The hill driver: the garage's Drive! pill, then a thumb holding the gas (the right half) that lets go
// and taps the brake (the left half) when the buggy noses down in the air. Shots: the garage, the buggy on a slope. ---
if (wants('buggy')) {
  const page = await context.newPage();
  await page.goto(url('hilltop-buggy'));
  await page.waitForFunction(() => document.body.dataset.state === 'playing' && window.__sapRuntime?.().packArt === 'ready');
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'buggy-garage.png') });
  // A different paint, the star wheels and the crown, then Drive! (the parts the renderer drew, in CSS pixels).
  await page.evaluate(async () => {
    const stage = document.querySelector('#stage');
    const tapAt = (box) => {
      const at = { clientX: box.x + box.w / 2, clientY: box.y + box.h / 2, pointerId: 9, isPrimary: true, pointerType: 'touch' };
      stage.dispatchEvent(new PointerEvent('pointerdown', at));
      stage.dispatchEvent(new PointerEvent('pointerup', at));
    };
    const part = (id) => (window.__sapParts?.() ?? []).find((p) => p.target.kind === 'part' && p.target.id === id)?.box;
    for (const id of ['dress-r0-1', 'dress-r1-1', 'dress-r2-1']) {
      const box = part(id);
      if (box) tapAt(box);
      await new Promise((r) => setTimeout(r, 120));
    }
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'buggy-garage-dressed.png') });
  await page.evaluate(() => {
    const stage = document.querySelector('#stage');
    const box = stage.getBoundingClientRect();
    const go = (window.__sapParts?.() ?? []).find((p) => p.target.kind === 'part' && p.target.id === 'dress-go')?.box;
    const at = (x, y) => ({ clientX: x, clientY: y, pointerId: 9, isPrimary: true, pointerType: 'touch' });
    if (go) {
      stage.dispatchEvent(new PointerEvent('pointerdown', at(go.x + go.w / 2, go.y + go.h / 2)));
      stage.dispatchEvent(new PointerEvent('pointerup', at(go.x + go.w / 2, go.y + go.h / 2)));
    }
    const right = at(box.left + box.width * 0.8, box.top + box.height * 0.75);
    const left = at(box.left + box.width * 0.2, box.top + box.height * 0.75);
    let down = false;
    let lastTap = 0;
    const drive = () => {
      const r = window.__sapRuntime?.() ?? {};
      if (r.state !== 'playing') return;
      if (r.card === 'drive') {
        const angle = Number(r.carAngle);
        const air = Number(r.wheelsDown) === 0;
        if (air && angle > 0.45) {
          if (down) stage.dispatchEvent(new PointerEvent('pointerup', right));
          down = false;
          if (performance.now() - lastTap > 320) {
            stage.dispatchEvent(new PointerEvent('pointerdown', left));
            stage.dispatchEvent(new PointerEvent('pointerup', left));
            lastTap = performance.now();
          }
        } else if (!down) {
          stage.dispatchEvent(new PointerEvent('pointerdown', right));
          down = true;
        }
      }
      requestAnimationFrame(drive);
    };
    setTimeout(() => requestAnimationFrame(drive), 500);
  });
  await page.waitForFunction(() => window.__sapRuntime?.().card === 'drive' && window.__sapRuntime?.().waiting === false, null, { timeout: 10_000 });
  report.buggy = await measure(page);
  // On a slope: both wheels down, tilted a quarter radian or more.
  const slope = await page
    .waitForFunction(() => {
      const r = window.__sapRuntime?.() ?? {};
      return r.state !== 'playing' || (Number(r.wheelsDown) === 2 && Math.abs(Number(r.carAngle)) > 0.25);
    }, null, { timeout: 30_000 })
    .then(() => true, () => false);
  let r = await page.evaluate(() => window.__sapRuntime?.() ?? {});
  report.buggySlope = { found: slope, state: r.state, carAngle: r.carAngle, distance: r['count:distance'], fuel: r['count:fuel'], coins: r['count:coins'] };
  await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'buggy-slope.png') });
  if (r.state === 'playing') await strip(page, 'buggy', 140);
  const end = await page.waitForFunction(() => window.__sapRuntime?.().state !== 'playing', null, { timeout: 60_000 }).then(() => true, () => false);
  r = await page.evaluate(() => window.__sapRuntime?.() ?? {});
  report.buggyEnd = { ended: end, state: r.state, score: r.score, distance: r['count:distance'], coins: r['count:coins'], fuel: r['count:fuel'] };
  if (end) await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'buggy-over.png') });
  await page.close();
}

// --- The slingshot: a thumb in the page presses on the owlet, pulls sideways first (the input rule's claim), then back
// and down, holds (the shot mid-pull with its dotted path), lets go; the shot after the hit; a strip of the next shot. ---
if (wants('sling')) {
  const page = await context.newPage();
  await page.goto(url('owlet-sling'));
  await page.waitForFunction(() => document.body.dataset.state === 'playing' && window.__sapRuntime?.().packArt === 'ready');
  await page.waitForTimeout(2500);
  const pull = async (dx, dy, holdMs) =>
    page.evaluate(
      async ({ dx, dy, holdMs }) => {
        const stage = document.querySelector('#stage');
        const owlet = (window.__sapParts?.() ?? []).find((p) => p.target.kind === 'part' && p.target.id === 'owlet')?.box;
        if (!owlet) return false;
        const x0 = owlet.x + owlet.w / 2;
        const y0 = owlet.y + owlet.h / 2;
        const at = (x, y) => ({ clientX: x, clientY: y, pointerId: 9, isPrimary: true, pointerType: 'touch' });
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        stage.dispatchEvent(new PointerEvent('pointerdown', at(x0, y0)));
        await wait(30);
        // Sideways first (16 px left), then on to the pull, a step a frame.
        stage.dispatchEvent(new PointerEvent('pointermove', at(x0 - 16, y0)));
        for (let i = 1; i <= 12; i += 1) {
          stage.dispatchEvent(new PointerEvent('pointermove', at(x0 - 16 + ((dx + 16) * i) / 12, y0 + (dy * i) / 12)));
          await wait(16);
        }
        window.__sapPulled = true;
        await wait(holdMs);
        stage.dispatchEvent(new PointerEvent('pointerup', at(x0 + dx, y0 + dy)));
        return true;
      },
      { dx, dy, holdMs },
    );
  report.sling = await measure(page);
  const pulling = pull(-104, 70, 900);
  await page.waitForFunction(() => window.__sapPulled === true);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'sling-pull.png') });
  await pulling;
  const hit = await page.waitForFunction(() => Number(window.__sapRuntime?.().breaks) > 0, null, { timeout: 6000 }).then(() => true, () => false);
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'sling-hit.png') });
  let r = await page.evaluate(() => window.__sapRuntime?.() ?? {});
  report.slingHit = { hit, breaks: r.breaks, score: r.score, shots: r.shots, card: r.card };
  await page.waitForFunction(() => window.__sapRuntime?.().inFlight === false || window.__sapRuntime?.().state !== 'playing', null, { timeout: 10_000 });
  await page.waitForTimeout(600);
  if ((await page.evaluate(() => window.__sapRuntime?.().state)) === 'playing') {
    await page.evaluate(() => {
      window.__sapPulled = false;
    });
    const second = pull(-96, 84, 300);
    await page.waitForFunction(() => window.__sapPulled === true);
    await strip(page, 'sling', 120);
    await second;
  }
  await page.waitForTimeout(2500);
  r = await page.evaluate(() => window.__sapRuntime?.() ?? {});
  report.slingAfter = { breaks: r.breaks, cuts: r.cuts, score: r.score, shots: r.shots, card: r.card, state: r.state };
  await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'sling-after.png') });
  await page.close();
}

// --- v2.0 step 10c. The snake arena: a thumb in the page keeps one finger down, claims a horizontal drag (16 px sideways)
// and steers by how far it sits sideways (the steer: `total` over 80 units is a full turn): toward the nearest berry the
// renderer drew, away from the arena's walls. Then a boost: the finger lifts, presses and holds still (a hold), and slides
// sideways while it holds (the hold goes on: boost and steer with one finger). Shots: ready, mid-game in the dark with the
// light trails and the bots, the boost, the end; a six-frame strip. ---
if (wants('snake')) {
  const page = await context.newPage();
  await page.goto(url('glow-snake-arena'));
  await page.waitForFunction(() => document.body.dataset.state === 'playing' && window.__sapRuntime?.().packArt === 'ready');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'snake-ready.png') });
  await page.evaluate(() => {
    const stage = document.querySelector('#stage');
    const box = stage.getBoundingClientRect();
    const scale = Math.min(box.width / 360, box.height / 640);
    const x0 = box.left + box.width / 2;
    const y0 = box.top + box.height * 0.78;
    const at = (x, y) => ({ clientX: x, clientY: y, pointerId: 9, isPrimary: true, pointerType: 'touch' });
    const thumb = { down: false, x: x0, boost: false };
    window.__sapThumb = thumb;
    const press = () => {
      stage.dispatchEvent(new PointerEvent('pointerdown', at(x0, y0)));
      thumb.down = true;
      thumb.x = x0;
    };
    thumb.lift = () => {
      stage.dispatchEvent(new PointerEvent('pointerup', at(thumb.x, y0)));
      thumb.down = false;
    };
    thumb.claim = () => {
      thumb.x = x0 + 16;
      stage.dispatchEvent(new PointerEvent('pointermove', at(thumb.x, y0)));
    };
    thumb.press = press;
    press();
    thumb.claim();
    const steer = () => {
      const r = window.__sapRuntime?.() ?? {};
      if (r.state !== 'playing') return;
      if (thumb.down && !thumb.paused) {
        const parts = window.__sapParts?.() ?? [];
        const head = parts.find((p) => p.target.kind === 'part' && p.target.id === 'snake')?.box;
        let want = Number(r.heading);
        if (head) {
          const hx = head.x + head.w / 2;
          const hy = head.y + head.h / 2;
          const berries = parts.filter((p) => p.target.kind === 'part' && p.target.id === 'berry').map((p) => p.box);
          berries.sort((a, b) => Math.hypot(a.x - hx, a.y - hy) - Math.hypot(b.x - hx, b.y - hy));
          const b = berries[0];
          if (b) want = Math.atan2(b.y + b.h / 2 - hy, b.x + b.w / 2 - hx);
        }
        // The walls (the arena is 720 by 1280): head for the middle when near one.
        const wx = Number(r.heroX);
        const wy = Number(r.heroY);
        if (wx < 110 || wx > 610 || wy < 110 || wy > 1170) want = Math.atan2(640 - wy, 360 - wx);
        let diff = want - Number(r.heading);
        while (diff > Math.PI) diff -= 2 * Math.PI;
        while (diff < -Math.PI) diff += 2 * Math.PI;
        const s = Math.max(-1, Math.min(1, diff * 2));
        thumb.x = x0 + s * 80 * scale;
        stage.dispatchEvent(new PointerEvent('pointermove', at(thumb.x, y0)));
      }
      requestAnimationFrame(steer);
    };
    requestAnimationFrame(steer);
  });
  report.snake = await measure(page);
  if (gpu) {
    // The step 5 budget's own condition: 4x CPU throttling, eight lights (the trails) in the dark.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    report.snakeThrottled4x = await measure(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  }
  await page.waitForFunction(() => Number(window.__sapRuntime?.().score) >= 14 || window.__sapRuntime?.().state !== 'playing', null, { timeout: 20_000 }).catch(() => null);
  let r = await page.evaluate(() => window.__sapRuntime?.() ?? {});
  report.snakeMid = { state: r.state, score: r.score, length: r.length, snakes: r.snakes, lights: r.lights, litThings: r.litThings, darkness: r.darkness, lightPath: r.lightPath };
  await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'snake-mid.png') });
  if (r.state === 'playing') await strip(page, 'snake', 160);
  // The boost: lift, press and hold still past the hold's start, then slide sideways while holding (in the arena's
  // middle, heading away from the walls: a still finger goes straight while the hold starts).
  await page
    .waitForFunction(() => {
      const r = window.__sapRuntime?.() ?? {};
      const x = Number(r.heroX);
      const y = Number(r.heroY);
      return r.state !== 'playing' || (x > 240 && x < 480 && y > 380 && y < 900 && Number(r.length) > 11);
    }, null, { timeout: 15_000 })
    .catch(() => null);
  if ((await page.evaluate(() => window.__sapRuntime?.().state)) === 'playing') {
    const boost = await page.evaluate(async () => {
      const thumb = window.__sapThumb;
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      thumb.paused = true;
      thumb.lift();
      await wait(60);
      const before = Number(window.__sapRuntime?.().length);
      thumb.press();
      await wait(450);
      const held = window.__sapRuntime?.().boosting === true;
      thumb.claim();
      thumb.paused = false;
      await wait(700);
      const after = window.__sapRuntime?.() ?? {};
      return { before, held, boosting: after.boosting === true, after: Number(after.length) };
    });
    report.snakeBoost = boost;
    await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'snake-boost.png') });
    await page.evaluate(async () => {
      const thumb = window.__sapThumb;
      thumb.paused = true;
      thumb.lift();
      await new Promise((res) => setTimeout(res, 60));
      thumb.press();
      thumb.claim();
      thumb.paused = false;
    });
  }
  const end = await page.waitForFunction(() => window.__sapRuntime?.().state !== 'playing', null, { timeout: 60_000 }).then(() => true, () => false);
  r = await page.evaluate(() => window.__sapRuntime?.() ?? {});
  report.snakeEnd = { ended: end, state: r.state, score: r.score, breaks: r.breaks };
  if (end) {
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'snake-over.png') });
  }
  await page.close();
}

// --- v2.0 step 19: Glow Road. A thumb in the page presses ahead of and below the moth as it comes down (the beam lights the
// road where it will land: a hold starts 130 ms later) and lifts once it has hopped off; the day is fixed (`day=`). ---
if (wants('glow')) {
  const page = await context.newPage();
  await page.goto(`${url('glow-road')}&day=2026-11-25`);
  await page.waitForFunction(() => document.body.dataset.state === 'playing' && window.__sapRuntime?.().packArt === 'ready');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'glow-ready.png') });
  await page.evaluate(() => {
    const stage = document.querySelector('#stage');
    const box = stage.getBoundingClientRect();
    const scale = Math.min(box.width / 360, box.height / 640);
    const ox = box.left + (box.width - 360 * scale) / 2;
    const oy = box.top + (box.height - 640 * scale) / 2;
    const at = (sx, sy) => ({ clientX: ox + sx * scale, clientY: oy + sy * scale, pointerId: 11, isPrimary: true, pointerType: 'touch' });
    const thumb = { holding: false, stopped: false, spot: at(140, 560) };
    window.__sapGlowThumb = thumb;
    const tick = () => {
      const r = window.__sapRuntime?.() ?? {};
      if (r.state !== 'playing') return;
      if (thumb.stopped) {
        if (thumb.holding) stage.dispatchEvent(new PointerEvent('pointerup', thumb.spot));
        thumb.holding = false;
        return;
      }
      // The moth stands at x 80 on the screen (the Run card's camera); aim ahead of and below it.
      const spot = at(150, Math.min(620, Number(r.heroY) + 130));
      if (r.waiting) {
        stage.dispatchEvent(new PointerEvent('pointerdown', spot));
        stage.dispatchEvent(new PointerEvent('pointerup', spot));
      } else if (!thumb.holding && Number(r.heroVY) > -230) {
        thumb.spot = spot;
        stage.dispatchEvent(new PointerEvent('pointerdown', spot));
        thumb.holding = true;
      } else if (thumb.holding && Number(r.heroVY) < -320) {
        stage.dispatchEvent(new PointerEvent('pointerup', thumb.spot));
        thumb.holding = false;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  report.glow = await measure(page);
  if (gpu) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    report.glowThrottled4x = await measure(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  }
  // Mid-run: the beam on, a firefly in view, a stone lit under the beam.
  await page
    .waitForFunction(() => {
      const r = window.__sapRuntime?.() ?? {};
      const parts = window.__sapParts?.() ?? [];
      const fly = parts.some((p) => p.target.kind === 'part' && p.target.id === 'firefly' && p.box.x > 60 && p.box.x < 330);
      return r.state !== 'playing' || (r.shining === true && fly && Number(r.litSolid) >= 2 && Number(r.trail) > 20);
    }, null, { timeout: 30_000 })
    .catch(() => null);
  let r = await page.evaluate(() => window.__sapRuntime?.() ?? {});
  report.glowMid = { state: r.state, metres: r['count:metres'], battery: r.battery, shining: r.shining, litSolid: r.litSolid, lights: r.lights, litThings: r.litThings, darkness: r.darkness, refills: r.refills, hops: r.hops, lightPath: r.lightPath, lightMs: r.lightMs, day: r.day };
  await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'glow-mid.png') });
  if (r.state === 'playing') await strip(page, 'glow', 150);
  // Late, in the black: past 200 m.
  await page.waitForFunction(() => Number(window.__sapRuntime?.()['count:metres']) > 215 || window.__sapRuntime?.().state !== 'playing', null, { timeout: 40_000 }).catch(() => null);
  r = await page.evaluate(() => window.__sapRuntime?.() ?? {});
  report.glowLate = { state: r.state, metres: r['count:metres'], battery: r.battery, darkness: r.darkness, lights: r.lights };
  if (r.state === 'playing') await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'glow-late.png') });
  // The thumb lifts: the stones fade, the moth falls through the dark; the run is over with its metres.
  await page.evaluate(() => {
    window.__sapGlowThumb.stopped = true;
  });
  const end = await page.waitForFunction(() => window.__sapRuntime?.().state !== 'playing', null, { timeout: 20_000 }).then(() => true, () => false);
  r = await page.evaluate(() => window.__sapRuntime?.() ?? {});
  report.glowEnd = { ended: end, state: r.state, score: r.score, metres: r['count:metres'] };
  if (end) {
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(OUT, (gpu ? 'gpu-' : '') + 'glow-over.png') });
  }
  await page.close();
}

await browser.close();
writeFileSync(join(OUT, gpu ? 'proof-gpu.json' : 'proof.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
