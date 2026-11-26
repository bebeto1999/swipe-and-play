import { expect, test, type Page } from '@playwright/test';
import { tap } from './helpers/gestures';
import { GAMES_ORIGIN, WEB_ORIGIN } from './playwright.config';

// v2.0 step 13 (`e2conv0`): the v2 switch. With it on (`?v2=1`, honoured by a dev page only; a production build turns it
// on only when built with `VITE_SAP_V2_CONVERTED=1`), the player page converts a v1 catalog game as it loads it and plays
// it on the v2 runtime under the same URL and id; without it, the same URL plays on v1 as before. `body[data-runtime]`
// says which; `window.__sapConverted()` (debug=1) lists what did not carry across. The replay of every converted catalog
// game is proved to the tick by the unit golden (`tools/convert`); here the route, the bridge and a real finger.

type Snapshot = Record<string, number | boolean | string>;
type ReplayLog = { seed: number; ticks: number; log: Array<{ tick: number; input: { kind: string } }> };
declare global {
  interface Window {
    __sapRuntime?: () => Snapshot;
    __sapReplay?: () => ReplayLog;
    __sapConverted?: () => Array<{ key: string; text: string }> | null;
  }
}

const playUrl = (id: string, extra: string) => `${GAMES_ORIGIN}/play/?game=${encodeURIComponent(`${WEB_ORIGIN}/catalog/${id}.json`)}&debug=1${extra}`;
const runtime = (page: Page): Promise<Snapshot> => page.evaluate(() => window.__sapRuntime?.() ?? {});

const ONE_A_TEMPLATE = [
  { id: 'dune-dash', kind: 'run', title: 'Dune Dash' },
  { id: 'neon-metronome', kind: 'beat', title: 'Neon Metronome' },
  { id: 'backyard-hoops', kind: 'aim', title: 'Backyard Hoops' },
  { id: 'planet-pop-quiz', kind: 'ask', title: 'Planet Pop Quiz' },
  { id: 'lighthouse-key', kind: 'tell', title: 'The Lighthouse Key' },
] as const;

test('with the switch on, a catalog game of every template plays converted on the v2 runtime, the same title and URL', async ({ page }) => {
  for (const game of ONE_A_TEMPLATE) {
    await page.goto(playUrl(game.id, '&mode=play&v2=1'));
    await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
    await expect(page.locator('body')).toHaveAttribute('data-runtime', 'v2');
    await expect(page.locator('body')).toHaveAttribute('data-converted', '1');
    await expect(page).toHaveTitle(`${game.title} · Swipe And Play`);
    await expect.poll(async () => Number((await runtime(page)).tick)).toBeGreaterThan(20);
    expect((await runtime(page)).cardKind, game.id).toBe(game.kind);
    const notes = await page.evaluate(() => window.__sapConverted?.() ?? null);
    expect(Array.isArray(notes), game.id).toBe(true);
  }
});

test('a converted runner on v2: a finger’s tap is the hero’s jump, and the run keeps its input log for a replay', async ({ page }) => {
  await page.goto(playUrl('dune-dash', '&mode=play&v2=1'));
  await expect(page.locator('body')).toHaveAttribute('data-runtime', 'v2');
  await expect.poll(async () => Number((await runtime(page)).tick)).toBeGreaterThan(10);
  expect(Number((await runtime(page)).jumps)).toBe(0);
  await tap(page);
  await expect.poll(async () => Number((await runtime(page)).jumps)).toBe(1);
  const replay = await page.evaluate(() => window.__sapReplay?.());
  expect(replay?.log.some((e) => e.input.kind === 'tap')).toBe(true);
  // The converted deck laid its track: crates and coins come in on the beat.
  await expect.poll(async () => Number((await runtime(page)).spawned), { timeout: 15_000 }).toBeGreaterThan(0);
});

test('with the switch off (no v2=1), the same URL plays on the v1 player as before', async ({ page }) => {
  await page.goto(playUrl('dune-dash', '&mode=play'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page.locator('body')).toHaveAttribute('data-runtime', 'v1');
  await expect(page.locator('body')).not.toHaveAttribute('data-converted', '1');
  expect(await page.evaluate(() => typeof window.__sapRuntime)).toBe('undefined');
  expect(await page.evaluate(() => (window.__sapConverted ? window.__sapConverted() : 'missing'))).toBeNull();
});
