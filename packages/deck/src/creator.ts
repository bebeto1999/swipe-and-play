import { PHOTO_PATH_PREFIX, SCREENED_PHOTO_PATTERN } from '@sap/shared';
import { deckArtRefs } from './art/weight';
import type { Brick, Deck } from './schema';
import { slotKindOf } from './art/spec';
import { dialRangeIssues, validateBrickForPlay, validateDeckForPlay } from './validate';
import { remixProblems } from './remix';
import { fail, type Issue, type Validation } from './validation';
import { DECK_ID_PATTERN, artKind, type Tier } from './vocabulary';

/**
 * A creator's deck as the publish function takes it (v2.0 step 14d, `e2studi`: Studio's Publish), the deck branch of the
 * creator check that `@sap/templates` `validateCreatorGame` is for a v1 game. It lives here, not in the templates: the deck
 * package already reads the templates for its converter, so the templates cannot read the deck (a cycle). The rules, in
 * order (each refusal an issue at its path, the first failing layer answering):
 *
 * 1. at most `CREATOR_DECK_MAX_BYTES` of JSON (the request's cap, as a v1 game's 64 KB);
 * 2. the player's check (`validateDeckForPlay`: the schema, the caps of the deck's own tier, every reference, the fits, the
 *    input rule), with the pack's slots (`pack:` art outside them refused) and the game's weight (`checkDeckWeight`: the
 *    JSON, the pack and the creator's own pictures under 6 MB; a part that cannot be weighed is an issue);
 * 3. the creator rules: an id of the games table's rule, an engine game, no preview (the clip and the poster are the
 *    server's), a remix's chain of credit only in its shape (v2.0 step 22: it ends with the game it remixed and never names
 *    the remix itself; the SQL holds it to the parent's own published row and its "no remix"; since step 15 a deck may credit
 *    the bricks it took parts from, `bricks`: the SQL holds each credit to a brick on the shelf), and every picture one of
 *    three: the deck's pack's slot, a checked picture's key (`photos/<user>/<sha256>.<png|webp>`, only when `photos`), or a
 *    library picture the library knows (`/library/<template>/<slot>/<look>.svg`, how a Lite game opened in Studio keeps
 *    its art). A picture still on the device (`photo:`) is refused at its path (the caller reads it as `picture`).
 *
 * Other games' names are NOT checked here (`deckNameProblems`, after the attempt opens, as v1's): a name is refused with
 * the name named, never as a broken game. Pure: the caller weighs what it can see (the server from the bucket and its own
 * static indexes).
 */
export const CREATOR_DECK_MAX_BYTES = 64 * 1024;
/** A library picture a Lite game's deck keeps (`@sap/assets`' paths: the template, the slot, the look). */
export const LIBRARY_ART_PATTERN = /^\/library\/[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*\.svg$/;

export interface CreatorDeckPack {
  /** The pack's weight in bytes (`packs.json`'s `bytes`: its manifest, atlases and sounds). */
  readonly bytes: number;
  /** Its slot ids (`pack:<slot>` art must name one). */
  readonly slots: ReadonlyArray<string>;
}

export interface CreatorDeckOptions {
  /** The packs a deck may wear, by id (the web origin's `packs.json`). */
  readonly packs: ReadonlyMap<string, CreatorDeckPack>;
  /** A library picture's bytes (the web origin's `library.json`), null when the library has no such picture. */
  readonly libraryBytes?: (path: string) => number | null;
  /** A checked picture's bytes (the media bucket's), null when it is not there. */
  readonly pictureBytes?: (key: string) => number | null;
  /** Whether the creator may use checked pictures at all (a guest or an account without an age band may not). */
  readonly photos?: boolean;
  /** The caps the creator may publish at (default `studio`: the Studio tier is free during the beta, PLAN step 21). */
  readonly tier?: Tier;
}

/** The fields a creator's deck may not carry: the server's media (v2.0 step 15 lifted `bricks`, step 22 `remix`). */
const NOT_YET = ['preview'] as const;
/** Why an issue is about a picture (the caller's `picture` reason, else `game`). */
export const PICTURE_ISSUE = 'a picture';

const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length;

/** Every place a picture can sit in a deck, with its path (the issues point there). */
function artPaths(deck: Deck): Array<{ path: string; art: string }> {
  const out: Array<{ path: string; art: string }> = [];
  const look = (at: string, l: { art: string; segment?: string; lit?: string } | undefined) => {
    if (!l) return;
    out.push({ path: `${at}.art`, art: l.art });
    if (l.segment !== undefined) out.push({ path: `${at}.segment`, art: l.segment });
    if (l.lit !== undefined) out.push({ path: `${at}.lit`, art: l.lit });
  };
  deck.things.forEach((t, i) => {
    look(`things[${i}].look`, t.look);
    (t.modes ?? []).forEach((m, j) => look(`things[${i}].modes[${j}].look`, m.look));
  });
  deck.cards.forEach((c, i) => {
    if (c.kind !== 'dress') return;
    c.options.forEach((o, j) => look(`cards[${i}].options[${j}].look`, o.look));
    (c.more ?? []).forEach((row, r) => row.options.forEach((o, j) => look(`cards[${i}].more[${r}].options[${j}].look`, o.look)));
  });
  return out;
}

/** The creator's own pictures a deck names (checked keys and pictures on the device), each once. */
export const creatorPictureRefs = (deck: Deck): string[] => deckArtRefs(deck).filter((ref) => artKind(ref) === 'screened' || artKind(ref) === 'local');

/** Checks a creator's deck for publishing (above). On success the value is the parsed deck. */
export function validateCreatorDeck(input: unknown, options: CreatorDeckOptions): Validation<Deck> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return fail([{ path: '', message: 'a deck is a JSON object' }]);
  const json = JSON.stringify(input);
  const bytes = utf8Bytes(json);
  if (bytes > CREATOR_DECK_MAX_BYTES) return fail([{ path: '', message: `the game is ${bytes} bytes, at most ${CREATOR_DECK_MAX_BYTES}` }]);
  const raw = input as Record<string, unknown>;
  const early: Issue[] = [];
  for (const key of NOT_YET) if (raw[key] !== undefined) early.push({ path: key, message: `${key}: not part of a game made in Studio yet` });
  if (early.length) return fail(early);

  // The pictures first (a picture on the device is the creator's to send through the check, not a broken game).
  const shaped = validateDeckForPlay(input, { tier: options.tier ?? 'studio' });
  if (!shaped.ok) return shaped;
  const deck = shaped.deck;
  // v2.0 step 29: a custom dial past its cap is refused at publish (the player clamps it; the words name the cap).
  const dials = dialRangeIssues(deck);
  if (dials.length) return fail(dials);
  const issues: Issue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });
  for (const { path, art } of artPaths(deck)) {
    const kind = artKind(art);
    if (kind === 'pack') continue;
    if (kind === 'local' || art.startsWith(PHOTO_PATH_PREFIX)) add(path, `${PICTURE_ISSUE} still on this device: it is checked before the game is published`);
    else if (kind === 'screened') {
      if (!SCREENED_PHOTO_PATTERN.test(art)) add(path, `${PICTURE_ISSUE} that is not a checked picture's key`);
      else if (!options.photos) add(path, `${PICTURE_ISSUE} of your own: own pictures need an account of 13 and over (drawings) or 16 and over`);
      else if ((options.pictureBytes?.(art) ?? null) === null) add(path, `${PICTURE_ISSUE} that was never checked`);
    } else if (!LIBRARY_ART_PATTERN.test(art) || (options.libraryBytes?.(art) ?? null) === null) add(path, `${PICTURE_ISSUE} that is not the pack's, the library's or a checked one`);
  }
  if (issues.length) return fail(issues);

  if (!DECK_ID_PATTERN.test(deck.id)) add('id', 'an id is lower-case letters, digits and dashes, starting with a letter');
  // v2.0 step 22: a remix's credit, in its shape (the SQL checks it against the parent's row).
  for (const problem of remixProblems(deck.remix, deck.id)) add(problem.path, problem.message);
  if (deck.source !== undefined && deck.source !== 'engine') add('source', 'a game made in Studio is an engine game');
  if (deck.pack !== undefined && !options.packs.has(deck.pack)) add('pack', `"${deck.pack}" is not one of the packs`);
  if (issues.length) return fail(issues);

  // The whole game: the pack's slots and the weight (the JSON, the pack, the own pictures), the player's check again.
  const pack = deck.pack !== undefined ? options.packs.get(deck.pack) : undefined;
  const weighed = validateDeckForPlay(input, {
    tier: options.tier ?? 'studio',
    ...(pack ? { packSlots: pack.slots } : {}),
    weights: {
      deckBytes: bytes,
      packBytes: pack ? pack.bytes : null,
      pictureBytes: (ref) => (LIBRARY_ART_PATTERN.test(ref) ? (options.libraryBytes?.(ref) ?? null) : (options.pictureBytes?.(ref) ?? null)),
    },
  });
  return weighed.ok ? { ok: true, deck } : weighed;
}

/** Whether an issue of `validateCreatorDeck` is about a picture (the publish function's `picture` reason). */
export const isPictureIssue = (issue: Issue): boolean => issue.message.startsWith(PICTURE_ISSUE);

/** Where a deck's packs come from: `packs.json` read into `validateCreatorDeck`'s map (an unreadable entry is left out). */
export function creatorPacksOf(index: unknown): Map<string, CreatorDeckPack> {
  const packs = new Map<string, CreatorDeckPack>();
  const list = typeof index === 'object' && index !== null && Array.isArray((index as { packs?: unknown }).packs) ? ((index as { packs: unknown[] }).packs) : [];
  for (const entry of list) {
    if (typeof entry !== 'object' || entry === null) continue;
    const e = entry as { id?: unknown; bytes?: unknown; slots?: unknown };
    if (typeof e.id !== 'string' || typeof e.bytes !== 'number' || !Array.isArray(e.slots)) continue;
    const slots = e.slots.flatMap((s) => (typeof s === 'object' && s !== null && typeof (s as { id?: unknown }).id === 'string' ? [(s as { id: string }).id] : []));
    packs.set(e.id, { bytes: e.bytes, slots });
  }
  return packs;
}

/** A library picture's bytes from `library.json` (`templates.<template>.<slot>[].url`/`bytes`). */
export function libraryBytesOf(index: unknown): (path: string) => number | null {
  const sizes = new Map<string, number>();
  const templates = typeof index === 'object' && index !== null ? (index as { templates?: unknown }).templates : null;
  if (typeof templates === 'object' && templates !== null) {
    for (const slots of Object.values(templates as Record<string, unknown>)) {
      if (typeof slots !== 'object' || slots === null) continue;
      for (const entries of Object.values(slots as Record<string, unknown>)) {
        if (!Array.isArray(entries)) continue;
        for (const entry of entries) {
          const e = entry as { url?: unknown; bytes?: unknown; kind?: unknown };
          if (typeof e?.url === 'string' && typeof e.bytes === 'number' && e.kind === 'image') sizes.set(e.url, e.bytes);
        }
      }
    }
  }
  return (path) => sizes.get(path) ?? null;
}


// ---------------------------------------------------------------------------------------------
// v2.0 step 15 (`e2brick`): a brick for the shelf
// ---------------------------------------------------------------------------------------------
/** A brick's JSON is held to this (a fragment: a few things and their rule cards; a deck's is 64 KB). */
export const CREATOR_BRICK_MAX_BYTES = 32 * 1024;

export interface CreatorBrickOptions {
  /** A library picture's bytes (the web origin's `library.json`), null when the library has no such picture. */
  readonly libraryBytes?: (path: string) => number | null;
}

/** Every place a picture sits in a brick (its things' looks and their modes' looks), with its path. */
function brickArtPaths(brick: Brick): Array<{ path: string; art: string }> {
  const out: Array<{ path: string; art: string }> = [];
  const look = (at: string, l: { art: string; segment?: string; lit?: string } | undefined) => {
    if (!l) return;
    out.push({ path: `${at}.art`, art: l.art });
    if (l.segment !== undefined) out.push({ path: `${at}.segment`, art: l.segment });
    if (l.lit !== undefined) out.push({ path: `${at}.lit`, art: l.lit });
  };
  brick.things.forEach((t, i) => {
    look(`things[${i}].look`, t.look);
    (t.modes ?? []).forEach((m, j) => look(`things[${i}].modes[${j}].look`, m.look));
  });
  return out;
}

/**
 * A creator's brick as the shelf takes it (v2.0 step 15, `e2brick`: Studio's Brick Maker, the publish function's brick
 * branch). The rules, in order, the first failing layer answering:
 *
 * 1. at most `CREATOR_BRICK_MAX_BYTES` of JSON;
 * 2. the brick's own check (`validateBrickForPlay`: the schema, its own references, the fits, where its things stand);
 * 3. the creator rules: an id of the decks' rule, and every picture a pack slot (`pack:<slot>`, any slot of the fixed
 *    manifest's kinds: a brick takes the pack of the deck it lands in, and that deck's publish holds the slot to its pack)
 *    or a library picture the library knows. A creator's OWN picture (a checked key, a picture on the device) is refused
 *    (PROVISIONAL): a checked picture is its account's, and a brick on the shelf drops into anyone's game.
 *
 * Other games' names are NOT checked here (`deckNameProblems` over the brick, after the attempt opens, naming the name),
 * as for a deck. Pure.
 */
export function validateCreatorBrick(input: unknown, options: CreatorBrickOptions = {}): Validation<Brick> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return fail([{ path: '', message: 'a brick is a JSON object' }]);
  const bytes = utf8Bytes(JSON.stringify(input));
  if (bytes > CREATOR_BRICK_MAX_BYTES) return fail([{ path: '', message: `the brick is ${bytes} bytes, at most ${CREATOR_BRICK_MAX_BYTES}` }]);
  const shaped = validateBrickForPlay(input);
  if (!shaped.ok) return shaped;
  const brick = shaped.deck;
  const issues: Issue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });
  for (const { path, art } of brickArtPaths(brick)) {
    const kind = artKind(art);
    if (kind === 'pack') {
      if (slotKindOf(art.slice('pack:'.length)) === null) add(path, `${PICTURE_ISSUE} that is not a pack slot`);
    } else if (kind === 'local' || kind === 'screened' || art.startsWith(PHOTO_PATH_PREFIX)) add(path, `${PICTURE_ISSUE} of your own: a brick carries pack and library pictures only for now`);
    else if (!LIBRARY_ART_PATTERN.test(art) || (options.libraryBytes?.(art) ?? null) === null) add(path, `${PICTURE_ISSUE} that is not the pack's or the library's`);
  }
  if (issues.length) return fail(issues);
  if (!DECK_ID_PATTERN.test(brick.brick)) return fail([{ path: 'brick', message: 'an id is lower-case letters, digits and dashes, starting with a letter' }]);
  // v2.0 step 22: a remixed brick's credit, in its shape (the SQL checks it against the parent brick on the shelf).
  const remix = remixProblems(brick.remix, brick.brick);
  if (remix.length) return fail(remix);
  return { ok: true, deck: brick };
}
