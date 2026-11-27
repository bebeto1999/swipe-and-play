import { createContext } from 'react';
import { isThirdPartySource } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { STUDIO_REMIX_PARAM } from './route';

export { STUDIO_REMIX_PARAM };

/**
 * v2.0 step 22 (`e2remix`), plain TS in the main bundle (no `@sap/deck`, no zod): the hand-over from a game's card to Studio.
 * The card's Remix door (`social/ActionRail.tsx`, only where the app gives a `RemixContext`: behind the catalog gate) hands
 * the game over here and opens Studio at `/?create=1&studio=1&remix=<id>`; Studio's home takes it (`takeRemix`), or, opened
 * at that address in a new tab, finds the game by id in the catalog the app loads. Studio makes the remixer's own copy
 * (`studio/remix.ts`).
 */

/** What Studio needs to remix a game: who and what it credits (as its card shows them), and the game itself. */
export interface RemixRequest {
  readonly id: string;
  readonly title: string;
  readonly creator: string;
  /** The game's JSON at this URL (a catalog game), absolute. */
  readonly url?: string;
  /** Or the game itself (a creator's published game, played inline). */
  readonly game?: Record<string, unknown>;
}

/** Why a card offers no Remix at all (a submitted build is not a deck), or whether its maker said no. */
export type Remixable = 'yes' | 'no' | null;

/** Whether a game's card offers Remix: an engine game (a deck, or a v1 game Studio converts), unless its maker said no. */
export function remixableOf(entry: Pick<CatalogEntry, 'source' | 'noRemix' | 'id'>): Remixable {
  if (isThirdPartySource(entry.source)) return null;
  return entry.noRemix ? 'no' : 'yes';
}

/** The request for a card's game. */
export function remixRequestOf(entry: Pick<CatalogEntry, 'id' | 'title' | 'creator' | 'url' | 'game'>, href: string = typeof window === 'undefined' ? 'http://localhost/' : window.location.href): RemixRequest {
  return {
    id: entry.id,
    title: entry.title,
    creator: entry.creator,
    ...(entry.game ? { game: entry.game } : entry.url ? { url: new URL(entry.url, href).toString() } : {}),
  };
}

let pending: RemixRequest | null = null;

/** The card hands its game over (read once by Studio's home as it opens). */
export function requestRemix(request: RemixRequest): void {
  pending = request;
}

/** Studio's home takes the hand-over for `id` (another game's is dropped). */
export function takeRemix(id: string): RemixRequest | null {
  const request = pending;
  pending = null;
  return request && request.id === id ? request : null;
}

/** The app's Remix door: opens Studio on a remix of the card's game. Null (no door): the rail is as it was. */
export interface RemixActions {
  open(entry: CatalogEntry): void;
}

export const RemixContext = createContext<RemixActions | null>(null);

/** The words of the door and of a game whose maker said no (the card's note). */
export const REMIX_DOOR_COPY = {
  label: 'Remix',
  no: 'Its maker keeps this game as it is: it can’t be remixed. You can still play it.',
  noLabel: 'Remix, not open for this game',
  /** v2.0 step 25: the result sticker's ghost pill, under Challenge a friend (the same door). */
  result: 'Remix this',
  resultNoLabel: 'Remix this, not open for this game',
} as const;

/** v2.0 step 22: how long the "can't be remixed" note stays (as long as a share note's longest); the rail's and the result's. */
export const REMIX_NOTE_MS = 4000;
