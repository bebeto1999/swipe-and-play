import { expect, test, type Page } from '@playwright/test';
import { fingerPath, press, swipe, tap, type Point } from './helpers/gestures';
import { GAMES_ORIGIN } from './playwright.config';

// v2.0 step 4 (`e2runtm`): the v2 runtime on the game origin. The SAME player page (`/play/`) picks the runtime
// by the JSON's `v: 2`; the deck fixtures are served in dev only at `/dev/decks/<name>.json`. With `debug=1`
// the page exposes `window.__sapRuntime()` (the run's own fixed tick count, card, state, tallies and hash) and
// `window.__sapInputs` (every input the layer produced). Proofs read states and tallies, never a clock: a tap
// is a jump when `jumps` goes to 1, a sideways drag is a launch when `launches` does. Opened top-level, the page
// is its own host, so its bridge messages arrive on the page itself and can be read back (as engine.spec does).

type Seen = { type: string; [key: string]: unknown };
type Snapshot = Record<string, number | boolean | string>;
type ReplayLog = { seed: number; ticks: number; log: Array<{ tick: number; input: { kind: string } }> };
declare global {
  interface Window {
    __sapV2: Seen[];
    __sapRuntime?: () => Snapshot;
    __sapReplay?: () => ReplayLog;
  }
}

async function recordMessages(page: Page) {
  await page.addInitScript(() => {
    window.__sapV2 = [];
    window.addEventListener('message', (event) => {
      const data = event.data as { type?: unknown };
      if (typeof data?.type === 'string' && data.type.startsWith('sap:')) window.__sapV2.push({ ...(event.data as Record<string, unknown>), type: data.type });
    });
  });
}

const messages = (page: Page) => page.evaluate(() => window.__sapV2);
const runtime = (page: Page): Promise<Snapshot> => page.evaluate(() => window.__sapRuntime?.() ?? {});
const inputs = (page: Page) => page.evaluate(() => window.__sapInputs ?? []);
const playUrl = (name: string, extra = '&mode=play&debug=1') => `${GAMES_ORIGIN}/play/?game=${encodeURIComponent(`/dev/decks/${name}.json`)}${extra}`;

async function stageCentre(page: Page): Promise<Point> {
  const box = await page.getByTestId('stage').boundingBox();
  if (!box) throw new Error('the stage has no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

test('the Run fixture boots on the v2 runtime behind the same bridge: ready, playing, fixed ticks, a tap is a jump', async ({ page }) => {
  await recordMessages(page);
  await page.goto(playUrl('run-hop'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveTitle('Frog Hop · Swipe And Play');
  const seen = await messages(page);
  const ready = seen.find((m) => m.type === 'sap:ready');
  expect(ready).toBeDefined();
  expect(ready?.needsVerticalInput).toBe(false);
  await expect.poll(async () => (await messages(page)).some((m) => m.type === 'sap:event' && m.name === 'first-frame')).toBe(true);
  // The runtime's own tick count grows: the fixed-step loop runs (the page's frame counter is v1's `__sapTicks`).
  await expect.poll(async () => Number((await runtime(page)).tick)).toBeGreaterThan(30);
  const first = await runtime(page);
  expect(first.cardKind).toBe('run');
  expect(first.card).toBe('run');
  expect(String(first.hash)).toMatch(/^[0-9a-f]{8}$/);
  await expect(page.getByTestId('stage')).toHaveCSS('touch-action', 'pan-y pinch-zoom');

  // The frog stands on the meadow; a finger tap on the stage is a jump (the Control tray: tap → jump).
  await expect.poll(async () => (await runtime(page)).grounded).toBe(true);
  expect(Number((await runtime(page)).jumps)).toBe(0);
  await tap(page, await stageCentre(page));
  await expect.poll(async () => Number((await runtime(page)).jumps)).toBe(1);
  const logged = await inputs(page);
  expect(logged.map((i) => i.kind)).toEqual(['tap']);
  // The replay log carries the same tap, on its tick.
  const replay = await page.evaluate(() => window.__sapReplay?.());
  expect(replay?.log.map((e) => e.input.kind)).toEqual(['tap']);
  expect(replay?.seed).toBe(7);
});

test('a vertical swipe over a deck is the browser’s: nothing reaches the runtime', async ({ page }) => {
  await page.goto(playUrl('run-hop'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  const from = await stageCentre(page);
  await swipe(page, 'up', { from });
  await swipe(page, 'down', { from, durationMs: 500 });
  expect(await inputs(page)).toEqual([]);
  expect(Number((await runtime(page)).verbs)).toBe(0);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
});

test('the Aim fixture: a sideways drag pulls the ball back and the release launches it', async ({ page }) => {
  await recordMessages(page);
  await page.goto(playUrl('aim-knock'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect.poll(async () => Number((await runtime(page)).tick)).toBeGreaterThan(30);
  const before = await runtime(page);
  expect(before.cardKind).toBe('aim');
  expect(Number(before.shots)).toBe(3);
  expect(Number(before.launches)).toBe(0);
  // A finger pulls left across the stage (a horizontal drag: `hdrag → aim`) and lets go.
  const from = await stageCentre(page);
  await swipe(page, 'left', { from, distance: 120, durationMs: 320 });
  await expect.poll(async () => Number((await runtime(page)).launches)).toBe(1);
  const phases = (await inputs(page)).map((i) => `${i.kind}:${(i as { phase?: string }).phase ?? ''}`);
  expect(phases[0]).toBe('hdrag:start');
  expect(phases[phases.length - 1]).toBe('hdrag:end');
  // The shot ends on its own: the ball reloads (shots 2) or the crates are cleared (the card won).
  await expect.poll(async () => {
    const s = await runtime(page);
    return Number(s.shots) === 2 || s.state === 'over';
  }, { timeout: 15_000 }).toBe(true);
});

test('the bridge drives a deck like a v1 game: mode, pause, resume, restart; a preview plays itself', async ({ page }) => {
  await recordMessages(page);
  await page.goto(playUrl('run-hop', '&debug=1'));
  await expect(page.getByTestId('status')).toHaveText('ready');
  expect(Number((await runtime(page)).tick)).toBe(0);
  const post = (message: Record<string, unknown>) => page.evaluate((m) => window.postMessage(m, window.location.origin), message);
  await post({ type: 'sap:mode', mode: 'play' });
  await expect(page.getByTestId('status')).toHaveText('playing');
  await post({ type: 'sap:pause' });
  await expect(page.getByTestId('status')).toHaveText('paused');
  const paused = Number((await runtime(page)).tick);
  await page.waitForTimeout(200);
  expect(Number((await runtime(page)).tick)).toBe(paused);
  await post({ type: 'sap:resume' });
  await expect(page.getByTestId('status')).toHaveText('playing');
  await post({ type: 'sap:restart' });
  await expect.poll(async () => Number((await runtime(page)).tick)).toBeLessThan(paused + 60);
  await expect(page.getByTestId('status')).toHaveText('playing');

  await page.goto(playUrl('aim-knock', '&mode=preview&debug=1'));
  await expect(page.getByTestId('status')).toHaveText('playing');
  await expect.poll(async () => Number((await runtime(page)).launches), { timeout: 10_000 }).toBeGreaterThan(0);
  expect((await messages(page)).filter((m) => m.type === 'sap:over' || m.type === 'sap:score')).toHaveLength(0);
});

// v2.0 step 5 (`e2light`): the light pass. The lit fixture (`glow-night`: Darkness dark at night, a warm glow on
// the hero, a lamp's beam on the finger, fireflies that light up, a glow stone that wakes when the beam finds it).
// `__sapRuntime()` reports the path chosen at boot (`lightPath`: webgl on a GPU, else 2d; the headless shell's
// WebGL is SwiftShader, so `auto` is 2d here and `light=webgl` forces the WebGL path), the lit lights and their
// things. Pixels are read from the page's own canvas: near the hero is brighter than as far away at the same height.

/** The mean brightness (0 to 255) of a few CSS pixels of the stage around a STAGE point (world units without the camera). */
async function brightness(page: Page, at: { x: number; y: number }): Promise<number> {
  return page.evaluate(({ x, y }) => {
    const canvas = document.querySelector<HTMLCanvasElement>('#stage');
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return -1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const scale = Math.min(w / 360, h / 640);
    const dpr = canvas.width / w;
    const cx = ((w - 360 * scale) / 2 + x * scale) * dpr;
    const cy = ((h - 640 * scale) / 2 + y * scale) * dpr;
    const d = g.getImageData(Math.round(cx - 4), Math.round(cy - 4), 9, 9).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 0.2126 * (d[i] ?? 0) + 0.7152 * (d[i + 1] ?? 0) + 0.0722 * (d[i + 2] ?? 0);
    return sum / (d.length / 4);
  }, at);
}

for (const light of ['auto', 'webgl', '2d'] as const) {
  test(`the lit fixture (${light}): a lit hero in the dark, the pass chosen at boot, brighter near the hero than far from it`, async ({ page }) => {
    await page.goto(playUrl('glow-night', `&mode=play&debug=1${light === 'auto' ? '' : `&light=${light}`}`));
    await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
    await expect.poll(async () => Number((await runtime(page)).lightFrames)).toBeGreaterThan(20);
    const r = await runtime(page);
    expect(r.darkness).toBe('dark');
    expect(Number(r.lights)).toBeGreaterThanOrEqual(2);
    expect(String(r.litThings)).toContain('kid');
    expect(String(r.litThings)).toContain('lamp');
    expect(r.lightPath).toBe(light === 'auto' ? '2d' : light);
    expect(r.shadows).toBe(false);
    // v2.0 step 7: the night fixture wears the neon pack (its atlases drawn under the darkness).
    expect(r.pack).toBe('neon');
    await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
    // The hero stands at x 222 on the ground (its centre at y 568): 98 units above it is in its glow; the far
    // left at the same height is outside every light (the beam passes above it, the stone is dark).
    const near = await brightness(page, { x: 222, y: 470 });
    const far = await brightness(page, { x: 20, y: 470 });
    expect(near).toBeGreaterThan(far * 1.5);
    expect(near - far).toBeGreaterThan(12);
  });
}

test('the beam follows the finger: a finger held on the glow stone lights it (Glow Road’s seam), nothing else moves', async ({ page }) => {
  await page.goto(playUrl('glow-night'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect.poll(async () => Number((await runtime(page)).tick)).toBeGreaterThan(30);
  expect(String((await runtime(page)).litThings)).not.toContain('stone');
  const stone = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#stage');
    const w = canvas?.clientWidth ?? 0;
    const h = canvas?.clientHeight ?? 0;
    const scale = Math.min(w / 360, h / 640);
    return { x: Math.round((w - 360 * scale) / 2 + 40 * scale), y: Math.round((h - 640 * scale) / 2 + 580 * scale) };
  });
  // A hold (no verb of the hero's) aims the lamp's beam at the finger; the hero's own glow does not reach the stone.
  await press(page, 700, stone);
  await expect.poll(async () => String((await runtime(page)).litThings)).toContain('stone');
  expect(Number((await runtime(page)).verbs)).toBe(0);
  expect((await inputs(page)).map((i) => `${i.kind}:${(i as { phase?: string }).phase ?? ''}`)).toEqual(['hold:start', 'hold:end']);
  // The finger is in the replay log, so a replay draws the same beam and lights the same stone.
  expect((await page.evaluate(() => window.__sapReplay?.()))?.log.map((e) => e.input.kind)).toEqual(['hold', 'hold']);
});

test('the Beat fixture at night: its pink glow on the drum is lit and drawn', async ({ page }) => {
  await page.goto(playUrl('beat-tap'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect.poll(async () => Number((await runtime(page)).lightFrames)).toBeGreaterThan(5);
  const r = await runtime(page);
  expect(r.lights).toBe(1);
  expect(r.litThings).toBe('drum');
  expect(r.darkness).toBe('none');
  expect(['webgl', '2d']).toContain(r.lightPath);
});

test('a v1 game still boots the v1 player on the same page', async ({ page }) => {
  await page.goto(`${GAMES_ORIGIN}/play/?game=${encodeURIComponent('/dev/runner.json')}&debug=1`);
  await expect(page.getByTestId('status')).toHaveText('ready');
  await expect(page).toHaveTitle(/Dev .* · Swipe And Play/);
  expect(await page.evaluate(() => typeof window.__sapRuntime)).toBe('undefined');
});

// v2.0 step 7 (`e2asset`): the asset packs. A deck's `pack` names a folder served beside its origin (`/packs/<id>/`:
// the web app's public folder, which the game origin's dev server also answers for the fixtures); the runtime draws
// `pack:<slot>` refs from the pack's atlases, plays its sounds and hums its loop. `__sapRuntime()` reports `pack`,
// `packArt` (none | loading | ready | failed), `packSounds` (files decoded) and `music` (the loop playing).

/** The colour of one CSS pixel of the stage at a STAGE point (world units without the camera). */
async function pixel(page: Page, at: { x: number; y: number }): Promise<[number, number, number]> {
  return page.evaluate(({ x, y }) => {
    const canvas = document.querySelector<HTMLCanvasElement>('#stage');
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return [-1, -1, -1] as [number, number, number];
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const scale = Math.min(w / 360, h / 640);
    const dpr = canvas.width / w;
    const d = g.getImageData(Math.round(((w - 360 * scale) / 2 + x * scale) * dpr), Math.round(((h - 640 * scale) / 2 + y * scale) * dpr), 1, 1).data;
    return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0] as [number, number, number];
  }, at);
}

test('the Run fixture wears the jungle pack: the manifest and atlases load from this origin, the hearts are the pack’s, the sounds decode and the loop plays', async ({ page }) => {
  await page.goto(playUrl('run-hop'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  expect((await runtime(page)).pack).toBe('jungle');
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  const loaded = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname));
  expect(loaded).toContain('/packs/jungle/pack.json');
  for (const file of ['things-256.webp', 'props-128.webp', 'ui-64.webp', 'layers-512.webp']) expect(loaded).toContain(`/packs/jungle/${file}`);
  // Every one of the six sounds and the loop decoded (the context is made at the play start), and the loop hums.
  await expect.poll(async () => Number((await runtime(page)).packSounds), { timeout: 10_000 }).toBe(7);
  expect((await runtime(page)).music).toBe(true);
  // The lives are hearts from the pack's ui atlas (the jungle pop red), not the stand-in pink dots.
  await expect.poll(async () => (await runtime(page)).grounded).toBe(true);
  const [r, g, b] = await pixel(page, { x: 22, y: 26 });
  expect(r).toBeGreaterThan(200);
  expect(g).toBeLessThan(90);
  expect(b).toBeLessThan(90);
  expect(Math.abs(b - 106)).toBeGreaterThan(20);
});

test('the Aim fixture wears a generated pack (v2.0 step 8: stone-keep, cut from Higgsfield sheets): its atlases load and its CC0 sounds decode', async ({ page }) => {
  await page.goto(playUrl('aim-knock'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  expect((await runtime(page)).pack).toBe('stone-keep');
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  const loaded = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname));
  expect(loaded).toContain('/packs/stone-keep/pack.json');
  for (const file of ['things-256.webp', 'props-128.webp', 'ui-64.webp', 'layers-512.webp']) expect(loaded).toContain(`/packs/stone-keep/${file}`);
  await expect.poll(async () => Number((await runtime(page)).packSounds), { timeout: 10_000 }).toBe(7);
  const manifest = await page.evaluate(async () => (await fetch('/packs/stone-keep/pack.json')).json() as Promise<{ slots: Array<{ id: string; license: string }>; sounds: Array<{ id: string; license: string; source: string }> }>);
  expect(manifest.slots.find((s) => s.id === 'hero')?.license).toBe('generated');
  expect(manifest.sounds.find((s) => s.id === 'jump')?.license).toBe('cc0');
  expect(manifest.sounds.find((s) => s.id === 'jump')?.source).toMatch(/^https:\/\/opengameart\.org\//);
});

test('every pack on disk decodes in the browser: each atlas of the index loads as an image of its stated size (v2.0 step 8)', async ({ page }) => {
  await page.goto(playUrl('aim-knock'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  const bad = await page.evaluate(async () => {
    const index = (await (await fetch('/packs/packs.json')).json()) as { packs: Array<{ id: string; url: string }> };
    const out: string[] = [];
    for (const pack of index.packs) {
      const manifest = (await (await fetch(`/packs/${pack.id}/pack.json`)).json()) as { atlases: Array<{ file: string; w: number; h: number }> };
      for (const atlas of manifest.atlases) {
        const size = await new Promise<string>((resolve) => {
          const img = new Image();
          img.onload = () => resolve(`${img.width}x${img.height}`);
          img.onerror = () => resolve('error');
          img.src = `/packs/${pack.id}/${atlas.file}`;
        });
        if (size !== `${atlas.w}x${atlas.h}`) out.push(`${pack.id}/${atlas.file}: ${size}`);
      }
    }
    return { bad: out, packs: index.packs.length };
  });
  expect(bad.packs).toBeGreaterThanOrEqual(18);
  expect(bad.bad).toEqual([]);
});

test('a pack that cannot be fetched leaves the stand-ins: the deck still plays', async ({ page }) => {
  await page.route('**/packs/jungle/pack.json', (route) => route.fulfill({ status: 404, body: 'gone' }));
  await page.goto(playUrl('run-hop'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect.poll(async () => Number((await runtime(page)).tick)).toBeGreaterThan(30);
  const r = await runtime(page);
  expect(r.pack).toBe('');
  expect(r.packArt).toBe('none');
  expect(Number(r.packSounds)).toBe(0);
  expect(r.music).toBe(false);
  // The stand-in dots for the lives: pink.
  const [red, green, blue] = await pixel(page, { x: 22, y: 26 });
  expect(red).toBeGreaterThan(180);
  expect(green).toBeLessThan(60);
  expect(blue).toBeGreaterThan(80);
});

// v2.0 step 10a (`e2five0`): the five proven loops, part 1, at their dev URLs (`/dev/decks/loops/<name>.json`): the one-tap
// flyer and the neon rhythm runner, each with real finger taps: ready, a run, a loss, the score or the progress moving.
test('the one-tap flyer: it waits for the first tap, flaps through a gap for a feather, falls to a loss and plays again on a tap', async ({ page }) => {
  await recordMessages(page);
  await page.goto(playUrl('loops/puff-flyer'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveTitle('Puff Flyer · Swipe And Play');
  expect((await runtime(page)).pack).toBe('puff-sky');
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  // The get-ready hover: the run's clock waits for the first tap.
  await expect.poll(async () => Number((await runtime(page)).tick)).toBeGreaterThan(30);
  expect(await runtime(page)).toMatchObject({ waiting: true, cardTime: 0, jumps: 0 });
  const centre = await stageCentre(page);
  await tap(page, centre);
  await expect.poll(async () => (await runtime(page)).waiting).toBe(false);
  // Fly: a thumb in the page (pointer events on the stage, through the same input layer) flaps whenever the songbird
  // sinks under the first gap's middle (seed 1 lays it at y 336) until a feather: a CDP finger is too slow to steer by.
  await page.evaluate(() => {
    const stage = document.querySelector<HTMLCanvasElement>('#stage');
    if (!stage) return;
    const box = stage.getBoundingClientRect();
    const at = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, pointerId: 7, isPrimary: true, pointerType: 'touch' };
    const fly = () => {
      const r = window.__sapRuntime?.() ?? {};
      if (Number(r.score) >= 1 || r.state !== 'playing') return;
      if (Number(r.heroY) > 330 && Number(r.heroVY) > -60) {
        stage.dispatchEvent(new PointerEvent('pointerdown', at));
        stage.dispatchEvent(new PointerEvent('pointerup', at));
      }
      requestAnimationFrame(fly);
    };
    requestAnimationFrame(fly);
  });
  await expect.poll(async () => Number((await runtime(page)).score), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
  await expect.poll(async () => (await messages(page)).some((m) => m.type === 'sap:score' && Number(m.score) >= 1)).toBe(true);
  // No more taps: the songbird falls into a tower or the ground; the game is over with its score.
  await expect(page.locator('body')).toHaveAttribute('data-state', 'over', { timeout: 10_000 });
  const over = (await messages(page)).find((m) => m.type === 'sap:over');
  expect(Number(over?.score)).toBeGreaterThanOrEqual(1);
  // On a page of its own a tap plays again, at once, waiting for the first flap.
  await page.waitForTimeout(350);
  await tap(page, centre);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect.poll(async () => (await runtime(page)).retries).toBe(1);
  expect(await runtime(page)).toMatchObject({ waiting: true, score: 0 });
});

test('the neon rhythm runner: a tap jumps, a spike crashes and the level starts again at once, the progress bar fills, the music plays', async ({ page }) => {
  await recordMessages(page);
  await page.goto(playUrl('loops/neon-rhythm-run'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveTitle('Neon Rhythm Run · Swipe And Play');
  expect((await runtime(page)).pack).toBe('neon-pulse');
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  await expect.poll(async () => Number((await runtime(page)).packSounds), { timeout: 10_000 }).toBe(7);
  expect((await runtime(page)).music).toBe(true);
  // The progress bar is the score, moving with the card's clock.
  await expect.poll(async () => Number((await runtime(page))['count:progress'])).toBeGreaterThan(2);
  await expect.poll(async () => (await messages(page)).some((m) => m.type === 'sap:score' && Number(m.score) > 0)).toBe(true);
  // A tap is a jump.
  await expect.poll(async () => (await runtime(page)).grounded).toBe(true);
  await tap(page, await stageCentre(page));
  await expect.poll(async () => Number((await runtime(page)).jumps)).toBeGreaterThanOrEqual(1);
  // No taps on the beat: a spike crashes the cube and the level starts again from the start, attempt two, still playing.
  await expect.poll(async () => Number((await runtime(page)).attempt), { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  expect((await runtime(page)).state).toBe('playing');
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  expect((await messages(page)).some((m) => m.type === 'sap:event' && m.name === 'retry')).toBe(true);
  expect((await messages(page)).some((m) => m.type === 'sap:over')).toBe(false);
  expect(Number((await runtime(page))['count:progress'])).toBeLessThan(15);
  expect((await runtime(page)).music).toBe(true);
});

// v2.0 step 10b (`e2five0`): the five proven loops, part 2: the hill driver and the slingshot wrecker, with real fingers
// (CDP touches through `helpers/gestures.ts`): holds on the two halves of the screen, a sideways pull.
type PartBox = { target: { kind: string; id?: string }; box: { x: number; y: number; w: number; h: number } };
async function partAt(page: Page, id: string): Promise<{ point: Point; box: PartBox['box'] } | null> {
  const stage = await page.getByTestId('stage').boundingBox();
  const parts = (await page.evaluate(() => (window as unknown as { __sapParts?: () => unknown[] }).__sapParts?.() ?? [])) as PartBox[];
  const found = parts.find((p) => p.target.kind === 'part' && p.target.id === id);
  if (!stage || !found) return null;
  return { point: { x: Math.round(stage.x + found.box.x + found.box.w / 2), y: Math.round(stage.y + found.box.y + found.box.h / 2) }, box: found.box };
}

test('the hill driver: the garage styles the buggy, the right half is the gas, the metres are the score, a flip or the tank ends the run', async ({ page }) => {
  test.setTimeout(90_000);
  await recordMessages(page);
  await page.goto(playUrl('loops/hilltop-buggy'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveTitle('Hilltop Buggy · Swipe And Play');
  expect((await runtime(page)).pack).toBe('buggy-hills');
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  // The garage: a finger on the Berry paint and the Crown, then Drive!
  expect(await runtime(page)).toMatchObject({ card: 'garage', picks: '0,0,0' });
  for (const id of ['dress-r0-1', 'dress-r2-1']) {
    const chip = await partAt(page, id);
    expect(chip, id).not.toBeNull();
    await tap(page, chip!.point);
  }
  await expect.poll(async () => (await runtime(page)).picks).toBe('1,0,1');
  // A hold on the garage drives nothing.
  const stage = await page.getByTestId('stage').boundingBox();
  if (!stage) throw new Error('no stage');
  const right: Point = { x: Math.round(stage.x + stage.width * 0.8), y: Math.round(stage.y + stage.height * 0.7) };
  const left: Point = { x: Math.round(stage.x + stage.width * 0.2), y: Math.round(stage.y + stage.height * 0.7) };
  await press(page, 600, right);
  expect(Number((await runtime(page)).verbs)).toBe(0);
  const go = await partAt(page, 'dress-go');
  await tap(page, go!.point);
  await expect.poll(async () => (await runtime(page)).card).toBe('drive');
  expect(await runtime(page)).toMatchObject({ waiting: true, cardTime: 0 });
  expect(String((await runtime(page)).looks)).toContain('buggy=pack:hero-cherry');
  expect(String((await runtime(page)).looks)).toContain('driver=pack:prop-crown');
  // v2.0 step 10c: the pedal's own hold start (130 ms, not the rule's 350): a press of a quarter second on the right half
  // is the gas held (a hold, never a tap); a finger that moves down inside that window is the feed's: nothing at all.
  await page.evaluate(() => {
    (window as unknown as { __sapInputs: unknown[] }).__sapInputs.length = 0;
  });
  await swipe(page, 'down', { from: right, distance: 120, durationMs: 90 });
  expect(await inputs(page)).toEqual([]);
  expect(await runtime(page)).toMatchObject({ waiting: true, cardTime: 0 });
  await press(page, 250, right);
  await expect.poll(async () => (await inputs(page)).map((i) => `${i.kind}:${(i as { phase?: string }).phase ?? ''}`)).toEqual(['hold:start', 'hold:end']);
  expect((await runtime(page)).waiting).toBe(false);
  // The right half held: the gas, the buggy away, the metres the score.
  await press(page, 1800, right);
  await expect.poll(async () => Number((await runtime(page))['count:distance'])).toBeGreaterThan(5);
  const moving = await runtime(page);
  expect(moving.waiting).toBe(false);
  expect(Number(moving.score)).toBe(Number(moving['count:distance']));
  await expect.poll(async () => (await messages(page)).some((m) => m.type === 'sap:score' && Number(m.score) > 0)).toBe(true);
  // The left half held: the brake, then reverse.
  await press(page, 2500, left);
  await expect.poll(async () => Number((await runtime(page)).heroVX)).toBeLessThan(0);
  // Then the gas and nothing else: the buggy flips on a jump or runs dry; the run is over with its metres.
  await press(page, 30_000, right).catch(() => undefined);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'over', { timeout: 40_000 });
  const over = (await messages(page)).find((m) => m.type === 'sap:over');
  expect(Number(over?.score)).toBeGreaterThan(5);
  expect(Number(over?.score)).toBe(Number((await runtime(page))['count:distance']));
});

test('the slingshot wrecker: a vertical swipe leaves the game; a sideways pull from the owlet launches it; the shot breaks blocks and the owlet comes back', async ({ page }) => {
  await recordMessages(page);
  await page.goto(playUrl('loops/owlet-sling'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveTitle('Owlet Sling · Swipe And Play');
  expect((await runtime(page)).pack).toBe('owlet-keep');
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  await expect(page.getByTestId('stage')).toHaveCSS('touch-action', 'pan-y pinch-zoom');
  expect(await runtime(page)).toMatchObject({ card: 'gate', shots: 3, inFlight: false, launches: 0 });
  const owlet = await partAt(page, 'owlet');
  expect(owlet).not.toBeNull();
  // A vertical swipe from the owlet, down then up: the feed's, never a pull.
  await swipe(page, 'down', { from: owlet!.point, distance: 140, durationMs: 300 });
  await swipe(page, 'up', { from: owlet!.point, distance: 140, durationMs: 300 });
  expect(await inputs(page)).toEqual([]);
  expect(await runtime(page)).toMatchObject({ launches: 0, shots: 3, inFlight: false });
  // A pull: sideways first (the claim), then back and a little down, held a moment, let go.
  const scale = owlet!.box.w / 40;
  const from = owlet!.point;
  await fingerPath(page, [from, { x: from.x - 24, y: from.y }, { x: Math.round(from.x - 100 * scale), y: Math.round(from.y + 20 * scale) }, { x: Math.round(from.x - 100 * scale), y: Math.round(from.y + 20 * scale) }], { steps: 6, stepMs: 20 });
  await expect.poll(async () => Number((await runtime(page)).launches)).toBe(1);
  const phases = (await inputs(page)).map((i) => `${i.kind}:${(i as { phase?: string }).phase ?? ''}`);
  expect(phases[0]).toBe('hdrag:start');
  expect(phases.at(-1)).toBe('hdrag:end');
  // The owlet breaks what it meets; the score counts it; the next owlet waits in the sling (or the gate is cleared).
  await expect.poll(async () => Number((await runtime(page)).breaks), { timeout: 8000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await messages(page)).some((m) => m.type === 'sap:score' && Number(m.score) > 0)).toBe(true);
  await expect.poll(async () => {
    const s = await runtime(page);
    return (s.card === 'gate' && Number(s.shots) === 2 && s.inFlight === false) || s.card === 'swing';
  }, { timeout: 15_000 }).toBe(true);
});

// v2.0 step 10c (`e2five0`): the five proven loops, part 3: the snake arena. A real finger proves the gestures (a vertical
// swipe is the feed's, a sideways drag steers); a thumb IN the page steers it to berries (a CDP finger lags 8 or 9 ticks,
// too slow to steer by), then lets it run straight into a wall or a body.
test('the snake arena: a vertical swipe leaves the game, a sideways drag steers, it eats and grows, a hold boosts, and its head on a body or the wall ends it', async ({ page }) => {
  test.setTimeout(90_000);
  await recordMessages(page);
  await page.goto(playUrl('loops/glow-snake-arena'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveTitle('Glow Snake Arena · Swipe And Play');
  expect((await runtime(page)).pack).toBe('glow-coils');
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  expect(await runtime(page)).toMatchObject({ card: 'pit', cardKind: 'arena', length: 10, score: 10, darkness: 'dark' });
  // It waits for the finger that steers it. A vertical swipe, down then up: the feed's; it still waits.
  const centre = await stageCentre(page);
  await expect.poll(async () => Number((await runtime(page)).tick)).toBeGreaterThan(30);
  expect(await runtime(page)).toMatchObject({ waiting: true, cardTime: 0, heading: 0 });
  await swipe(page, 'down', { from: centre, distance: 160, durationMs: 300 });
  await swipe(page, 'up', { from: centre, distance: 160, durationMs: 300 });
  expect(await inputs(page)).toEqual([]);
  expect(await runtime(page)).toMatchObject({ waiting: true, cardTime: 0, heading: 0 });
  // A sideways drag held to the right: the snake sets off and turns clockwise while the finger stays there.
  await fingerPath(page, [centre, { x: centre.x + 24, y: centre.y }, { x: centre.x + 90, y: centre.y }, { x: centre.x + 90, y: centre.y }, { x: centre.x + 90, y: centre.y }, { x: centre.x + 90, y: centre.y }], { steps: 3, stepMs: 30 });
  // (A finger slow to leave its spot under load is a hold first, then the drag: a hold that slides also steers.)
  const phases = (await inputs(page)).map((i) => `${i.kind}:${(i as { phase?: string }).phase ?? ''}`).filter((p) => p.startsWith('hdrag'));
  expect(phases[0]).toBe('hdrag:start');
  expect(phases.at(-1)).toBe('hdrag:end');
  expect((await inputs(page)).some((i) => i.kind === 'tap')).toBe(false);
  expect((await runtime(page)).waiting).toBe(false);
  // (Turned clockwise: by how much depends on how long the CDP finger took; the heading reads -π..π.)
  expect(Math.abs(Number((await runtime(page)).heading))).toBeGreaterThan(0.3);
  // A thumb in the page keeps it alive: it steers to the nearest berry the renderer drew, away from the walls.
  await page.evaluate(() => {
    const stage = document.querySelector<HTMLCanvasElement>('#stage');
    if (!stage) return;
    const box = stage.getBoundingClientRect();
    const scale = Math.min(box.width / 360, box.height / 640);
    const x0 = box.left + box.width / 2;
    const y0 = box.top + box.height * 0.8;
    const at = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 7, isPrimary: true, pointerType: 'touch' });
    const w = window as unknown as { __sapThumbStop?: boolean; __sapParts?: () => Array<{ target: { kind: string; id?: string }; box: { x: number; y: number; w: number; h: number } }> };
    stage.dispatchEvent(new PointerEvent('pointerdown', at(x0, y0)));
    stage.dispatchEvent(new PointerEvent('pointermove', at(x0 + 16, y0)));
    const steer = () => {
      const r = window.__sapRuntime?.() ?? {};
      if (r.state !== 'playing') return;
      if (w.__sapThumbStop) {
        stage.dispatchEvent(new PointerEvent('pointerup', at(x0, y0)));
        return;
      }
      // The steer a forager would take for the hero (`forage`, the preview's thumb's): toward berries, away from bodies and walls.
      stage.dispatchEvent(new PointerEvent('pointermove', at(x0 + Number(r.forage) * 80 * scale, y0)));
      requestAnimationFrame(steer);
    };
    requestAnimationFrame(steer);
  });
  // It eats and grows (the score is its length); the bots come in out of view (eight in all: the unit tests count them).
  await expect.poll(async () => Number((await runtime(page)).length), { timeout: 25_000 }).toBeGreaterThanOrEqual(12);
  await expect.poll(async () => Number((await runtime(page)).spawned) > 0 || (await runtime(page)).state !== 'playing', { timeout: 10_000 }).toBe(true);
  await expect.poll(async () => (await messages(page)).some((m) => m.type === 'sap:score' && Number(m.score) >= 12)).toBe(true);
  // The thumb lifts; a real finger held still: the boost (1.8 times the speed, a length shed while it lasts).
  await page.evaluate(() => {
    (window as unknown as { __sapThumbStop?: boolean }).__sapThumbStop = true;
  });
  await page.waitForTimeout(120);
  if ((await runtime(page)).state === 'playing') {
    const holding = press(page, 900, centre);
    await expect.poll(async () => (await runtime(page)).boosting === true || (await runtime(page)).state !== 'playing', { timeout: 3000 }).toBe(true);
    await holding;
  }
  // No finger: it goes straight until its head meets a body or the wall; the game is over with its length as the score.
  await expect(page.locator('body')).toHaveAttribute('data-state', 'over', { timeout: 20_000 });
  const over = (await messages(page)).find((m) => m.type === 'sap:over');
  expect(Number(over?.score)).toBeGreaterThanOrEqual(1);
  expect((await messages(page)).some((m) => m.type === 'sap:score')).toBe(true);
});

// v2.0 step 19 (`e2orig1`, moved up after step 10+: group 2's lighting showcase): Glow Road. Real fingers prove the gestures
// (a vertical swipe is the feed's; a held finger shines the beam, the hold starting at 130 ms); a thumb IN the page keeps
// the moth on the road long enough for a firefly (a CDP finger lags too much to time hops by), then lets go.
test('Glow Road: a vertical swipe leaves the game; its dated start waits; a held finger shines the beam and a lit stone holds the moth; a firefly refills the light; dark, it falls and the run ends', async ({ page }) => {
  test.setTimeout(90_000);
  await recordMessages(page);
  await page.goto(playUrl('loops/glow-road', '&mode=play&debug=1&day=2026-11-25'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveTitle('Glow Road · Swipe And Play');
  expect((await runtime(page)).pack).toBe('night-road');
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  await expect.poll(async () => Number((await runtime(page)).tick)).toBeGreaterThan(30);
  // The day's road (the date on its start), waiting for the finger, the light full, the night dim.
  expect(await runtime(page)).toMatchObject({ card: 'road', cardKind: 'run', waiting: true, cardTime: 0, day: '2026-11-25', battery: 100, shining: false, darkness: 'dim' });
  // A vertical swipe, down then up, from the middle and from the road: the feed's; nothing reaches the game.
  const stage = await page.getByTestId('stage').boundingBox();
  if (!stage) throw new Error('no stage');
  const scale = Math.min(stage.width / 360, stage.height / 640);
  const at = (x: number, y: number): Point => ({ x: Math.round(stage.x + (stage.width - 360 * scale) / 2 + x * scale), y: Math.round(stage.y + (stage.height - 640 * scale) / 2 + y * scale) });
  const roadAhead = at(230, 480);
  await swipe(page, 'down', { from: await stageCentre(page), distance: 160, durationMs: 300 });
  await swipe(page, 'up', { from: roadAhead, distance: 160, durationMs: 300 });
  expect(await inputs(page)).toEqual([]);
  expect(await runtime(page)).toMatchObject({ waiting: true, cardTime: 0, shining: false });
  // A finger held on the road ahead: the beam shines at it, the stones it reaches light up and hold, the moth hops on
  // them past its porch; the light drains while it shines.
  const holding = press(page, 3200, roadAhead);
  await expect.poll(async () => (await runtime(page)).shining).toBe(true);
  await expect.poll(async () => Number((await runtime(page)).litSolid)).toBeGreaterThan(0);
  expect(String((await runtime(page)).litThings)).toContain('stone');
  await holding;
  expect((await inputs(page)).map((i) => `${i.kind}:${(i as { phase?: string }).phase ?? ''}`)).toEqual(['hold:start', 'hold:end']);
  const after = await runtime(page);
  expect(after.landedOn).toBe('stone');
  expect(Number(after.battery)).toBeLessThan(100);
  expect(Number(after.trail)).toBeGreaterThan(0);
  // A thumb in the page: the beam pressed ahead of and below the moth as it comes down, lifted once it hops off; until a
  // firefly refills the light.
  await page.evaluate(() => {
    const el = document.querySelector<HTMLCanvasElement>('#stage');
    if (!el) return;
    const box = el.getBoundingClientRect();
    const k = Math.min(box.width / 360, box.height / 640);
    const spot = (y: number) => ({ clientX: box.left + (box.width - 360 * k) / 2 + 150 * k, clientY: box.top + (box.height - 640 * k) / 2 + Math.min(620, y) * k, pointerId: 13, isPrimary: true, pointerType: 'touch' });
    const w = window as unknown as { __sapGlowStop?: boolean };
    let holding: ReturnType<typeof spot> | null = null;
    const tick = () => {
      const r = window.__sapRuntime?.() ?? {};
      if (r.state !== 'playing') return;
      if (w.__sapGlowStop) {
        if (holding) el.dispatchEvent(new PointerEvent('pointerup', holding));
        return;
      }
      if (!holding && Number(r.heroVY) > -230) {
        holding = spot(Number(r.heroY) + 130);
        el.dispatchEvent(new PointerEvent('pointerdown', holding));
      } else if (holding && Number(r.heroVY) < -320) {
        el.dispatchEvent(new PointerEvent('pointerup', holding));
        holding = null;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await expect.poll(async () => Number((await runtime(page)).refills) > 0 || (await runtime(page)).state !== 'playing', { timeout: 30_000 }).toBe(true);
  expect(Number((await runtime(page)).refills)).toBeGreaterThan(0);
  await expect.poll(async () => (await messages(page)).some((m) => m.type === 'sap:score' && Number(m.score) > 20)).toBe(true);
  // The thumb lets go: the stones fade, the moth falls through the dark; the run is over with its metres.
  await page.evaluate(() => {
    (window as unknown as { __sapGlowStop?: boolean }).__sapGlowStop = true;
  });
  await expect(page.locator('body')).toHaveAttribute('data-state', 'over', { timeout: 15_000 });
  const over = (await messages(page)).find((m) => m.type === 'sap:over');
  expect(Number(over?.score)).toBeGreaterThan(20);
  expect(Number(over?.score)).toBe(Number((await runtime(page))['count:metres']));
  // On its own page a tap plays the day's road again, waiting on its start.
  await page.waitForTimeout(350);
  await tap(page, await stageCentre(page));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect.poll(async () => (await runtime(page)).retries).toBe(1);
  expect(await runtime(page)).toMatchObject({ waiting: true, battery: 100, score: 0, day: '2026-11-25' });
});

// v2.0 step 11 (`crvarnt`): the Control swap's pair (`fixtures/swap/`): the Run fixture's frog (`frog-runner`) and the same
// deck with its Tap → Jump swapped for Drag sideways → Aim (`frog-sling`, `swapControl`'s output: the card followed the
// verb and became an Aim card). Real fingers: the runner's tap jumps; the slingshot's tap does nothing, a vertical swipe is
// the feed's, and a sideways pull back and down launches the frog, which flies and is loaded again.
test('a Control swap turns the runner into a slingshot: the runner’s tap jumps; the same frog with Drag sideways → Aim is pulled back, let go and flies', async ({ page }) => {
  await page.goto(playUrl('swap/frog-runner'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect.poll(async () => (await runtime(page)).grounded).toBe(true);
  expect(await runtime(page)).toMatchObject({ cardKind: 'run', jumps: 0 });
  await tap(page, await stageCentre(page));
  await expect.poll(async () => Number((await runtime(page)).jumps)).toBe(1);

  await page.goto(playUrl('swap/frog-sling'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveTitle('Frog Hop · Swipe And Play');
  await expect.poll(async () => (await runtime(page)).grounded).toBe(true);
  const rest = await runtime(page);
  expect(rest).toMatchObject({ cardKind: 'aim', shots: 3, launches: 0, inFlight: false, jumps: 0 });
  // No Tap → Jump any more: a tap does nothing; a vertical swipe from the frog never reaches the game.
  const frog = await partAt(page, 'frog');
  expect(frog).not.toBeNull();
  await tap(page, frog!.point);
  await swipe(page, 'up', { from: frog!.point, distance: 140, durationMs: 300 });
  expect((await inputs(page)).map((i) => i.kind)).toEqual(['tap']);
  expect(await runtime(page)).toMatchObject({ jumps: 0, launches: 0, verbs: 0 });
  // The pull: sideways first (the input rule's claim), then back and down, let go.
  const scale = frog!.box.w / 64;
  const from = frog!.point;
  const back = { x: Math.round(from.x - 80 * scale), y: Math.round(from.y + 90 * scale) };
  await fingerPath(page, [from, { x: from.x - 24, y: from.y }, back, back], { steps: 6, stepMs: 20 });
  await expect.poll(async () => Number((await runtime(page)).launches)).toBe(1);
  const phases = (await inputs(page)).map((i) => `${i.kind}:${(i as { phase?: string }).phase ?? ''}`);
  expect(phases[1]).toBe('hdrag:start');
  expect(phases.at(-1)).toBe('hdrag:end');
  // It flies up and away from where it rested.
  await expect.poll(async () => Number((await runtime(page)).heroX) > Number(rest.heroX) + 60, { intervals: [40] }).toBe(true);
  // The shot ends and the frog is loaded again: two shots left.
  await expect.poll(async () => Number((await runtime(page)).shots), { timeout: 15_000 }).toBe(2);
  expect((await runtime(page)).inFlight).toBe(false);
});
