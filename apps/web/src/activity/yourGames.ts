import { DECK_ORDER_PREFIX } from '@sap/deck/vocabulary';
import type { CatalogEntry } from '../catalog/catalog';
import { creationEntry, type Creation } from '../create/creations';
import type { StudioGameRow } from '../create/rootGames';
import { formatScore } from '../social/challengeLink';
import { creatorLabel } from '../social/CreatorLine';
import type { CreatorActivityRow } from '../social/creators';

/**
 * v2.0 step 30 (`kq0kpj0`): Activity's "Your games" group, above Challenges: plain rows in the existing style about the
 * creator's own games. From the device: "<title> is live." when the publish function marked a game live (a v1 creation's
 * `publishedAt`, a Studio deck's live submission). From the server, for an account (`public.my_creator_activity`, the
 * migration `20261127040000_creator_activity.sql`; an older server answers with an error and the group shows the device's
 * rows alone): "@sam remixed <title>." and "@sam took the record on <title> with 1,240.". Safety (`docs/safety.md`): a row
 * names only what the card shows: the remixer as the remix's own card names them, the record holder only with a public
 * creator page (else "A player"); a game by a creator under 16 keeps no record (the server's gate), and the device drops
 * a record row for any account whose band is not adult besides. Kept in the order things happened, newest first.
 */
export const ACTIVITY_YOUR_GAMES = 'Your games';
/** Under the group: where the rows come from, in one line. */
export const YOUR_GAMES_NOTE = 'When a game of yours goes live, gets remixed or loses its record, it shows here.';

export type YourGameKind = 'live' | 'remix' | 'record';

export interface YourGameRow {
  readonly kind: YourGameKind;
  /** The creator's own game the row is about. */
  readonly game: string;
  readonly title: string;
  readonly at: number;
  readonly line: string;
  /** One key per happening (a remix's id, a record's time), so a server row and a device row never double. */
  readonly key: string;
}

export const liveLine = (title: string): string => `${title} is live.`;
export const remixedLine = (title: string, byHandle: string | null, byName: string): string => `${byHandle ? creatorLabel(byHandle) : byName} remixed ${title}.`;
export const recordLine = (title: string, byHandle: string | null, score: number): string => `${byHandle ? creatorLabel(byHandle) : 'A player'} took the record on ${title} with ${formatScore(score)}.`;

const titleOf = (creation: Creation): string => {
  const title = creation.published?.title ?? creation.draft.title;
  return typeof title === 'string' && title.trim() ? title : 'Untitled game';
};

/** The device's "is live" rows: v1 creations published from here and Studio decks the function marked live. */
export function liveRows(creations: readonly Creation[], studio: readonly StudioGameRow[]): YourGameRow[] {
  const rows: YourGameRow[] = [];
  for (const c of creations) {
    if (!c.published || typeof c.publishedAt !== 'number' || !Number.isFinite(c.publishedAt)) continue;
    const title = titleOf(c);
    rows.push({ kind: 'live', game: c.id, title, at: c.publishedAt, line: liveLine(title), key: `live:${c.id}` });
  }
  for (const row of studio) {
    if (row.state !== 'live' || row.liveAt === undefined) continue;
    rows.push({ kind: 'live', game: row.id, title: row.title, at: row.liveAt, line: liveLine(row.title), key: `live:${row.id}` });
  }
  return rows;
}

/** The server's rows as Activity reads them; a record row is dropped for an account whose band is not adult (the counts' rule). */
export function serverRows(rows: readonly CreatorActivityRow[], band: 'adult' | 'teen' | undefined): YourGameRow[] {
  return rows.flatMap((row): YourGameRow[] => {
    if (row.kind === 'remix') return [{ kind: 'remix', game: row.game, title: row.title, at: row.at, line: remixedLine(row.title, row.byHandle, row.byName), key: `remix:${row.remix}` }];
    if (band !== 'adult') return [];
    return [{ kind: 'record', game: row.game, title: row.title, at: row.at, line: recordLine(row.title, row.byHandle, row.score), key: `record:${row.game}:${row.at}` }];
  });
}

/** Every row once, newest first. */
export function yourGameRows(...lists: ReadonlyArray<readonly YourGameRow[]>): YourGameRow[] {
  const seen = new Set<string>();
  const out: YourGameRow[] = [];
  for (const list of lists) {
    for (const row of list) {
      if (seen.has(row.key)) continue;
      seen.add(row.key);
      out.push(row);
    }
  }
  return out.sort((a, b) => b.at - a.at || (a.key < b.key ? -1 : 1));
}

/** A live Studio deck on this device as a feed entry (Studio's Play it build), so its row opens in the usual player. */
export function studioEntry(row: StudioGameRow): CatalogEntry | null {
  const deck = row.deck;
  if (!deck) return null;
  const cards = Array.isArray(deck.cards) ? (deck.cards as Array<{ kind?: unknown }>) : [];
  const first = cards[0]?.kind;
  const tags = Array.isArray(deck.tags) ? deck.tags.filter((t): t is string => typeof t === 'string') : [];
  return {
    id: row.id,
    source: 'engine',
    template: `${DECK_ORDER_PREFIX}${typeof first === 'string' ? first : 'run'}`,
    title: row.title,
    creator: typeof deck.creator === 'string' ? deck.creator : 'a guest',
    tags,
    length: deck.length === 'medium' ? 'medium' : 'short',
    url: '',
    game: deck,
    studio: true,
  };
}

/** The entries the rows open: a creation's published game, a live Studio deck; the rest come from the server by id. */
export function deviceEntries(creations: readonly Creation[], studio: readonly StudioGameRow[]): Map<string, CatalogEntry> {
  const out = new Map<string, CatalogEntry>();
  for (const c of creations) {
    const entry = creationEntry(c);
    if (entry) out.set(entry.id, entry);
  }
  for (const row of studio) {
    const entry = row.state === 'live' ? studioEntry(row) : null;
    if (entry) out.set(row.id, entry);
  }
  return out;
}
