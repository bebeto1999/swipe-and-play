import { t as tr } from '@sap/shared/i18n';
import { tn } from '@sap/shared/i18n';
import { HOUSE_AVATAR, HOUSE_HANDLE, HOUSE_NAME } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import type { GameStats } from '../feed/thompson';
import { daysBetween, inTrial } from '../feed/trial';
import type { HomePerson, HomePost, PostReason } from './homeSource';

/**
 * The Home page's order and the pieces made from it (part 4a, 2026-12-09), pure.
 *
 * The server orders the posts (`home_feed`: new games from followed creators, then what is catching on, then the rest
 * newest first; every 4th a game in its trial). The house games are rows of `public.games` (the games mirror), so the
 * server orders them with the rest; the app then appends, after the server's last page, the catalog games the server never
 * named (a catalog newer than the mirror), in the session's order (`leftoverPosts`).
 *
 * Without the server the device orders them the same way with what it has (`localHomeOrder`): a followed creator's game
 * published in the last 7 days first, newest first; every 4th post a game still in its trial (the card's "New" rule,
 * `feed/trial.ts`), the least shown first; the rest in the session's order (the feed's plan, `feed/session.ts`).
 */

/** A post on screen: the game and why it is where it is (part 6: or a player's moment on that game, `post.moment`). */
export interface PostItem {
  entry: CatalogEntry;
  post: HomePost;
}

/** A post's key on the page: its game, or its moment (a moment's game may have its own post too). */
export const postKey = (item: PostItem): string => (item.post.moment ? `m:${item.post.moment.id}` : item.entry.id);

/** A followed creator's game is new this long (days), as the server's `home_new_days`. */
export const NEW_DAYS = 7;
/** Every this-many-th post is a game in its trial (the server's `home_trial_every`). */
export const TRIAL_EVERY = 4;

const DAY_MS = 24 * 60 * 60 * 1000;

/** A game's creator as the catalog knows them (no photo, no name, no badge: the server's word only). */
export function personOfEntry(entry: Pick<CatalogEntry, 'creatorHandle' | 'creatorAvatar'>): HomePerson | undefined {
  const handle = entry.creatorHandle;
  if (!handle) return undefined;
  const house = handle === HOUSE_HANDLE;
  const avatar = entry.creatorAvatar ?? (house ? HOUSE_AVATAR : undefined);
  return { handle, ...(avatar ? { avatar } : {}), house, adult: false, verified: false, ...(house ? { name: HOUSE_NAME } : {}), local: true };
}

/** When the catalog says a game came in (its publish day, noon UTC), in ms; undefined for the house's own games. */
export function addedAt(entry: Pick<CatalogEntry, 'added'>): number | undefined {
  if (!entry.added) return undefined;
  const at = Date.parse(`${entry.added}T12:00:00Z`);
  return Number.isFinite(at) ? at : undefined;
}

/** A followed creator's game published in the last `NEW_DAYS` days. */
export function isFollowedNew(entry: CatalogEntry, followed: ReadonlySet<string>, today: string): boolean {
  if (!entry.studio || !entry.added || !entry.creatorHandle || !followed.has(entry.creatorHandle)) return false;
  const age = daysBetween(entry.added, today);
  return age !== null && age >= 0 && age < NEW_DAYS;
}

export interface LocalOrderOptions {
  /** The handles this device follows. */
  followed: ReadonlySet<string>;
  /** The session's game records (`[shown, held]`), for the trial. */
  stats?: GameStats | null;
  /** Today, UTC (`YYYY-MM-DD`). */
  today: string;
}

/**
 * The device's own Home order over `games` (already in the session's order): followed creators' new games, then the rest,
 * with every `TRIAL_EVERY`-th post a game in its trial (least shown first) while one is left.
 */
export function localHomeOrder(games: readonly CatalogEntry[], options: LocalOrderOptions): PostItem[] {
  const { followed, stats, today } = options;
  const newest = (a: CatalogEntry, b: CatalogEntry) => (b.added ?? '').localeCompare(a.added ?? '');
  const followedNew = games.filter((entry) => isFollowedNew(entry, followed, today)).sort(newest);
  const taken = new Set(followedNew.map((entry) => entry.id));
  const shown = (entry: CatalogEntry) => stats?.games[entry.id]?.[0] ?? 0;
  const trial = games.filter((entry) => !taken.has(entry.id) && inTrial(entry, stats, today)).sort((a, b) => shown(a) - shown(b) || newest(a, b));
  for (const entry of trial) taken.add(entry.id);
  const main: PostItem[] = [
    ...followedNew.map((entry) => item(entry, 'followed')),
    ...games.filter((entry) => !taken.has(entry.id)).map((entry) => item(entry, 'recent')),
  ];
  const out: PostItem[] = [];
  let m = 0;
  let t = 0;
  while (m < main.length || t < trial.length) {
    const trialTurn = out.length % TRIAL_EVERY === TRIAL_EVERY - 1;
    if (t < trial.length && (trialTurn || m >= main.length)) out.push(item(trial[t++]!, 'trial'));
    else out.push(main[m++]!);
  }
  return out;
}

function item(entry: CatalogEntry, why: PostReason): PostItem {
  const at = addedAt(entry);
  const creator = personOfEntry(entry);
  return { entry, post: { game: entry.id, why, ...(at !== undefined ? { at } : {}), ...(creator ? { creator } : {}) } };
}

/** 2026-12-22: the post of a new house game that leads Home before the server's pages named it. */
export const newsPost = (entry: CatalogEntry): PostItem => item(entry, 'recent');

/** The catalog games the server never named, after its last page, in the session's order: the merge rule for the house's games. */
export function leftoverPosts(games: readonly CatalogEntry[], named: ReadonlySet<string>): PostItem[] {
  return games.filter((entry) => !named.has(entry.id)).map((entry) => item(entry, 'recent'));
}

/** The server's posts over the games the app has (a post whose game the app cannot show is left out). */
export function postsOf(posts: readonly HomePost[], byId: ReadonlyMap<string, CatalogEntry>): PostItem[] {
  const out: PostItem[] = [];
  for (const post of posts) {
    const entry = byId.get(post.game);
    if (entry) out.push({ entry, post: post.creator ? post : { ...post, ...withCreator(entry) } });
  }
  return out;
}

const withCreator = (entry: CatalogEntry): { creator?: HomePerson } => {
  const creator = personOfEntry(entry);
  return creator ? { creator } : {};
};

/** A circle at the top of Home: a followed creator with a new game, and that game (their newest). */
export interface Circle {
  person: HomePerson;
  entry: CatalogEntry;
  at?: number;
}

/**
 * The circles: every followed creator with a game newer than `NEW_DAYS` days, their newest one, from the server's followed
 * posts and the device's own follows over the catalog. The ones this device has not opened yet first, then the rest;
 * newest first in each.
 */
export function circlesOf(items: readonly PostItem[], games: readonly CatalogEntry[], options: { followed: ReadonlySet<string>; today: string; seen: (handle: string, game: string) => boolean; now: number }): Circle[] {
  const best = new Map<string, Circle>();
  const offer = (circle: Circle) => {
    const was = best.get(circle.person.handle);
    if (!was || (circle.at ?? 0) > (was.at ?? 0)) best.set(circle.person.handle, circle);
  };
  for (const { entry, post } of items) {
    if (post.why !== 'followed' || !post.creator || post.creator.house) continue;
    if (post.at !== undefined && options.now - post.at > NEW_DAYS * DAY_MS) continue;
    offer({ person: post.creator, entry, ...(post.at !== undefined ? { at: post.at } : {}) });
  }
  for (const entry of games) {
    if (!isFollowedNew(entry, options.followed, options.today)) continue;
    const person = personOfEntry(entry);
    const at = addedAt(entry);
    if (person && !best.has(person.handle)) offer({ person, entry, ...(at !== undefined ? { at } : {}) });
  }
  const all = [...best.values()].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const unseen = all.filter((circle) => !options.seen(circle.person.handle, circle.entry.id));
  const seen = all.filter((circle) => options.seen(circle.person.handle, circle.entry.id));
  return [...unseen, ...seen];
}

/** How long ago, Instagram's way: "now", "5 min", "2 h", "3 d", "2 w", "1 y"; and in words for a screen reader. */
export function timeAgo(at: number, now: number): { short: string; long: string } {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  if (minutes < 1) return { short: tr('now'), long: tr('just now') };
  if (minutes < 60) return { short: `${minutes} min`, long: tn(minutes, '{n} minute ago', '{n} minutes ago') };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { short: `${hours} h`, long: tn(hours, '{n} hour ago', '{n} hours ago') };
  const days = Math.floor(hours / 24);
  if (days < 7) return { short: tr`${days} d`, long: tn(days, '{n} day ago', '{n} days ago') };
  const weeks = Math.floor(days / 7);
  if (days < 365) return { short: tr`${weeks} w`, long: tn(weeks, '{n} week ago', '{n} weeks ago') };
  const years = Math.floor(days / 365);
  return { short: tr`${years} y`, long: tn(years, '{n} year ago', '{n} years ago') };
}

/** The games a search finds, by title or description (house games and Studio games alike): title first, best first. */
export function searchGames(games: readonly CatalogEntry[], raw: string, max = 30): CatalogEntry[] {
  const q = raw.trim().toLowerCase();
  if (!q) return [];
  const scored: Array<{ entry: CatalogEntry; score: number; i: number }> = [];
  games.forEach((entry, i) => {
    const title = entry.title.toLowerCase();
    const words = title.split(/[^a-z0-9]+/);
    const about = (entry.description ?? '').toLowerCase();
    const score = title.startsWith(q) ? 0 : words.some((word) => word.startsWith(q)) ? 1 : title.includes(q) ? 2 : about.includes(q) ? 3 : -1;
    if (score >= 0) scored.push({ entry, score, i });
  });
  return scored.sort((a, b) => a.score - b.score || a.i - b.i).slice(0, max).map(({ entry }) => entry);
}

/** Without the server: the creators of the games the app has, found by handle (or the house's name). */
export function localPlayers(games: readonly CatalogEntry[], raw: string, max = 20): HomePerson[] {
  const q = raw.trim().replace(/^@+/, '').toLowerCase();
  if (!q) return [];
  const seen = new Map<string, HomePerson>();
  for (const entry of games) {
    const person = personOfEntry(entry);
    if (!person || seen.has(person.handle)) continue;
    if (person.handle.includes(q) || (person.name ?? '').toLowerCase().includes(q)) seen.set(person.handle, person);
  }
  return [...seen.values()].sort((a, b) => Number(!a.handle.startsWith(q)) - Number(!b.handle.startsWith(q)) || a.handle.length - b.handle.length).slice(0, max);
}
