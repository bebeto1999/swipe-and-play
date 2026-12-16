import path from 'node:path';
import { expect, test } from '@playwright/test';
import { skipWelcome } from './helpers/welcome';

// 2026-12-16, the owner (a phone screenshot of their profile): "the game created don't show picture in the profile". A
// Studio game's picture is its creator's poster (the bucket key `preview_poster`); a grid tile now falls back to it, and a
// game with no picture at all (its creator made no preview yet) shows its name on a cover instead of a blank block.
// Hermetic: the Studio game comes from the dev-only stand-in `window.__sapStudioRows`, its creator's page from
// `window.__sapSocial`. `TILE_SHOTS=<folder>` keeps a phone screenshot.
const SHOTS = process.env.TILE_SHOTS ?? '';
const GAME = 'u-e2e00000c001';
const ROWS = [
  { id: GAME, title: 'Sprout Patch', creator: 'kofi', creator_handle: 'kofi', build_url: `/u/${GAME}/`, source: 'submitted', template: 'html5', category: 'timing', moods: ['chill'], length: 'medium', handle_mode: false, status: 'published', created_at: '2026-12-12T09:00:00Z' },
];

test('a Studio game with no picture shows its name on a cover on its creator’s page, never a blank block', async ({ page }) => {
  await skipWelcome(page);
  await page.addInitScript(
    ({ rows, game }) => {
      if (window.top !== window) return;
      const w = window as unknown as Record<string, unknown>;
      w.__sapStudioRows = rows;
      w.__sapSocial = {
        creatorPage: async (handle: string) => (handle === 'kofi' ? { handle: 'kofi', name: 'Kofi', avatar: 'star-pink', house: false, games: [{ id: game, title: 'Sprout Patch' }], plays: 6, followers: 2, following: false } : null),
        counts: async () => new Map(),
        scoreRank: async () => null,
        creatorGames: async () => [],
        checkHandle: async () => null,
        setIdentity: async () => ({ ok: true }),
        myIdentity: async () => null,
      };
    },
    { rows: ROWS, game: GAME },
  );
  await page.goto('/?creator=kofi');
  const creatorPage = page.getByTestId('creator-page');
  await expect(creatorPage).toBeVisible();
  const tile = creatorPage.getByTestId('tile');
  await expect(tile).toHaveCount(1);
  await expect(tile.locator('img')).toHaveCount(0);
  const cover = tile.locator('.tile__poster--none');
  await expect(cover).toHaveText('Sprout Patch');
  const box = await cover.boundingBox();
  expect(box?.height ?? 0, 'the cover keeps the poster’s size').toBeGreaterThan(100);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'tile-cover.png') });
});
