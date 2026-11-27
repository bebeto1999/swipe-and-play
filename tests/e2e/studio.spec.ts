import { expect, test, type Frame, type Page } from '@playwright/test';
import { fingerPath, pinch, press, swipe, tap } from './helpers/gestures';
import { GAMES_ORIGIN } from './playwright.config';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 14a (`e2studi`), Studio on a phone: Your games' More door opens Studio; a starter card becomes the
// creator's game; the world is the game itself, paused on the v2 runtime over the inline route; a finger tap on the
// frog (aimed by the frame's own hit test, `__sapHit`) opens its sticker tray; a pill's choice (Falls → Bounces)
// restarts the world on the new deck at once and is kept on the device; Undo and Redo walk the JSON patches; the dials
// (Speed → Hectic) react and "Try it for 5 s" runs it at full pace; Play it plays the game full-screen on the v2
// runtime. Then a Lite runner made in Create opens in Studio as a copy, card by card, with the converter's notes.
// v2.0 step 14b: two fingers on the frog and the ground (CDP touch points) open "When Frog touches Ground…", a rule from
// the fixed list sticks on (and the tray's Touch "+" opens the same sheet); a one-finger vertical swipe on the world stays
// the page's scroll; teach by doing draws a path for the block (Walks a path, when you get close), traces the ground,
// says a line, and taps a beat onto the Beat card, each kept on the device.
// With `STUDIO_SHOTS=<dir>` the screens are saved there (the step's look check).

type Hit = { target: { kind: string; id?: string }; box: { x: number; y: number; w: number; h: number } } | null;
const READY_MS = 20_000;
const shots = process.env.STUDIO_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
// v2.0 step 29: `STEP29_SHOTS=<dir>` saves the dials' custom-value screens (`step29-*`).
const shots29 = process.env.STEP29_SHOTS;
const shot29 = async (page: Page, name: string) => {
  if (shots29) await page.screenshot({ path: `${shots29}/${name}.png` });
};

const inlineFrames = (page: Page): Frame[] => page.frames().filter((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`) && f.url().includes('game=inline'));
/** The world's frame once it runs a deck on the v2 runtime. */
async function worldFrame(page: Page): Promise<Frame> {
  let found: Frame | undefined;
  await expect
    .poll(
      async () => {
        for (const f of inlineFrames(page)) if ((await f.evaluate(() => document.body.dataset.runtime).catch(() => null)) === 'v2') found = f;
        return found !== undefined;
      },
      { timeout: READY_MS },
    )
    .toBe(true);
  return found as Frame;
}
const playersIn = (frame: Frame) => frame.evaluate(() => (window as unknown as { __sapGames?: number }).__sapGames ?? 0);

/** Where the thing `id` is drawn now (the middle of its box in the frame's own record), in page coordinates, if the finger lands on the world's tap layer there. */
async function thingAt(page: Page, frame: Frame, id: string): Promise<{ x: number; y: number } | null> {
  const host = await page.locator('[data-testid="studio-preview"] iframe').boundingBox();
  if (!host) return null;
  const box = await frame.evaluate((want) => {
    const parts = (window as unknown as { __sapParts?: () => Array<NonNullable<Hit>> }).__sapParts?.() ?? [];
    return parts.find((p) => p.target.kind === 'part' && p.target.id === want)?.box ?? null;
  }, id);
  if (!box) return null;
  // The middle first, then other spots of the box (a ground strip runs under the rail and off the screen).
  for (const [fx, fy] of [[0.5, 0.5], [0.3, 0.5], [0.15, 0.5], [0.7, 0.5]] as const) {
    const at = { x: host.x + box.x + box.w * fx, y: host.y + box.y + box.h * fy };
    if (at.x < host.x + 4 || at.x > host.x + host.width - 4 || at.y < host.y + 4 || at.y > host.y + host.height - 4) continue;
    const clear = await page.evaluate(([x, y]) => !!document.elementFromPoint(x as number, y as number)?.closest('[data-testid="studio-tap"]'), [at.x, at.y]);
    if (clear) return at;
  }
  return null;
}

/** A finger tap on the thing (it moves: aim again until its tray opens). */
async function tapThing(page: Page, frame: Frame, id: string) {
  await expect
    .poll(
      async () => {
        const at = await thingAt(page, frame, id);
        if (at) await tap(page, at);
        return page.getByTestId('tray-sheet').getAttribute('data-thing', { timeout: 1500 }).catch(() => null);
      },
      { timeout: READY_MS, intervals: [300, 600, 1000] },
    )
    .toBe(id);
}

const storedBody = (page: Page, thing: string) =>
  page.evaluate((id) => {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) ?? '';
      if (!key.startsWith('sap:studio:')) continue;
      const record = JSON.parse(localStorage.getItem(key) ?? '{}') as { decks?: Array<{ deck: { things: Array<{ id: string; body: { is: string } }> } }> };
      return record.decks?.[0]?.deck.things.find((t) => t.id === id)?.body.is ?? null;
    }
    return null;
  }, thing);

/** The Studio game on the device (the first, the one the test made). */
const storedDeck = (page: Page) =>
  page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) ?? '';
      if (!key.startsWith('sap:studio:')) continue;
      const record = JSON.parse(localStorage.getItem(key) ?? '{}') as { decks?: Array<{ deck: unknown }> };
      return (record.decks?.[0]?.deck ?? null) as null | {
        things: Array<{ id: string; body: { is: string; outline?: string }; moves?: { does: string; path?: string; play?: string }; touch?: Array<{ with: string; then: { do: string; line?: string }; other?: string }> }>;
        paths?: Array<{ id: string; points: Array<{ t: number; dx: number; dy: number }> }>;
        beats?: Array<{ id: string; taps: Array<{ t: number }> }>;
        cards: Array<{ moments?: Array<{ when: { on: string }; then: { do: string; line?: string } }> }>;
      };
    }
    return null;
  });
const thingIn = async (page: Page, id: string) => (await storedDeck(page))?.things.find((t) => t.id === id);

/** Opens a starter's game in Studio's world, paused on its first frame, and returns the world's frame. */
async function openStarter(page: Page, starter: string): Promise<Frame> {
  await page.goto(`/?create=1&studio=1&start=${starter}&debug=1`);
  await expect(page.getByTestId('studio-world')).toBeVisible();
  const frame = await worldFrame(page);
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  return frame;
}

/** Opens `thing`'s teach sheet (its chip, its tray, Teach it by doing). */
async function teachSheet(page: Page, thing: string) {
  await page.locator(`[data-testid="studio-thing"][data-thing="${thing}"]`).click();
  await page.getByTestId('tray-teach').click();
  await expect(page.getByTestId('teach-sheet')).toHaveAttribute('data-thing', thing);
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('Studio’s home: a starter card, tap the frog for its stickers, swap one, undo, the dials, play it on v2', async ({ page }) => {
  test.setTimeout(150_000);
  // v2.0 step 27: no More door (Studio is one ⋯ away from a game on Create's root); its home keeps its address.
  await page.goto('/?create=1&studio=1&debug=1');
  await expect(page.getByTestId('studio-home')).toBeVisible();
  await expect(page.getByTestId('studio-starter')).toHaveCount(8);
  await shot(page, 'studio-1-home');
  await page.locator('[data-testid="studio-starter"][data-starter="run-hop"]').click();

  // The world: the deck paused on the v2 runtime, the pill, the rail, Play it.
  await expect(page.getByTestId('studio-world')).toBeVisible();
  await expect(page.getByTestId('studio-pill')).toHaveText('Paused · tap anything to change it');
  const frame = await worldFrame(page);
  // It drew its first frame (the things where the card puts them) and holds still there.
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  await shot(page, 'studio-2-world');

  // A finger on the frog opens its tray: six rows, the canvas's pills, "Reads as".
  await tapThing(page, frame, 'frog');
  const tray = page.getByTestId('tray-sheet');
  await expect(tray.getByTestId('tray-row')).toHaveCount(6);
  await expect(tray.locator('[data-tray="control"] [data-testid="tray-pill"]')).toHaveText(['Tap → Jump', 'Hold → Float']);
  await expect(page.getByTestId('tray-reads')).toContainText('Frog is');
  await tray.locator('[data-tray="body"] [data-pill="is"]').click();
  await shot(page, 'studio-3-tray');

  // Falls → Bounces: a new player on the new deck, kept on the device.
  const before = await playersIn(frame);
  await tray.locator('[data-testid="tray-choice"][data-choice="bounces"]').click();
  await expect(tray.locator('[data-tray="body"] [data-pill="is"]')).toHaveText('Bounces');
  await expect.poll(() => playersIn(frame)).toBeGreaterThan(before);
  await expect.poll(() => storedBody(page, 'frog')).toBe('bounces');
  await page.getByTestId('tray-done').click();

  // Undo and Redo: one patch step each way.
  await page.getByTestId('studio-undo').click();
  await expect.poll(() => storedBody(page, 'frog')).toBe('falls');
  await page.getByTestId('studio-redo').click();
  await expect.poll(() => storedBody(page, 'frog')).toBe('bounces');

  // The dials: Hectic, then Try it for 5 s.
  await page.getByTestId('studio-feel').click();
  const dials = page.getByTestId('dials-sheet');
  await dials.locator('[data-dial="speed"] [data-word="hectic"]').click();
  await expect(dials.locator('[data-dial="speed"] [data-word="hectic"]')).toHaveAttribute('aria-pressed', 'true');
  // v2.0 step 29: the dashed "+" at Gravity's end opens a slider between the row's ends (0x to 3x); a value set is the
  // lime "Your own · 1.6x" pill, the deck's own number beside its nearest word; a word picked ends it.
  const gravity = dials.locator('[data-dial="gravity"]');
  await expect(gravity.getByTestId('dial-custom')).toHaveText('+');
  await shot29(page, 'step29-1-dial-row-plus');
  await gravity.getByTestId('dial-custom').click();
  const range = gravity.getByTestId('dial-range');
  await expect(range).toHaveAttribute('max', '3');
  await expect(gravity.getByTestId('dial-value')).toHaveText('1x');
  await shot29(page, 'step29-2-custom-open');
  await range.fill('1.6');
  await expect(gravity.getByTestId('dial-custom')).toHaveText('Your own · 1.6x');
  await expect(gravity.locator('[data-word][aria-pressed="true"]')).toHaveCount(0);
  await expect.poll(async () => ((await storedDeck(page)) as null | { dials?: Record<string, unknown> })?.dials).toMatchObject({ gravity: 'heavy', gravityX: 1.6 });
  await shot29(page, 'step29-3-your-own');
  // The cap: the slider cannot pass 3x; the runtime plays a deck past it at 3x (the unit tests), the validator says so.
  await range.fill('3');
  await expect(gravity.getByTestId('dial-custom')).toHaveText('Your own · 3x');
  await shot29(page, 'step29-4-capped');
  await gravity.locator('[data-word="normal"]').click();
  await expect(gravity.getByTestId('dial-custom')).toHaveText('+');
  await expect.poll(async () => ((await storedDeck(page)) as null | { dials?: Record<string, unknown> })?.dials?.gravityX).toBeUndefined();
  await dials.getByTestId('dials-try').click();
  await expect(page.getByTestId('studio-pill')).toHaveText('Trying it for 5 s');
  await shot(page, 'studio-4-dials');
  await expect(page.getByTestId('studio-pill')).toHaveText('Paused · tap anything to change it', { timeout: 10_000 });
  await dials.getByTestId('dials-close').click();

  // Play it: the game full-screen on the v2 runtime.
  await page.getByTestId('studio-play').click();
  await expect(page.getByTestId('studio-test')).toBeVisible();
  const played = page.getByTestId('studio-test').locator('iframe');
  await expect(played).toBeVisible();
  await expect
    .poll(async () => {
      for (const f of inlineFrames(page)) if ((await f.evaluate(() => document.body.dataset.runtime).catch(() => null)) === 'v2') return true;
      return false;
    }, { timeout: READY_MS })
    .toBe(true);
  await shot(page, 'studio-5-play');
});

test('a Lite runner opens in Studio as a copy with the converter’s notes', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-classic').click();
  await page.locator('[data-testid="pick-template"][data-template="runner"]').click();
  await expect(page.getByTestId('create-editor')).toBeVisible();
  await page.goto('/?create=1&studio=1&debug=1');
  await expect(page.getByTestId('studio-lite')).toHaveCount(1);
  await page.getByTestId('studio-lite').click();
  await expect(page.getByTestId('studio-world')).toBeVisible();
  await expect(page.getByTestId('studio-row-line')).toContainText('Run');
  await worldFrame(page);
  await expect(page.locator('[data-testid="studio-thing"]').first()).toBeVisible();
  await shot(page, 'studio-6-lite');
  // The Lite game is still in Your games, as it was, beside its Studio copy (v2.0 step 27: the world goes back to Create's root).
  await page.getByTestId('sub-back').first().click();
  await expect(page.locator('[data-testid="creation-row"][data-kind="studio"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="creation-row"][data-kind="lite"]')).toHaveCount(1);
});

test('pinch two things: two fingers on the frog and the ground make a rule, and the tray’s Touch "+" opens the same sheet', async ({ page }) => {
  test.setTimeout(150_000);
  const frame = await openStarter(page, 'run-hop');
  await shot(page, 'studio-14b-0-world');
  // The world's layer keeps a one-finger vertical drag the page's scroll (the input rule) and lets no pinch zoom the page.
  await expect(page.getByTestId('studio-tap')).toHaveCSS('touch-action', 'pan-y');

  // Two fingers, one on the frog and one on the ground: "When Frog touches Ground…".
  await expect
    .poll(
      async () => {
        const frog = await thingAt(page, frame, 'frog');
        const ground = await thingAt(page, frame, 'ground');
        if (frog && ground) await pinch(page, frog, ground);
        return page.getByTestId('rule-sheet').getAttribute('data-other', { timeout: 1500 }).catch(() => null);
      },
      { timeout: READY_MS, intervals: [300, 600, 1000] },
    )
    .toBe('ground');
  const sheet = page.getByTestId('rule-sheet');
  await expect(sheet).toHaveAttribute('data-thing', 'frog');
  await expect(sheet.getByRole('heading')).toHaveText('When Frog touches Ground…');
  await expect(sheet.locator('.rule__grid [data-testid="rule-effect"]')).toHaveText(['+1', 'Ouch', 'Bounce', 'Carry it', 'Open a door', 'Say a line', 'Go to a card', 'Win']);
  await expect(page.getByTestId('studio-hit')).toHaveCount(2);
  await shot(page, 'studio-14b-1-pinch');

  // Bounce, the ground stays; Try it plays it, Stick it on keeps it.
  await sheet.locator('[data-testid="rule-effect"][data-effect="bounce"]').click();
  await sheet.locator('[data-testid="rule-fate"][data-fate="stays"]').click();
  await expect(page.getByTestId('rule-reads')).toHaveText('Reads as: When Frog touches the ground: grounds bounce you off.');
  await sheet.getByTestId('rule-try').click();
  await expect(page.getByTestId('studio-pill')).toHaveText('Trying it for 5 s');
  await sheet.getByTestId('rule-stick').click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(async () => (await thingIn(page, 'frog'))?.touch?.find((r) => r.with === 'ground')).toEqual({ with: 'ground', then: { do: 'bounce' } });
  await expect(page.getByTestId('studio-pill')).toHaveText('Paused · tap anything to change it', { timeout: 10_000 });

  // The keyboard's way: the frog's tray, Touch "+", Coin: the same sheet; Say a line, typed.
  await page.locator('[data-testid="studio-thing"][data-thing="frog"]').click();
  const tray = page.getByTestId('tray-sheet');
  await expect(tray.locator('[data-tray="touch"] [data-testid="tray-pill"]')).toHaveText(['Coin → +1', 'Block → Ouch', 'Ground → Bounce']);
  await tray.locator('[data-tray="touch"] [data-testid="tray-add"]').click();
  await tray.locator('[data-testid="tray-choice"][data-choice="rule-coin"]').click();
  await expect(sheet).toHaveAttribute('data-other', 'coin');
  await sheet.locator('[data-testid="rule-effect"][data-effect="say"]').click();
  await sheet.getByTestId('rule-line').locator('input').fill('Shiny!');
  await expect(page.getByTestId('rule-reads')).toContainText('say “Shiny!”');
  await shot(page, 'studio-14b-2-rule-line');
  await sheet.getByTestId('rule-stick').click();
  await expect.poll(async () => (await thingIn(page, 'frog'))?.touch?.find((r) => r.with === 'coin')?.then).toEqual({ do: 'say', line: 'Shiny!' });

  // Undo takes it back: one patch step.
  await page.getByTestId('studio-undo').click();
  await expect.poll(async () => (await thingIn(page, 'frog'))?.touch?.find((r) => r.with === 'coin')?.then.do).toBe('count');

  // A one-finger vertical swipe on the world is the page's scroll, never a rule.
  const scroller = page.locator('[data-testid="studio-world"] .grid');
  await scroller.evaluate((el) => el.scrollTo({ top: 0 }));
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(0);
  const before = 0;
  const host = (await page.locator('[data-testid="studio-preview"] iframe').boundingBox())!;
  await swipe(page, 'up', { from: { x: host.x + host.width * 0.4, y: host.y + host.height * 0.6 }, distance: 200, restMs: 120 });
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(before);
  await expect(page.getByTestId('rule-sheet')).toHaveCount(0);
});

test('teach by doing: draw the block a path, trace the ground, say a line', async ({ page }) => {
  test.setTimeout(150_000);
  await openStarter(page, 'run-hop');
  const host = async () => (await page.locator('[data-testid="studio-preview"] iframe').boundingBox())!;

  // Draw a path: the block will do it when you get close.
  await teachSheet(page, 'block');
  const sheet = page.getByTestId('teach-sheet');
  await expect(sheet.getByTestId('teach-lesson')).toHaveText([/^Draw a path/, /^Trace the ground/, /^Record a reaction/, /^Say a line/]);
  await sheet.locator('[data-testid="teach-lesson"][data-lesson="path"]').click();
  await sheet.locator('[data-testid="teach-play"][data-play="near"]').click();
  await shot(page, 'studio-14b-3-teach');
  await sheet.getByTestId('teach-start').click();
  await expect(page.getByTestId('teach-bar')).toBeVisible();
  await expect(page.getByTestId('studio-pill')).toHaveText('Drag the block where it should go');
  await expect(page.getByTestId('studio-tap')).toHaveCSS('touch-action', 'none');
  await expect(page.getByTestId('teach-keep')).toBeDisabled();
  let box = await host();
  const loop = [
    { x: box.x + box.width * 0.5, y: box.y + box.height * 0.45 },
    { x: box.x + box.width * 0.7, y: box.y + box.height * 0.35 },
    { x: box.x + box.width * 0.8, y: box.y + box.height * 0.5 },
    { x: box.x + box.width * 0.6, y: box.y + box.height * 0.6 },
    { x: box.x + box.width * 0.45, y: box.y + box.height * 0.5 },
  ];
  await fingerPath(page, loop, { steps: 8, stepMs: 30, restMs: 120 });
  await expect(page.getByTestId('teach-trace')).toBeVisible();
  await expect(page.getByTestId('studio-pill')).toHaveText(/^A path of \d+ s\. Keep it, or drag again\.$/);
  await shot(page, 'studio-14b-4-path');
  await page.getByTestId('teach-keep').click();
  await expect(page.getByTestId('teach-bar')).toHaveCount(0);
  await expect.poll(async () => (await thingIn(page, 'block'))?.moves).toEqual({ does: 'patrols', path: 'path-block', play: 'near' });
  const path = (await storedDeck(page))?.paths?.find((p) => p.id === 'path-block');
  expect(path?.points[0]).toEqual({ t: 0, dx: 0, dy: 0 });
  expect(Math.max(...(path?.points ?? []).map((p) => p.dx))).toBeGreaterThan(40);
  await expect(page.getByTestId('studio-pill')).toHaveText('Paused · tap anything to change it', { timeout: 10_000 });

  // Trace the ground: a sideways drag low across the world is the floor.
  await teachSheet(page, 'ground');
  await sheet.locator('[data-testid="teach-lesson"][data-lesson="ground"]').click();
  await sheet.getByTestId('teach-start').click();
  await expect(page.getByTestId('studio-pill')).toHaveText('Drag sideways across the world: that is the floor');
  box = await host();
  const hills = [0.05, 0.25, 0.45, 0.65, 0.85].map((fx, i) => ({ x: box.x + box.width * fx, y: box.y + box.height * (i % 2 ? 0.8 : 0.88) }));
  await fingerPath(page, hills, { steps: 6, stepMs: 20, restMs: 120 });
  await expect(page.getByTestId('teach-trace')).toHaveAttribute('data-lesson', 'ground');
  await expect(page.getByTestId('studio-pill')).toHaveText('Keep the floor, or trace again.');
  await shot(page, 'studio-14b-5-ground');
  // Record again clears it; traced again, kept.
  await page.getByTestId('teach-again').click();
  await expect(page.getByTestId('teach-trace')).toHaveCount(0);
  await fingerPath(page, hills, { steps: 6, stepMs: 20, restMs: 120 });
  await page.getByTestId('teach-keep').click();
  await expect.poll(async () => (await thingIn(page, 'ground'))?.body.outline).toBe('ground-ground');
  await expect.poll(async () => (await storedDeck(page))?.paths?.find((p) => p.id === 'ground-ground')?.points.length ?? 0).toBeGreaterThan(4);
  await expect(page.getByTestId('studio-pill')).toHaveText('Paused · tap anything to change it', { timeout: 10_000 });
  await shot(page, 'studio-14b-6-ground-kept');

  // Say a line: the frog says it as its card starts.
  await teachSheet(page, 'frog');
  await sheet.locator('[data-testid="teach-lesson"][data-lesson="say"]').click();
  await sheet.getByTestId('teach-line').locator('input').fill('Hop to it!');
  await sheet.getByTestId('teach-start').click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(async () => (await storedDeck(page))?.cards[0]?.moments?.find((m) => m.when.on === 'start')?.then).toEqual({ do: 'say', line: 'Hop to it!' });
});

test('teach by doing: tap a beat onto the Beat card', async ({ page }) => {
  test.setTimeout(120_000);
  await openStarter(page, 'beat-tap');
  await teachSheet(page, 'drum');
  const sheet = page.getByTestId('teach-sheet');
  await sheet.locator('[data-testid="teach-lesson"][data-lesson="beat"]').click();
  await sheet.getByTestId('teach-start').click();
  await expect(page.getByTestId('studio-pill')).toHaveText('Tap the world in time');
  const box = (await page.locator('[data-testid="studio-preview"] iframe').boundingBox())!;
  const at = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.4 };
  for (let i = 0; i < 4; i += 1) {
    await tap(page, at);
    await page.waitForTimeout(260);
  }
  await expect(page.getByTestId('studio-pill')).toHaveText('4 taps. Keep it, or tap on.');
  await shot(page, 'studio-14b-7-beat');
  await page.getByTestId('teach-keep').click();
  await expect.poll(async () => (await storedDeck(page))?.beats?.find((b) => b.id === 'intro')?.taps.length).toBe(4);
  // A second in, on the grid moved by the thumb's own lag (`beatFromTaps`).
  const first = (await storedDeck(page))?.beats?.find((b) => b.id === 'intro')?.taps[0]?.t ?? 0;
  expect(Math.abs(first - 1000)).toBeLessThanOrEqual(125);
});

// v2.0 step 17 (`e2react`): Record a reaction. The world PLAYS from its card's start while the finger records (its runtime's
// card time runs on); three taps become when coins come (a spawner on the Run card plays them as a beat); a tap, a hold and
// a drag become the block's moves (a deck path); each kept on the device as one edit. Then the Hero tray's corrected line.
const cardTime = (frame: Frame) => frame.evaluate(() => Number((window as unknown as { __sapRuntime?: () => Record<string, unknown> }).__sapRuntime?.().cardTime ?? 0)).catch(() => 0);
type StoredSpawner = { id: string; thing: string; from: string; beat?: string; rhythm?: string; at?: { x: number; y: number }; cap: number };

test('record a reaction: taps as the world plays become when coins come; a tap, a hold and a drag the block’s moves', async ({ page }) => {
  test.setTimeout(150_000);
  const frame = await openStarter(page, 'run-hop');
  const host = async () => (await page.locator('[data-testid="studio-preview"] iframe').boundingBox())!;
  const world = page.getByTestId('studio-world');

  // The coin: Record a reaction, When coins come.
  await teachSheet(page, 'coin');
  const sheet = page.getByTestId('teach-sheet');
  await expect(sheet.getByTestId('teach-lesson')).toHaveText([/^Draw a path/, /^Trace the ground/, /^Record a reaction/, /^Say a line/]);
  await sheet.locator('[data-testid="teach-lesson"][data-lesson="react"]').click();
  await expect(sheet.getByTestId('teach-becomes')).toHaveText(['How the coin moves', 'When coins come']);
  await sheet.locator('[data-testid="teach-becomes"][data-becomes="spawn"]').click();
  await shot(page, 'step17-1-react-sheet');
  await sheet.getByTestId('teach-start').click();
  await expect(page.getByTestId('teach-bar')).toBeVisible();
  await expect(page.getByTestId('studio-tap')).toHaveCSS('touch-action', 'none');
  await expect(page.getByTestId('teach-keep')).toBeDisabled();
  // The game plays for it: the clock starts on the world's first frame and the card's time runs on.
  await expect(world).toHaveAttribute('data-recording', 'on', { timeout: READY_MS });
  const from = await cardTime(frame);
  await expect.poll(() => cardTime(frame), { timeout: 10_000 }).toBeGreaterThan(from + 0.3);
  await expect(page.getByTestId('studio-pill')).toHaveText('Tap, hold or drag as it plays');
  let box = await host();
  for (const fx of [0.3, 0.5, 0.7]) {
    await tap(page, { x: box.x + box.width * fx, y: box.y + box.height * 0.4 });
    await page.waitForTimeout(400);
  }
  // (Three presses. In dev the world's same-site frame shares the page's main thread while it plays, so a CDP tap's lift can
  // be handled late and read as a hold: the words are proved in the unit tests, here the count.)
  await expect(page.getByTestId('studio-pill')).toHaveText(/^(3 taps|3 holds|2 taps and a hold|A tap and 2 holds) in \d+ s\. Keep it, or record again\.$/);
  await expect(page.getByTestId('teach-trace')).toHaveAttribute('data-marks', '3');
  await shot(page, 'step17-2-recording');
  await page.getByTestId('teach-keep').click();
  await expect(page.getByTestId('teach-bar')).toHaveCount(0);
  const spawnerOf = async () => ((await storedDeck(page)) as null | { cards: Array<{ spawners?: StoredSpawner[] }> })?.cards[0]?.spawners?.find((s) => s.thing === 'coin');
  await expect.poll(spawnerOf).toEqual({ id: 'coin-come', thing: 'coin', from: 'right', at: { x: 0, y: 440 }, beat: 'rhythm-coin', cap: 4 });
  const rhythm = (await storedDeck(page))?.beats?.find((b) => b.id === 'rhythm-coin')?.taps.map((t) => t.t) ?? [];
  expect(rhythm).toHaveLength(3);
  // In the card's own time, about as far apart as the taps were (a sixteenth's grid).
  expect(rhythm[1]! - rhythm[0]!).toBeGreaterThanOrEqual(250);
  expect(rhythm[2]! - rhythm[1]!).toBeGreaterThanOrEqual(250);
  // The world shows what it learned for five seconds, then holds still again.
  await expect(page.getByTestId('studio-pill')).toHaveText('Paused · tap anything to change it', { timeout: 10_000 });

  // The block: a tap, a hold and a drag become how it moves.
  await teachSheet(page, 'block');
  await sheet.locator('[data-testid="teach-lesson"][data-lesson="react"]').click();
  await sheet.locator('[data-testid="teach-becomes"][data-becomes="moves"]').click();
  await sheet.getByTestId('teach-start').click();
  await expect(world).toHaveAttribute('data-recording', 'on', { timeout: READY_MS });
  box = await host();
  await tap(page, { x: box.x + box.width * 0.35, y: box.y + box.height * 0.45 });
  await page.waitForTimeout(300);
  await press(page, 500, { x: box.x + box.width * 0.6, y: box.y + box.height * 0.4 });
  await page.waitForTimeout(300);
  const slide = [0.6, 0.7, 0.8].map((fx) => ({ x: box.x + box.width * fx, y: box.y + box.height * 0.55 }));
  await fingerPath(page, slide, { steps: 8, stepMs: 30, restMs: 120 });
  await expect(page.getByTestId('studio-pill')).toHaveText(/^(A tap, a hold|2 holds) and a drag in \d+ s\. Keep it, or record again\.$/);
  await shot(page, 'step17-3-moves');
  await page.getByTestId('teach-keep').click();
  await expect(page.getByTestId('teach-bar')).toHaveCount(0);
  await expect.poll(async () => (await thingIn(page, 'block'))?.moves).toEqual({ does: 'patrols', path: 'path-block' });
  const path = (await storedDeck(page))?.paths?.find((p) => p.id === 'path-block');
  expect(path?.points[0]).toEqual({ t: 0, dx: 0, dy: 0 });
  expect(Math.max(...(path?.points ?? []).map((p) => p.dx))).toBeGreaterThan(40);
  // The hold kept its spot: two points at the same offset half a second apart.
  const held = (path?.points ?? []).filter((p, i, all) => i > 0 && p.dx === all[i - 1]!.dx && p.dy === all[i - 1]!.dy && p.t - all[i - 1]!.t >= 400);
  expect(held.length).toBeGreaterThan(0);
  await expect(page.getByTestId('studio-pill')).toHaveText('Paused · tap anything to change it', { timeout: 10_000 });

  // The Hero tray's line says the age rule truly.
  await page.locator('[data-testid="studio-thing"][data-thing="frog"]').click();
  await page.getByTestId('tray-picture').click();
  const pictures = page.getByTestId('picture-sheet');
  await expect(pictures).toContainText('Draw it, or pick one from the pack. Under 13, drawings stay on this device; from 13, they’re checked before they’re shared.');
  await expect(pictures).not.toContainText('any age');
  await shot(page, 'step17-4-picture-line');
});

// v2.0 step 14c: the deck row (screen D), the rule cards' timeline (screen 6) and Modes, on the phone.
const runtimeCard = (frame: Frame) => frame.evaluate(() => (window as unknown as { __sapRuntime?: () => Record<string, unknown> }).__sapRuntime?.().card ?? null).catch(() => null);
type StoredCard = { id: string; kind: string; dials?: Record<string, string>; moments?: Array<{ when: unknown; then: unknown; every?: boolean }> };
const storedCards = async (page: Page): Promise<StoredCard[]> => ((await storedDeck(page)) as null | { cards: StoredCard[] })?.cards ?? [];

test('the deck row: a card picked plays in the world, one added, moved and taken out, its own dials', async ({ page }) => {
  test.setTimeout(150_000);
  const frame = await openStarter(page, 'mixed-frog');
  const row = page.getByTestId('deck-row');
  await row.scrollIntoViewIfNeeded();
  await expect(row.getByTestId('deck-card')).toHaveText(['1Run', '2Ask', '3Arena', '4Tell']);
  await expect(row.getByTestId('deck-arrow')).toHaveText(['→homework eaten reaches 10', '→right answers reach 3', '→survive 30 s']);
  await expect(page.getByTestId('deck-heading')).toHaveText('Card 1 of 4 · Run');
  await shot(page, 'studio-14c-1-deck-row');

  // Card 3: the world plays the deck from the arena (the row rotated to it), paused on its first frame.
  await row.locator('[data-testid="deck-card"][data-card="arena"]').click();
  await expect(page.getByTestId('deck-heading')).toHaveText('Card 3 of 4 · Arena');
  await expect.poll(() => runtimeCard(frame), { timeout: READY_MS }).toBe('arena');
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });

  // Add a card after it: a Beat card, picked and shown.
  await page.getByTestId('deck-add').click();
  const add = page.getByTestId('add-sheet');
  await expect(add.getByTestId('add-kind')).toHaveCount(7);
  await expect(page.getByTestId('add-room')).toHaveText('4 of 50 cards');
  await shot(page, 'studio-14c-2-add-card');
  await add.locator('[data-kind="beat"]').click();
  await expect(add).toHaveCount(0);
  await expect(page.getByTestId('deck-heading')).toHaveText('Card 4 of 5 · Beat');
  await expect.poll(async () => (await storedCards(page)).map((c) => c.kind)).toEqual(['run', 'ask', 'arena', 'beat', 'tell']);
  await expect.poll(() => runtimeCard(frame), { timeout: READY_MS }).toBe('beat');

  // Tap it again: its sheet. Move it earlier, then take it out.
  await row.locator('[data-testid="deck-card"][data-card="beat"]').click();
  const sheet = page.getByTestId('card-sheet');
  await expect(sheet.getByRole('heading')).toHaveText('Card 4 of 5 · Beat');
  await shot(page, 'studio-14c-3-card');
  await sheet.getByTestId('card-earlier').click();
  await expect.poll(async () => (await storedCards(page)).map((c) => c.kind)).toEqual(['run', 'ask', 'beat', 'arena', 'tell']);
  await sheet.getByTestId('card-take-out').click();
  await expect.poll(async () => (await storedCards(page)).map((c) => c.id)).toEqual(['run', 'ask', 'arena', 'tell']);
  await expect(page.getByTestId('deck-heading')).toHaveText('Card 3 of 4 · Arena');

  // The dials for the quiz alone: Night on card 2, the other cards as they were.
  await row.locator('[data-testid="deck-card"][data-card="ask"]').click();
  await page.getByTestId('studio-feel').click();
  const dials = page.getByTestId('dials-sheet');
  await expect(dials.getByTestId('dials-scope-card')).toHaveAttribute('aria-pressed', 'true');
  await dials.locator('[data-dial="timeOfDay"] [data-word="night"]').click();
  await expect.poll(async () => (await storedCards(page))[1]?.dials).toEqual({ timeOfDay: 'night' });
  await shot(page, 'studio-14c-4-card-dials');
  expect((await storedCards(page))[0]?.dials).toBeUndefined();
});

test('the rule cards’ timeline: a new rule card from the fixed list, tried and stuck on; a mode and its switch', async ({ page }) => {
  test.setTimeout(150_000);
  await openStarter(page, 'mixed-frog');
  await page.getByTestId('deck-rules').click();
  const rules = page.getByTestId('rules-sheet');
  await expect(rules.getByRole('heading')).toHaveText('Rules · 3 of 12 cards');
  await expect(rules.getByTestId('moment-row')).toHaveText(['0:15At 15 s, everything gets faster.', 'Any timeWhen homework eaten reaches 10, go to the test.', 'Any timeWhen lives reach 0, you lose.']);
  await shot(page, 'studio-14c-5-rules');

  // When homework eaten reaches 5, night falls, every time.
  await rules.getByTestId('rules-add').click();
  const moment = page.getByTestId('moment-sheet');
  await moment.locator('[data-testid="moment-when"][data-trigger="count"]').click();
  await moment.locator('[data-row="count"] [data-testid="moment-when-row-value"][data-value="homework"]').click();
  await moment.locator('[data-row="reaches"] [data-testid="moment-when-row-value"][data-value="5"]').click();
  await moment.locator('[data-testid="moment-then"][data-effect="sky"]').click();
  await moment.locator('[data-testid="moment-often"][data-often="every"]').click();
  await expect(page.getByTestId('moment-reads')).toHaveText('Reads as: When homework eaten reaches 5, night falls, every time.');
  await shot(page, 'studio-14c-6-rule-card');
  await moment.getByTestId('moment-try').click();
  await expect(page.getByTestId('studio-pill')).toHaveText('Trying it for 5 s');
  await moment.getByTestId('moment-stick').click();
  await expect.poll(async () => (await storedCards(page))[0]?.moments?.at(-1)).toEqual({ when: { on: 'count', count: 'homework', reaches: 5 }, then: { do: 'sky', to: 'night' }, every: true });
  await expect(rules.getByRole('heading')).toHaveText('Rules · 4 of 12 cards');
  await rules.getByTestId('rules-close').click();
  await expect(page.getByTestId('studio-pill')).toHaveText('Paused · tap anything to change it', { timeout: 10_000 });

  // Modes: the frog's tray, a new Angry mode (a size up), a body of its own, a rule card that switches to it.
  await page.locator('[data-testid="studio-thing"][data-thing="frog"]').click();
  const tray = page.getByTestId('tray-sheet');
  await expect(tray.getByTestId('tray-mode')).toHaveText(['Hat']);
  await tray.getByTestId('tray-mode-add').click();
  await tray.locator('[data-testid="tray-choice"][data-choice="mode-angry"]').click();
  const mode = page.getByTestId('mode-sheet');
  await expect(mode.getByRole('heading')).toHaveText('Frog’s Angry mode');
  await mode.locator('[data-tray="body"] [data-testid="mode-pill"]').click();
  await mode.locator('[data-testid="mode-choice"][data-choice="falls"]').click();
  await expect(page.getByTestId('mode-reads')).toContainText('In its Angry mode: Frog');
  await shot(page, 'studio-14c-7-mode');
  await mode.getByTestId('mode-switch').click();
  await expect(page.getByTestId('moment-reads')).toHaveText('Reads as: At 30 s, the frog gets angry.');
  await page.getByTestId('moment-stick').click();
  await expect.poll(async () => (await storedCards(page))[0]?.moments?.at(-1)).toEqual({ when: { on: 'time', seconds: 30 }, then: { do: 'mode', thing: 'frog', mode: 'angry' } });
  const frog = async () => ((await storedDeck(page)) as null | { things: Array<{ id: string; modes?: Array<{ id: string }> }> })?.things.find((t) => t.id === 'frog');
  await expect.poll(async () => (await frog())?.modes?.map((m) => m.id)).toEqual(['hat', 'angry']);
});
