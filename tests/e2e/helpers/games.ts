import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Frame, Page } from '@playwright/test';
import { GAMES_ORIGIN } from '../playwright.config';

/**
 * The catalog the specs read, and the few games they lean on (the merge with mMiner, 2026-12-08). The catalog is 81
 * third-party builds: Pop Parade, Meldrop, then the mMiner example games (`tools/catalog-form/src/mminer.ts`), every
 * one `source: 'submitted'`, `template: 'html5'`, framed `sandbox="allow-scripts"` alone at `/builds/<id>/` on the game
 * origin and talking to the app through the SAP SDK only (no engine player, no `/play/`, no engine debug hooks such as
 * `__sapTicks` or `__sapInspect`). Specs name a game here instead of repeating its id, so the next catalog change is one
 * edit.
 *
 * Most mMiner games never end without input; the specs that need a game over use Pop Parade (hand-order position 0),
 * the reference build on the SDK: its run ends on its own about five seconds in (three balloons escape, score 0), a tap
 * on the game at the start of a run always pops a balloon (score 1 or more), its preview is a self-running demo that
 * never scores, and it marks its state on `body[data-state]` (loading, ready, playing, paused, over).
 */
export interface CatalogEntry {
  id: string;
  title: string;
  creator: string;
  creatorHandle?: string;
  template: string;
  category?: string;
  tags: string[];
  length: 'short' | 'medium';
  url: string;
  source?: string;
  build?: string;
  handleMode?: boolean;
  preview?: { poster?: string; clip?: string; clips?: string[]; still?: string; seconds?: number };
}

export const CATALOG_DIR = path.resolve(__dirname, '../../../apps/web/public/catalog');
export const CATALOG_PATH = path.join(CATALOG_DIR, 'index.json');
/** Every catalog game, in the catalog's hand order (`?order=hand`, `handOrder`). */
export const catalog: readonly CatalogEntry[] = (JSON.parse(readFileSync(CATALOG_PATH, 'utf8')) as { games: CatalogEntry[] }).games;

/** The catalog game with this id (a spec that names a game the catalog dropped fails at once, by name). */
export function catalogGame(id: string): CatalogEntry {
  const found = catalog.find((g) => g.id === id);
  if (!found) throw new Error(`the catalog has no game "${id}"`);
  return found;
}

/** The game at hand-order position `i`. */
export function gameAt(i: number): CatalogEntry {
  const found = catalog[i];
  if (!found) throw new Error(`the catalog has no game at ${i}`);
  return found;
}

/** Pop Parade: the reference build, first in the hand order; ends on its own (see above). */
export const POP_PARADE = catalogGame('pop-parade');
if (catalog[0]?.id !== POP_PARADE.id) throw new Error('the specs expect Pop Parade first in the hand order (the card that ends on its own)');
/** Meldrop: the second card in the hand order; a calm game whose run never ends without input (a long run). */
export const MELDROP = catalogGame('meldrop');
if (catalog[1]?.id !== MELDROP.id) throw new Error('the specs expect Meldrop second in the hand order');
/**
 * Sky Runner: the other quick game that ends on its own (measured 2026-12-08 on every build with no input: Pop Parade
 * about 8 s, Sky Runner about 11 s, Neon Wave about 18 s, Beat Cube about 30 s; the other 77 never did within 30 s).
 * Its preview never scores or ends. Far down the hand order: open it with a deep link (`/?g=runner`).
 */
export const SKY_RUNNER = catalogGame('runner');
/** A handle-mode build (needs vertical swipes, `handleMode: true`): Wheel Rush, last in the hand order (it was Word Wheel until that game was made new in Unity). */
export const HANDLE_GAME = catalogGame('wheelrush');
if (HANDLE_GAME.handleMode !== true || catalog[catalog.length - 1]?.id !== HANDLE_GAME.id) throw new Error('the specs expect Wheel Rush last in the hand order, in handle mode');

/** The build's page on the game origin, exactly as the feed frames it (`hostPage` in apps/web/src/game/GameHost.tsx). */
export function buildUrl(entry: Pick<CatalogEntry, 'id' | 'build'>): string {
  if (!entry.build) throw new Error(`${entry.id} names no build`);
  return `${GAMES_ORIGIN}${entry.build}`;
}

/** Every catalog build's frame on the page. */
export const buildFrames = (page: Page): Frame[] => page.frames().filter((f) => f.url().startsWith(`${GAMES_ORIGIN}/builds/`));

/** The frame of the catalog game `id` on the page, if one is there. */
export const frameOf = (page: Page, id: string): Frame | undefined => {
  const url = buildUrl(catalogGame(id));
  return buildFrames(page).find((f) => f.url() === url || f.url().startsWith(`${url}?`));
};

/** The catalog id a build frame shows (the frame's URL when it is not a catalog build). */
export const gameIdOf = (frame: Frame): string => catalog.find((g) => g.build && (frame.url() === buildUrl(g) || frame.url().startsWith(`${buildUrl(g)}?`)))?.id ?? frame.url();
