import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * 2026-12-26: a tap game went live listed as a drag game (Sneaky Level), so the feed stood still while it was played.
 * What a build's own file says about vertical input and what the catalog tells the feed must be the same.
 */
const root = new URL('../../../', import.meta.url);
const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, root), 'utf8'));

describe('touch mode', () => {
  it('is the same in the catalog as in each build', () => {
    const { games } = read('apps/web/public/catalog/index.json') as { games: { id: string; handleMode?: boolean }[] };
    const wrong: string[] = [];
    let compared = 0;
    for (const game of games) {
      const path = `apps/games/public/builds/${game.id}/swipeandplay.json`;
      if (!existsSync(new URL(path, root))) continue;
      compared += 1;
      const own = (read(path) as { needsVerticalInput?: boolean }).needsVerticalInput === true;
      if (own !== (game.handleMode === true)) wrong.push(game.id);
    }
    expect(compared).toBeGreaterThan(50);
    expect(wrong).toEqual([]);
  });
});
