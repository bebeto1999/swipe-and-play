import path from 'node:path';
import { expect, test, type Frame, type Page } from '@playwright/test';
import { tapToPlay } from './helpers/card';
import { MELDROP, frameOf } from './helpers/games';
import { handOrder } from './helpers/order';
import { livePreviews } from './helpers/clips';
import { skipWelcome } from './helpers/welcome';

// The owner's feedback, 2026-12-11 (a screenshot of Tunnel Glide's result): with every offer up at once (a new best, the
// week's top 3, the crown line, Challenge a friend, then the end card with Share my run and Share to my story) the result panel
// ran under the end card, their buttons one over the other. The end screen is now built to fit: the "Made by" row opens the
// creator's page (no pill of its own), the offers sit side by side, the player's own fresh best is not repeated as a pill, a
// short screen tightens the panel, and past that the panel scrolls in its own row (`feed/useTall.ts`). Proven here at five
// phone sizes on a signed-in adult's record run of Meldrop: the result ends above the end card, the end card above the tab
// bar, nothing is cut at the top. Hermetic: the records' seed (`?record=crown`), the moments' and teasers' stand-ins.
const OUT = process.env.LAYOUT_SHOTS ?? '';
const GAME = MELDROP;
test.use({ viewport: { width: 360, height: 780 } });

async function seed(page: Page) {
  await page.addInitScript(
    ({ game, title }) => {
      if (window.top !== window) return;
      const at = '2026-12-10T08:00:00.000Z';
      localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-layout', createdAt: at }));
      localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-layout-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-layout', name: 'Moussa', band: 'adult', handle: 'moussa', avatar: 'star-pink' }));
      const w = window as unknown as Record<string, unknown>;
      w.__sapMoments = {
        status: async (g?: string) => ({ today: 0, limit: 3, claim: g === undefined ? null : { kind: 'best', caption: 'set the best score' }, recent: [] }),
        post: async () => ({ ok: false }), remove: async () => true, like: async () => ({ liked: true, likes: 1 }), share: async () => ({ shares: 1 }), player: async () => [],
      };
      w.__sapTeasers = {
        home: async () => ({ mine: [], creators: [] }),
        status: async () => ({ can: true, adult: true, today: 0, limit: 5, opens: 0, opens_limit: 15, games: [{ id: game, title }], recent: [] }),
        post: async () => ({ ok: false }), remove: async () => true,
      };
    },
    { game: GAME.id, title: GAME.title },
  );
}
const activeCard = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const gameFrame = (page: Page): Frame | undefined => frameOf(page, GAME.id);

test('the result panel and the end card never overlap, at five phone sizes, with every offer up', async ({ page }) => {
  test.setTimeout(120_000);
  await skipWelcome(page);
  await handOrder(page);
  await livePreviews(page);
  await seed(page);
  await page.goto(`/?g=${GAME.id}&record=crown`);
  const card = activeCard(page);
  await expect(card.locator('[data-testid="game-host"]')).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
  await expect(card.getByTestId('record-tag-button')).toBeVisible({ timeout: 15_000 });
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await page.waitForTimeout(11_000);
  await gameFrame(page)?.evaluate(() => (window as unknown as { SAP: { over(score: number): void } }).SAP.over(3070));
  await expect(card.getByTestId('over')).toBeVisible({ timeout: 15_000 });
  await expect(card.getByTestId('share-run')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(800);
  const report: unknown[] = [];
  for (const [w, h] of [[360, 780], [375, 667], [360, 640], [390, 844], [320, 568]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    const boxes = await card.evaluate((el) => {
      const r = (sel: string) => { const n = el.querySelector(sel); if (!n) return null; const b = n.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom) }; };
      const tab = document.querySelector('[data-testid="tab-bar"]')?.getBoundingClientRect();
      return { over: r('[data-testid="over"]'), end: r('[data-testid="made-by-end"]') ?? r('.made-by-end__lead'), tabTop: tab ? Math.round(tab.top) : null, teaser: !!el.querySelector('[data-testid="share-to-story"]'), challenge: !!el.querySelector('[data-testid="challenge-send"]') };
    });
    report.push({ w, h, ...boxes, overlap: boxes.over && boxes.end ? boxes.over.bottom - boxes.end.top : null, cutTop: boxes.over ? boxes.over.top < 0 : null });
    if (!boxes.over || !boxes.end || boxes.tabTop === null) throw new Error(`${w}x${h}: the result, the end card or the tab bar is missing`);
    expect(boxes.teaser && boxes.challenge, `${w}x${h}: every offer is up`).toBe(true);
    expect(boxes.over.bottom, `${w}x${h}: the result ends above the end card`).toBeLessThanOrEqual(boxes.end.top);
    expect(boxes.end.bottom, `${w}x${h}: the end card ends above the tab bar`).toBeLessThanOrEqual(boxes.tabTop);
    expect(boxes.over.top, `${w}x${h}: the result starts on the screen`).toBeGreaterThanOrEqual(0);
    if (OUT) await page.screenshot({ path: path.join(OUT, `layout-${w}x${h}.png`) });
  }
  if (OUT) console.log('LAYOUT ' + JSON.stringify(report));
});
