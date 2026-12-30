import { isHandle } from '@sap/shared';
import { isRemixLook, parseRemixRow, remixCreditWords, type RemixRow, type VoiceSlot } from '@sap/shared/remix';
import type { CatalogEntry } from './catalog';

/**
 * Remix, rethought (the owner, 2026-12-16; the canvas "Remix, rethought"): a player puts THEMSELVES in a game they played
 * (their face, their voice, their words), the TikTok and Instagram way. Every game made in the studio may be remixed, with
 * no switch: a published Studio game (`/u/<id>/`) and the house games built with it (`/builds/<id>/`, all but the ones
 * listed in `NOT_REMIXABLE`). The Remix button (the rail's fifth, in red) and "Remix this game" on the end card open the
 * studio's remix screen (`/studio/#/remix/<id>`); a guest is asked to sign in first (accounts publish).
 *
 * A published remix is a Studio game whose row says what it was made from (`remix_of`), the ORIGINAL it credits
 * (`remix_root`: a remix of a remix still credits the original, and only it) and what the player added (`remix`: the end
 * line, the look, the recorded sounds as files of its build). The card shows the credit ("Remix of <title> by @maker", or
 * calm words once the original is gone) and "Voice: @them" when it carries their voice.
 */

/** The remix's own colour (the canvas's): the rail's fifth button and the end card's Remix this game. */
export const REMIX_RED = '#FF6A4D';

/** The house builds that were not made in the studio (no project in their game.js; `remix.test.ts` keeps this true): two by hand, the others in Unity. */
export const NOT_REMIXABLE = ['meldrop', 'pop-parade', 'glowcoil', 'slippyderby', 'chophop', 'noodlepup', 'skydip', 'octogoal', 'ropetroop', 'snowplop', 'toppletrain', 'clatterline', 'snugpot', 'whooshfish', 'zestyloop', 'ticktrot', 'crownswap', 'quartetto', 'bopalong', 'puzzle', 'nightswarm', 'tankbrawl', 'sneakylevel', 'gridiron', 'hauntedkeep', 'hillclimber', 'stuntbike', 'driveover', 'neonwave', 'beatcube', 'burgerstack', 'brickblitz', 'pinpull', 'idlemine', 'arrowhero', 'pizzarush', 'spicespill', 'foilfiesta', 'snakearena', 'hoopflick', 'swinghook', 'paintgrab', 'armymerge', 'hoproad', 'stacktower', 'helixfall', 'shelfsort', 'runner', 'snowoutpost', 'sunnyfarm', 'fruitdrop', 'trafficrush', 'doubleup', 'brainbits', 'quizduel', 'poursort', 'mahjongmatch', 'patience', 'wordwheel', 'fiveletters', 'numberplace', 'tiletrio', 'cleanshine', 'blockdrop', 'dakarrapide'] as const;

const REMIXABLE_BUILD = /^\/(?:builds|u)\/([A-Za-z0-9_.-]{1,64})\/$/;

/** Whether a game can be remixed: its build is one of ours, made in the studio. A remix can be remixed too (the credit stays the original's). */
export function canRemix(entry: Pick<CatalogEntry, 'build'>): boolean {
  const m = entry.build ? REMIXABLE_BUILD.exec(entry.build) : null;
  return !!m && !(NOT_REMIXABLE as readonly string[]).includes(m[1]!);
}

/** Where the Remix button leads: the studio's remix screen for this game (the studio is on this origin). */
export const remixUrl = (id: string): string => `/studio/#/remix/${encodeURIComponent(id)}`;

/** The original a remix credits, as the card names it. */
export interface RemixCreditOf {
  id: string;
  title: string;
  handle: string | null;
  creator: string;
}

/** A published remix on its catalog entry. */
export interface EntryRemix extends RemixRow {
  /** The game it was made from (null once that game was deleted). */
  of: string | null;
  /** The original it credits (null once that game was deleted). */
  root: string | null;
  /** Somebody other than its maker liked it: it may reach the main feed (the face wall and profiles show it from the start). */
  inFeed: boolean;
  /** The original's title and maker, once read (`creditFor`); null: the original is not in the feed any more. Absent: not read yet. */
  credit?: RemixCreditOf | null;
}

const GAME_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const idOrNull = (v: unknown): string | null => (typeof v === 'string' && GAME_ID.test(v) ? v : null);

/** A `public.games` row's remix, or null for a game that is not one (no `remix` object, or one that does not read). */
export function entryRemixOf(row: Record<string, unknown>): EntryRemix | null {
  if (!row.remix || typeof row.remix !== 'object' || Array.isArray(row.remix)) return null;
  const added = parseRemixRow(row.remix);
  if (!added) return null;
  return { ...added, of: idOrNull(row.remix_of), root: idOrNull(row.remix_root), inFeed: row.remix_in_feed === true };
}

/** The original's row (id, title, creator, creator_handle) as a credit, or null when it does not read. */
export function creditOf(row: unknown): RemixCreditOf | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const id = idOrNull(r.id);
  const title = typeof r.title === 'string' && r.title.trim() ? r.title.trim().slice(0, 80) : null;
  const creator = typeof r.creator === 'string' && r.creator.trim() ? r.creator.trim().slice(0, 80) : null;
  if (!id || !title || !creator) return null;
  return { id, title, creator, handle: isHandle(r.creator_handle) ? r.creator_handle : null };
}

/** The credit's words on the card: "Remix of <title> by <maker>" (the house's name for its games), or the calm words once the original is gone. */
export function creditWords(credit: RemixCreditOf | null | undefined): string {
  return remixCreditWords({ root: credit ?? null });
}

/** The remixes in a list with their credits filled in from `credits` (by the original's id; a missing one is gone). */
export function withCredits(games: CatalogEntry[], credits: ReadonlyMap<string, RemixCreditOf>): CatalogEntry[] {
  return games.map((game) => (game.remix ? { ...game, remix: { ...game.remix, credit: game.remix.root ? (credits.get(game.remix.root) ?? null) : null } } : game));
}

/** The originals a list's remixes credit (each once). */
export const creditIds = (games: readonly CatalogEntry[]): string[] => [...new Set(games.flatMap((game) => (game.remix?.root ? [game.remix.root] : [])))];

/** A remix's sound for a moment of the run, as a URL on the game origin (its build's file), or null. */
export function remixSoundUrl(entry: Pick<CatalogEntry, 'build' | 'remix'>, slot: Exclude<VoiceSlot, 'jump'>, gamesOrigin: string): string | null {
  const path = entry.remix?.sounds?.[slot];
  if (!path || !entry.build) return null;
  return `${gamesOrigin.replace(/\/+$/, '')}${entry.build}${path}`;
}

/** The look's CSS filter on the game frame ('' for none). */
export { remixLookFilter } from '@sap/shared/remix';
export const isLook = isRemixLook;

/** The sound playing now (one at a time: a new run's start stops the last end). */
let playing: HTMLAudioElement | null = null;

/**
 * Plays a remix's start or end sound (a file of its build, on the game origin; at most two seconds), once. Nothing for a game
 * that is not a remix or has none for that moment, or where the page cannot play sound. Never throws.
 */
export function playRemixSound(entry: Pick<CatalogEntry, 'build' | 'remix'>, slot: Exclude<VoiceSlot, 'jump'>, gamesOrigin: string, make: (url: string) => HTMLAudioElement = (url) => new Audio(url)): void {
  const url = remixSoundUrl(entry, slot, gamesOrigin);
  if (!url) return;
  try {
    playing?.pause();
    const audio = make(url);
    playing = audio;
    void audio.play()?.catch(() => undefined);
  } catch {
    /* no sound here */
  }
}