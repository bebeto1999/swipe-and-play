import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { APP_NAME } from '@sap/shared';
import { z } from 'zod';
import { sha256 } from '../clips/manifest';
import type { GameEntry } from '../entry';
import { HASH_LENGTH } from '../media/plan';
import { APP_CARD_GAMES, CARD_SIZE } from './card';

/**
 * The list of the cards (`card.ts` says what a card is): `apps/web/public/share/cards.json`, written by `npm run catalog:cards`
 * beside the pictures, read by the app's server for the tags of a link and checked by `npm run catalog:check` (`cardProblems`).
 *
 * The cards are files of the app itself (committed, served at `/share/`), not of the media bucket: a crawler asks the site it
 * was sent to, the bucket's r2.dev address is limited, and a card is a twelfth of the preview its game commits anyway. A
 * card's name carries its own hash, so a card that changed has a new address and nobody shows the old one again.
 *
 * What a card was made from is in the list too: the still's hash, and the name written on it. A game recorded again or renamed
 * so fails the check until its card is made again.
 */
export const CARD_LIST_FILE = 'cards.json';
/** The folder under `apps/web/public`, and the path it is served at. */
export const CARD_DIR = 'share';
/** WhatsApp shows no picture, or a stamp of one, above 300 KB (Meta's page says 600 KB; those who measured it say 300): half of that. */
export const CARD_BUDGET_BYTES = 150 * 1024;

const hash8 = z.string().regex(new RegExp(`^[0-9a-f]{${HASH_LENGTH}}$`));
const file = { file: z.string().regex(/^\/share\/[a-z0-9-]+\.[0-9a-f]{8}\.jpg$/), width: z.number().int().positive(), height: z.number().int().positive() };
export const CardListSchema = z.strictObject({
  /** The app's own card: `title` is the app's name as all the cards show it, `stills` the games on it. */
  app: z.strictObject({ ...file, title: z.string(), stills: z.record(z.string(), hash8) }),
  games: z.record(z.string(), z.strictObject({ ...file, still: hash8, title: z.string() })),
});
export type CardList = z.infer<typeof CardListSchema>;
export type CardGame = Pick<GameEntry, 'id' | 'title' | 'preview'>;

export const shortHash = (bytes: Uint8Array): string => sha256(bytes).slice(0, HASH_LENGTH);
/** A card's address; `app` is no game's id (the check says so when one takes it). */
export const cardUrl = (id: string, bytes: Uint8Array): string => `/${CARD_DIR}/${id}.${shortHash(bytes)}.jpg`;
/** Sorted by id: the same cards give the same bytes, and two branches that change two games merge by themselves. */
export const cardListText = (list: CardList): string => `${JSON.stringify({ app: list.app, games: Object.fromEntries(Object.entries(list.games).sort(([a], [b]) => (a < b ? -1 : 1))) }, null, 2)}\n`;

/** The list on disk; null when there is none, or none that can be read. */
export function readCardList(publicDir: string): CardList | null {
  const path = join(publicDir, CARD_DIR, CARD_LIST_FILE);
  if (!existsSync(path)) return null;
  try {
    return CardListSchema.safeParse(JSON.parse(readFileSync(path, 'utf8'))).data ?? null;
  } catch {
    return null;
  }
}

/** Where a game's still is on disk (`/catalog/assets/<id>/preview.webp`), or null when it has none. */
export function stillPath(publicDir: string, game: CardGame | undefined): string | null {
  const path = game?.preview?.still && join(publicDir, ...game.preview.still.split('/'));
  return path && existsSync(path) ? path : null;
}
const stillHash = (publicDir: string, game: CardGame | undefined): string | null => {
  const path = stillPath(publicDir, game);
  return path && shortHash(readFileSync(path));
};

/** A JPEG's own width and height, from its frame header; null when the bytes are no JPEG. */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff; at += 2 + view.getUint16(at + 2)) {
    const marker = bytes[at + 1]!;
    // The start of a frame (SOF0 to SOF15), but for the three numbers in between that mean something else.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: view.getUint16(at + 5), width: view.getUint16(at + 7) };
  }
  return null;
}

/** What is wrong with a card's file, or null: it must be there, be what its name says, and be a picture a crawler takes. */
function fileProblem(publicDir: string, card: { file: string; width: number; height: number }): string | null {
  const path = join(publicDir, ...card.file.split('/'));
  if (!existsSync(path)) return `${card.file} is missing`;
  const bytes = readFileSync(path);
  const size = jpegSize(bytes);
  if (!card.file.endsWith(`.${shortHash(bytes)}.jpg`)) return `${card.file} holds other bytes than its name says`;
  if (!size || size.width !== CARD_SIZE.width || size.height !== CARD_SIZE.height || card.width !== size.width || card.height !== size.height) return `${card.file} is not a JPEG of ${CARD_SIZE.width} by ${CARD_SIZE.height}`;
  if (bytes.length > CARD_BUDGET_BYTES) return `${card.file} is ${bytes.length} bytes, over the budget of ${CARD_BUDGET_BYTES}`;
  return null;
}

/** The cards to make, each with why, and the files of the folder that no card uses: what `catalog:cards` does and `catalog:check` refuses. */
export interface CardsDue {
  app: string | null;
  games: Map<string, string>;
  stray: string[];
}

export function cardsDue(publicDir: string, games: ReadonlyArray<CardGame>): CardsDue {
  const list = readCardList(publicDir);
  const byId = new Map(games.map((g) => [g.id, g]));
  const due: CardsDue = { app: null, games: new Map(), stray: [] };
  // The app's name is on every card.
  const renamed = list && list.app.title !== APP_NAME ? `shows the app's old name (${list.app.title})` : null;

  for (const game of games) {
    const card = list?.games[game.id];
    const still = stillHash(publicDir, game);
    const why = !still
      ? 'has no still to make one from (npm run catalog:clips)'
      : !card
        ? 'has none'
        : card.still !== still
          ? 'was made from an older still'
          : card.title !== game.title
            ? `shows the game's old name (${card.title})`
            : (renamed ?? fileProblem(publicDir, card));
    if (why) due.games.set(game.id, why);
  }

  if (!list) due.app = `there is no list of cards that can be read (${CARD_DIR}/${CARD_LIST_FILE})`;
  else {
    const wanted = APP_CARD_GAMES.map((id) => [id, stillHash(publicDir, byId.get(id))] as const);
    const gone = wanted.find(([, hash]) => !hash);
    const other = Object.keys(list.app.stills).join() !== APP_CARD_GAMES.join() || wanted.some(([id, hash]) => list.app.stills[id] !== hash);
    due.app = gone ? `shows ${gone[0]}, which is no game with a still (cards/card.ts APP_CARD_GAMES)` : other ? 'was made from older stills' : (renamed ?? fileProblem(publicDir, list.app));
  }

  const folder = join(publicDir, CARD_DIR);
  const used = new Set([CARD_LIST_FILE, ...(list ? [list.app, ...games.flatMap((g) => list.games[g.id] ?? [])] : []).map((c) => c.file.slice(CARD_DIR.length + 2))]);
  if (existsSync(folder)) due.stray = readdirSync(folder).filter((name) => !used.has(name)).sort();
  return due;
}

const CARDS = 'npm run catalog:cards';

/** What the catalog's check says about the cards: one line each, none when every game and the app have the card they should. */
export function cardProblems(publicDir: string, games: ReadonlyArray<CardGame>): string[] {
  const due = cardsDue(publicDir, games);
  const extra = Object.keys(readCardList(publicDir)?.games ?? {}).filter((id) => !games.some((g) => g.id === id));
  return [
    ...(due.app ? [`card: the app's own: ${due.app} (${CARDS})`] : []),
    ...[...due.games].map(([id, why]) => `card: ${id}: ${why} (${CARDS})`),
    ...extra.map((id) => `card: ${id} is no game of the catalog (${CARDS})`),
    ...due.stray.map((name) => `stray: ${CARD_DIR}/${name}, no card's file (${CARDS})`),
  ];
}

/** The check's line about the cards (meaningful once `cardProblems` is empty). */
export function cardSummary(publicDir: string): string {
  const list = readCardList(publicDir);
  if (!list) return 'cards: none';
  const sizes = [list.app, ...Object.values(list.games)].map((c) => readFileSync(join(publicDir, ...c.file.split('/'))).length);
  const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;
  return `cards: ${sizes.length - 1} games and the app, ${kb(Math.min(...sizes))} to ${kb(Math.max(...sizes))} (budget ${kb(CARD_BUDGET_BYTES)} each)`;
}
