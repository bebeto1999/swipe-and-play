import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { swipe } from './helpers/gestures';
import { tapToPlay } from './helpers/card';
import { handOrder } from './helpers/order';
import { skipTaste } from './helpers/taste';
import { GUEST_KEY, skipWelcome } from './helpers/welcome';
import { livePreviews } from './helpers/clips';

// Event analytics from day one (step 16), on a phone. Every signal goes through one pipeline
// (`apps/web/src/events/`): stamped with the guest id and the session of the app open, validated,
// queued in IndexedDB, flushed in batches to a sink (the dev sink in dev). The proofs read the
// pipeline through its dev hook (`window.__sapEvents`) and the dev page (`/?events=1`). Each test
// sets `window.__sapEventsHold` before the app loads, so nothing flushes on its own and the queue can
// be read across navigations. Nothing here waits on a game's pacing: the first game ends on its own
// (the run closes as `over`) and the proofs wait for the states, not for times.

type SeenEvent = { v: number; id: string; at: number; who: string; session: string; game?: string; template?: string; name: string; data: Record<string, unknown> };
type EventsHook = {
  session: string;
  recent(): SeenEvent[];
  queued(): Promise<SeenEvent[]>;
  status(): { store: string; queued: number; auto: boolean };
};
declare global {
  interface Window {
    __sapEvents?: EventsHook;
    __sapEventsHold?: boolean;
  }
}

const READY_BUDGET_MS = 10_000;
const EVENT_MAX_BYTES = 300;
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: { id: string; title: string; template: string }[] }).games;
const game = (i: number) => {
  const entry = games[i];
  if (!entry) throw new Error(`no catalog game at ${i}`);
  return entry;
};

const active = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const activeTitle = (page: Page) => active(page).getByRole('heading', { level: 2 });
const activeHost = (page: Page) => page.locator('[data-active="true"] [data-testid="game-host"]');
const tracked = (page: Page) => page.evaluate(() => window.__sapEvents?.recent() ?? []);
const queued = (page: Page) => page.evaluate(() => window.__sapEvents?.queued() ?? Promise.resolve([] as SeenEvent[]));
const label = (e: { name: string; game?: string }) => (e.game ? `${e.name}:${e.game}` : e.name);
const labels = (events: SeenEvent[]) => events.map(label);
const guestId = async (page: Page) => (JSON.parse((await page.evaluate((key) => window.localStorage.getItem(key), GUEST_KEY)) ?? '{}') as { id?: string }).id;

/** The first of `wanted` that `seen` does not contain in that order (other events may come between), or null. */
function missingInOrder(seen: string[], wanted: string[]): string | null {
  let at = 0;
  for (const item of wanted) {
    const found = seen.indexOf(item, at);
    if (found < 0) return item;
    at = found + 1;
  }
  return null;
}

/** Nothing flushes on its own: the queue keeps every event for the proofs (dev only, see `events/app.ts`). */
async function holdEvents(page: Page) {
  await page.addInitScript(() => {
    window.__sapEventsHold = true;
  });
}

/** A thumb swipe over the feed (feed.spec's), far enough past the snap's halfway mark. */
async function swipeFeed(page: Page, direction: 'up' | 'down') {
  const box = await page.getByTestId('feed').boundingBox();
  if (!box) throw new Error('the feed has no box');
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * (direction === 'up' ? 0.65 : 0.2)) };
  await swipe(page, direction, { from, distance: Math.round(box.height * 0.6), steps: 16, durationMs: 240 });
}

// The catalog in hand order (step 17): the proofs name cards by their place in it; feed-order says so.
// Step 22: every game has a clip, so a card in preview holds its frame; these proofs are about the live
// preview (the fallback of every clip game), so every card previews live (`livePreviews`, helpers/clips.ts).
test.beforeEach(async ({ page }) => {
  await handOrder(page);
  await livePreviews(page);
});

test('playing through two cards logs, in order, app-open, impression, preview-watch, play-start, play-exit, impression, skip: in the hook and on the dev page', async ({ page }) => {
  test.setTimeout(60_000);
  await skipWelcome(page);
  await holdEvents(page);
  await page.goto('/');
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await expect.poll(() => tracked(page).then(labels)).toEqual(['app-open', 'feed-order', `impression:${game(0).id}`]);

  // The first card: a tap plays it (v2.0 step 10+), and the game ends on its own (the run closes as over).
  await tapToPlay(page, active(page));
  await expect(active(page).getByTestId('over')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => tracked(page).then((all) => all.some((e) => e.name === 'play-exit'))).toBe(true);

  // The second card: seen, then left without Play.
  await swipeFeed(page, 'up');
  await expect(activeTitle(page)).toHaveText(game(1).title);
  await expect.poll(() => tracked(page).then(labels)).toContain(`impression:${game(1).id}`);
  await swipeFeed(page, 'up');
  await expect(activeTitle(page)).toHaveText(game(2).title);
  await expect.poll(() => tracked(page).then(labels)).toContain(`skip:${game(1).id}`);

  const seen = await tracked(page);
  const order = labels(seen);
  const wanted = ['app-open', 'feed-order', `impression:${game(0).id}`, `preview-watch:${game(0).id}`, `play-start:${game(0).id}`, `play-exit:${game(0).id}`, `impression:${game(1).id}`, `skip:${game(1).id}`];
  expect(missingInOrder(order, wanted), order.join(' > ')).toBeNull();
  const of = (name: string, id = game(0).id) => seen.filter((e) => e.name === name && e.game === id);
  expect(order[0]).toBe('app-open');
  // Part 4a: the swipe-versus-grid test ended: no arm on app-open, no `variant` after it.
  expect(seen[0]?.data).toEqual({ visit: 'first', flow: 'taste-card' });
  expect(seen[1]?.data, 'the order of the session, before the first impression').toMatchObject({ algo: 'hand', mode: 'non-personalized', opening: 'variety', catalog: expect.stringMatching(/^[0-9a-f]{8}$/) });
  expect(of('impression')).toHaveLength(1);
  expect(of('impression')[0]).toMatchObject({ template: game(0).template, data: { position: 0 } });
  expect(of('preview-watch'), 'one watch for the visit, ended by Play').toHaveLength(1);
  expect(of('preview-watch')[0]?.data).toMatchObject({ kind: 'live', ended: 'play' });
  expect(of('play-start')).toHaveLength(1);
  expect(of('play-exit'), 'one exit per run').toHaveLength(1);
  expect(of('play-exit')[0]?.data).toMatchObject({ reason: 'over', score: expect.any(Number) });
  expect(of('skip'), 'a played card is no skip').toHaveLength(0);
  expect(of('impression', game(1).id)[0]?.data).toEqual({ position: 1, warm: true });
  expect(of('skip', game(1).id)[0]?.data).toMatchObject({ seconds: expect.any(Number) });

  // The envelope: the guest id, one session, unique ids, in time order, each under the byte budget.
  const who = await guestId(page);
  const session = await page.evaluate(() => window.__sapEvents?.session);
  for (const event of seen) {
    expect(event).toMatchObject({ v: 1, who, session });
    expect(Buffer.byteLength(JSON.stringify(event)), `${event.name} size`).toBeLessThanOrEqual(EVENT_MAX_BYTES);
  }
  expect(new Set(seen.map((e) => e.id)).size).toBe(seen.length);
  expect(seen.map((e) => e.at)).toEqual([...seen.map((e) => e.at)].sort((a, b) => a - b));
  const inQueue = await queued(page);
  expect(inQueue.map((e) => e.id), 'every event is queued, in order').toEqual(seen.map((e) => e.id));
  expect(await page.evaluate(() => window.__sapEvents?.status().store)).toBe('indexeddb');

  // The dev page lists them newest first, with the queue length; Flush now hands them to the dev sink.
  await page.goto('/?events=1');
  const rows = page.getByTestId('event-row');
  await expect(page.getByTestId('events-queued')).toHaveText(String(inQueue.length));
  await expect(rows).toHaveCount(inQueue.length);
  const listed = await rows.evaluateAll((items) => items.map((li) => ((li as HTMLElement).dataset.game ? `${(li as HTMLElement).dataset.name}:${(li as HTMLElement).dataset.game}` : ((li as HTMLElement).dataset.name ?? ''))));
  expect(missingInOrder([...listed].reverse(), wanted), listed.join(' < ')).toBeNull();
  await page.getByRole('button', { name: 'Flush now' }).click();
  await expect(page.getByTestId('events-flush')).toHaveText(new RegExp(`\\(manual\\): ${inQueue.length} sent, 0 left$`));
  await expect(page.getByTestId('events-queued')).toHaveText('0');
  await expect(rows, 'the sent events stay listed').toHaveCount(inQueue.length);
});

test('a reload keeps the queued events and opens as a return; the first card seen again is a return too', async ({ page }) => {
  await skipWelcome(page);
  await holdEvents(page);
  await page.goto('/');
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect.poll(() => queued(page).then(labels)).toEqual(['app-open', 'feed-order', `impression:${game(0).id}`]);
  const before = await queued(page);
  expect(before[0]?.data).toEqual({ visit: 'first', flow: 'taste-card' });

  await page.reload();
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect.poll(() => queued(page).then((all) => all.filter((e) => e.name === 'app-open').length)).toBe(2);
  await expect.poll(() => queued(page).then(labels)).toContain(`return:${game(0).id}`);
  const after = await queued(page);
  expect(after.slice(0, before.length).map((e) => e.id), 'the events of the first page, kept in order').toEqual(before.map((e) => e.id));
  const reopen = after.filter((e) => e.name === 'app-open')[1];
  expect(reopen?.data).toEqual({ visit: 'return', daysSince: 0, flow: 'taste-card' });
  expect(reopen?.who).toBe(before[0]?.who);
  expect(reopen?.session, 'a new session per app open').not.toBe(before[0]?.session);
  expect(after.find((e) => e.name === 'return')?.data).toEqual({ daysSince: 0 });
  expect(labels(after.slice(before.length))).toEqual(['app-open', 'feed-order', `impression:${game(0).id}`, `return:${game(0).id}`]);
  const orders = after.filter((e) => e.name === 'feed-order').map((e) => e.data.seed);
  expect(orders, 'one feed-order per app open; the reload keeps the tab session’s seed').toEqual([before[1]?.data.seed, before[1]?.data.seed]);
});

test('a first visit: app-open, then Play as guest on the welcome, then Home (it logs no impression); the Feed’s first card logs its own', async ({ page }) => {
  await skipTaste(page); // step 20: answered (skipped)
  await holdEvents(page);
  // The production landing (the beforeEach's feed hook taken off).
  await page.addInitScript(() => {
    delete window.__sapLanding;
  });
  await page.goto('/');
  await expect(page.getByTestId('welcome')).toBeVisible();
  await expect.poll(() => tracked(page).then(labels)).toEqual(['app-open']);
  await page.getByRole('button', { name: 'Play as guest' }).click();
  // Part 4a: every player lands on Home.
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.getByTestId('post').first()).toBeVisible();
  await expect.poll(() => tracked(page).then(labels)).toEqual(['app-open', 'welcome-play']);
  await page.getByTestId('tab-bar').getByRole('link', { name: 'Feed', exact: true }).click();
  await expect(activeTitle(page)).toBeVisible();
  const shown = await page.locator('li[data-active="true"]').getAttribute('data-game');
  await expect.poll(() => tracked(page).then(labels)).toContain(`impression:${shown}`);
  const all = labels(await tracked(page));
  expect(all.slice(0, 2)).toEqual(['app-open', 'welcome-play']);
  expect(all.filter((l) => l.startsWith('impression:')), 'Home logged none: the Feed’s first card is the first').toEqual([`impression:${shown}`]);
  expect(all).toContain('feed-order');
});
