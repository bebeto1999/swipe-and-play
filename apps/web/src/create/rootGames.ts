import { CARD_KIND_LABELS, type CardKind } from '@sap/deck/vocabulary';
import { remixLine } from '@sap/deck/remixWords';
import type { CatalogV2Deck } from '@sap/shared/catalog-v2';
import type { CatalogEntry } from '../catalog/catalog';
import { safeLocalStorage, who as currentWho, type KeyValueStore } from '../identity/guest';
import type { Creation } from './creations';
import { figure, type GameStats } from './gameStats';
import { remixableOf } from './remixStart';

/**
 * v2.0 step 27 (`nurvkrq`, from the Engine UI/UX canvas's A1): the Create tab's root. It lands on a page, not on the template
 * pick: "Your games" first (Lite and Studio games together, the newest edited first, each a small row with where it stands
 * and, once the server counted it, its plays and hold rate; a ⋯ that opens the same game in Studio), then the starters (the
 * Run fixture and, behind the catalog gate, step 10's five loops, as starter decks), Lite's own templates (New game, the
 * entry as it was), and two games this player liked to remix (step 22's door, behind the gate). Studio is never a door of
 * its own: it is one ⋯ away from a game. A child with no games sees the starters first, no empty list.
 *
 * Plain TS in the Create chunk: Studio's drafts are READ here from the device's record (`sap:studio:<owner>`, written by
 * `studio/drafts.ts`) without `@sap/deck`'s zod, which only Studio's own chunk carries; what is made or opened is handed
 * over to Studio (`requestStudioOpen`, `requestCatalogStart`). Step 28 rebuilds Lite as three questions: the starters'
 * open and New game are the two seams it swaps (`CreateRoot`'s `onStarter` and `onNew`).
 */
export const ROOT_COPY = {
  title: 'Make a game',
  line: 'Keep going on one of your games, or start from a game that already plays.',
  yours: 'Your games',
  /** A guest's or a game's numbers before the server counted them. */
  guestFigures: 'Plays and hold rate show here once you sign in and publish a game.',
  starters: 'Start from a game',
  startersLine: 'Each one is a small game that already plays. Your copy opens, ready to change.',
  /** v2.0 step 28: New game is Lite's three questions (from the Run starter); the classic v1 templates keep a plain door under it. */
  lite: 'Or start fresh: three questions, then play it and publish it.',
  newGame: 'New game',
  classic: 'Use a classic template',
  /** A Lite game's row line ("Lite: Run"); a Studio game's is `studioLine`. */
  liteLine: (kinds: string) => `Lite: ${kinds}`,
  remix: 'Remix one you liked',
  remixLine: 'Your own copy of a game you liked, with its maker’s name on it.',
  remixNone: 'Like a game in the feed (a double tap) and it shows up here, ready to remix.',
  remixWord: 'Remix',
  remixLabel: (title: string, creator: string) => `Remix ${title} by ${creator}`,
  more: (title: string) => `More for ${title}`,
  openStudio: 'Open in Studio',
  /** A Lite game (v2.0 step 14a's decision): Studio makes a copy, the Lite game stays as it is. */
  liteToStudio: 'Studio opens a copy of it, card by card. This game stays as it is here.',
  /** A Studio game: the same game. */
  studioToStudio: 'Studio opens this game with every thing, card and rule in it.',
  stats: 'See its stats',
  studioLine: (kinds: string) => `Studio: ${kinds}`,
} as const;

// ---------------------------------------------------------------------------------------------
// Studio's games, read from the device (the record `studio/drafts.ts` writes).
// ---------------------------------------------------------------------------------------------

/** `studio/drafts.ts` `STUDIO_KEY_PREFIX` and `STUDIO_VERSION` (`rootGames.test.ts` holds them equal). */
export const STUDIO_RECORD_PREFIX = 'sap:studio:';
export const STUDIO_RECORD_VERSION = 1;

/** Where a Studio game's Publish stands (`studio/drafts.ts` `STUDIO_SUBMISSION_STATES`), or a draft never published. */
export type StudioRowState = 'draft' | 'checking' | 'live' | 'refused' | 'waiting' | 'local';
/** Studio's home's words for them (`studio/publish.ts` `STUDIO_PUBLISH_COPY.states`; the test holds them equal). */
export const STUDIO_STATE_WORDS: Readonly<Record<StudioRowState, string>> = { draft: 'Draft', checking: 'Checking', live: 'Ready', refused: 'Not published', waiting: 'Waiting', local: 'On this device' };

export interface StudioGameRow {
  readonly id: string;
  readonly title: string;
  /** Its cards' kinds, each once in order ("Run → Ask"). */
  readonly kinds: string;
  readonly updatedAt: number;
  readonly state: StudioRowState;
  /** A remix's credit line ("Remix of Frog Hop by kofi"). */
  readonly remix?: string;
  /** A refusal's calm reason, as Studio stored it. */
  readonly message?: string;
  /** v2.0 step 28: made by Lite's three questions (the draft's `lite` mark): its row opens Lite, not Studio's world. */
  readonly lite?: boolean;
  /** v2.0 step 30: when the publish function marked it live (the submission's time), for Activity's "is live" row. */
  readonly liveAt?: number;
  /** v2.0 step 30: the deck as the device keeps it (Activity plays a live one from here, as Studio's Play it does); absent on a row a test writes by hand. */
  readonly deck?: Record<string, unknown>;
}

const STATES = new Set<string>(['checking', 'live', 'refused', 'waiting', 'local']);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** "Run → Ask → Arena" from a deck's cards (each kind once, in order). */
export function kindsOf(cards: unknown): string {
  if (!Array.isArray(cards)) return '';
  const seen: string[] = [];
  for (const card of cards) {
    const kind = isRecord(card) && typeof card.kind === 'string' ? card.kind : null;
    if (kind && !seen.includes(kind)) seen.push(kind);
  }
  return seen.map((k) => CARD_KIND_LABELS[k as CardKind] ?? k).join(' → ');
}

/** One stored Studio draft as a row, or null when it does not read (Studio drops such a draft too). */
function studioRowOf(value: unknown): StudioGameRow | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.updatedAt !== 'number' || !isRecord(value.deck)) return null;
  const deck = value.deck;
  if (deck.v !== 2 || !Array.isArray(deck.cards)) return null;
  const title = typeof deck.title === 'string' && deck.title.trim() ? deck.title : 'Untitled game';
  const submission = isRecord(value.submission) ? value.submission : null;
  const state = submission && typeof submission.state === 'string' && STATES.has(submission.state) ? (submission.state as StudioRowState) : 'draft';
  const remix = isRecord(deck.remix) && Array.isArray(deck.remix.chain) ? remixLine({ chain: deck.remix.chain.filter((c): c is { id: string; creator: string; title?: string } => isRecord(c) && typeof c.id === 'string' && typeof c.creator === 'string') }) : null;
  const lite = isRecord(value.lite) && typeof value.lite.starter === 'string';
  return {
    ...(lite ? { lite: true } : {}),
    id: value.id,
    title,
    kinds: kindsOf(deck.cards),
    updatedAt: value.updatedAt,
    state,
    ...(state === 'live' && submission && typeof submission.at === 'number' && Number.isFinite(submission.at) ? { liveAt: submission.at } : {}),
    deck,
    ...(remix ? { remix } : {}),
    ...(state === 'refused' && submission && typeof submission.message === 'string' ? { message: submission.message.slice(0, 300) } : {}),
  };
}

/** The owner's Studio games on this device, newest edited first (none when the record is missing or unreadable). */
export function readStudioGames(storage: KeyValueStore | null = safeLocalStorage(), owner: string = currentWho()): StudioGameRow[] {
  try {
    const raw = storage?.getItem(`${STUDIO_RECORD_PREFIX}${owner}`) ?? null;
    if (!raw) return [];
    const json = JSON.parse(raw) as { v?: unknown; decks?: unknown };
    if (json.v !== STUDIO_RECORD_VERSION || !Array.isArray(json.decks)) return [];
    return json.decks
      .map(studioRowOf)
      .filter((r): r is StudioGameRow => r !== null)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------------------------
// Your games: Lite and Studio together.
// ---------------------------------------------------------------------------------------------

export type YourGame = { kind: 'lite'; id: string; updatedAt: number; creation: Creation } | { kind: 'studio'; id: string; updatedAt: number; studio: StudioGameRow };

/** Lite's creations and Studio's games in one list, the newest edited first. */
export function yourGames(lite: readonly Creation[], studio: readonly StudioGameRow[]): YourGame[] {
  return [...lite.map((creation) => ({ kind: 'lite' as const, id: creation.id, updatedAt: creation.updatedAt, creation })), ...studio.map((row) => ({ kind: 'studio' as const, id: row.id, updatedAt: row.updatedAt, studio: row }))].sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1));
}

/**
 * The row's figures from the creator stats the server sent (the last 28 days): "131 plays, 23% held" (held: a run past 20
 * seconds, the stats screen's "Held past 20 s"), or under the small numbers rule "12 plays, a hold rate from 20 plays".
 * Null with no numbers (a draft, a guest, a game the server has not counted).
 */
export function figuresLine(stats: GameStats | undefined): string | null {
  if (!stats) return null;
  const plays = `${figure(stats.plays)} ${stats.plays === 1 ? 'play' : 'plays'}`;
  if (stats.holdRate === null) return `${plays}, a hold rate from ${stats.minSample} plays`;
  return `${plays}, ${Math.round(stats.holdRate * 100)}% held`;
}

// ---------------------------------------------------------------------------------------------
// The starters.
// ---------------------------------------------------------------------------------------------

/** A starter deck on the root: Studio's starter (`run-hop`) or a catalog deck (`catalog-<id>`, behind the gate). */
export interface RootStarter {
  /** Studio's starter name (`studio/starters.ts`, `studio/catalogStarters.ts`). */
  readonly name: string;
  readonly title: string;
  /** "Run", "Run → Aim" (the cards' kinds). */
  readonly kinds: string;
}

/** The Run fixture (step 3's `run-hop`, one of Studio's eight starters; its title is the deck's). */
export const RUN_STARTER: RootStarter = { name: 'run-hop', title: 'Frog Hop', kinds: 'Run' };
/** Step 10's five proven loops, by their catalog ids (public only behind the catalog gate: step 20a). */
export const LOOP_STARTERS = ['puff-flyer', 'neon-rhythm-run', 'hilltop-buggy', 'owlet-sling', 'glow-snake-arena'] as const;

/** The root's starters: the Run fixture, then the loops the gated catalog holds (none with the gate off). */
export function rootStarters(catalog: readonly CatalogV2Deck[]): RootStarter[] {
  const loops = LOOP_STARTERS.map((id) => catalog.find((d) => d.id === id))
    .filter((d): d is CatalogV2Deck => !!d)
    .map((d) => ({ name: `catalog-${d.id}`, title: d.title, kinds: kindsOf(d.kinds.map((kind) => ({ kind }))) }));
  return [RUN_STARTER, ...loops];
}

// ---------------------------------------------------------------------------------------------
// Remix one you liked (step 26's liked set, step 22's door).
// ---------------------------------------------------------------------------------------------

/** How many liked games the root offers to remix (the box: "two saved games to remix"). */
export const REMIX_PICKS = 2;

/**
 * The games to remix: the ones this player liked (newest like first), then saved, that the app has loaded and that may be
 * remixed (an engine game whose maker did not say no remix: `remixableOf`), never one of the player's own; at most two.
 */
export function remixPicks(games: readonly CatalogEntry[], liked: readonly string[], saved: readonly string[], own: ReadonlySet<string>, max: number = REMIX_PICKS): CatalogEntry[] {
  const byId = new Map(games.map((g) => [g.id, g]));
  const out: CatalogEntry[] = [];
  for (const id of [...liked, ...saved]) {
    if (out.length >= max) break;
    const game = byId.get(id);
    if (!game || own.has(id) || out.includes(game) || game.retired) continue;
    if (remixableOf(game) !== 'yes') continue;
    out.push(game);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// The hand-over: a Lite game's ⋯ asks Studio for a copy (Studio's home makes it, as its `&open=<id>` link does).
// ---------------------------------------------------------------------------------------------

let pendingOpen: string | null = null;

/** The ⋯ hands Studio a Lite game to open as a copy (read once by Studio's home as it opens). */
export function requestStudioOpen(creationId: string): void {
  pendingOpen = creationId;
}

export function takeStudioOpen(): string | null {
  const id = pendingOpen;
  pendingOpen = null;
  return id;
}

// ---------------------------------------------------------------------------------------------
// v2.0 step 28: the hand-over to Lite: New game and a starter row open Lite on a game made as it opens (`&lite=new`).
// ---------------------------------------------------------------------------------------------

let pendingStart: string | null = null;

/** The root hands Lite a starter's name (Studio's `run-hop`, a catalog deck's `catalog-<id>`), read once as Lite opens. */
export function requestLiteStart(starter: string): void {
  pendingStart = starter;
}

export function takeLiteStart(): string | null {
  const name = pendingStart;
  pendingStart = null;
  return name;
}
