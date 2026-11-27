import { MOODS, isMood, moodLabel, type MoodId } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';

/**
 * v2.0 step 26 (`jcj28me`, from the Engine UI/UX canvas's A3): Discover as shelves. Above the grid, horizontal shelves of the
 * same poster tiles, each from what the app already reads (the catalog it loaded, the published creator games, this device's
 * own creations and likes): New this week, By mood (with a Change link), Made in Studio (a lime Studio tag on the tile),
 * Remixes of games you liked, then step 20b's Classic (behind the catalog gate). A shelf with nothing on it is not drawn, so
 * with the catalog gate OFF Discover shows only the shelves that have games (By mood, and New this week once a creator
 * publishes). Pure: `Grid.tsx` draws them, `shelves.test.ts` proves them.
 */
export const SHELF_IDS = ['new', 'mood', 'studio', 'remixes', 'classic'] as const;
export type ShelfId = (typeof SHELF_IDS)[number];

export const SHELF_TITLES: Record<Exclude<ShelfId, 'mood'>, string> = {
  new: 'New this week',
  studio: 'Made in Studio',
  remixes: 'Remixes of games you liked',
  classic: 'Classic',
};
/** By mood's head names the mood it shows ("By mood: Silly"); its Change link opens the moods that have games. */
export const moodShelfTitle = (mood: MoodId): string => `By mood: ${moodLabel(mood)}`;
export const MOOD_CHANGE = 'Change';
/** Its accessible name (the visible word first). */
export const MOOD_CHANGE_LABEL = 'Change the mood';
export const MOOD_PICK_LABEL = 'Pick a mood';
/** The lime tag on a Studio game's tile. */
export const STUDIO_TAG = 'Studio';

/** "This week": a game that came in on one of the last seven days (today included). */
export const NEW_DAYS = 7;
/** A shelf shows at most this many tiles (the grid under the shelves holds every game); Classic shows all of its own. */
export const SHELF_MAX = 12;

export interface Shelf {
  id: ShelfId;
  title: string;
  games: CatalogEntry[];
}

export interface ShelfInput {
  /** The games the app loaded (catalog, gated decks, published creator games, this device's creations), reported ones out. */
  games: readonly CatalogEntry[];
  /** Today, `YYYY-MM-DD` (UTC). */
  today: string;
  /** The games this player liked (the reactions store's likes on this device). */
  liked: ReadonlySet<string>;
  /** The mood By mood shows (null: none has games). */
  mood: MoodId | null;
  /** The Classic shelf's games (step 20b: only while the catalog gate is on), in the catalog's hand order. */
  classic?: readonly CatalogEntry[] | null;
}

const DAY_MS = 86_400_000;
const dayNumber = (day: string): number | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(t) ? Math.round(t / DAY_MS) : null;
};

/** A game that came in on one of the last `NEW_DAYS` days (a date after today is not new: it is wrong). */
export function isNewThisWeek(entry: Pick<CatalogEntry, 'added'>, today: string): boolean {
  const at = entry.added ? dayNumber(entry.added) : null;
  const now = dayNumber(today);
  if (at === null || now === null) return false;
  return at <= now && now - at < NEW_DAYS;
}

/** A remix whose chain of credit (or the game it opened) holds a game this player liked. */
export function remixesLiked(entry: Pick<CatalogEntry, 'remix' | 'id'>, liked: ReadonlySet<string>): boolean {
  if (!entry.remix || liked.has(entry.id)) return false;
  return liked.has(entry.remix.of) || entry.remix.chain.some((c) => liked.has(c.id));
}

/** Newest first (a missing date last), then the order given. */
const newestFirst = (games: readonly CatalogEntry[]): CatalogEntry[] =>
  games
    .map((game, i) => ({ game, i, at: game.added ? (dayNumber(game.added) ?? -Infinity) : -Infinity }))
    .sort((a, b) => b.at - a.at || a.i - b.i)
    .map((x) => x.game);

/** The moods that have games on the shelves' source (MOODS' order), for By mood's Change. */
export function moodsWithGames(games: readonly CatalogEntry[]): MoodId[] {
  const live = games.filter((g) => !g.retired);
  return MOODS.filter((mood) => live.some((g) => g.tags.includes(mood)));
}

/** The mood By mood opens on: the one picked here before, else the player's first mood from the mood card, else the mood with the most games. */
export function startMood(games: readonly CatalogEntry[], picked: MoodId | null, taste: readonly MoodId[]): MoodId | null {
  const moods = moodsWithGames(games);
  if (picked && moods.includes(picked)) return picked;
  const fromTaste = taste.find((m) => moods.includes(m));
  if (fromTaste) return fromTaste;
  let best: MoodId | null = null;
  let most = 0;
  for (const mood of moods) {
    const n = games.filter((g) => !g.retired && g.tags.includes(mood)).length;
    if (n > most) {
      most = n;
      best = mood;
    }
  }
  return best;
}

/** Every shelf with games on it, in the box's order (New this week, By mood, Made in Studio, Remixes of games you liked) then Classic. */
export function discoverShelves({ games, today, liked, mood, classic }: ShelfInput): Shelf[] {
  // A game retired by hold rate leaves the feed's deal and is not put forward on a shelf (Classic keeps it: step 20b).
  const live = games.filter((g) => !g.retired);
  const shelves: Shelf[] = [
    { id: 'new', title: SHELF_TITLES.new, games: newestFirst(live.filter((g) => isNewThisWeek(g, today))) },
    { id: 'mood', title: mood ? moodShelfTitle(mood) : '', games: mood ? live.filter((g) => g.tags.includes(mood)) : [] },
    { id: 'studio', title: SHELF_TITLES.studio, games: newestFirst(live.filter((g) => g.studio === true)) },
    { id: 'remixes', title: SHELF_TITLES.remixes, games: newestFirst(live.filter((g) => remixesLiked(g, liked))) },
    { id: 'classic', title: SHELF_TITLES.classic, games: [...(classic ?? [])] },
  ];
  // Classic keeps every one of its games (step 20b: where they stay reachable while retirement thins the feed).
  return shelves.filter((s) => s.games.length > 0).map((s) => (s.id === 'classic' ? s : { ...s, games: s.games.slice(0, SHELF_MAX) }));
}

/** Today as `YYYY-MM-DD` (UTC, like a deck's `entered` and the server's day). */
export const utcToday = (now: Date = new Date()): string => now.toISOString().slice(0, 10);

/** By mood's pick, kept on this device only (a convenience: a page that cannot store it opens on the default again). */
export const DISCOVER_MOOD_KEY = 'sap:discover-mood';

export function readDiscoverMood(storage: KeyValueStore | null = safeLocalStorage()): MoodId | null {
  try {
    const raw = storage?.getItem(DISCOVER_MOOD_KEY) ?? null;
    return isMood(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function saveDiscoverMood(mood: MoodId, storage: KeyValueStore | null = safeLocalStorage()): void {
  try {
    storage?.setItem(DISCOVER_MOOD_KEY, mood);
  } catch {
    // A page whose storage throws opens on the default mood next time.
  }
}
