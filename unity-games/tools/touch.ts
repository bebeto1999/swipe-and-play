import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { chromium, devices } from '@playwright/test';
import { startServers } from '../../tools/sap-check/src/server';

// `npx --no-install vite-node unity-games/tools/touch.ts -- <public folder> <game id> [412x892] [folder for pictures]`
// Does a finished build do what a thumb on the glass means? Real touches in Microsoft Edge, at places found in a screenshot and
// never at numbers taken from the game's code: the simulated players of two games once shared an upside-down rule with the game
// and saw nothing wrong. Every game that aims at something on the screen, or moves something up and down, gets a check here.
// The public folder is one with `builds/<id>` and `assets`, such as `apps/games/public`. Ends with 1 if a check fails.
const [folder, id, size = '412x892', keep] = process.argv.slice(2).filter((a) => a !== '--');
const [w, h] = size.split('x').map(Number) as [number, number];
if (!folder || !id || !w || !h) throw new Error('touch.ts -- <public folder> <game id> [412x892] [folder for pictures]');
const ffmpeg = createRequire(import.meta.url)('ffmpeg-static') as string;
/** The games are 412 wide whatever the phone: sizes below are given on that scale. */
const u = w / 412;
type Spot = { x: number; y: number; w: number; h: number; top?: { x: number; y: number } };
type Colour = (r: number, g: number, b: number) => boolean;
type Message = { type: string; score?: number };
type Host = { __sapCheck: { log: { messages: { data: Message }[] }; send(m: unknown): void } };
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--disable-site-isolation-trials', '--disable-features=IsolateSandboxedIframes,IsolateOrigins,site-per-process'] });
const servers = await startServers(resolve(folder, 'builds', id), id, resolve(folder, 'assets'));
const context = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: w, height: h }, deviceScaleFactor: 1 });
const page = await context.newPage();
await page.goto(servers.hostUrl());
const cdp = await context.newCDPSession(page);
const messages = () => page.evaluate(() => (window as never as Host).__sapCheck.log.messages.map((m) => m.data));
const send = (m: unknown) => page.evaluate((x) => (window as never as Host).__sapCheck.send(x), m);
const down = (x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
const move = (x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] });
const up = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
/** The right thumb lies still, the left one lands, the right one is lifted, the left one slides by dx: a change of thumbs without a gap. Only the finger that changes is named in each step: with the one that stays named in touchEnd, Edge lifted that one instead (until 2026-12-28 this check proved nothing). */
const changeThumbs = async (y: number, dx: number) => {
  const a = { x: w * 0.75, y, id: 1 }, b = { x: w * 0.4, y: y + 6, id: 2 }; const at = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  await at('touchStart', [a]); await wait(80); await at('touchStart', [b]); await wait(80); await at('touchEnd', [a]); await wait(80); for (let i = 1; i <= 8; i++) { await at('touchMove', [{ ...b, x: b.x + (dx * i) / 8 }]); await wait(16); }
};
const tap = async (s: { x: number; y: number }) => { await down(s.x, s.y); await up(); };
const drag = async (x: number, y: number, dx: number, dy: number) => { for (let i = 1; i <= 8; i++) { await move(x + (dx * i) / 8, y + (dy * i) / 8); await wait(16); } };
let started = false;
const run = async () => { const from = (await messages()).length; await send(started ? { type: 'sap:restart' } : { type: 'sap:mode', mode: 'play' }); started = true; return from; };
const scoreAfter = async (from: number, ms: number) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(40)) { const m = (await messages()).slice(from).find((q) => q.type === 'sap:score' && (q.score ?? 0) > 0); if (m) return m.score!; } return 0; };
const isOver = async (from: number) => (await messages()).slice(from).some((m) => m.type === 'sap:over');
const picture = async (name?: string) => { const png = await page.screenshot(); if (name && keep) { mkdirSync(keep, { recursive: true }); writeFileSync(join(keep, `${id}-${size}-${name}.png`), png); } return png; };

/** Patches of one colour in a picture, by their width and height on the 412 scale. */
let lastPng: Buffer | null = null, lastRaw: Buffer = Buffer.alloc(0);
function patches(png: Buffer, is: Colour, wide: [number, number], high: [number, number]): Spot[] {
  // a check asks for several colours of one picture: decode it once
  const raw = png === lastPng ? lastRaw : (lastRaw = spawnSync(ffmpeg, ['-loglevel', 'error', '-i', '-', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { input: png, maxBuffer: 1 << 26 }).stdout); lastPng = png;
  return flood((i) => is(raw[i * 3]!, raw[i * 3 + 1]!, raw[i * 3 + 2]!), wide, high);
}
function flood(hit: (i: number) => boolean, wide: [number, number], high: [number, number]): Spot[] {
  const seen = new Uint8Array(w * h), out: Spot[] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || !hit(s)) continue;
    const todo = [s], top = { x: s % w, y: (s / w) | 0 }; seen[s] = 1; let x0 = w, x1 = 0, y0 = h, y1 = 0;
    while (todo.length) {
      const i = todo.pop()!, x = i % w, y = (i / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && hit(j)) { seen[j] = 1; todo.push(j); }
    }
    const pw = (x1 - x0 + 1) / u, ph = (y1 - y0 + 1) / u; if (pw >= wide[0] && pw <= wide[1] && ph >= high[0] && ph <= high[1]) out.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: pw, h: ph, top });
  }
  return out;
}
/** The middle of the first long level stretch of a colour below `from`, that is as wide for `rows` rows running: finds a bar even when something bright touches it. */
function stretch(png: Buffer, is: Colour, wide: [number, number], rows: number, from: number): { x: number; y: number } | undefined {
  patches(png, is, [1e9, 1e9], [1e9, 1e9]); const raw = lastRaw; let n = 0, was = -99;
  for (let y = Math.ceil(from); y < h; y++) {
    let best = 0, mid = -1; for (let x = 0, run = 0; x <= w; x++) { const i = (y * w + x) * 3; if (x < w && is(raw[i]!, raw[i + 1]!, raw[i + 2]!)) run++; else { if (run > best) { best = run; mid = x - run / 2; } run = 0; } }
    const ok = best / u >= wide[0] && best / u <= wide[1]; n = ok && Math.abs(mid - was) < 4 * u ? n + 1 : ok ? 1 : 0; was = ok ? mid : -99; if (n >= rows * u) return { x: mid, y };
  }
  return undefined;
}
let bad = 0;
const say = (ok: boolean, text: string) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${id} ${size}: ${text}`); };

const checks: Record<string, () => Promise<void>> = {
  /** Green badges near, in the middle and far up the field: the ball must be caught about as far away as that badge was. */
  async gridiron() {
    // how many yards away a badge is, from its height in the picture (the camera stands 12.2 high, 18.5 behind the line; a badge floats at 3.1)
    const tall = Math.tan((20.5 * Math.PI) / 180) / Math.min(w / h, 0.72), yards = (y: number) => 9.1 / Math.tan(Math.atan2(12.2, 32.5) - Math.atan((1 - (2 * y) / h) * tall)) - 18.5;
    const green: Colour = (r, g, b) => Math.abs(r - 5) < 26 && Math.abs(g - 174) < 26 && Math.abs(b - 66) < 26;
    for (const [name, lo, hi] of [['near', 2, 9], ['middle', 10, 16], ['far', 18, 40]] as const) for (let k = 0, tries = 0; k < 3; tries++) {
      if (tries > 20) { say(false, `no ${name} badge seen in 20 plays`); break; }
      await run(); await wait(700);
      for (const t0 = Date.now(); Date.now() - t0 < 8000; await wait(60)) {
        const b = patches(await picture(`${name}-badge`), green, [30, 56], [30, 56]).find((q) => yards(q.y) >= lo && yards(q.y) <= hi); if (!b) continue;
        const from = (await messages()).length; await tap(b); const far = (await scoreAfter(from, 3000)) / 10, was = yards(b.y); await picture(`${name}-catch`);
        say(far >= was - 1 && far <= was + 16, `${name} badge touched at ${Math.round(b.x)},${Math.round(b.y)}, ${was.toFixed(0)} yards away: ${far ? `caught ${far} yards away` : 'nothing was caught'}`); k++; break;
      }
    }
  },
  /** The ring of light must go where the thumb goes, and the gift card that is touched must be the one that is taken. */
  async hauntedkeep() {
    const ring: Colour = (r, g, b) => r > 225 && g > 165 && b < 175 && r - b > 70, light = async (name: string) => patches(await picture(name), ring, [84, 150], [84, 150])[0];
    await run(); await wait(1700); let was = await light('light-start');
    if (!was) say(false, 'the ring of light was not found'); else {
      let x = 200 * u, y = h * 0.7; await down(x, y);
      for (const [name, dx, dy] of [['up', 0, -90], ['down', 0, 90], ['right', 40, 0], ['left', -40, 0]] as const) {
        await drag(x, y, dx * u, dy * u); x += dx * u; y += dy * u; await wait(220); const now = await light(`light-${name}`); if (!now) { say(false, `the ring was not found after the thumb went ${name}`); break; }
        const mx = (now.x - was.x) / u, my = (now.y - was.y) / u; say(Math.abs(mx - dx) < 14 && Math.abs(my - dy) < 14, `thumb ${name} ${Math.abs(dx + dy)} px: the light moved ${Math.abs(mx).toFixed(0)} ${mx < 0 ? 'left' : 'right'} and ${Math.abs(my).toFixed(0)} ${my < 0 ? 'up' : 'down'}`); was = now;
      }
      await up();
    }
    const cream: Colour = (r, g, b) => r > 235 && g > 225 && b > 170 && b < 252, cards = async (name?: string) => patches(await picture(name), cream, [90, 190], [120, 230]).sort((a, b) => a.x - b.x);
    let done = 0; for (let go = 0; go < 20 && done < 4; go++) {
      // guard the king's left side and hope to see a morning
      const from = await run(); await wait(900); const x = 200 * u, y = h * 0.6; await down(x, y); await drag(x, y, 0, -120 * u);
      for (let n = 0, t0 = Date.now(); Date.now() - t0 < 40000; n++) {
        await move(x + 8 * Math.sin(n), y - 120 * u - 25 * Math.sin(n / 3)); await wait(600); if (await isOver(from)) break; if (Date.now() - t0 < 11000 || (await cards()).length !== 2) continue;
        await up(); await wait(350); const two = await cards('cards'); if (two.length !== 2) break; const side = done % 2, part = done < 2 ? 0 : -0.3, c = two[side]!; await tap({ x: c.x, y: c.y + part * c.h * u }); await wait(140);
        const left = await cards(`card-${done}`); say(left.length === 1 && Math.abs(left[0]!.x - c.x) < 40 * u, `${side ? 'right' : 'left'} card touched ${part ? 'near its top' : 'in its middle'}: ${left.length === 1 ? `the ${left[0]!.x < w * 0.46 ? 'left' : 'right'} one was taken` : 'none was taken'}`); done++; break;
      }
      await up().catch(() => undefined);
    }
    if (done < 4) say(false, `only ${done} mornings seen in 20 runs`);
  },
  /** The first ticket hangs too high for a walking puppet: only a jump gets it. The touch goes to the drawn white circle under TAP TO JUMP. */
  async hillclimber() {
    // The ground below the jeep tells whether it drives: how much of the picture's lower part changes in half a second.
    const change = async () => { const crop = async () => spawnSync(ffmpeg, ['-loglevel', 'error', '-i', '-', '-vf', 'crop=iw:ih*0.3:0:ih*0.68', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { input: await picture(), maxBuffer: 1 << 26 }).stdout; const a = await crop(); await wait(500); const b = await crop(); let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i]! - b[i]!) > 6) n++; return (100 * n) / a.length; };
    let from = await run(); await wait(1500); let c = await change(); say(c < 1 && (await scoreAfter(from, 600)) === 0, `without a touch the jeep stands (${c.toFixed(1)} % of the ground changes)`);
    for (const [name, x, y] of [['low on the right', 0.8, 0.85], ['in the middle', 0.5, 0.55], ['high on the left', 0.15, 0.25]] as const) {
      from = await run(); await wait(900); await down(w * x, h * y); const first = await scoreAfter(from, 2500); await wait(500); c = await change(); if (name === 'in the middle') await picture('driving'); await up();
      say(first > 0 && c > 4, `held ${name}: the jeep drives (score ${first}, ${c.toFixed(1)} % of the ground changes)`);
      let still = 100; for (let i = 0; i < 6 && still >= 1; i++) { await wait(400); still = await change(); } say(still < 1, `let go: the jeep comes to a stop (${still.toFixed(1)} %)`);
    }
    // Let go until it stands, then hold again, wherever that is, also halfway up a hill: it must always get on (each new metre pays).
    const best = async (s: number) => (await messages()).slice(s).reduce((m, q) => (q.type === 'sap:score' ? Math.max(m, q.score ?? 0) : m), 0); let places = 0, slowest = 0, stuck = 0;
    for (let go = 0; go < 2; go++) {
      from = await run(); await wait(900);
      for (let k = 0; k < 12; k++) {
        const before = await best(from), t0 = Date.now(); await down(w / 2, h * 0.7); let ms = 0; while (!ms && Date.now() - t0 < 6000 && !(await isOver(from))) { await wait(40); if ((await best(from)) > before + 5) ms = Date.now() - t0; }
        if (await isOver(from)) { await up(); break; } if (!ms) { stuck++; await picture(`stuck-${stuck}`); } places++; slowest = Math.max(slowest, ms); await wait(350 + ((k * 7 + go * 5) % 9) * 110); await up(); await wait(900);
      }
    }
    say(places > 11 && !stuck, `let go until it stands and held again at ${places} places: stuck at ${stuck}, the slowest start took ${(slowest / 1000).toFixed(1)} s`);
  },
  async burgerstack() {
    // The first animal always begins with the patty: the one brown thing on the strip. Let go when it hangs over the plate.
    const brown: Colour = (r, g, b) => r > 105 && r < 185 && g > 50 && g < 105 && b < 75 && r - g > 40;
    for (const [name, x, y] of [['low on the right', 0.8, 0.85], ['high on the left', 0.2, 0.4]] as const) {
      let got = 0, seen = 0; for (let go = 0; go < 3 && !got; go++) {
        const from = await run(); await wait(900); for (const t0 = Date.now(); Date.now() - t0 < 14000 && !got; ) {
          const p = patches(await picture(), brown, [70, 140], [10, 34]).filter((s) => s.y > h * 0.15 && s.y < h * 0.55)[0]; if (!p) continue; const at = p.x / u + (206 - w / u / 2); seen++; if (at < 150 || at > 215) continue;
          await tap({ x: w * x, y: h * y }); await wait(1100); got = (await messages()).slice(from).reduce((m, s) => (s.type === 'sap:score' ? Math.max(m, s.score ?? 0) : m), 0); break;
        }
      }
      await picture(`patty-${name.split(' ')[0]}`); say(got >= 10, `tapped ${name} when the patty hung over the plate (seen ${seen} times): ${got} points`);
    }
  },
  async idlemine() {
    // The machine is the big red thing near the top third; it goes 1.3 times as far as the thumb.
    const red: Colour = (r, g, b) => r > 120 && g < 75 && b < 65, find: Colour = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b) > 110;
    const machine = (png: Buffer) => patches(png, red, [26, 60], [14, 50]).filter((s) => s.y > h * 0.12 && s.y < h * 0.6).sort((a, b) => b.w * b.h - a.w * a.h)[0];
    // a number that pops up in front of it hides it for a moment
    const seen = async (name?: string) => { for (let i = 0; i < 3; i++) { const m = machine(await picture(name)); if (m) return m; } return undefined; };
    for (const [name, x, y, dx] of [['low, to the right', 0.4, 0.93, 55], ['in the middle, to the left', 0.6, 0.55, -55]] as const) {
      await run(); await wait(500); const a = await seen(); await down(w * x, h * y); await drag(w * x, h * y, dx * u, 0); await wait(320); const b = await seen(name.split(',')[0]!.replace(/ /g, '-')); await up(); say(!!a && !!b && Math.abs((b.x - a.x) / u - dx * 1.3) < 16, `thumb ${name}: the machine went ${a && b ? ((b.x - a.x) / u).toFixed(0) : '?'} px for ${dx}`);
    }
    { await run(); await wait(500); const a = await seen(); await changeThumbs(h * 0.86, 50 * u); await wait(320); const b = await seen('thumbs'); await up(); say(!!a && !!b && Math.abs((b.x - a.x) / u - 65) < 16, `thumbs changed without a gap, the second slides 50 px: the machine went ${a && b ? ((b.x - a.x) / u).toFixed(0) : '?'} px`); }
    let top = 0; for (let go = 0; go < 2 && top < 150; go++) {
      const from = await run(); await wait(400); let x = w / 2; const y = h * 0.86; await down(x, y);
      for (const t0 = Date.now(); Date.now() - t0 < 13000 && !(await isOver(from)); ) { const png = await picture(), m = machine(png); if (!m) continue; const next = patches(png, find, [12, 40], [12, 40]).filter((s) => s.y > m.y + 34 * u && s.y < m.y + 260 * u && Math.abs(s.x - m.x) < (s.y - m.y) * 1.3).sort((a, b) => a.y - b.y)[0]; if (!next) continue; const d = (next.x - m.x) / 1.3; if (Math.abs(d) > 4) { x += d; await move(x, y); } }
      await up(); top = Math.max(top, (await messages()).slice(from).reduce((n, s) => (s.type === 'sap:score' ? Math.max(n, s.score ?? 0) : n), 0));
    }
    await picture('played'); say(top >= 150, `steered by the picture from find to find for 13 s: ${top} points`);
  },
  async pinpull() {
    // A heap of gold is warm metal that is thick from top to bottom, its white highlights too; pins and slopes are thin, lava has red in it. The pin that holds it is its lower edge.
    const gold: Colour = (r, g, b) => r > 95 && r > b * 1.7 && g > r * 0.45, red: Colour = (r, g, b) => r > 90 && g < r * 0.42 && b < r * 0.3, shine: Colour = (r, g, b) => r > 190 && g > 165 && r > b * 1.12;
    const is = (i: number, c: Colour) => c(lastRaw[i * 3]!, lastRaw[i * 3 + 1]!, lastRaw[i * 3 + 2]!);
    const blobs = async (name?: string) => {
      const png = await picture(name); patches(png, () => false, [1, 1], [1, 1]); const thick = new Uint8Array(w * h);
      for (let x = 0; x < w; x++) for (let y = 0, run = 0; y <= h; y++) { const on = y < h && (is(y * w + x, gold) || is(y * w + x, shine)); if (on) run++; else { if (run > 21 * u) for (let k = y - run; k < y; k++) thick[k * w + x] = 1; run = 0; } }
      return flood((i) => thick[i] === 1, [70, 190], [24, 90]).filter((s) => { if (s.y < h * 0.2 || s.y > h * 0.8) return false; let n = 0, all = 0; for (let y = s.y - (s.h / 2) * u; y < s.y + (s.h / 2) * u; y++) for (let x = s.x - (s.w / 2) * u; x < s.x + (s.w / 2) * u; x++) { all++; if (is((y | 0) * w + (x | 0), red)) n++; } return n < all * 0.04; });
    };
    /** The middle of the pin under a heap. */
    const pinY = (s: Spot) => { let low = s.y + (s.h / 2) * u + 3; while (low > s.y && !is((low | 0) * w + (s.x | 0), gold)) low--; return low - 6 * u; };
    const heaps = async (name?: string) => { let best = await blobs(name); for (let i = 0; i < 6 && !best.length; i++) { await wait(200); best = await blobs(name); } return best; };
    let from = await run(); await wait(700); await tap({ x: w * 0.5, y: h * 0.97 }); await wait(400); say((await blobs('start')).length === 1, 'a touch beside the pins draws nothing');
    let was = 0; for (let plate = 1; plate <= 3; plate++) {
      const all = await heaps(`plate-${plate}`); for (const s of all) { await tap({ x: s.x + (s.h % 2 ? 9 : -9) * u, y: pinY(s) }); await wait(250); }
      let now = was; for (const t0 = Date.now(); Date.now() - t0 < 5000 && now <= was; await wait(120)) now = (await messages()).slice(from).reduce((m, s) => (s.type === 'sap:score' ? Math.max(m, s.score ?? 0) : m), 0);
      if (now <= was) await picture(`after-${plate}`); say(now > was, `plate ${plate}: ${all.length} pin(s) under gold touched: ${now > was ? `cast, ${now} points` : 'no casting'}`); was = now; await wait(2100);
    }
    // once more by the round heads, each tapped twice: the head is the end of the pin that is thick below the pin's middle and, at the side of the plate, reaches out past it
    const thick = (x: number, y: number, x0 = -15, x1 = 15) => { let n = 0; for (let j = 0; j < 17 * u; j++) for (let i = x0 * u; i < x1 * u; i++) { const k = (((y + j) | 0) * w + ((x + i) | 0)) * 3; if (x + i >= 0 && x + i < w && gold(lastRaw[k]!, lastRaw[k + 1]!, lastRaw[k + 2]!)) n++; } return n / u / u; };
    const unit = 41.2 * Math.min(1, (0.72 * h) / w); from = await run(); await wait(700); was = 0; for (let plate = 1; plate <= 3; plate++) {
      const all = await heaps(`heads-${plate}`); let where = ''; for (const s of all) {
        const y = pinY(s), col = Math.round((s.x - w / 2) / u / unit / 3), half = 1.52 * unit * u, mid = w / 2 + col * 3 * unit * u;
        const ends = [mid + (col || 1) * half, mid - (col || 1) * half].map((x) => ({ x, y, n: thick(x, y) })); if (Math.min(ends[0]!.n, ends[1]!.n) < 60) continue; /* no pin under it: bright lava */ const out = col ? thick(ends[0]!.x, y, col > 0 ? 9 : -14, col > 0 ? 14 : -9) : 0; const head = col ? (out > 15 ? ends[0]! : ends[1]!) : ends[0]!.n > ends[1]!.n ? ends[0]! : ends[1]!; where += ` ${(head.x / u).toFixed(0)},${(head.y / u).toFixed(0)} (${ends.map((e) => e.n.toFixed(0)).join('/')}/${out.toFixed(0)})`; await tap(head); await wait(130); await tap(head); await wait(250);
      }
      let now = was; for (const t0 = Date.now(); Date.now() - t0 < 5000 && now <= was; await wait(120)) now = (await messages()).slice(from).reduce((m, s) => (s.type === 'sap:score' ? Math.max(m, s.score ?? 0) : m), 0);
      if (now <= was) await picture(`heads-after-${plate}`); say(now > was, `plate ${plate}: head(s) tapped twice at${where}: ${now > was ? `cast, ${now} points` : 'no casting'}`); was = now; await wait(2100);
    }
  },
  async brickblitz() {
    // The bar is the one long pale thing low on the screen, the ball the one white disc. The bar goes a quarter further than the thumb.
    const pale: Colour = (r, g, b) => r > 175 && g > 150 && b > 120 && r - b < 90, white: Colour = (r, g, b) => r > 235 && g > 235 && b > 215;
    const bar = async (name?: string) => stretch(await picture(name), pale, [60, 130], 6, h * 0.6), ball = (png: Buffer) => patches(png, white, [10, 30], [10, 30]).filter((s) => s.y > h * 0.16)[0];
    for (const [name, x, y, dx] of [['low, to the right', 0.4, 0.93, 60], ['in the middle, to the left', 0.6, 0.5, -60]] as const) {
      await run(); await wait(200); await down(w * x, h * y); const a = await bar(); await drag(w * x, h * y, dx * u, 0); await wait(80); const b = await bar(name.split(',')[0]!.replace(/ /g, '-')); await up(); say(!!a && !!b && Math.abs((b.x - a.x) / u - dx * 1.25) < 14, `thumb ${name}: the bar went ${a && b ? ((b.x - a.x) / u).toFixed(0) : '?'} px for ${dx}`);
    }
    { await run(); await wait(200); const a = await bar(); await changeThumbs(h * 0.86, 50 * u); await wait(80); const b = await bar('thumbs'); await up(); say(!!a && !!b && Math.abs((b.x - a.x) / u - 62) < 14, `thumbs changed without a gap, the second slides 50 px: the bar went ${a && b ? ((b.x - a.x) / u).toFixed(0) : '?'} px`); }
    let top = 0; for (let go = 0; go < 2 && top < 100; go++) {
      const from = await run(); let x = w / 2, at = w / 2; const y = h * 0.85, t0 = Date.now(); await down(x, y); let was: { x: number; y: number } | undefined;
      while (Date.now() - t0 < 15000 && !(await isOver(from))) { const s = ball(await picture()); if (!s) continue; const ahead = was && s.y > was.y ? (s.x - was.x) * Math.min(3, (h * 0.85 - s.y) / Math.max(1, s.y - was.y)) : 0; was = { x: s.x, y: s.y }; let to = s.x + ahead; if (to < 0) to = -to; if (to > w) to = 2 * w - to; const d = (to - at) / 1.25; if (Math.abs(d) > 4) { x += d; at = Math.max(w * 0.13, Math.min(w * 0.87, to)); await move(x, y); } }
      await up(); top = Math.max(top, (await messages()).slice(from).reduce((m, s) => (s.type === 'sap:score' ? Math.max(m, s.score ?? 0) : m), 0));
    }
    await picture('played'); say(top >= 100, `the bar led by the picture for 15 s: ${top} points`);
  },
  async beatcube() {
    // The cube is a dark violet frame over the ground. A tap lifts it, wherever the thumb is; the first notes of MORNING come every two or four beats, on odd ones.
    const dark: Colour = (r, g, b) => r < 75 && g < 55 && b > 55 && b < 125, cube = async (name?: string) => patches(await picture(name), dark, [16, 60], [16, 60]).filter((s) => s.x < w * 0.45 && s.y > h * 0.3)[0];
    for (const [name, x, y] of [['low on the right', 0.8, 0.85], ['high in the middle', 0.5, 0.35]] as const) {
      await run(); await wait(900); const a = await cube(); await tap({ x: w * x, y: h * y }); await wait(60); const b = await cube(); await wait(600); const c = await cube(); say(!!a && !!b && !!c && b.y < a.y - 12 * u && Math.abs(c.y - a.y) < 14 * u, `tap ${name}: up from ${a?.y.toFixed(0)} to ${b?.y.toFixed(0)} and back to ${c?.y.toFixed(0)}`);
    }
    let from = 0, top = 0, late = 0; for (const off of [0, -120, 120, -240, 240, 536]) {
      from = await run(); const t0 = Date.now(); for (let n = 0; n < 10; n++) { await wait(Math.max(0, t0 + off + 3136 + n * 1071 - Date.now())); await tap({ x: w / 2, y: h * 0.8 }); } await wait(700);
      const got = (await messages()).slice(from).reduce((m, q) => (q.type === 'sap:score' ? Math.max(m, q.score ?? 0) : m), 0); if (got > top) { top = got; late = off; } if (top >= 60) break;
    }
    await picture('played'); say(top >= 60, `ten taps on the beat (${late} ms): ${top} points`);
  },
  async neonwave() {
    // The spark is the upper end of its white trail, in the lower half. Held it slants to the right, let go to the left; steered from the picture it gets on.
    const white: Colour = (r, g, b) => r > 225 && g > 225 && b > 225, look = async () => patches(await picture(), white, [8, 400], [14, 500]).map((q) => q.top!).filter((q) => q.y > h * 0.6 && q.y < h * 0.85).sort((a, b) => a.y - b.y)[0];
    // after it touched a wall it blinks: look again
    const spark = async () => (await look()) ?? (await look()) ?? (await look());
    let from = await run(); await wait(2500); say((await scoreAfter(from, 300)) === 0 && !(await isOver(from)), 'without a touch the spark flies by itself and earns nothing');
    for (const [name, x, y] of [['low on the right', 0.8, 0.85], ['in the middle', 0.5, 0.5]] as const) {
      from = await run(); await wait(700); const a = await spark(); await down(w * x, h * y); await wait(330); const b = await spark(); await up(); await wait(420); const c = await spark(); say(!!a && !!b && !!c && b.x > a.x + 8 * u && c.x < b.x - 8 * u, `held ${name}: from ${a?.x.toFixed(0)} to ${b?.x.toFixed(0)}, let go: back to ${c?.x.toFixed(0)}`);
    }
    // steers for the middle between the walls, seen a little ahead of the spark
    let top = 0; for (let go = 0; go < 3 && top < 60; go++) { from = await run(); await wait(500); let held = false; const t0 = Date.now(); while (Date.now() - t0 < 14000 && !(await isOver(from))) { const s = await spark(); if (s) { const want = s.x < w / 2 - (held ? -14 : 14) * u; if (want !== held) { if (want) await down(w / 2, h * 0.8); else await up(); held = want; } } } if (held) await up(); top = Math.max(top, (await messages()).slice(from).reduce((m, q) => (q.type === 'sap:score' ? Math.max(m, q.score ?? 0) : m), 0)); }
    await picture('played'); say(top >= 60, `steered from the picture, five looks a second: ${top} points`);
  },
  async driveover() {
    // The gauge and the two tags before the next machine say it all: green, go; red or orange, wait. The bottle on the truck is yellow.
    const yellow: Colour = (r, g, b) => r > 190 && g > 150 && b < 110 && r - g < 60, red: Colour = (r, g, b) => (r > 180 && g < 120 && b < 120) || (r > 190 && b < 80 && r - g > 62), green: Colour = (r, g, b) => g > 140 && g - r > 80 && g - b > 35;
    const best = async (from: number) => (await messages()).slice(from).reduce((m, q) => (q.type === 'sap:score' ? Math.max(m, q.score ?? 0) : m), 0);
    let from = await run(); const still = await picture('start'); await wait(1500); const car = (png: Awaited<ReturnType<typeof picture>>) => patches(png, yellow, [14, 60], [14, 60]).filter((q) => q.y > h * 0.3).sort((a, b) => b.w * b.h - a.w * a.h)[0];
    const c0 = car(still), c1 = car(await picture()); say(!!c0 && !!c1 && Math.hypot(c1.x - c0.x, c1.y - c0.y) < 3 * u, 'without a touch the truck stands still');
    await down(w / 2, h * 0.8); await wait(2300); await picture('held'); await wait(300); const blind = await best(from); await up(); say(blind === 0, `held without looking, the first machine stops it: ${blind} points`);
    // as a beginner plays: let go before the strip, wait until red turns green, then cross in one go
    let got = 0, runs = 0; for (; runs < 3 && got < 80; runs++) { // the script looks five times a second, slower than an eye: it may lose a run
    from = await run(); got = 0; let held = false, waits = false, sawRed = false, blindUntil = 0; const t0 = Date.now();
    while (Date.now() - t0 < 40000 && got < 80 && !(await isOver(from))) {
      const png = await picture(), c = car(png); got = await best(from); if (!c) continue;
      const near = (is: Colour) => patches(png, is, [6, 70], [5, 60]).filter((q) => q.y < c.y + 4 * u && q.y > h * 0.2).map((q) => Math.hypot(q.x - c.x, q.y - c.y)).filter((d) => d > 27 * u).sort((a, b) => a - b)[0] ?? 999; // nearer than that is the truck itself
      const r = near(red), g = near(green); if (!waits && Date.now() > blindUntil && Math.min(r, g) < 80 * u) { waits = true; sawRed = false; }
      if (waits && r < 95 * u && r < g) sawRed = true; else if (waits && sawRed && g < 95 * u) { waits = false; blindUntil = Date.now() + 1400; } // no looking until it is across: the front of a ruler is as red as a tag
      if (held === waits) { if (waits) await up(); else await down(w / 2, h * 0.8); held = !waits; }
    }
    if (held) await up();
    }
    await picture('played'); say(got >= 80, `strips read from the picture, red waits and green goes: ${got} points in run ${runs}`);
  },
  async stuntbike() {
    // The bar on the screen says how fast the bike is: hold while the needle is left of the green band's middle. In the air the bar is gone.
    const green: Colour = (r, g, b) => g > 170 && g - r > 35 && g - b > 20, needle: Colour = (r, g, b) => (r > 225 && g > 170 && b < 110) || (r > 235 && g > 235 && b > 235);
    const best = async (from: number) => (await messages()).slice(from).reduce((m, q) => (q.type === 'sap:score' ? Math.max(m, q.score ?? 0) : m), 0);
    let from = await run(); await wait(6000); say((await best(from)) === 0, 'without a touch the bike does not reach the other side');
    from = await run(); let held = false; const slides = [[0, 'thumb kept still', 0], [-75, 'thumb to the left and back', 150], [75, 'thumb to the right and back', 150]] as const;
    for (const [dx, name, more] of slides) {
      const before = await best(from); let got = 0, tries = 0;
      while (!got && !(await isOver(from))) {
      tries++; let gone = 0, seen = false;
      for (const t0 = Date.now(); Date.now() - t0 < 14000 && gone < 2; ) {
        const png = await page.screenshot({ clip: { x: 0, y: 0, width: w, height: Math.round(200 * u) } }), band = patches(png, green, [6, 150], [10, 24]).at(0); if (!band) { gone += seen ? 1 : 0; continue; } seen = true; gone = 0;
        const at = patches(png, needle, [5, 14], [24, 40]).find((q) => Math.abs(q.y - band.y) < 8 * u); const more_ = !at || at.x < band.x; if (more_ !== held) { if (more_) await down(w / 2, h * 0.8); else await up(); held = more_; }
      }
      if (!held) await down(w / 2, h * 0.8); held = true; if (dx) { await drag(w / 2, h * 0.8, dx * u, 0); await wait(420); await picture(dx < 0 ? 'left' : 'right'); await drag(w / 2 + dx * u, h * 0.8, -dx * u, 0); }
      for (const t0 = Date.now(); Date.now() - t0 < 2600 && !got; await wait(60)) got = (await best(from)) - before; await up(); held = false; if (!got) await picture(`crash-${name.split(' ')[3] ?? 'still'}-${tries}`);
      }
      say(got >= 50 + more, `speed read from the bar, ${name}: ${got ? `landed for ${got} points at try ${tries}` : `crashed ${tries} times`}`); if (!got) break;
    }
  },
  async pizzarush() {
    // the picture follows the chef, so the counter's empty marble top (the only wide pale thing) slides the other way
    const pale: Colour = (r, g, b) => r > 190 && g > 165 && b > 110 && r - b < 125; // on a big glass the veins cut the marble in pieces: the counter is all of them. Its place is taken from the lower edge: the mat behind it glows as pale as the marble and grows together with it
    const top = async (name?: string) => { const all = patches(await picture(name), pale, [20, 230], [8, 85]).filter((q) => q.y > 200 * u && q.y < h * 0.85).sort((a, b) => b.w * b.h - a.w * a.h), one = all[0]; if (!one) return undefined; const of = all.filter((q) => Math.abs(q.y - one.y) < 16 * u), l = Math.min(...of.map((q) => q.x - (q.w * u) / 2)), r = Math.max(...of.map((q) => q.x + (q.w * u) / 2)); const low = Math.max(...of.map((q) => q.y + (q.h * u) / 2)); return { x: (l + r) / 2, y: low - (r - l) * 0.115, w: r - l, h: one.h * u }; }; const at = { x: w / 2, y: h * 0.75 };
    for (const [name, dx, dy] of [['down', 0, 46], ['left', -46, 0], ['right', 46, 0]] as const) {
      await run(); await wait(700); const a = await top(name === 'down' ? 'start' : undefined); await down(at.x, at.y); await drag(at.x, at.y, dx * u, dy * u); await wait(300); const b = await top(name); await up(); await wait(700); const c = await top(); await wait(300); const d = await top(); if (!a || !b || !c || !d) { say(false, `dragged ${name}: the counter was not found`); continue; }
      const mx = (b.x - a.x) / u, my = (b.y - a.y) / u; say((dx ? Math.sign(mx) === -Math.sign(dx) && Math.abs(mx) > 8 : Math.abs(mx) < 10) && (dy ? my < -8 : Math.abs(my) < 10), `dragged ${name}: the counter slides ${mx.toFixed(0)}, ${my.toFixed(0)} the other way`); say(Math.hypot(d.x - c.x, d.y - c.y) < 3 * u, `let go after ${name}: he stands still`);
    }
    { const from = await run(); await wait(700); const a = await top(); if (!a) say(false, 'tap: the counter was not found'); else {
      await tap({ x: a.x - a.w * 0.735, y: a.y - a.w * 0.56 }); const stands = async () => { let p = await top(); for (let i = 0, n = 0; i < 30 && n < 3; i++) { await wait(500); const q = await top(); n = p && q && Math.hypot(p.x - q.x, p.y - q.y) < 1 ? n + 1 : 0; p = q; } }; await stands(); await wait(2500); const b = await top('oven'); if (!b) say(false, 'after the tap at the oven: the counter was not found'); else { await tap({ x: b.x - b.w * 0.1, y: b.y - b.w * 0.24 }); await stands(); await picture('counter'); const got = await scoreAfter(from, 30000); say(got >= 1, `a tap before the oven, then one behind the counter: guests served ${got}`); } } }
    { await run(); await wait(700); const a = await top(); await changeThumbs(at.y, -60 * u); await wait(350); const b = await top(); await up(); say(!!a && !!b && b.x > a.x + 6 * u, `a change of thumbs, the second slides left: the counter slides ${a && b ? ((b.x - a.x) / u).toFixed(0) : '?'}`); }
    { await run(); await wait(700); await send({ type: 'sap:pause' }); await wait(300); await send({ type: 'sap:resume' }); await wait(300); const a = await top(); await down(at.x, at.y); await wait(60); await drag(at.x, at.y, -46 * u, 0); await wait(400); const b = await top(); await up(); say(!!a && !!b && b.x > a.x + 6 * u, `paused before the first touch, then dragged left: the counter slides ${a && b ? ((b.x - a.x) / u).toFixed(0) : '?'}`); }
  },
  async arrowhero() { // 1.9 s: until the golden words of the chapter have gone
    // the hero is the only big thing of golden thread; the cards are the only wide things of cream linen
    const gold: Colour = (r, g, b) => r > 185 && g > 130 && g < r - 15 && b < 105 && r - b > 110, linen: Colour = (r, g, b) => r > 200 && g > 185 && b > 140 && b < 215 && r - b > 18;
    // the bow has gold on it too, and his belt and the seam cut the robe in four: his place is measured from the whole of the robe's lowest edge
    const k = Math.min(1, (h / u - 126) / 634);
    const hero = async (name?: string) => { for (let i = 0; i < 12; i++) { const s = patches(await picture(i ? undefined : name), gold, [3, 60], [3, 90]).filter((q) => q.y > 150 * u && q.y < h * 0.93 && Math.abs(q.x - w / 2) < 150 * u); const big = s.sort((a, b) => b.w * b.h - a.w * a.h)[0]; if (big && big.w * big.h > 90 * u * u) { const near = s.filter((q) => Math.hypot(q.x - big.x, q.y - big.y) < 45 * u), end = Math.max(...near.map((q) => q.y + q.h / 2)), skirt = near.filter((q) => q.y + q.h / 2 > end - 12 * u * k), l = Math.min(...skirt.map((q) => q.x - q.w / 2)), r = Math.max(...skirt.map((q) => q.x + q.w / 2)); return { x: (l + r) / 2, y: end - 24 * u * k, w: r - l, h: big.h }; } await wait(60); } return null; };
    const cards = async (name?: string) => patches(await picture(name), linen, [250, 345], [55, 100]).sort((a, b) => a.y - b.y); const at = { x: w / 2, y: h * 0.8 };
    for (const [name, dx, dy] of [['up', 0, -46], ['left', -46, 0], ['right', 46, 0], ['up and right', 34, -34]] as const) {
      await run(); await wait(1900); const a = await hero(); await down(at.x, at.y); await drag(at.x, at.y, dx * u, dy * u); await wait(350); const mid = name === 'up'; const b = await hero(mid ? 'stick' : undefined); await up(); await wait(120); let c = await hero(), d = c, calm = false; for (let i = 0; i < 5 && !calm; i++) { await wait(200); d = await hero(); calm = !!c && !!d && Math.hypot(d.x - c.x, d.y - c.y) < 9 * u; if (!calm) c = d; } if (!a || !b || !c || !d) { say(false, `dragged ${name}: the hero was not found`); continue; }
      const mx = (b.x - a.x) / u, my = (b.y - a.y) / u, right = (dx ? Math.sign(mx) === Math.sign(dx) && Math.abs(mx) > 25 : Math.abs(mx) < 18) && (dy ? Math.sign(my) === Math.sign(dy) && Math.abs(my) > 25 : Math.abs(my) < 18); say(right, `dragged ${name}: he walks ${mx.toFixed(0)}, ${my.toFixed(0)}`); say(calm, `let go after ${name}: he stands still`);
    }
    for (const [dx, dy] of [[-70, -70], [60, -110]] as const) { await run(); await wait(1900); const a = await hero(); if (!a) { say(false, 'tap: the hero was not found'); continue; } const to = { x: a.x + dx * u, y: a.y + dy * u }; await tap(to); await wait(1300); const b = await hero(); say(!!b && Math.hypot(b.x - to.x, b.y - to.y) < 30 * u, `a tap ${dx}, ${dy} from him: he stands ${b ? Math.round(Math.hypot(b.x - to.x, b.y - to.y) / u) : '?'} px from it`); }
    { await run(); await wait(1900); const a = await hero(); await changeThumbs(at.y, -60 * u); await wait(350); const b = await hero(); await up(); say(!!a && !!b && b.x < a.x - 20 * u, `a change of thumbs, the second slides left: he walks ${a && b ? ((b.x - a.x) / u).toFixed(0) : '?'}`); }
    { await run(); await wait(1900); await send({ type: 'sap:pause' }); await wait(300); await send({ type: 'sap:resume' }); await wait(300); const a = await hero(); await down(at.x, at.y); await wait(60); await drag(at.x, at.y, -46 * u, 0); await wait(400); const b = await hero(); await up(); say(!!a && !!b && b.x < a.x - 20 * u, `paused before the first touch, then dragged left: he walks ${a && b ? ((b.x - a.x) / u).toFixed(0) : '?'}`); }
    { // the thumb is just pulling him along when the cards come: it is lifted, a card is taken, and then he must stand still. He shoots only while he stands, so stand and step take turns until the cards come in a step.
      let three: Spot[] = [], side = 1; for (let t = 0; t < 6 && three.length < 3; t++) {
        await run(); await wait(1900); for (const t0 = Date.now(); Date.now() - t0 < 20000 ; ) { await wait(500); if ((await cards()).length === 3) break; await down(at.x, at.y); side = -side; for (let i = 1; i <= 4; i++) { await move(at.x + side * 12 * i * u, at.y); await wait(16); } await wait(420); three = await cards(); if (three.length === 3) break; three = []; await up(); }
      }
      if (three.length !== 3) say(false, 'the cards never came while the thumb was pulling'); else {
        await wait(700); three = await cards('held'); await up(); await wait(200); await tap(three[1]!); await wait(700); const gone = (await cards()).length === 0, a = await hero(); await wait(900); const b = await hero('after'); say(gone && !!a && !!b && Math.hypot(a.x - b.x, a.y - b.y) < 9 * u, `thumb down when the cards came, then a card: taken ${gone}, afterwards he goes ${a && b ? Math.round(Math.hypot(a.x - b.x, a.y - b.y) / u) : '?'} px by himself`); }
    }
    for (let c = 0; c < 3; c++) {
      await run(); let three: Spot[] = []; for (const t0 = Date.now(); Date.now() - t0 < 15000 && three.length < 3; await wait(150)) three = await cards(); await wait(500); three = await cards(c ? undefined : 'cards'); if (three.length !== 3) { say(false, `the three cards were not found (${three.length})`); continue; }
      await wait(600); const still = (await cards()).length === 3; await tap(three[c]!); await wait(500); const gone = (await cards()).length === 0; await picture(`card${c + 1}`); say(still && gone, `card ${c + 1}: waits for the finger ${still}, taken by a tap ${gone}`);
    }
  },
  async swinghook() {
    // nothing happens before the first touch; a hold catches the first lantern at once, and letting go at the right moment carries the frog on: points come only with the way
    let from = await run(); say((await scoreAfter(from, 2600)) === 0, 'without a touch the frog waits'); await picture('start');
    const got: number[] = []; for (const y of [0.85, 0.5, 0.3]) { from = await run(); await wait(400); for (let i = 0; i < 4; i++) { await down(w * 0.5, h * y); await wait(720); if (!i) await picture('rope'); await up(); await wait(330); } got.push(Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0))); }
    say(Math.min(...got) > 12, `four holds of 0.7 s, the thumb low, in the middle and high: ${got.join(', ')} points`);
  },
  async paintgrab() {
    // the camera stays over the tin: one's own pink paint stays behind, on the side away from where the tin goes
    const pink: Colour = (r, g, b) => r > 190 && g < 175 && b < 190 && r > g * 1.45 && b > g * 0.95;
    const paint = async (name?: string) => { patches(await picture(name), pink, [1e9, 1e9], [1e9, 1e9]); let n = 0, x = 0, y = 0; for (let b = Math.round(h * 0.24); b < h; b++) for (let a = 0; a < w; a++) { const o = (b * w + a) * 3; if (pink(lastRaw[o]!, lastRaw[o + 1]!, lastRaw[o + 2]!)) { n++; x += a; y += b; } } return n > 900 ? { x: x / n / u, y: y / n / u, n } : undefined; };
    await run(); await wait(1200); const was = await paint('start'); if (!was) return say(false, 'the pink paint was not found');
    for (const [how, low] of [['a thumb touches', false], ['a thumb low on the glass slides', true]] as const) for (const [name, dx, dy] of [['right', 1, 0], ['down', 0, 1], ['left', -1, 0], ['up', 0, -1]] as const) { await run(); await wait(300); if (low) { await down(w * 0.55, h * 0.8); await wait(50); await drag(w * 0.55, h * 0.8, dx * 60 * u, dy * 60 * u); } else await down((was.x + dx * 120) * u, (was.y + dy * 100) * u); await wait(800); const t = await paint(low ? undefined : name); await up(); say(!t || (t.x - was.x) * dx + (t.y - was.y) * dy < -14, `${how} ${name}: the paint stays behind by ${t ? `${(t.x - was.x).toFixed(0)}, ${(t.y - was.y).toFixed(0)}` : 'more than the picture shows'} px`); }
    // a short tap low on the glass means its place; and a thumb that stays down through a lost brush steers on: up, round and over one's own line, then right
    { await run(); await wait(300); await tap({ x: was.x * u, y: h * 0.88 }); await wait(800); const t = await paint('lowtap'); say(!t || t.y - was.y < -14, `a tap low on the glass, straight below: the paint stays behind by ${t ? (t.y - was.y).toFixed(0) : 'more than the picture shows'} px`); }
    { await run(); await wait(300); const x = w * 0.5, y = h * 0.8; await down(x, y); await wait(50); for (const [dx, dy, ms] of [[0, -60, 1100], [60, 0, 500], [0, 60, 500], [-60, 0, 700]] as const) { await move(x + dx * u, y + dy * u); await wait(ms); } await picture('cut'); await wait(1300); const seen: string[] = []; let ok = true; for (const [name, dx, dy] of [['right', 1, 0], ['left', -1, 0]] as const) { await move(x + dx * 60 * u, y + dy * 60 * u); await wait(350); const a = await paint(`after-${name}`); await wait(350); const b = await paint(); if (a && b) { ok &&= (b.x - a.x) * dx < -3; seen.push(`${name} ${(b.x - a.x).toFixed(0)}`); } } await up(); say(ok && seen.length > 0, `the thumb stays down through a lost brush and steers on: the paint moves ${seen.join(', ')} px`); }
    const got: number[] = []; for (let i = 0; i < 4; i++) { const from = await run(); await wait(300); const x = w * 0.5, y = h * 0.8; await down(x, y); await wait(50); for (const [dx, dy, ms] of [[60, 0, 850], [0, 60, 600], [-60, 0, 750], [0, -60, 600]] as const) { await move(x + dx * u, y + dy * u); await wait(ms); } got.push(await scoreAfter(from, 700)); if (!i) await picture('loop'); await up(); } say(got.filter((q) => q > 0).length >= 2, `a loop drawn with one thumb, four times: ${got.join(', ')} points`);
  },
  async armymerge() {
    // one's own two recruits stand below the middle with white shields; two together are one with a red shield
    const white: Colour = (r, g, b) => r > 215 && g > 200 && b > 165, red: Colour = (r, g, b) => r > 150 && g < 80 && b < 70; const mine = (q: Spot) => q.y > h * 0.55 && q.y < h - 112 * u && Math.abs(q.w - q.h) < 7;
    const shields = async (is: Colour, name?: string) => patches(await picture(name), is, [20, 40], [20, 40]).filter(mine).filter((q, _, all) => is !== white || all.length < 2 || all.some((p) => p !== q && Math.abs(p.y - q.y) < 4 && Math.abs(p.w - q.w) < 3)).sort((a, b) => a.x - b.x); const slide = async (a: { x: number; y: number }, b: { x: number; y: number }) => { await down(a.x, a.y); await wait(40); await drag(a.x, a.y, b.x - a.x, b.y - a.y); await wait(40); await up(); await wait(500); };
    let from = await run(); await wait(700); let two = await shields(white, 'start'); if (two.length !== 2) return say(false, `the two white shields were not found (${two.length})`); const gap = (two[1]!.x - two[0]!.x) / 2, front = { x: two[0]!.x - gap, y: two[0]!.y - (h / u > 700 ? 68 : 38) * u };
    await slide(two[0]!, two[1]!); let one = await shields(red, 'merged'); say(one.length === 1 && (await shields(white)).length === 0, `one dragged onto its twin: ${one.length} red shield`); if (!one.length) return;
    await slide(one[0]!, front); one = await shields(red, 'front'); say(!!one[0] && Math.abs(one[0].x - front.x) < 16 * u && Math.abs(one[0].y - front.y) < 24 * u, 'dragged to the tile in the front corner, it stands there'); if (one[0]) { await slide(one[0], { x: front.x + gap * 2, y: front.y }); one = await shields(red); say(!!one[0] && Math.abs(one[0].x - front.x - gap * 2) < 16 * u, 'and from the front corner back to the middle'); }
    await tap({ x: 66 * u, y: h - 50 * u }); await wait(600); two = await shields(white, 'bought'); say(two.length === 1, 'the left button brings a soldier'); const none = await scoreAfter(from, 300); await tap({ x: 206 * u, y: h - 50 * u }); const got = await scoreAfter(from, 9000); await picture('fight'); say(none === 0 && got > 0, `the horn starts the battle: ${got} points for the first enemy`);
    from = await run(); await wait(700); two = await shields(white); if (two[1]) { const f = await down(two[0]!.x, two[0]!.y); void f; await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); await wait(400); say((await shields(white)).length === 2, 'a swipe the feed takes away moves nobody'); }
  },
  async foilfiesta() {
    // the kinds change from run to run; the white ring of the hint lies round the middle balloon of the first ribbon
    const white: Colour = (r, g, b) => r > 225 && g > 225 && b > 225; const ring = async (name?: string) => { for (let i = 0; i < 40; i++) { const s = patches(await picture(name), white, [66, 118], [66, 118]).find((q) => Math.abs(q.w - q.h) < 6 && q.y > h * 0.15); if (s) return s; await wait(40); } return undefined; };
    let from = await run(); const most = async () => Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0)), got: number[] = [];
    for (const [i, what] of ['middle', 'upper', 'beside'].entries()) { if (i) from = await run(); const s = await ring(what); if (!s) return say(false, `the ring of the hint was not found (${what})`); await tap({ x: what === 'beside' ? (s.x > w / 2 ? w * 0.06 : w * 0.94) : s.x, y: what === 'upper' ? s.y - 88 * u : s.y }); await wait(900); got.push(await most()); }
    say(got[0]! > 1 && got[1] === 1, `the balloon in the ring pulls the others together: ${got[0]} points; the one above it alone: ${got[1]}`); say(got[2] === 0, 'a touch in the empty sky pops nothing');
  },
  async snakearena() {
    // the camera stays over the head: the green body trails behind it, on the side away from where the snake goes
    const green: Colour = (r, g, b) => g > 90 && g > r * 1.7 && g > b * 1.35;
    const trail = async (name?: string) => { patches(await picture(name), green, [1e9, 1e9], [1e9, 1e9]); let n = 0, x = 0, y = 0; for (let b = Math.round(h / 2 - 150 * u); b < h / 2 + 150 * u; b++) for (let a = Math.round(w / 2 - 150 * u); a < w / 2 + 150 * u; a++) { const o = (b * w + a) * 3; if (green(lastRaw[o]!, lastRaw[o + 1]!, lastRaw[o + 2]!)) { n++; x += a; y += b; } } return n > 60 ? { x: (x / n - w / 2) / u, y: (y / n - h / 2) / u } : undefined; };
    for (const [name, dx, dy] of [['right', 1, 0], ['down', 0, 1], ['left', -1, 0], ['up', 0, -1]] as const) { await run(); await wait(300); await down(w / 2 + dx * 90 * u, h / 2 + dy * 90 * u); await wait(1000); const t = await trail(name); await up(); say(!!t && t.x * dx + t.y * dy < -6, `a thumb ${name} of the snake: its body trails ${t ? `${t.x.toFixed(0)}, ${t.y.toFixed(0)}` : '?'} px from the head`); }
    for (const [name, dx, dy] of [['right', 1, 0], ['left', -1, 0], ['up', 0, -1]] as const) { await run(); await wait(300); const a = { x: w * 0.55, y: h * 0.84 }; await down(a.x, a.y); await wait(60); await drag(a.x, a.y, dx * 100 * u, dy * 100 * u); await wait(1000); const t = await trail(); await up(); say(!!t && t.x * dx + t.y * dy < -6, `a thumb low on the glass slides ${name}: the body trails ${t ? `${t.x.toFixed(0)}, ${t.y.toFixed(0)}` : '?'} px`); }
  },
  async hoopflick() {
    // the touches go out without waiting for an answer: Edge gives it only after the next picture, and a flick would become a slow push that rests at its end
    const flick = async (dx: number, dy: number, ms: number, y = 0.86, end: 'touchEnd' | 'touchCancel' = 'touchEnd') => { const x = w / 2, a = y * h, t0 = Date.now(), sent: Promise<unknown>[] = [down(x, a)]; for (let t = 0; t < 1; ) { await wait(6); t = Math.min(1, (Date.now() - t0) / ms); sent.push(move(x + dx * h * t, a + dy * h * t)); } sent.push(cdp.send('Input.dispatchTouchEvent', { type: end, touchPoints: [] })); await Promise.all(sent); };
    const got: number[] = []; for (let i = 0; i < 6; i++) { const from = await run(); await wait(300); if (!i) await picture('start'); await flick(0, -0.22, 118); got.push(await scoreAfter(from, 2600)); if (!i) await picture('scored'); } say(got.filter((s) => s > 0).length >= 3, `six flicks straight up, 0.22 of the screen in 0.12 s: ${got.join(', ')} points`);
    let from = await run(); await wait(300); await flick(0.12, -0.16, 118); say((await scoreAfter(from, 2600)) === 0, 'a flick far to the right goes past the hoop'); from = await run(); await wait(300); await flick(0, -0.2, 118, 0.86, 'touchCancel'); say((await scoreAfter(from, 2600)) === 0, 'a swipe the feed takes away throws nothing'); from = await run(); await wait(300); await flick(0, -0.2, 118, 0.4); say((await scoreAfter(from, 2600)) === 0, 'a swipe that begins high throws nothing');
  },
  async hoproad() {
    // the orange chalk cat is the lowest orange patch (cars can be orange, but their roads lie above); a tap hops on, a swipe steps to its side, and nothing hurries whoever has not begun
    const orange: Colour = (r, g, b) => r > 200 && g > 90 && g < 190 && b < 110 && r > g * 1.25;
    const cat = async (name?: string) => { const all = patches(await picture(name), orange, [10, 70], [10, 80]).filter((s) => s.y > h * 0.35 && s.y < h * 0.8), low = Math.max(...all.map((s) => s.y)); return all.filter((s) => s.y > low - 45 * u).sort((a, b) => b.w * b.h - a.w * a.h)[0]; }; // its tail may be a patch of its own
    const best = async (from: number) => Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0));
    let from = await run(); say((await scoreAfter(from, 2600)) === 0 && !(await isOver(from)), 'without a touch the cat waits'); await picture('start');
    const got: number[] = []; for (const y of [0.86, 0.5, 0.25]) { from = await run(); await wait(300); await tap({ x: w * 0.5, y: h * y }); got.push(await scoreAfter(from, 900)); } say(Math.min(...got) > 0, `one tap low, in the middle and high: ${got.join(', ')} rows`);
    for (const [name, dir] of [['right', 1], ['left', -1]] as const) { await run(); await wait(400); const a = await cat(); await down(w * 0.5, h * 0.8); await drag(w * 0.5, h * 0.8, dir * 60 * u, 4 * u); await up(); await wait(450); const b = await cat(name); say(!!a && !!b && (b.x - a.x) * dir > 14 * u, `a swipe ${name}: the cat went ${a && b ? ((b.x - a.x) / u).toFixed(0) : '?'} px to the side`); }
    from = await run(); await wait(300); await down(w * 0.5, h * 0.8); await drag(w * 0.5, h * 0.8, 0, -60 * u); await up(); say((await scoreAfter(from, 900)) > 0, 'a swipe up hops on too');
    { from = await run(); await wait(300); const a = { x: w * 0.75, y: h * 0.8, id: 1 }, b = { x: w * 0.3, y: h * 0.82, id: 2 }; const at = (type: 'touchStart' | 'touchEnd', p: typeof a) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [p] }); await at('touchStart', a); await wait(60); await at('touchStart', b); await wait(60); await at('touchEnd', b); await wait(500); const one = await best(from); await at('touchEnd', a); await wait(500); const two = await best(from); say(one > 0 && two >= one, `the second thumb taps while the first lies still: ${one}, then the first lifts: ${two}`); }
    for (const [ms, dx] of [[70, 0], [70, -120], [400, 0]] as const) { from = await run(); await wait(300); await tap({ x: w * 0.6, y: h * 0.8 }); await wait(500); const one = await best(from), a = await cat(); await down(w * 0.6, h * 0.8); await wait(80); await send({ type: 'sap:pause' }); await wait(200); await up(); await send({ type: 'sap:resume' }); await wait(500); await down(w * 0.6 + dx * u, h * 0.8); await wait(ms); await up(); await wait(500); const b = await cat(), two = await best(from); say(one > 0 && two === one && !!a && !!b && Math.abs(b.x - a.x) < 12 * u, `a thumb on the glass at the pause, the touch that goes on (${ms} ms, ${dx} px beside it) is no hop: ${one} and ${two}`); }
  },
  async stacktower() {
    // the stone slides to and fro: some moment within one pass must lay it on the tower, wherever the thumb lands
    let from = await run(); say((await scoreAfter(from, 2600)) === 0 && !(await isOver(from)), 'without a touch the first stone slides on'); await picture('start');
    for (const y of [0.88, 0.5, 0.2]) { let at = 0, most = 0; for (let ms = 200; ms <= 2600 && !at; ms += 150) { from = await run(); await wait(ms); await tap({ x: w * 0.5, y: h * y }); const n = await scoreAfter(from, 500); if (n > 0) { at = ms; most = n; } } if (y > 0.8) await picture('laid'); say(at > 0, `a tap at ${Math.round(y * 100)} % of the height lays a stone: ${at ? `${most} points, ${at} ms into the run` : 'never'}`); }
    { let ok = 0; for (let i = 0; i < 12 && !ok; i++) { from = await run(); await wait(200 + i * 170); const a = { x: w * 0.75, y: h * 0.8, id: 1 }, b = { x: w * 0.3, y: h * 0.8, id: 2 }; const at = (type: 'touchStart', p: typeof a) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [p] }); await at('touchStart', a); const one = await scoreAfter(from, 450); await wait(300); await at('touchStart', b); await wait(500); await up(); const all = Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0)); if (one > 0 && all > one) ok = all; } say(ok > 0, `a thumb lays a stone, the other thumb the next: ${ok} points`); }
    { from = await run(); await wait(140); await tap({ x: w * 0.5, y: h * 0.8 }); await wait(250); let twice = 0, lost = 0; const start = await scoreAfter(from, 100); for (let i = 0; i < 14 && twice < 3; i++) { from = await run(); await wait(420 + (i % 7) * 130); await tap({ x: w * 0.5, y: h * 0.8 }); if (!(await scoreAfter(from, 300))) continue; const a = { x: w * 0.5, y: h * 0.8 }; from = await run(); await wait(420 + (i % 7) * 130); await tap(a); await wait(70); await tap(a); if (!(await scoreAfter(from, 300))) continue; twice++; const spare = patches(await picture('double'), (r, g, b) => r < 70 && g > 110 && g < 165 && b > 70 && b < 125, [38, 54], [10, 24]).filter((q) => q.y < 130 * u).length; if (!spare) lost++; } say(start === 0 && twice > 0 && lost === 0, `a double tap, ${twice} times: the spare was lost ${lost} times`); }
  },
  async helixfall() {
    // the front of the plant goes with the thumb: the same strip of leaves is found again further to the side of the drag
    const strip = async (name?: string) => { patches(await picture(name), () => false, [1e9, 1e9], [1e9, 1e9]); const y0 = Math.round(h * 0.7), y1 = Math.round(h * 0.93); return { y0, y1, raw: Buffer.from(lastRaw.subarray(y0 * w * 3, y1 * w * 3)) }; };
    const moved = (a: Buffer, b: Buffer, rows: number) => { let best = 1e18, at = 0; for (let d = -Math.round(70 * u); d <= 70 * u; d++) { let e = 0, n = 0; for (let y = 0; y < rows; y += 3) for (let x = Math.round(w * 0.3); x < w * 0.7; x += 2) { const p = (y * w + x) * 3, q = (y * w + x + d) * 3; if (Math.abs(a[p]! - b[p]!) + Math.abs(a[p + 1]! - b[p + 1]!) + Math.abs(a[p + 2]! - b[p + 2]!) < 45) continue; /* the stem and the garden stand still */ e += Math.abs(a[p]! - b[q]!) + Math.abs(a[p + 1]! - b[q + 1]!) + Math.abs(a[p + 2]! - b[q + 2]!); n++; } if (n && e / n < best) { best = e / n; at = d; } } return at / u; };
    let from = await run(); await wait(4000); say(!(await isOver(from)) && !(await messages()).slice(from).some((m) => m.type === 'sap:score' && (m.score ?? 0) > 0), 'without a touch the drop only bounces'); await picture('start');
    for (const dx of [16, -16]) { await run(); await wait(900); await down(w * 0.5, h * 0.8); await wait(120); const a = await strip(); await drag(w * 0.5, h * 0.8, dx * u, 0); await wait(120); const b = await strip(dx > 0 ? 'right' : 'left'); await up(); const m = moved(a.raw, b.raw, a.y1 - a.y0); say(m * Math.sign(dx) > 4, `a drag of ${dx} px turns the front leaves by ${m.toFixed(0)} px`); }
    const got: number[] = []; for (let i = 0; i < 4; i++) { from = await run(); await wait(300); await down(w * 0.92, h * 0.8); let x = w * 0.92; for (let k = 0; k < 60; k++) { x -= 5 * u; await move(x, h * 0.8); await wait(50); } await up(); got.push(Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0))); } await picture('fallen'); say(Math.min(...got) > 0, `the first gap lies to the right: a slow drag to the left, four runs: ${got.join(', ')} points`);
    { await run(); await wait(700); const y = h * 0.8, p = { x: w * 0.75, y, id: 1 }, q = { x: w * 0.4, y: y + 6, id: 2 }; const at = (type: 'touchStart' | 'touchMove' | 'touchEnd', t: typeof p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [t] }); await at('touchStart', p); await wait(80); await at('touchStart', q); await wait(80); await at('touchEnd', p); await wait(80); const a = await strip(); for (let i = 1; i <= 8; i++) { await at('touchMove', { ...q, x: q.x + 2 * i * u }); await wait(16); } await wait(120); const b = await strip('thumbs'); await up(); const m = moved(a.raw, b.raw, a.y1 - a.y0); say(m > 4, `a change of thumbs, the second slides 16 px: the front leaves went ${m.toFixed(0)} px`); }
  },
  async shelfsort() {
    // every bottle has a round paper label; the colour of the glass under the label tells its kind. The first wall: three kinds, two shelves of two bays. The showing hand may hide one, so several pictures are looked at until nine are seen.
    const paper: Colour = (r, g, b) => r > 205 && g > 190 && b > 150 && r - b < 90, points = async (from: number) => Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0));
    // the two shelves as the game lays them out (First, RH), in its own points: a label sits just above one; the O of the hint line below looks like one, too
    const H = h / u, RH = Math.min(150, (H - 154) / 2), first = Math.max(111 + RH, H - 43 - RH - 0.42 * Math.max(0, H - 154 - 2 * RH)), onShelf = (y: number) => [first, first + RH].some((f) => y > f - 60 && y < f - 6);
    type Bottle = Spot & { c: number[]; bay: number; slot: number }; const xs = [38.5, 95.5, 152.5, 218, 275, 332];
    const look = async (name?: string) => { for (let i = 0; i < 6; i++) { const png = await picture(i ? undefined : name); const all = patches(png, paper, [8 * u, 27 * u], [8 * u, 27 * u]).filter((q) => onShelf(q.y / u) && Math.abs(q.w - q.h) < 7 * u).map((q) => { const o = (Math.round(q.y + 17 * u) * w + Math.round(q.x)) * 3, slot = xs.reduce((a, x, k) => (Math.abs(x * u - q.x) < Math.abs(xs[a]! * u - q.x) ? k : a), 0); return { ...q, c: [lastRaw[o]!, lastRaw[o + 1]!, lastRaw[o + 2]!], bay: 0, slot }; }) as Bottle[]; const rows = [...all].sort((a, b) => a.y - b.y), cut = rows.length === 9 ? rows.reduce((best, q, k) => (k && q.y - rows[k - 1]!.y > best.d ? { d: q.y - rows[k - 1]!.y, k } : best), { d: 0, k: 0 }) : { d: 0, k: 0 }; if (cut.d > 40 * u) { rows.forEach((q, k) => (q.bay = (k >= cut.k ? 2 : 0) + (q.slot > 2 ? 1 : 0))); return rows; } await wait(170); } return null; };
    const same = (a: Bottle, b: Bottle) => Math.hypot(...a.c.map((x, i) => x - b.c[i]!)) < 60;
    /** A bay with two alike and a free place, and the third of them elsewhere. */
    const plan = (all: Bottle[]) => { for (let bay = 0; bay < 4; bay++) { const here = all.filter((q) => q.bay === bay); if (here.length !== 2 || !same(here[0]!, here[1]!)) continue; const third = all.find((q) => q.bay !== bay && same(q, here[0]!)); const free = [0, 1, 2].map((k) => k + (bay % 2) * 3).find((k) => !here.some((q) => q.slot === k)); if (third && free !== undefined) return { third, to: { x: xs[free]! * u, y: here[0]!.y } }; } return null; };
    // the showing hand carries a copy of the very bottle that is wanted, and may be taken for one of the nine: the third must stand still in two pictures, and no label may be seen on the free place
    const empty = (p: { x: number; y: number }) => { let n = 0; for (let y = Math.round(p.y - 14 * u); y < p.y + 14 * u; y++) for (let x = Math.round(p.x - 12 * u); x < p.x + 12 * u; x++) { const o = (y * w + x) * 3; if (paper(lastRaw[o]!, lastRaw[o + 1]!, lastRaw[o + 2]!)) n++; } return n < 30 * u * u; };
    const find = async (name?: string) => { for (let i = 0; i < 30; i++) { const from = await run(); await wait(1300); const all = await look(i ? undefined : name); await wait(430); const later = await look(), p = all && plan(all); if (p && later && later.some((o) => Math.hypot(o.x - p.third.x, o.y - p.third.y) < 3 * u && same(o, p.third)) && empty(p.to)) return { from, ...p }; } return null; };
    { const from = await run(); await wait(4000); say(!(await isOver(from)) && (await points(from)) === 0, 'without a touch nothing is lost'); }
    { const p = await find('start'); if (!p) return say(false, 'no first wall with two alike and a free place was read from the picture'); await down(p.third.x, p.third.y); await drag(p.third.x, p.third.y, p.to.x - p.third.x, p.to.y - p.third.y); await up(); await wait(900); const n = await points(p.from); await picture('packed'); say(n === 30, `the third bottle dragged beside its two: ${n} points`); }
    { const p = await find(); if (p) { await tap(p.third); await wait(250); await tap(p.to); await wait(900); const n = await points(p.from); say(n === 30, `a tap on the bottle, a tap on the free place: ${n} points`); } else say(false, 'no wall for the taps'); }
    { const p = await find(); if (p) { await down(p.third.x, p.third.y); await drag(p.third.x, p.third.y, 40 * u, -30 * u); await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); await wait(700); let back: Bottle | undefined; for (let i = 0; i < 8 && !back; i++) { back = (await look('cancelled'))?.find((q) => Math.hypot(q.x - p.third.x, q.y - p.third.y) < 6 * u && same(q, p.third)); await wait(230); } say(!!back, 'a swipe the feed takes away: the bottle is back in its place'); } else say(false, 'no wall for the taken swipe'); }
  },
  async runner() {
    // the acrobat's blue-green costume in the first, yellow-brown reel; wherever the thumb lands he jumps, and the other thumb jumps again in the air
    const teal: Colour = (r, g, b) => r < 130 && g > 150 && b > 140 && g - r > 60;
    const him = async (name?: string) => { const all = patches(await picture(name), teal, [3, 60], [3, 70]).filter((q) => q.x < 130 * u); const n = all.reduce((s, q) => s + q.w * q.h, 0); return n ? all.reduce((s, q) => s + q.y * q.w * q.h, 0) / n : 0; };
    const peak = async (ms: number, name?: string) => { let top = h; for (const t0 = Date.now(); Date.now() - t0 < ms; ) { const y = await him(top === h ? name : undefined); if (y) top = Math.min(top, y); } return top; };
    let from = await run(); say((await scoreAfter(from, 3200)) === 0 && !(await isOver(from)), 'without a touch he runs on the spot'); const ground = await him('start'); say(ground > 0, 'his costume is seen'); let one = h;
    for (const y of [0.86, 0.5, 0.25]) { let top = h; for (let i = 0; i < 4; i++) { await run(); await wait(500); await tap({ x: w * 0.5, y: h * y }); await wait(i * 40); top = Math.min(top, await peak(480, y > 0.8 && !i ? 'jump' : undefined)); } one = Math.min(one, top); // a picture takes a while, so one jump alone may be seen only on its way down
      say(ground - top > 22 * u, `a tap at ${Math.round(y * 100)} % of the height: he jumps ${((ground - top) / u).toFixed(0)} px`); }
    { await run(); await wait(500); const at = (type: 'touchStart' | 'touchEnd', p: { x: number; y: number; id: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [p] }); const a = { x: w * 0.75, y: h * 0.8, id: 1 }, b = { x: w * 0.3, y: h * 0.8, id: 2 }; await at('touchStart', a); await wait(300); await at('touchStart', b); const top = await peak(500, 'twice'); await up(); say(one - top > 12 * u, `the other thumb in the air: ${((one - top) / u).toFixed(0)} px higher`); }
    { let n = 0; for (let i = 0; i < 4 && !n; i++) { from = await run(); await wait(300); await tap({ x: w * 0.5, y: h * 0.8 }); n = await scoreAfter(from, 4000); } say(n > 0, `the first star: ${n} point`); }
  },
  async snowoutpost() {
    // whoever is sent must be seen, warm in the picture, at the place that was tapped: heads are pale yellow dots
    const head: Colour = (r, g, b) => r > 225 && g > 170 && b > 50 && b < 200 && r - b > 45; const sy = Math.max(38, Math.min(78, (h / u - 34 - 198) / 8.7)), place = (x: number, y: number) => ({ x: (200 + x * 50) * u, y: (198 + (4.2 - y) * sy) * u }); const places = { wood: place(-2.25, 3.05), coal: place(2.25, 3.05), ice: place(-2.25, -2.75) }, fire = place(0, 0.25);
    const near = async (p: { x: number; y: number }, name?: string) => patches(await picture(name), head, [2, 13], [2, 15]).filter((q) => Math.abs(q.x - p.x) < 56 * u && Math.abs(q.y - p.y) < 52 * u).length;
    let from = await run(); await wait(4000); say(!(await isOver(from)) && (await near(places.wood, 'start')) + (await near(places.coal)) + (await near(places.ice)) === 0, 'without a touch nobody goes and nothing is lost');
    for (const [name, p] of Object.entries(places)) { await run(); await wait(400); await tap(p); await wait(250); await tap(p); let n = 0; for (let i = 0; i < 12 && n < 1; i++) { await wait(350); n = await near(p, name); } const others = (await near(name === 'ice' ? places.wood : places.ice)); say(n > 0 && others === 0, `a tap on the ${name}: ${n} seen there, ${others} at the other end`); }
    { const glow = async (name?: string) => { patches(await picture(name), () => false, [1e9, 1e9], [1e9, 1e9]); let s = 0, n = 0; for (let y = Math.round(fire.y - 70 * u); y < fire.y + 70 * u; y += 2) for (let x = Math.round(fire.x - 90 * u); x < fire.x + 90 * u; x += 2) { const o = (y * w + x) * 3; s += lastRaw[o]! + lastRaw[o + 1]!; n++; } return s / n; }; await run(); await wait(400); await tap(places.wood); await wait(700); const a = await glow(); await tap({ x: fire.x, y: fire.y - 14 * u }); await wait(200); const b = await glow('fed'); say(b - a > 6, `a tap on the furnace: the picture round it glows from ${a.toFixed(0)} to ${b.toFixed(0)}`); }
    { await run(); await wait(400); const at = (type: 'touchStart' | 'touchEnd', p: { x: number; y: number; id: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [p] }); await at('touchStart', { ...places.wood, id: 1 }); await wait(120); await at('touchStart', { ...places.coal, id: 2 }); await wait(80); await up(); let a = 0, b = 0; for (let i = 0; i < 12 && !(a && b); i++) { await wait(350); a ||= await near(places.wood); b ||= await near(places.coal, 'thumbs'); } say(a > 0 && b > 0, `two thumbs at once: ${a} at the wood, ${b} at the coal`); }
  },
  async sunnyfarm() {
    // the ripe wheat of the front row is the only gold low in the picture (the seed bag at the bottom is left out); an order is a card of pale paper
    const gold: Colour = (r, g, b) => r > 165 && g > 105 && g < 0.86 * r && b < 0.55 * r, paper: Colour = (r, g, b) => r > 225 && g > 212 && b > 178 && r - b > 14 && r - b < 70; const points = async (from: number) => Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0));
    const wheat = async (name?: string) => { patches(await picture(name), gold, [1e9, 1e9], [1e9, 1e9]); const xs: number[] = [], ys: number[] = []; for (let y = Math.round(h * 0.45); y < h - 88 * u; y += 2) for (let x = 0; x < 350 * u; x += 2) { const o = (y * w + x) * 3; if (gold(lastRaw[o]!, lastRaw[o + 1]!, lastRaw[o + 2]!)) { xs.push(x); ys.push(y); } } xs.sort((a, b) => a - b); ys.sort((a, b) => a - b); const q = (v: number[], k: number) => v[Math.floor((v.length - 1) * k)] ?? 0; return { n: xs.length, x0: q(xs, 0.03), x1: q(xs, 0.97), y: q(ys, 0.72) }; };
    const card = async (name?: string) => patches(await picture(name), paper, [90, 140], [40, 110]).filter((q) => q.y < h * 0.45).sort((a, b) => a.x - b.x)[0]; const sweep = async (f: { x0: number; x1: number; y: number }) => { const a = f.x0 + 18 * u, b = f.x1 - 18 * u; await down(a, f.y); await drag(a, f.y, b - a, 0); await up(); };
    let from = await run(); await wait(4000); say(!(await isOver(from)) && (await points(from)) === 0, 'without a touch the day does not begin'); from = await run(); await wait(700); const f = await wheat('start'); say(f.n > 200, `the ripe wheat is seen from ${(f.x0 / u).toFixed(0)} to ${(f.x1 / u).toFixed(0)}, at ${(f.y / u).toFixed(0)}`); await sweep(f); await wait(400); const four = await points(from); say(four === 20, `one sweep over it: ${four} points of 20`);
    { const c = await card('swept'); if (!c) say(false, 'no order card was found'); else { await tap(c); await wait(500); const n = await points(from); await picture('paid'); say(n > four + 15, `a tap on the order at ${Math.round(c.x)},${Math.round(c.y)}: ${n - four} points`); } await sweep(f); await wait(500); await picture('sown'); await wait(5600); const before = await points(from); await sweep(f); await wait(400); say((await points(from)) - before >= 20, `the next sweep sows, and what has grown is brought in: ${(await points(from)) - before} points`); }
    { from = await run(); await wait(600); await tap({ x: f.x0 + 25 * u, y: f.y }); await wait(300); say((await points(from)) === 2, `a tap on one plot: ${await points(from)} points of 2`); }
    { from = await run(); await wait(600); const at = (type: 'touchStart' | 'touchMove' | 'touchEnd', p: { x: number; y: number; id: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [p] }), a = f.x0 + 18 * u, b = f.x1 - 18 * u; await at('touchStart', { x: 50 * u, y: h - 41 * u, id: 1 }); await wait(80); await at('touchStart', { x: a, y: f.y, id: 2 }); for (let i = 1; i <= 8; i++) { await at('touchMove', { x: a + ((b - a) * i) / 8, y: f.y, id: 2 }); await wait(16); } await wait(300); const n = await points(from); await up(); say(n === 20, `one thumb lies on the seeds, the other sweeps: ${n} points of 20`); }
    { // one thumb rests on the meadow, the other taps four plots one by one: each pays singly. Each tap ends with the other thumb still down, so only the lifted one is named
      from = await run(); await wait(600); const at = (type: 'touchStart' | 'touchEnd', p: { x: number; y: number; id: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [p] }), step = (f.x1 - f.x0) / 4; await at('touchStart', { x: 206 * u, y: h * 0.335, id: 1 }); await wait(80); for (let i = 0; i < 4; i++) { const p = { x: f.x0 + step * (i + 0.5), y: f.y, id: 2 }; await at('touchStart', p); await wait(60); await at('touchEnd', p); await wait(120); } await wait(300); const n = await points(from); await up(); say(n === 8, `one thumb rests, the other taps four plots: ${n} points of 8`); }
    { from = await run(); await wait(600); await down(f.x0 + 18 * u, f.y); await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); await wait(200); const n = await points(from); await sweep(f); await wait(400); say(n === 2 && (await points(from)) > n, `a swipe the feed takes away harms nothing, the next goes on: ${await points(from)} points`); }
  },
  async fruitdrop() {
    // where something new lies on the floor of the jar, from two pictures (only the lowest strip, and more than the dots of the aiming line); every fruit falls where the thumb lets go
    const low = async (name?: string) => { const png = await picture(name); patches(png, () => false, [1e9, 1e9], [1e9, 1e9]); return Buffer.from(lastRaw); }; const news = (a: Buffer, b: Buffer) => { let n = 0, s = 0; const floor = h - Math.max(66 * u, 0.2 * h); for (let y = Math.round(floor - 46 * u); y < floor - 4 * u; y++) for (let x = Math.round(40 * u); x < 372 * u; x++) { const o = (y * w + x) * 3; if (Math.abs(a[o]! - b[o]!) + Math.abs(a[o + 1]! - b[o + 1]!) + Math.abs(a[o + 2]! - b[o + 2]!) > 110) { n++; s += x; } } return n > 230 * u * u ? s / n : -1; };
    const points = async (from: number) => Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0)); let from = await run(); await wait(6500); say(!(await isOver(from)) && (await points(from)) === 0, 'without a touch nothing falls and nothing is lost');
    for (const [a, b] of [[0.5, 0.28], [0.3, 0.7]] as const) { await run(); await wait(500); await tap({ x: w * 0.5, y: h * 0.7 }); await wait(1500); const was = await low(); await down(w * a, h * 0.7); await drag(w * a, h * 0.7, w * (b - a), 0); await up(); await wait(1300); const x = news(was, await low('dropped')); say(Math.abs(x - w * b) < 34 * u, `let go at ${Math.round(w * b)}: the fruit lies at ${Math.round(x)}`); }
    { await run(); await wait(500); await tap({ x: w * 0.3, y: h * 0.7 }); await wait(1500); const was = await low(); await down(w * 0.7, h * 0.7); await wait(60); await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); await wait(1000); const x = news(was, await low()); say(x < 0, 'a swipe the feed takes away drops nothing'); }
    { await run(); await wait(500); await tap({ x: w * 0.25, y: h * 0.7 }); await wait(1500); const was = await low(); await changeThumbs(h * 0.7, -30 * u); await up(); await wait(1300); const x = news(was, await low('thumbs')), want = w * 0.75 - 30 * u; say(Math.abs(x - want) < 36 * u, `a change of thumbs, the second one slides on and lets go: ${Math.round(x)}, wanted ${Math.round(want)}`); }
    { from = await run(); await wait(500); for (let i = 0; i < 12; i++) { await tap({ x: w * (i % 2 ? 0.45 : 0.55), y: h * 0.7 }); await wait(750); } const n = await points(from); await picture('pile'); say(n > 0, `twelve fruits in the middle: ${n} points`); }
  },
  async trafficrush() {
    // the player's red car low in the picture; it drives by itself, a slide steers it
    const red: Colour = (r, g, b) => r > 175 && g < 80 && b < 75; const car = async (name?: string) => { const all = patches(await picture(name), red, [3, 90], [3, 120]).filter((q) => q.y > h * 0.56 && q.y < h * 0.86), n = all.reduce((s, q) => s + q.w * q.h, 0); return n ? all.reduce((s, q) => s + q.x * q.w * q.h, 0) / n : -1; };
    let from = await run(); say((await scoreAfter(from, 2500)) > 0, 'it drives and counts without a touch'); for (const dx of [-110, 60]) { await run(); await wait(400); await down(w * 0.5, h * 0.8); await wait(500); const a = await car('start'); await drag(w * 0.5, h * 0.8, dx * u, 0); await wait(450); const b = await car(dx < 0 ? 'left' : 'right'); await up(); say(a > 0 && (b - a) * Math.sign(dx) > Math.abs(dx) * 0.55 * u, `a slide of ${dx} px: the car goes ${((b - a) / u).toFixed(0)} px`); }
    { await run(); await wait(400); await down(w * 0.2, h * 0.8); await wait(500); const a = await car(); await up(); await wait(80); await down(w * 0.9, h * 0.8); await wait(400); const b = await car(); await up(); say(a > 0 && Math.abs(b - a) < 14 * u, `a touch somewhere else does not pull the car there: ${((b - a) / u).toFixed(0)} px`); }
    { await run(); await wait(400); await down(w * 0.5, h * 0.8); await wait(300); await up(); const a = await car(); await changeThumbs(h * 0.8, -90 * u); await wait(400); const b = await car('thumbs'); await up(); say(a > 0 && a - b > 45 * u, `a change of thumbs, the second slides -90 px: the car goes ${((b - a) / u).toFixed(0)} px`); }
  },
  async spicespill() {
    // Tray 1: twelve peppercorns lie free on the side of their picture, a little below the middle; saffron's picture (deep red) is on the other side. Which is which changes from run to run. Touch within 2 s: after that a pale brush shows the strokes.
    const red: Colour = (r, g, b) => r > 95 && g < 60 && b < 60 && r > 2.2 * g;
    const k0 = Math.min(43.55, (h / u - 64 - 44 - 36) / 12.2), spare = h / u - 64 - 44 - 36 - 12.2 * k0, k = k0 * u, mid = h - (36 + spare * 0.22 + 6.1 * k0) * u;
    const X = (x: number) => w / 2 + x * k, Y = (y: number) => mid - y * k, finger = 60 * u, mouse = 0.8 * k;
    /** A new run; 1 if pepper belongs to the right, -1 to the left. */
    const begin = async (name?: string) => {
      const from = await run(); await wait(900); patches(await picture(name), red, [1e9, 1e9], [1e9, 1e9]); const count = (side: number) => { let n = 0; for (let b = Math.round(Y(1.8)); b < Y(-1.8); b += 2) for (let a = Math.round(X(side * 4.17) - 0.35 * k); a < X(side * 4.17) + 0.35 * k; a += 2) { const o = (b * w + a) * 3; if (red(lastRaw[o]!, lastRaw[o + 1]!, lastRaw[o + 2]!)) n++; } return n; };
      const l = count(-1), r = count(1); return { from, side: l > r ? 1 : -1, sure: Math.max(l, r) > 4 * Math.min(l, r) + 20 };
    };
    const points = async (from: number) => Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0));
    const path = async (to: (t: number) => { x: number; y: number }, ms: number, go: (p: { x: number; y: number }) => Promise<unknown>) => { const t0 = Date.now(); for (let t = 0; t < 1; ) { t = Math.min(1, (Date.now() - t0) / ms); await go(to(t)); await wait(8); } }; // by the clock: a stroke's speed matters here
    const stroke = async (x0: number, y0: number, x1: number, y1: number, ahead = finger) => { await down(X(x0), Y(y0) + ahead); await path((t) => ({ x: X(x0 + (x1 - x0) * t), y: Y(y0 + (y1 - y0) * t) + ahead }), (Math.hypot(x1 - x0, y1 - y0) / 8) * 1000, (p) => move(p.x, p.y)); await up(); };
    { const got: number[] = [], sides = new Set<number>(); let sure = true; for (let i = 0; i < 6; i++) { const { from, side, sure: s } = await begin(i ? undefined : 'start'); sure &&= s; sides.add(side); await stroke(-side * 1.4, -1.3, side * 4.2, -1.3); await wait(700); got.push(await points(from)); if (!i) await picture('swept'); }
      say(sure, `the red picture of saffron is seen on one side; pepper was ${[...sides].map((q) => (q > 0 ? 'right' : 'left')).join(' and ')}`); say(Math.min(...got) >= 12, `one plain stroke sideways brings the first pepper home, six runs: ${got.join(', ')} of 24 points`); }
    { const { from, side } = await begin(); await stroke(side * 0.5, 0.1, side * 0.5, -4.9); await wait(300); await picture('low'); const before = await points(from), thumb = h - (Y(-4.75) + finger); await stroke(-side * 1.6, -4.75, side * 4.2, -4.75); await wait(700); const after = await points(from); await picture('lowest'); say(before === 0 && after >= 8, `pepper pushed to the lowest edge is swept home from there: ${after} points, the thumb ${(thumb / u).toFixed(0)} px above the end of the glass`); }
    { const got = { mouse: 0, finger: 0 }; for (const by of ['mouse', 'finger', 'mouse', 'finger', 'mouse', 'finger'] as const) { const { from, side } = await begin(), at = { x: X(-side * 1.4), y: Y(-3.45) }, end = X(side * 4.2); if (by === 'finger') { await down(at.x, at.y); await path((t) => ({ x: at.x + (end - at.x) * t, y: at.y }), 700, (p) => move(p.x, p.y)); await up(); } else { const send = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', p: { x: number; y: number }) => cdp.send('Input.dispatchMouseEvent', { type, ...p, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }); await send('mousePressed', at); await path((t) => ({ x: at.x + (end - at.x) * t, y: at.y }), 700, (p) => send('mouseMoved', p)); await send('mouseReleased', { x: end, y: at.y }); } await wait(700); got[by] += await points(from); }
      say(got.finger > got.mouse + 6, `the brush is ${(mouse / u).toFixed(0)} px above a mouse and 60 px above a finger: the same way below the pepper, three times each, gives ${got.mouse} points with the mouse, ${got.finger} with the finger`); }
    { const { from, side } = await begin(), one = { x: X(-side * 1.4), y: Y(-1.3) + finger, id: 1 }, two = { x: w * (side > 0 ? 0.1 : 0.9), y: h * 0.93, id: 2 }; const at = (type: 'touchStart' | 'touchMove' | 'touchEnd', p: { x: number; y: number; id: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [p] });
      await at('touchStart', one); await wait(60); await at('touchStart', two); await wait(60); await at('touchEnd', one); await wait(60); await path((t) => ({ x: two.x + side * 0.78 * w * t, y: two.y }), 900, (p) => at('touchMove', { ...p, id: 2 })); await up(); /* the brush stays where it is and goes on with the second thumb */ await wait(700); const got = await points(from); say(got >= 8, `a change of thumbs, the second one sweeps on: ${got} points`); }
  },
  async ticktrot() {
    // the two pink ears of the mouse, level and of one size; the picture follows the mouse, so it goes only part of the way
    const pink: Colour = (r, g, b) => r > 205 && g > 85 && g < 165 && b > 80 && b < 150 && r > g * 1.55;
    /** Between the ears is the grey head, no pink tile of the floor. */
    const dull = (i: number) => lastRaw[i * 3]! < 215 && lastRaw[i * 3]! < lastRaw[i * 3 + 1]! * 1.4;
    const look = async (name?: string) => { const e = patches(await picture(name), pink, [11, 34], [11, 34]).filter((s) => s.y > h * 0.36 && s.y < h * 0.56); for (const a of e) for (const b of e) { const d = (b.x - a.x) / u; if (d > 34 && d < 62 && Math.abs(a.y - b.y) < 7 * u && Math.abs(a.w - b.w) < 6 && Math.abs(a.h - b.h) < 6 && Math.max(a.w / a.h, a.h / a.w, b.w / b.h, b.h / b.w) < 1.45 && dull((a.y | 0) * w + (((a.x + b.x) / 2) | 0))) return { x: (a.x + b.x) / 2 }; } return undefined; };
    const head = async (name?: string) => { let s = await look(name); for (let i = 0; i < 6 && !s; i++) { await wait(60); s = await look(name); } return s; }; // a key or a tail may stand before an ear
    for (const dx of [70, -70]) { await run(); await wait(300); const a = await head('ride'); await changeThumbs(h * 0.8, dx * u); await wait(120); const b = await head('thumbs'); await up(); say(!!a && !!b && (b.x - a.x) * Math.sign(dx) > 9 * u, `a change of thumbs, the second slides ${dx} px: the mouse went ${a && b ? ((b.x - a.x) / u).toFixed(0) : '?'} px in the picture`); }
  },
  async sneakylevel() {
    const white: Colour = (r, g, b) => r > 236 && g > 236 && b > 236; let circle: Spot | undefined;
    await run(); await wait(900); for (let i = 0; i < 5 && !circle; i++) circle = patches(await picture('circle'), white, [22, 46], [22, 46]).find((q) => Math.abs(q.w - q.h) < 5 && q.y > h * 0.7);
    if (!circle) return say(false, 'the white circle of the hint was not found');
    let from = await run(); say((await scoreAfter(from, 2600)) === 0, 'without a touch the puppet walks under the ticket');
    let at = 0; for (let ms = 700; ms <= 1700 && !at; ms += 100) { from = await run(); await wait(ms); await tap(circle); if ((await scoreAfter(from, 900)) === 50) at = ms; } await picture('jump');
    say(at > 0, `the circle touched at ${Math.round(circle.x)},${Math.round(circle.y)}: ${at ? `the puppet jumps and gets the ticket (${at} ms into the run)` : 'no jump reached the ticket'}`);
  },
  async doubleup() {
    // the lit tiles 2 are the only big cream squares on the tray; the undo key is a cream plate below it
    const cream: Colour = (r, g, b) => r > 236 && g > 222 && b > 190 && r - b > 8 && r - b < 60; const points = async (from: number) => Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0)); const swipe = async (dx: number, dy: number) => { await down(w * 0.45, h * 0.62); await drag(w * 0.45, h * 0.62, dx, dy); await up(); await wait(420); };
    let from = await run(); await wait(2500); say(!(await isOver(from)) && (await points(from)) === 0, 'without a touch nothing moves');
    for (const dx of [70, -70]) { from = await run(); await wait(700); await swipe(dx * u, 0); say((await points(from)) === 4, `the first swipe to the ${dx > 0 ? 'right' : 'left'} joins the two tiles: ${await points(from)} points of 4`); }
    { from = await run(); await wait(700); const tiles = async (name?: string) => patches(await picture(name), cream, [30, 90], [44, 100]).filter((q) => q.y < h * 0.76 && q.w / q.h < 1.5); await swipe(0, 90 * u); const low = await tiles('down'); await swipe(0, -90 * u); const high = await tiles('up'); const mean = (s: Spot[]) => s.reduce((n, q) => n + q.y, 0) / Math.max(1, s.length); say(low.length > 0 && high.length > 0 && mean(low) > mean(high) + 60 * u, `down is down: tiles at ${Math.round(mean(low))}, after a swipe up at ${Math.round(mean(high))}`); }
    { from = await run(); await wait(700); await tap({ x: w * 0.45, y: h * 0.6 }); await wait(300); say((await points(from)) === 0, 'a tap moves nothing'); await down(w * 0.45, h * 0.6); await drag(w * 0.45, h * 0.6, 12 * u, 0); await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); await wait(300); say((await points(from)) === 0, 'a swipe the feed takes away at once moves nothing'); }
    { from = await run(); await wait(700); const at = (type: 'touchStart' | 'touchMove' | 'touchEnd', p: { x: number; y: number; id: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [p] }); await at('touchStart', { x: 40 * u, y: h - 30 * u, id: 1 }); await wait(80); await at('touchStart', { x: w * 0.4, y: h * 0.6, id: 2 }); for (let i = 1; i <= 8; i++) { await at('touchMove', { x: w * 0.4 + 9 * i * u, y: h * 0.6, id: 2 }); await wait(16); } await wait(400); say((await points(from)) === 4, `one thumb rests, the other swipes: ${await points(from)} points of 4`); await up(); }
    { from = await run(); await wait(700); await swipe(70 * u, 0); await wait(400); const key = patches(await picture('key'), cream, [90, 200], [36, 76]).sort((a, b) => b.y - a.y)[0]; if (!key) say(false, 'the undo key was not found'); else { const before = patches(await picture(), cream, [30, 90], [44, 100]).filter((q) => q.y < h * 0.62).length; await tap(key); await wait(600); const png = await picture('undone'), after = patches(png, cream, [30, 90], [44, 100]).filter((q) => q.y < h * 0.62).length, lit = patches(png, cream, [90, 200], [36, 76]).length; say(lit === 0 && after >= before, `the undo key touched at ${Math.round(key.x)},${Math.round(key.y)}: the move is taken back, the key goes dark`); } }
  },
  async brainbits() {
    // keys are cream plates; a wrong key turns red; the lit tiles of the memory test are gold
    const cream: Colour = (r, g, b) => r > 244 && g > 236 && b > 210, red: Colour = (r, g, b) => Math.abs(r - 224) < 22 && Math.abs(g - 48) < 26 && Math.abs(b - 60) < 26, gold: Colour = (r, g, b) => r > 240 && Math.abs(g - 200) < 20 && b < 60; const points = async (from: number) => Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0));
    const keys = async (wide: [number, number], high: [number, number], name?: string) => patches(await picture(name), cream, wide, high).filter((q) => q.y > h * 0.6).sort((a, b) => a.y - b.y || a.x - b.x); /** Touches a key: it must have been right (points) or be red itself. */ const lands = async (from: number, k: Spot, name: string) => { const was = await points(from); await tap(k); await wait(170); const hit = patches(await picture(), red, [100, 190], [40, 150]).find((q) => Math.abs(q.x - k.x) < 14 * u && Math.abs(q.y - k.y) < 24 * u); await wait(1450); const now = await points(from); say(now > was || !!hit, `${name} touched at ${Math.round(k.x)},${Math.round(k.y)}: ${now > was ? 'right' : hit ? 'wrong, and red itself' : 'nothing'}`); return now > was; };
    const from = await run(); await wait(2300); { const two = await keys([140, 190], [70, 150], 'colours'); if (two.length < 2) say(false, `${two.length} keys found in the first test`); else { const [no, yes] = two.sort((a, b) => a.x - b.x) as [Spot, Spot]; let n = 0; for (let i = 0; i < 6; i++) if (await lands(from, i % 2 ? no : yes, i % 2 ? 'NO' : 'YES')) n++; say(n > 0, `${n} of 6 were right`); } }
    const until = async (is: () => Promise<boolean>, ms: number) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(120)) if (await is()) return true; return false; };
    let four: Spot[] = []; say(await until(async () => { four = await keys([140, 190], [40, 110]); return four.length === 4; }, 70000), 'the sums come with four answers'); if (four.length === 4) { await picture('sums'); await wait(300); for (const [i, k] of four.entries()) await lands(from, k, `answer ${i + 1}`); }
    let lit: Spot[] = []; const tiles = async () => patches(await picture(), gold, [40, 100], [40, 100]).filter((q) => q.y > h * 0.25); say(await until(async () => { const a = await tiles(); if (a.length < 2) return false; await wait(200); lit = await tiles(); return lit.length >= a.length && lit.length >= 3; }, 60000), `the memory test shows ${lit.length} tiles`);
    if (lit.length) { await picture('shown'); await until(async () => (await tiles()).length === 0, 4000); await wait(400); const was = await points(from); for (const t of lit) { await tap(t); await wait(260); } await wait(200); await picture('found'); say((await points(from)) >= was + 2 * lit.length, `the same ${lit.length} places touched from memory: ${(await points(from)) - was} points`); }
  },
  async quizduel() {
    const white: Colour = (r, g, b) => r > 250 && g > 250 && b > 250, green: Colour = (r, g, b) => Math.abs(r - 30) < 14 && Math.abs(g - 127) < 14 && Math.abs(b - 60) < 14, red: Colour = (r, g, b) => Math.abs(r - 198) < 14 && Math.abs(g - 43) < 14 && Math.abs(b - 58) < 14; const points = async (from: number) => Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0));
    const until = async (is: () => Promise<boolean>, ms: number) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(60)) if (await is()) return true; return false; }; let cards: Spot[] = [], four: Spot[] = []; const low = async (wide: [number, number], high: [number, number]) => patches(await picture(), white, wide, high).filter((q) => q.y > h * 0.62).sort((a, b) => Math.round((a.y - b.y) / 20) || a.x - b.x);
    const pick = async (i: number) => { say(await until(async () => { cards = await low([90, 125], [24, 90]); return cards.length === 3; }, 9000), 'three categories'); await wait(200); await picture('categories'); if (cards.length === 3) await tap({ x: cards[i]!.x, y: cards[i]!.y - 60 * u }); }, answers = async () => until(async () => { four = await low([150, 190], [40, 125]); return four.length === 4; }, 9000);
    let from = await run(); await pick(1); say(await answers(), 'a touched category brings a question and four answers');
    for (let i = 0; i < 4; i++) { if (i && !(await answers())) { say(false, 'no four answers'); break; } await wait(320); const k = four[i]!, was = await points(from); await tap(k); await wait(330); const png = await picture(`answer-${i + 1}`), near = (s: Spot[]) => s.some((q) => Math.abs(q.x - k.x) < 14 * u && Math.abs(q.y - k.y) < 16 * u), good = near(patches(png, green, [150, 195], [40, 130])), bad_ = near(patches(png, red, [150, 195], [40, 130])), now = await points(from); say(good ? now > was : bad_ && now === was, `answer ${i + 1} touched at ${Math.round(k.x)},${Math.round(k.y)}: ${good ? `green, ${now - was} points` : bad_ ? 'red, no points' : 'nothing'}`); await wait(1500); }
    { from = await run(); await pick(0); await wait(900); const t0 = Date.now(); await until(async () => (await low([150, 190], [40, 125])).length === 0, 500); await tap({ x: w * 0.5, y: h * 0.47 }); const ok = await answers(); say(ok && Date.now() - t0 < 1500, `a touch on the question brings the answers after ${Date.now() - t0} ms`); await wait(300); const at = (type: 'touchStart' | 'touchEnd', p: { x: number; y: number; id: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [p] }); await at('touchStart', { x: w * 0.5, y: h - 4, id: 1 }); await wait(100); if (four[3]) { await at('touchStart', { x: four[3].x, y: four[3].y, id: 2 }); await wait(330); const png = await picture('rest'); say(patches(png, green, [150, 195], [40, 130]).length > 0, 'one thumb rests, the other answers'); } await up(); }
  },
  async poursort() {
    // a jar's drinks are one tall coloured patch; the lifted jar has a golden rim; the two keys are white plates at the foot
    const drink: Colour = (r, g, b) => { const a = Math.max(r, g, b), i = Math.min(r, g, b); return a > 60 && (a - i) / a > 0.3; }, gold: Colour = (r, g, b) => r > 235 && Math.abs(g - 190) < 26 && b < 110, plate: Colour = (r, g, b) => r > 250 && g > 250 && b > 250;
    const jars = async (name?: string) => patches(await picture(name), drink, [44, 66], [24, 190]).filter((q) => q.y > h * 0.14 && q.y < h * 0.88).sort((a, b) => a.y - b.y); const lifted = async () => patches(await picture(), gold, [60, 90], [90, 230]), keys = async () => patches(await picture(), plate, [90, 125], [44, 70]).filter((q) => q.y > h * 0.8).sort((a, b) => a.x - b.x); const near = (a: Spot, x: number) => Math.abs(a.x - x) < 14 * u;
    await run(); await wait(1500); const all = await jars('start'); say(all.length === 3, `${all.length} filled jars found`); if (all.length !== 3) return;
    for (const [i, j] of all.entries()) { await tap(j); await wait(260); const g = await lifted(); say(g.length === 1 && near(g[0]!, j.x), `jar ${i + 1} touched at ${Math.round(j.x)},${Math.round(j.y)} is the one that is lifted`); await tap(j); await wait(300); say((await lifted()).length === 0, 'the same again puts it down'); }
    const back = all.slice(0, 2).sort((a, b) => a.x - b.x) as [Spot, Spot], one = all[2]!, step = back[1].x - back[0].x, place = { x: one.x + step, y: one.y }; const pour = async (second: boolean) => { if (!second) { await tap(one); await wait(60); await tap(place); } else { const at = (type: 'touchStart' | 'touchEnd', p: { x: number; y: number; id: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [p] }); await at('touchStart', { x: w * 0.5, y: h - 4, id: 1 }); for (const p of [one, place]) { await wait(80); await at('touchStart', { x: p.x, y: p.y, id: 2 }); await wait(60); await at('touchEnd', { x: p.x, y: p.y, id: 2 }); } await up(); } await wait(1700); };
    const full = async () => { const q = await jars(); return { from: q.find((s) => near(s, one.x) && Math.abs(s.y - one.y) < 100 * u)?.h ?? 0, to: q.find((s) => near(s, place.x) && s.y > one.y - 20 * u)?.h ?? 0 }; }; const was = await full(); await pour(false); await picture('poured'); const now = await full(); say(now.from < was.from - 15 && now.to > 20, `poured into the empty jar beside it: ${was.from.toFixed(0)} px high, now ${now.from.toFixed(0)} and ${now.to.toFixed(0)}`);
    { const k = await keys(); say(k.length === 2, `${k.length} white keys`); if (k.length === 2) { await tap(k[0]!); await wait(500); const q = await full(); say(Math.abs(q.from - was.from) < 4 && q.to === 0, 'the left key takes the pour back'); await tap(k[1]!); await wait(700); await picture('spare'); say((await keys()).length === 0, 'the right key brings the spare jar, once'); } }
    await run(); await wait(1500); { const q = (await jars())[2]; if (q) { one.x = q.x; one.y = q.y; place.x = q.x + step; place.y = q.y; } const a = await full(); await pour(true); const b = await full(); say(b.from < a.from - 15 && b.to > 20, 'one thumb rests, the other pours'); }
  },
  async mahjongmatch() {
    // a free tile's face is bright ivory, a blocked one's grey-brown; the chosen one has an orange-gold rim
    const free: Colour = (r, g, b) => r > 246 && g > 236 && b > 208, gold: Colour = (r, g, b) => r > 235 && Math.abs(g - 176) < 26 && b < 90; const points = async (from: number) => Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0)); const k = Math.min(1, ((h / u - 22 - 138) / 16) / 35), W: [number, number] = [38 * k, 52 * k], H: [number, number] = [54 * k, 68 * k];
    const tiles = async (name?: string) => patches(await picture(name), free, W, H).filter((q) => q.y > h * 0.16); const rim = async () => patches(await picture(), gold, [40 * k, 62 * k], [42 * k, 80 * k]).filter((q) => q.y > h * 0.16);
    /** How different two tiles look, 0 to 1. */ const apart = (a: Spot, b: Spot) => { let d = 0, n = 0; for (let y = -20 * k * u; y <= 20 * k * u; y += 1.5) for (let x = -15 * k * u; x <= 15 * k * u; x += 1.5) { const i = (Math.round(a.y + y) * w + Math.round(a.x + x)) * 3, j = (Math.round(b.y + y) * w + Math.round(b.x + x)) * 3; for (let c = 0; c < 3; c++) d += Math.abs(lastRaw[i + c]! - lastRaw[j + c]!); n += 765; } return d / n; };
    const twins = async (name?: string) => { const t = await tiles(name); let best: [Spot, Spot] | undefined, least = 1; for (let i = 0; i < t.length; i++) for (let j = 0; j < i; j++) { const d = apart(t[i]!, t[j]!); if (d < least) { least = d; best = [t[i]!, t[j]!]; } } return { t, best, least }; };
    let from = await run(); await wait(2100); for (let i = 0; i < 6 && !(await points(from)); i++) { const { best } = await twins(); if (best) { await tap(best[0]); await wait(90); await tap(best[1]); } await wait(700); } // after the first pair the teaching hand is gone and hides no tile
    from = await run(); await wait(2100); const s = await twins('start'); say(s.t.length >= 6 && !!s.best, `${s.t.length} free tiles found, the two most alike differ by ${(s.least * 100).toFixed(1)} %`); if (!s.best) return;
    for (const [i, q] of [...s.t].sort((a, b) => a.x - b.x).filter((_, i, v) => i === 0 || i === v.length - 1 || i === v.length >> 1).entries()) { await tap(q); await wait(240); const g = await rim(); say(g.length === 1 && Math.abs(g[0]!.x - q.x) < 9 * u && Math.abs(g[0]!.y - q.y) < 14 * u, `tile ${i + 1} touched at ${Math.round(q.x)},${Math.round(q.y)} is the one that is chosen`); await tap(q); await wait(240); say((await rim()).length === 0, 'the same again puts it down'); }
    const [a, b] = s.best; const side = { x: a.x + (a.x < b.x ? -1 : 1) * 4 * u, y: a.y }; await tap(side); await wait(90); await tap(b); await wait(900); await picture('pair'); say((await points(from)) === 10, `the two most alike touched: ${await points(from)} points of 10`);
    { const n = await twins(); if (n.best) { const at = (type: 'touchStart' | 'touchEnd', p: { x: number; y: number; id: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [p] }); await at('touchStart', { x: w * 0.5, y: h - 4, id: 1 }); for (const p of n.best) { await wait(80); await at('touchStart', { x: p.x, y: p.y, id: 2 }); await wait(60); await at('touchEnd', { x: p.x, y: p.y, id: 2 }); } await up(); await wait(700); say((await points(from)) >= 20, `one thumb rests, the other takes the next pair: ${await points(from)} points`); } }
    from = await run(); await wait(2100); const m = await tiles(); for (let i = 1; i < m.length; i++) if (apart(m[0]!, m[i]!) > 0.05) { await tap(m[0]!); await wait(90); await tap(m[i]!); await wait(400); say((await points(from)) === 0 && (await rim()).length === 1, 'two that differ stay, the second is chosen now'); break; }
  },
  async patience() {
    // an open card is ivory, a back wine-red; the pack is the lowest back at the right edge, the undo key the brown disc below it
    const ivory: Colour = (r, g, b) => r > 238 && g > 230 && b > 214, wine: Colour = (r, g, b) => r > 105 && r < 215 && g < 125 && b < 130 && r - g > 60, wood: Colour = (r, g, b) => Math.abs(r - 92) < 9 && Math.abs(g - 56) < 9 && Math.abs(b - 34) < 9; const strip = w - 62 * u;
    const pack = async (name?: string) => patches(await picture(name), wine, [28, 46], [40, 66]).filter((q) => q.x > strip && q.y > h * 0.6)[0], key = async () => patches(await picture(), wood, [30, 48], [24, 48]).filter((q) => q.x > strip && q.y > h * 0.7)[0]; const faces = async (name?: string) => patches(await picture(name), ivory, [34, 50], [10, 70]).filter((q) => q.y > h * 0.1);
    /** The foot of the lowest open card of each column, by its place across. */ const feet = async (name?: string) => { const f = (await faces(name)).filter((q) => q.x < strip), o: { x: number; y: number }[] = []; for (const q of f) { const at = o.find((c) => Math.abs(c.x - q.x) < 12 * u), y = q.y + (q.h * u) / 2; if (at) at.y = Math.max(at.y, y); else o.push({ x: q.x, y }); } return o.sort((a, b) => a.x - b.x); }; const same = (a: { x: number; y: number }[], b: { x: number; y: number }[]) => a.length === b.length && a.every((q, i) => Math.abs(q.x - b[i]!.x) < 6 * u && Math.abs(q.y - b[i]!.y) < 6 * u);
    /** Do the columns stand like this? The teaching hand passes over the cards, so it looks several times. */ const stands = async (a: { x: number; y: number }[]) => { for (let i = 0; i < 7; i++) { if (same(await feet(), a)) return true; await wait(330); } return false; };
    const drawn = async (p: Spot) => (await faces()).some((q) => q.x > strip && q.y < p.y - 40 * u && q.y > p.y - 100 * u); const height = 62 * u * Math.min(1, ((h / u - (h / u) * 0.62 - 30 - 62) / 2) / 66);
    await run(); await wait(2200); { const p = await pack(), c = await feet(); for (let n = 0; n < 5; n++) { for (const q of c) { await tap({ x: q.x, y: q.y - height * 0.3 }); await wait(420); } if (p) { await tap(p); await wait(500); await tap({ x: p.x, y: p.y - 66 * u }); await wait(500); } } } // some cards have gone their way: now the teaching hand is gone and hides none
    await run(); await wait(2200); const p = await pack('start'), start = await feet(); say(!!p && start.length === 7, `the pack and ${start.length} columns found`); if (!p || start.length !== 7) return;
    const before = await drawn(p); await down(p.x, p.y); await wait(200); const early = await drawn(p); await up(); await wait(600); await picture('drawn'); say(!before && !early && (await drawn(p)), 'the pack gives a card when the finger lifts, not before'); const k = await key(); say(!!k, 'the undo key is found'); if (!k) return; await tap(k); await wait(600); say(!(await drawn(p)), `the undo key touched at ${Math.round(k.x)},${Math.round(k.y)} takes it back`);
    // touch the lowest card of every column until one goes; draw a card if none does
    let went: { x: number; y: number } | undefined, was = start, now = start; for (let n = 0; n < 14 && !went; n++) { was = await feet(); for (const c of was) { await tap({ x: c.x, y: c.y - height * 0.4 }); await wait(600); if (!(await stands(was))) { went = c; break; } } if (!went) { await tap(p); await wait(600); const c = { x: p.x, y: p.y - 72 * u + height * 0.9 }; await tap({ x: c.x, y: c.y - height * 0.4 }); await wait(600); if (!(await stands(was))) went = c; } }
    say(!!went, `a card touched at ${went ? `${Math.round(went.x)},${Math.round(went.y - height * 0.4)}` : '?'} goes by itself`); if (!went) return; for (let i = 0; i < 9; i++) { now = await feet(); await wait(400); if (same(now, await feet())) break; } await picture('went'); await tap(k); await wait(700); say(await stands(was), 'and comes back with the undo key');
    // and now the same card pulled by hand: onto the column that had grown, or to its home at the right
    const to = now.find((q) => { const o = was.find((r) => Math.abs(r.x - q.x) < 12 * u); return Math.abs(q.x - went!.x) > 12 * u && (!o || q.y > o.y + 12 * u); }); const pull = async (x: number, y: number) => { const a = { x: went!.x, y: went!.y - height * 0.4 }; await down(a.x, a.y); await drag(a.x, a.y, x - a.x, y - a.y); await wait(60); await up(); await wait(700); };
    await pull(w * 0.42, h * 0.82); say(await stands(was), 'let go on the empty table it flies back'); if (to) { await pull(to.x, to.y - height * 0.4); say(await stands(now), 'pulled onto the same column by hand it stays there'); } else { let ok = false; for (const q of (await faces()).filter((f) => f.x > strip && f.y < h * 0.56)) { await pull(q.x, q.y); if (await stands(now)) { ok = true; break; } } say(ok, 'pulled to its home by hand it stays there'); } await picture('pulled');
  },
  async wordwheel() {
    // the letter stones are dark green-grey, a chosen one is red; the shuffle key is the light disc at the lower right
    const rock: Colour = (r, g, b) => r < 95 && g < 105 && b < 105 && g >= r - 4, red: Colour = (r, g, b) => r > 130 && g < 100 && b < 85 && r - g > 70, points = async (from: number) => Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0));
    const stones = async (is: Colour = rock, name?: string) => patches(await picture(name), is, [40, 100], [40, 100]).filter((q) => q.y > h * 0.52).sort((a, b) => a.y - b.y || a.x - b.x); const at = (type: 'touchStart' | 'touchMove' | 'touchEnd', p: { x: number; y: number }, n: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: p.x, y: p.y, id: n }] });
    let s: Spot[] = []; /** The stones that are red now: a wide letter reaches the rim and cuts the red in pieces. */ const chosen = async (name?: string) => { const r = patches(await picture(name), red, [12, 100], [12, 100]).filter((q) => q.y > h * 0.52); return s.filter((q) => r.some((e) => Math.hypot(e.x - q.x, e.y - q.y) < 32 * u)); };
    /** Draws from stone to stone; the letters taken are red while the finger lies. */ const draw = async (way: Spot[], finger = 1, look = false) => { await at('touchStart', way[0]!, finger); for (let i = 1; i < way.length; i++) for (let j = 1; j <= 5; j++) { const a = way[i - 1]!, b = way[i]!; await at('touchMove', { x: a.x + ((b.x - a.x) * j) / 5, y: a.y + ((b.y - a.y) * j) / 5 }, finger); await wait(14); } let lit = 0; if (look) { await wait(120); lit = (await chosen('drawn')).length; } await at('touchEnd', way[way.length - 1]!, finger); return lit; };
    let from = await run(); await wait(1500); s = await stones(rock, 'start'); for (let i = 0; i < 12 && s.length !== 4; i++) { await wait(250); s = await stones(); } say(s.length === 4, `${s.length} letter stones found in the first wheel`); if (s.length !== 4) return;
    const ways: number[][] = []; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) if (a !== b && b !== c && a !== c) ways.push([a, b, c]);
    /** Tries three letters after three letters until one is a word. */ const search = async (go: (w: Spot[]) => Promise<unknown>, pause: number, since: number, skip: Set<string>) => { for (const q of ways) { if (skip.has(q.join())) continue; skip.add(q.join()); const was = await points(since); await go(q.map((i) => s[i]!)); await wait(pause); const now = await points(since); if (now > was) return now - was; } return 0; }; const used = new Set<string>();
    { const n = await search((q) => draw(q), 420, from, used); await picture('word'); say(n > 0, `a word drawn after ${used.size} tries: ${n} points`); } { const n = await search(async (q) => { for (const p of q) { await tap(p); await wait(90); } }, 1300, from, used); say(n > 0 || used.size === 24, `a word touched letter by letter: ${n} points${n ? '' : ' (all 24 tried, no second word)'}`); }
    // with the first word the teaching hand is gone and hides no stone
    for (const [i, q] of s.entries()) { await tap(q); await wait(150); let hit = false; for (let t = 0; t < 4 && !hit; t++) { const r = await chosen(); hit = r.length === 1 && r[0] === q; /* the teaching hand may lie on it for a moment */ } say(hit, `stone ${i + 1} touched at ${Math.round(q.x)},${Math.round(q.y)} is the one that is chosen`); await tap(q); await wait(1250); }
    say((await draw([s[0]!, s[1]!, s[3]!], 1, true)) === 3, 'a finger drawn over three stones takes these three'); await wait(900);
    from = await run(); await wait(1700); s = await stones(); if (s.length === 4) { await at('touchStart', { x: w * 0.06, y: h - 5 }, 1); await wait(80); const n = await search((q) => draw(q, 2), 420, from, new Set()); await up(); say(n > 0, `one thumb rests, the other draws a word: ${n} points`); } else say(false, `${s.length} stones after a new start`);
    const glyphs = async () => { await stones(); return s.map((q) => { let v = ''; for (let y = -14; y <= 14; y += 2) for (let x = -14; x <= 14; x += 2) v += lastRaw[(Math.round(q.y + y * u) * w + Math.round(q.x + x * u)) * 3]! > 150 ? 1 : 0; return v; }); }; const apart = (a: string[], b: string[]) => a.filter((v, i) => [...v].filter((c, j) => c !== b[i]![j]).length > 12).length; const key = patches(await picture(), (r, g, b) => Math.max(r, g, b) < 90 && Math.abs(r - g) < 22 && b > 30, [8, 36], [8, 36]).filter((q) => q.x > w * 0.84 && q.y > s[0]!.y).sort((a, b) => Math.abs(a.x - 372 * u) - Math.abs(b.x - 372 * u))[0]; say(!!key, 'the shuffle key is found'); if (key) { const a = await glyphs(); await tap({ x: key.x, y: key.y }); await wait(900); const n = apart(a, await glyphs()); await picture('shuffled'); say(n >= 2, `the shuffle key moves ${n} letters`); }
  },
  async fiveletters() {
    // keys are white plates, spent ones grey, near ones yellow, right ones green; letters on the board are ivory
    const white: Colour = (r, g, b) => r > 248 && g > 246 && b > 236, ivory: Colour = (r, g, b) => r > 215 && g > 205 && b > 175 && b < 236 && r - b > 14; const rows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
    const plates = async (name?: string) => patches(await picture(name), white, [26, 64], [30, 66]).filter((q) => q.y > h * 0.55).sort((a, b) => a.y - b.y); const from = await run(); await wait(500); let k: Spot[] = []; const key: Record<string, Spot> = {};
    for (let i = 0; i < 14 && k.length !== 28; i++) { k = await plates('start'); await wait(300); } say(k.length === 28, `${k.length} white keys found`); if (k.length !== 28) return; const lines = [k.slice(0, 10), k.slice(10, 19), k.slice(19)].map((l) => l.sort((a, b) => a.x - b.x)); [...rows[0]!].forEach((c, i) => (key[c] = lines[0]![i]!)); [...rows[1]!].forEach((c, i) => (key[c] = lines[1]![i]!)); [...rows[2]!].forEach((c, i) => (key[c] = lines[2]![i + 1]!)); const enter = lines[2]![0]!, back = lines[2]![8]!, top = k[0]!.y - 30 * u;
    /** Letters standing on the board. */ const onBoard = async () => patches(await picture(), ivory, [2, 54], [8, 60]).filter((q) => q.y < top && q.y > h * 0.1).sort((a, b) => a.x - b.x).filter((q, i, v) => i === 0 || q.x - v[i - 1]!.x > 24 * u).length; /* the fold of a flap cuts a letter in two */ const type = async (word: string, off = 0) => { for (const c of word) { await tap({ x: key[c]!.x + off * u, y: key[c]!.y }); await wait(70); } };
    /** Keys that are no longer white, by their place. */ const changed = async () => { await picture(); await plates(); return [...'QWERTYUIOPASDFGHJKLZXCVBNM'].filter((c) => { const q = key[c]!, i = (Math.round(q.y - (q.h / 2 - 5) * u) * w + Math.round(q.x)) * 3; return lastRaw[i]! < 232 || lastRaw[i + 2]! < 200; }).join(''); }; const sorted = (s: string) => [...new Set(s)].sort().join('');
    { const wrong: string[] = []; await type('Q'); await wait(150); for (let i = 0; i < 6 && (await onBoard()) !== 1; i++) await wait(150); for (const c of 'QWERTYUIOPASDFGHJKLZXCVBNM') { await tap(key[c]!); await wait(130); if ((await onBoard()) !== 2) wrong.push(c); await tap(back); await wait(130); if ((await onBoard()) !== 1) wrong.push(`${c} back`); } await tap(back); await wait(150); say(wrong.length === 0, wrong.length ? `keys that did not do what they show: ${wrong.join(', ')}` : 'each of the 26 keys sets one letter, the back key takes it away'); }
    await type('QZXJV'); await wait(150); const five = await onBoard(); await tap(enter); await wait(900); await picture('no-word'); say(five === 5 && (await onBoard()) === 5 && (await changed()) === '', 'five letters that are no word stay, nothing is spent'); for (let i = 0; i < 5; i++) { await tap(back); await wait(70); } await wait(200);
    let all = ''; for (const [i, q] of (['STONE', 'CHAIR'] as const).entries()) { await type(q, i ? 14 : -14); await wait(120); await tap(enter); await wait(2300); all += q; await picture(q.toLowerCase()); const now = await changed(); say(sorted(now) === sorted(all) || (await isOver(from)), `${q} typed at the ${i ? 'right' : 'left'} edge of the keys marks the keys ${sorted(now)}`); }
    // on to the end of the run with ordinary words
    const more = ['BULKY', 'WIDOW', 'MARCH', 'PLANT', 'GRAPE', 'FROZE', 'TIGER', 'LEMON', 'BREAD', 'CLOUD', 'WHEAT', 'JUICE']; let n = 0; for (const q of more) { if (await isOver(from)) break; await type(q); await wait(120); await tap(enter); n++; await wait(3000); for (let i = 0; i < 25 && !(await isOver(from)) && n === 4; i++) await wait(200); } for (let i = 0; i < 40 && !(await isOver(from)); i++) await wait(200); await picture('end'); const ends = (await messages()).slice(from).filter((m) => m.type === 'sap:over').length; say(ends === 1, `the run ended ${ends} time(s) after ${n + 2} words`);
    await run(); await wait(700); const at = (type_: 'touchStart' | 'touchEnd', p: { x: number; y: number }, m: number) => cdp.send('Input.dispatchTouchEvent', { type: type_, touchPoints: [{ x: p.x, y: p.y, id: m }] }); await at('touchStart', { x: w * 0.5, y: h - 3 }, 1); for (const c of 'CHAIR') { await wait(70); await at('touchStart', key[c]!, 2); await wait(50); await at('touchEnd', key[c]!, 2); } await up(); await wait(300); const m = await onBoard(); say(m >= 5, `one thumb rests, the other types: ${m} letters`);
  },
  async numberplace() {
    // reads the digits from the picture, solves the grid by itself and writes every number with real touches
    const dark: Colour = (r, g, b) => r < 100 && g < 100 && b < 100, yellow: Colour = (r, g, b) => r > 245 && Math.abs(g - 226) < 14 && b < 165 && b > 90, points = async (from: number) => Math.max(0, ...(await messages()).slice(from).filter((m) => m.type === 'sap:score').map((m) => m.score ?? 0));
    let from = await run(); await wait(350); let png = await picture('start'); const grid = patches(png, dark, [280, 410], [280, 410]).find((q) => Math.abs(q.w - q.h) < 12); say(!!grid, 'the grid is found'); if (!grid) return; const z = (grid.w * u) / 9, x0 = grid.x - (grid.w * u) / 2, y0 = grid.y - (grid.h * u) / 2, cell = (i: number) => ({ x: x0 + ((i % 9) + 0.5) * z, y: y0 + (((i / 9) | 0) + 0.5) * z });
    let slips: Spot[] = []; for (let i = 0; i < 12 && slips.length !== 9; i++) { slips = patches(await picture(), (r, g, b) => r < 76 && g < 76 && b < 82, [3, 40], [22, 60]).filter((q) => q.y > grid.y + (grid.h * u) / 2 && q.h > q.w * 1.15).map((q) => ({ ...q, y: q.y + 5 * u })); /* the digits: the papers may touch */ if (slips.length !== 9) { from = await run(); await wait(380); } } if (slips.length !== 9) console.log(JSON.stringify(patches(await picture('slips'), dark, [3, 60], [10, 70]).filter((q) => q.y > grid.y + (grid.h * u) / 2).map((q) => [q.x | 0, q.y | 0, q.w | 0, q.h | 0]))); say(slips.length === 9, `${slips.length} numbered slips found`); if (slips.length !== 9) return; slips.sort((a, b) => a.y - b.y); slips = [...slips.slice(0, 5).sort((a, b) => a.x - b.x), ...slips.slice(5).sort((a, b) => a.x - b.x)];
    /** A digit as 9 by 13 shades, from its left to its right edge and from top to foot; none when nothing dark is there. */ const read = (mx: number, my: number, half: number, across = half, lo = 0, hi = h): number[] => { const ink = (x: number, y: number) => { const i = (y * w + x) * 3, m = Math.max(lastRaw[i]!, lastRaw[i + 1]!, lastRaw[i + 2]!); return Math.min(1, Math.max(0, (215 - m) / 170)); }; let a = w, b = 0, c = h, d = 0, n = 0; for (let y = Math.ceil(Math.max(lo, my - half)); y <= Math.min(hi, my + half); y++) for (let x = Math.round(mx - across); x <= mx + across; x++) if (ink(x, y) > 0.5) { n++; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); } if (n < 12) return []; const tall = d - c + 1, side = Math.max(b - a + 1, tall * 0.5), left = (a + b + 1 - side) / 2, v: number[] = []; for (let j = 0; j < 13; j++) for (let i = 0; i < 9; i++) { let q = 0; for (let e = 0; e < 16; e++) q += ink(Math.floor(left + (side * (i + ((e & 3) + 0.5) / 4)) / 9), Math.floor(c + (tall * (j + ((e >> 2) + 0.5) / 4)) / 13)); v.push(q / 16); } return v; }; const apart = (a: number[], b: number[]) => a.reduce((n, q, i) => n + (q - b[i]!) ** 2, 0);
    const shape = slips.map((q) => read(q.x, q.y - 5 * u, (q.h / 2) * u - 0.5, (q.w / 2) * u + 1)); // now, while all nine lie there: a number that is printed nine times has no slip
    // a new run, read in its first moment: later the teaching hand covers digits, for longer than it leaves them free
    from = await run(); await wait(380); png = await picture('read'); patches(png, dark, [1e9, 1e9], [1e9, 1e9]); const seen = Array.from({ length: 81 }, (_, i) => read(cell(i).x, cell(i).y, z * 0.43, z * 0.4, y0 + 4 * u, y0 + (grid.h - 4) * u)) /* the thick frame is not a digit */; const val = seen.map((v) => { if (!v.length) return 0; const far = shape.map((d) => (d.length ? apart(d, v) : 1e9)); return far.indexOf(Math.min(...far)) + 1; }), given = val.filter((v) => v).length; const may = (a: number[], i: number, d: number) => { const r = (i / 9) | 0, c = i % 9; for (let j = 0; j < 9; j++) if (a[r * 9 + j] === d || a[j * 9 + c] === d || a[((r / 3) | 0) * 27 + ((j / 3) | 0) * 9 + ((c / 3) | 0) * 3 + (j % 3)] === d) return false; return true; }; let sums = 0, answer: number[] = []; const solve = (a: number[]): void => { let at = -1, few: number[] = []; for (let i = 0; i < 81; i++) if (!a[i]) { const m = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => may(a, i, d)); if (at < 0 || m.length < few.length) { at = i; few = m; } } if (at < 0) { sums++; answer = [...a]; return; } for (const d of few) { if (sums > 1) return; a[at] = d; solve(a); a[at] = 0; } }; solve([...val]); say(sums === 1, `${given} printed numbers read from the picture, ${sums === 1 ? 'one' : sums} answer(s)`); if (sums !== 1) { for (let r = 0; r < 9; r++) console.log(val.slice(r * 9, r * 9 + 9).join(' ')); return; }
    const open = val.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0), lit = async () => patches(await picture(), yellow, [56, 86], [34, 84]).filter((q) => q.y > grid.y + (grid.h * u) / 2); 
    let ok = 0; const bad_: string[] = []; for (const [n, i] of open.entries()) { const c = cell(i), d = answer[i]!, q = slips[d - 1]!, was = await points(from), off = (n % 3) - 1, spot = { x: c.x + off * z * 0.34, y: c.y + ((((n / 3) | 0) % 3) - 1) * z * 0.34 }; if (n % 2) { await tap(q); await wait(70); await tap(spot); await wait(90); if (await lit().then((y) => y.length)) await tap(q); } else { await tap(spot); await wait(70); await tap(q); } await wait(230); const now = await points(from); if (now > was) ok++; else bad_.push(`${d} at ${(i / 9) | 0},${i % 9}`); if (n === 4) { await picture('written'); const q = slips[answer[i]! - 1]!; await tap(q); await wait(200); let y = await lit(); for (let i = 0; i < 4 && !y.length; i++) y = await lit(); /* the teaching hand may lie on it */ say(y.length === 1 && Math.abs(y[0]!.x - q.x) < 12 * u && Math.abs(y[0]!.y - q.y) < 14 * u, 'a touched slip is the one taken'); await tap(q); await wait(220); say((await lit()).length === 0, 'the same again lays it back'); } }
    say(ok === open.length, `${ok} of ${open.length} numbers written, by cell first and by slip first${bad_.length ? `; not: ${bad_.join(', ')}` : ''}`); for (let i = 0; i < 40 && !(await isOver(from)); i++) await wait(200); await picture('end'); const ends = (await messages()).slice(from).filter((m) => m.type === 'sap:over'); say(ends.length === 1, `the full grid ends the run: ${ends[0]?.score} points, sent ${ends.length} time(s)`);
    { const f = await run(); await wait(600); const at = (type: 'touchStart' | 'touchEnd', p: { x: number; y: number }, n: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: p.x, y: p.y, id: n }] }); await at('touchStart', { x: w * 0.5, y: h - 3 }, 1); await wait(80); let took = 0; for (const p of slips) { await at('touchStart', p, 2); await wait(60); await at('touchEnd', p, 2); await wait(220); took = (await lit()).length; if (took) break; } say(took === 1 && !(await isOver(f)), 'one thumb rests, the other takes a slip'); await up(); }
  },
};

const check = checks[id]; if (!check) throw new Error(`no check for ${id} yet: ${Object.keys(checks).join(', ')}`);
for (let i = 0; i < 300 && !(await messages()).some((m) => m.type === 'sap:ready'); i++) await wait(50);
await check(); await browser.close(); await servers.close(); process.exit(bad ? 1 : 0);
