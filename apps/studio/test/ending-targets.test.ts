/**
 * The AI's ending on BOTH export targets, in a real browser, with the real engine build (the owner,
 * 2026-12-14: "make sure the AI end game will not conflict if someone is making a game to export for other
 * platforms or just as HTML").
 *
 * A small game is built the way every AI game is (buildProjectFromPlan: Menu, Play, Results; the play scene
 * goes to the Results scene) and exported twice, exactly as the studio does:
 *
 *   (a) the plain HTML file (bundle.ts assembleHtml: one file, no SDK, for any site or platform): the game
 *       reaches its Results scene, shows it with the score and Play again, Play again starts a new round,
 *       and nothing on the page is a feed;
 *   (b) the Swipe & Play feed build (swipeandplay.ts assembleSapFiles: the files of the zip): in play the
 *       host's `over` is called once with the score when the game goes to its Results scene, which never
 *       loads; a new start is a new run; in a preview nothing is reported and the demo starts again;
 *
 * and the same twice more for a game whose SCRIPT also calls game.feed.over(): exactly one `over` in the
 * feed, and nothing odd in the plain HTML file (there the call does nothing).
 *
 * Needs the engine's runtime build (packages/mminer/dist-runtime: `npm run build:runtime -w @sap/mminer`,
 * part of the root `npm run build`) and Playwright's Chromium, as tools/sap-check's tests do. Skipped when
 * the runtime has not been built; a runtime built before this change fails here (the Results scene loads
 * in the feed and no `over` comes): build it again.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, devices, type Browser, type Page } from '@playwright/test';
import type { Project } from '@sap/mminer/core/schema';
import { assembleHtml, exportOptions, projectForExport } from '@sap/mminer/export/bundle';
import { assembleSapFiles, endsRuns, sapChecks } from '@sap/mminer/export/swipeandplay';
import { buildProjectFromPlan, planElement, planRule, planScene, step, type GamePlan, type PlanScreen } from '@/ai/game-plan';
import { hasNoEnding } from '@/ai/game-maker';

const RUNTIME_FILE = fileURLToPath(new URL('../../../packages/mminer/dist-runtime/mminer-runtime.js', import.meta.url));
const built = existsSync(RUNTIME_FILE);
const STALE = 'the engine runtime in packages/mminer/dist-runtime is older than this change: run npm run build:runtime -w @sap/mminer';

// ---------- the game: what the AI's builder makes ----------

const hud = (name: string, text: string): PlanScreen => ({ name, kind: 'hud', pausesGame: false, background: null, elements: [planElement('text', { text, anchor: 'top' })] });
const tick = [
  planRule('New round', [step('sceneStart')], [step('setVar', { name: 'score', value: 0 })]),
  planRule('Points', [step('every', { seconds: 0.25 })], [step('addVar', { name: 'score', value: 1 })]),
];
function plan(kind: 'rule' | 'script'): GamePlan {
  return {
    title: 'Ending proof', pitch: 'Three points and the round is over.', howToPlay: ['Wait.'], mode: '2d',
    ui: { theme: 'clean', primary: null, accent: null },
    variables: [{ name: 'score', value: 0, saved: false }],
    screens: [hud('Play HUD', 'Points {score}'), hud('Results HUD', 'Final {score}')],
    scenes: [
      planScene('Menu', 'menu'),
      planScene('Play', 'play', {
        hud: ['Play HUD'],
        rules: kind === 'rule'
          ? [...tick, planRule('Round over', [step('varChanged', { name: 'score' }), step('varCompare', { name: 'score', op: 'gte', value: 3 })], [step('goToScene', { scene: 'Results' })])]
          : tick,
      }),
      planScene('Results', 'results', { hud: ['Results HUD'] }),
    ],
    // The script variant ends the round itself and ALSO reports it to the feed, as the AI is allowed to.
    scripts: kind === 'script' ? [{
      name: 'Ender', scene: 'Play', attachTo: [], about: 'Ends the round at three points.', settings: [],
      source: 'behaviour("Ender", { update(me, game) { if (!this.done && game.get("score") >= 3) { this.done = true; game.feed.over(game.get("score")); game.goToScene("Results"); } } });',
    }] : [],
    notes: [],
  };
}

function made(kind: 'rule' | 'script'): Project {
  const result = buildProjectFromPlan(plan(kind));
  expect(result.issues).toEqual([]);
  expect(hasNoEnding(result)).toBe(false);
  return result.project;
}

// ---------- the two exports ----------

/** The feed's SDK as the engine uses it (SapLike), recording every call: the host's side of the build. */
const FAKE_SDK = `
window.__calls = [];
window.SAP = {
  sound: true,
  ready: function (o) { window.__calls.push(['ready', o]); },
  onMode: function (fn) { window.__mode = fn; },
  onPause: function () {}, onResume: function () {}, onSound: function () {},
  score: function (n) { window.__calls.push(['score', n]); },
  over: function (n) { window.__calls.push(['over', n]); },
  event: function (name, data) { window.__calls.push(['event', name, data]); },
  firstFrame: function () { window.__calls.push(['firstFrame']); },
  safeArea: function () { return { top: 0, right: 0, bottom: 0, left: 0 }; },
};
`;
const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', woff: 'font/woff' };

let browser: Browser;
const pages: Page[] = [];
async function open(origin: string, files: Record<string, Uint8Array | string>): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await context.newPage();
  pages.push(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(`${origin}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\//, '') || 'index.html';
    const body = files[path];
    if (body === undefined) { await route.fulfill({ status: 404, body: '' }); return; }
    await route.fulfill({ status: 200, contentType: TYPES[path.split('.').pop() ?? ''] ?? 'application/octet-stream', body: typeof body === 'string' ? body : Buffer.from(body) });
  });
  await page.goto(`${origin}/index.html`);
  return { page, errors };
}

type W = { mminer?: { game: { started: boolean; held: boolean; paused: boolean; scene?: { name: string }; feed: { mode: string | null } | null; vars: Map<string, unknown>; goToScene(n: string): void } | null }; __calls: Array<[string, ...unknown[]]>; __mode(m: string, i: { restart: boolean }): void; SAP?: unknown };
const sceneOf = (page: Page) => page.evaluate(() => (window as unknown as W).mminer?.game?.scene?.name ?? null);
const calls = (page: Page, kind: string) => page.evaluate((k) => (window as unknown as W).__calls.filter((c) => c[0] === k), kind);
const untilScene = (page: Page, name: string) => page.waitForFunction((n) => (window as unknown as W).mminer?.game?.scene?.name === n, name, { timeout: 20_000 });
const untilCall = (page: Page, kind: string, count = 1) => page.waitForFunction(([k, n]) => ((window as unknown as W).__calls ?? []).filter((c) => c[0] === k).length >= (n as number), [kind, count] as const, { timeout: 20_000 });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function plainHtml(project: Project) {
  const shipped = projectForExport(project);
  const options = exportOptions(shipped);
  const html = assembleHtml(shipped, { runtime: readFileSync(RUNTIME_FILE, 'utf8'), blobs: {}, options });
  // One file and nothing of a feed in it: no feed target, no SDK or any other file loaded beside it.
  expect(options.target).toBeUndefined();
  expect(/<script[^>]*\ssrc=/.test(html)).toBe(false);
  return open('http://plain-html.test', { 'index.html': html });
}

async function feedBuild(project: Project) {
  const files = assembleSapFiles(project, { runtime: readFileSync(RUNTIME_FILE, 'utf8'), sdk: FAKE_SDK, assets: {} });
  expect(Object.keys(files)).toEqual(expect.arrayContaining(['index.html', 'game.js', 'game.css', 'runtime.js', 'sap-sdk.js', 'swipeandplay.json']));
  const opened = await open('http://feed-build.test', files);
  await untilCall(opened.page, 'ready');
  return opened;
}

/** The feed starts the build in a mode, as its tap (play) or its card (preview) does. */
async function start(page: Page, mode: 'play' | 'preview', restart = false) {
  const frames = (await calls(page, 'firstFrame')).length;
  await page.evaluate(([m, r]) => (window as unknown as W).__mode(m as string, { restart: r as boolean }), [mode, restart] as const);
  await untilCall(page, 'firstFrame', frames + 1);
}

describe.skipIf(!built)('the AI\'s ending on both export targets, in a real browser', () => {
  beforeAll(async () => { browser = await chromium.launch(); }, 120_000);
  afterAll(async () => { await browser?.close(); });

  it('the built game ends, by the publish step\'s own check, with no feed code in it', () => {
    const p = made('rule');
    expect(endsRuns(p)).toBe(true);
    expect(sapChecks(p).filter((c) => c.level === 'error')).toEqual([]);
    expect(sapChecks(p).some((c) => /never ends/.test(c.text))).toBe(false);
    expect(JSON.stringify(p)).not.toMatch(/feed\.over|endRun/);
  });

  it('(a) plain HTML: reaches the Results scene, shows it, Play again restarts, and nothing depends on a feed', async () => {
    const { page, errors } = await plainHtml(made('rule'));
    await untilScene(page, 'Menu');
    await button(page, 'Play').click();                     // the Play button the builder gives every menu
    await untilScene(page, 'Results');                      // by itself: three points, then the rule goes there
    expect(await page.getByText('Final 3', { exact: true }).isVisible()).toBe(true);
    expect(await button(page, 'Play again').isVisible()).toBe(true);
    // No feed anywhere on the page: no SDK object, no feed controller, the built-in feed mode is empty.
    expect(await page.evaluate(() => { const w = window as unknown as W; return { sap: typeof w.SAP, feed: w.mminer!.game!.feed, mode: w.mminer!.game!.vars.get('feedMode'), paused: w.mminer!.game!.paused }; }))
      .toEqual({ sap: 'undefined', feed: null, mode: '', paused: false });
    // Play again: a new round from zero, and it ends the same way again.
    await button(page, 'Play again').click();
    await untilScene(page, 'Play');
    await untilScene(page, 'Results');
    expect(await page.getByText('Final 3', { exact: true }).isVisible()).toBe(true);
    // And back to the menu.
    await button(page, 'Menu').click();
    await untilScene(page, 'Menu');
    expect(errors).toEqual([]);
  }, 120_000);

  it('(b) feed, play: going to the Results scene calls the host\'s over once with the score; a new start is a new run', async () => {
    const { page, errors } = await feedBuild(made('rule'));
    expect(await page.evaluate(() => (window as unknown as W).mminer!.game!.held)).toBe(true);   // waits for the feed
    await start(page, 'play');
    // In the feed the run starts straight in the game: the builder names the play scene as "Play in" (no menu, no button).
    expect(await sceneOf(page)).toBe('Play');
    expect(await button(page, 'Play').count()).toBe(0);
    await untilCall(page, 'over');
    expect(await calls(page, 'over'), STALE).toEqual([['over', 3]]);
    expect((await calls(page, 'score')).map((c) => c[1])).toEqual([0, 1, 2, 3]);
    // The Results scene never loads in the feed (its end card takes over), and the play scene stands still.
    await page.waitForTimeout(1500);
    expect(await sceneOf(page)).toBe('Play');
    expect(await page.evaluate(() => { const g = (window as unknown as W).mminer!.game!; return { paused: g.paused, score: g.vars.get('score') }; })).toEqual({ paused: true, score: 3 });
    expect(await calls(page, 'over')).toHaveLength(1);
    expect(await button(page, 'Play again').count()).toBe(0);

    // The feed's Play again: a fresh run, with its own single over.
    await start(page, 'play', true);
    expect(await sceneOf(page)).toBe('Play');
    await untilCall(page, 'over', 2);
    await page.waitForTimeout(800);
    expect(await calls(page, 'over')).toEqual([['over', 3], ['over', 3]]);
    expect(errors).toEqual([]);
  }, 120_000);

  it('(b) feed, preview: nothing is reported and the demo starts again', async () => {
    const { page, errors } = await feedBuild(made('rule'));
    await start(page, 'preview');
    // The card's preview starts in the game too (the play scene), and takes no touches.
    expect(await sceneOf(page)).toBe('Play');
    const scoreIs = (ok: 'high' | 'low') => page.waitForFunction((want) => {
      const n = Number((window as unknown as W).mminer!.game!.vars.get('score') ?? 0);
      return want === 'high' ? n >= 2 : n <= 1;
    }, ok, { timeout: 30_000 });
    await scoreIs('high');                                  // the round runs by itself...
    await scoreIs('low');                                   // ...three points, the round is over, and the demo starts again
    expect(await sceneOf(page)).toBe('Play');
    expect(await page.evaluate(() => (window as unknown as W).mminer!.game!.feed!.mode)).toBe('preview');
    // Round again: it loops, as often as it is watched.
    await scoreIs('high');
    await scoreIs('low');
    expect(await calls(page, 'over')).toEqual([]);
    expect(await calls(page, 'score')).toEqual([]);
    expect(errors).toEqual([]);
  }, 120_000);

  it('a script that ALSO calls game.feed.over(): exactly one over in the feed', async () => {
    const p = made('script');
    expect(endsRuns(p)).toBe(true);
    const { page, errors } = await feedBuild(p);
    await start(page, 'play');
    await untilCall(page, 'over');
    await page.waitForTimeout(1500);
    expect(await calls(page, 'over')).toEqual([['over', 3]]);
    expect(await sceneOf(page), STALE).toBe('Play');
    expect(errors).toEqual([]);
  }, 120_000);

  it('the same script in the plain HTML file: the feed call does nothing, the Results scene shows, Play again works', async () => {
    const { page, errors } = await plainHtml(made('script'));
    await untilScene(page, 'Menu');
    await button(page, 'Play').click();
    await untilScene(page, 'Results');
    expect(await page.getByText('Final 3', { exact: true }).isVisible()).toBe(true);
    await button(page, 'Play again').click();
    await untilScene(page, 'Play');
    await untilScene(page, 'Results');
    expect(errors).toEqual([]);
  }, 120_000);
});
