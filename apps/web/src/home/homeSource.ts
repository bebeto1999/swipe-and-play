import { HOUSE_AVATAR, HOUSE_HANDLE, HOUSE_NAME, isAvatar, isHandle, isScreenedPhotoPath, parseGameRecord, profileNameOf, type GameRecord } from '@sap/shared';
import { loadCatalogIndex } from '../catalog/catalog';
import { parseMoment, type MomentView } from '../moments/momentSource';
import { appCloud } from '../supabase/cloud';

/**
 * The Instagram-style Home's server calls (part 4a, 2026-12-09; `supabase/migrations/20261210060000_home.sql`, NOT
 * APPLIED until the owner's go): the posts in the Home order a page at a time (`home_feed`), Rising creators
 * (`rising_creators`), the Player of the week (`player_of_week`) and Players search (`search_players`). Every answer is
 * read here, field by field: a value that does not read is dropped (a post, a person), never shown half. Faces follow the
 * teen rule twice: the server sends a photo and a name for 16 and over only, and the parser drops a stray one too.
 *
 * Without a server (no Supabase, the migration not applied yet, an outage) each call answers null and the page does
 * without: the device orders the games itself (`homeOrder.ts`), and the cards built on real numbers are not drawn.
 */

/** A player's face on Home: the handle and the drawn avatar for everyone; the photo and the name for 16 and over. */
export interface HomePerson {
  handle: string;
  /** A library avatar id, or the house mark. */
  avatar?: string;
  house: boolean;
  /** 16 and over (the server's word): only then a photo, a name or counts. */
  adult: boolean;
  verified: boolean;
  /** The screened photo's key (`photos/<id>/<sha256>.<ext>`), 16 and over only. */
  photo?: string;
  name?: string;
  /** Made on the device from the catalog (no server): its band is not known, so `adult` false says nothing about counts. */
  local?: true;
}

/** Why a post is where it is: a followed creator's new game, a game catching on, a game in its trial, or the rest. */
export const POST_REASONS = ['followed', 'hot', 'trial', 'recent'] as const;
export type PostReason = (typeof POST_REASONS)[number];

export interface HomePost {
  game: string;
  why: PostReason;
  /** The publish time (ms); absent for a house game, which has none. */
  at?: number;
  /** The game's creator as the server knows them; absent for a game without a handle. */
  creator?: HomePerson;
  /**
   * Part 6: a player's moment on this game (`home_feed`'s `{kind: 'moment'}` posts, about one in five, never two in a row):
   * the post shows the moment, not the game. `why` is `followed` for a player the caller follows, else `recent`.
   */
  moment?: MomentView;
}

export interface HomePage {
  posts: HomePost[];
  /** The next page's cursor. */
  cursor: string;
  /** No page after this one. */
  done: boolean;
}

export interface RisingCreator extends HomePerson {
  /** New followers this week; null for a teen (no counts under 16). */
  followers: number | null;
  /** Plays of their games this week; null for a teen. */
  plays: number | null;
}

export interface WeekPlayer extends HomePerson {
  /** Weekly crowns held this week (1 or more). */
  crowns: number;
  /** Crowns this week less last week's. */
  improved: number;
}

export interface FoundPlayer extends HomePerson {
  /** Whether the caller follows them (the server's word; the device's store has the last say on screen). */
  following: boolean;
}

/**
 * Home B's shelves (2026-12-10, the owner's pick "B with Teasers"; `supabase/migrations/20261210100000_home_shelves.sql`,
 * NOT APPLIED until the owner's go): `home_shelves()` answers the three in one call.
 * - The game of the day: the same game for everyone on one UTC day (the server keeps the day's pick), with its shown best
 *   when there is one (the holder as the record pill names them: the handle and the drawn avatar for everyone, the photo
 *   for 16 and over only). `why`: `played` (players keep playing it), `house` (too little data: a house game), `any`.
 * - Trending this week: games by plays in the last 7 days; `plays` is null where the counts may not show (a game by a
 *   player under 16 or of an unknown band, `game_counts`' rule).
 * - Crowns up for grabs: games showing a best, by plays this week, never one whose best or this week's crown is the caller's.
 */
export interface DayGame {
  game: string;
  why: 'played' | 'house' | 'any';
  /** The game's shown best (`score` set), or null: none yet, or its board is closed. */
  best: GameRecord | null;
}

export interface TrendingGame {
  game: string;
  /** Plays in the last 7 days; null where the counts may not show. */
  plays: number | null;
}

export interface CrownGame {
  game: string;
  /** The shown best (never the caller's). */
  best: GameRecord;
}

export interface HomeShelves {
  /** The UTC day the game of the day is for (`YYYY-MM-DD`). */
  day: string;
  dayGame: DayGame | null;
  trending: TrendingGame[];
  crowns: CrownGame[];
}

/** What Home asks of the server. Each call answers null when there is nothing to say or the call failed. */
export interface HomeSource {
  page(cursor: string | null, limit: number): Promise<HomePage | null>;
  rising(): Promise<RisingCreator[] | null>;
  playerOfWeek(): Promise<WeekPlayer | null>;
  searchPlayers(query: string): Promise<FoundPlayer[] | null>;
  /** Home B's shelves; absent on an older stand-in (the device then fills them from the catalog). */
  shelves?(): Promise<HomeShelves | null>;
}

export const HOME_FEED_RPC = 'home_feed';
export const RISING_CREATORS_RPC = 'rising_creators';
export const PLAYER_OF_WEEK_RPC = 'player_of_week';
export const SEARCH_PLAYERS_RPC = 'search_players';
export const HOME_SHELVES_RPC = 'home_shelves';
/** A page's size: ten posts, as the feed's. */
export const HOME_PAGE_SIZE = 10;
/** A search's query, at most (the server cuts there too). */
export const SEARCH_QUERY_MAX = 30;

const GAME_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** A person as the server sent it, or null. */
export function parsePerson(value: unknown): HomePerson | null {
  if (!isRecord(value) || !isHandle(value.handle)) return null;
  const house = value.house === true || value.handle === HOUSE_HANDLE;
  const adult = value.adult === true;
  const avatar = isAvatar(value.avatar) || value.avatar === HOUSE_AVATAR ? (value.avatar as string) : house ? HOUSE_AVATAR : undefined;
  const photo = adult && !house && isScreenedPhotoPath(value.photo) ? value.photo : undefined;
  const name = house ? HOUSE_NAME : adult ? profileNameOf(value.name) : null;
  return {
    handle: value.handle,
    ...(avatar ? { avatar } : {}),
    house,
    adult,
    verified: value.verified === true,
    ...(photo ? { photo } : {}),
    ...(name ? { name } : {}),
  };
}

/** One post, or null. Part 6: a moment post (`kind: 'moment'`) reads as its moment, or not at all. */
export function parsePost(value: unknown): HomePost | null {
  if (isRecord(value) && value.kind === 'moment') {
    const moment = parseMoment(value.moment);
    return moment ? { game: moment.game, why: value.why === 'followed' ? 'followed' : 'recent', at: moment.at, moment } : null;
  }
  if (!isRecord(value) || typeof value.game !== 'string' || !GAME_ID.test(value.game)) return null;
  const why = (POST_REASONS as readonly unknown[]).includes(value.why) ? (value.why as PostReason) : 'recent';
  const at = typeof value.at === 'string' ? Date.parse(value.at) : NaN;
  const creator = parsePerson(value.creator);
  return { game: value.game, why, ...(Number.isFinite(at) ? { at } : {}), ...(creator ? { creator } : {}) };
}

/** `home_feed`'s answer, or null when it does not read. */
export function parseHomePage(value: unknown): HomePage | null {
  if (!isRecord(value) || !Array.isArray(value.posts) || typeof value.cursor !== 'string' || typeof value.done !== 'boolean') return null;
  const posts = value.posts.map(parsePost).filter((post): post is HomePost => post !== null);
  return { posts, cursor: value.cursor, done: value.done };
}

/** `rising_creators`' answer (the ones that read), or null. */
export function parseRising(value: unknown): RisingCreator[] | null {
  if (!Array.isArray(value)) return null;
  const out: RisingCreator[] = [];
  for (const item of value) {
    const person = parsePerson(item);
    if (!person || person.house || !isRecord(item)) continue;
    out.push({ ...person, followers: person.adult && isCount(item.followers) ? item.followers : null, plays: person.adult && isCount(item.plays) ? item.plays : null });
  }
  return out;
}

/** `player_of_week`'s answer, or null (nobody this week, or it does not read). */
export function parseWeekPlayer(value: unknown): WeekPlayer | null {
  const person = parsePerson(value);
  if (!person || !isRecord(value) || !isCount(value.crowns) || value.crowns < 1) return null;
  const improved = typeof value.improved === 'number' && Number.isInteger(value.improved) ? value.improved : 0;
  return { ...person, crowns: value.crowns, improved };
}

/** `search_players`' answer (the ones that read), or null. */
export function parsePlayers(value: unknown): FoundPlayer[] | null {
  if (!Array.isArray(value)) return null;
  const out: FoundPlayer[] = [];
  for (const item of value) {
    const person = parsePerson(item);
    if (person && isRecord(item)) out.push({ ...person, following: item.following === true });
  }
  return out;
}

/** At most this many trending games and crowns are read from an answer (the server sends 30 and 20). */
export const SHELF_READ_MAX = 50;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A shelf's best (the game of the day's, a crown's) as the record pill reads one (`@sap/shared` `parseGameRecord`: the handle
 * and its drawn avatar, the photo only when it is a screened picture's key, the badge), or null: no score, or it does not read.
 */
export function parseShelfBest(game: string, value: unknown): GameRecord | null {
  if (!isRecord(value)) return null;
  const record = parseGameRecord({ game, score: value.score, handle: value.handle, avatar: value.avatar, photo: value.photo, verified: value.verified, house: false, mine: value.mine });
  return record && record.score !== null ? record : null;
}

/** `home_shelves`' answer, or null when it does not read (an entry that does not read is dropped, never shown half). */
export function parseShelves(value: unknown): HomeShelves | null {
  if (!isRecord(value) || typeof value.day !== 'string' || !DAY.test(value.day) || !Array.isArray(value.trending) || !Array.isArray(value.crowns)) return null;
  let dayGame: DayGame | null = null;
  const day = value.game_of_day;
  if (isRecord(day) && typeof day.game === 'string' && GAME_ID.test(day.game)) {
    const why = day.why === 'house' || day.why === 'any' ? day.why : 'played';
    dayGame = { game: day.game, why, best: parseShelfBest(day.game, day.best) };
  }
  const trending: TrendingGame[] = [];
  for (const item of value.trending.slice(0, SHELF_READ_MAX)) {
    if (!isRecord(item) || typeof item.game !== 'string' || !GAME_ID.test(item.game) || trending.some((t) => t.game === item.game)) continue;
    trending.push({ game: item.game, plays: isCount(item.plays) ? item.plays : null });
  }
  const crowns: CrownGame[] = [];
  for (const item of value.crowns.slice(0, SHELF_READ_MAX)) {
    if (!isRecord(item) || typeof item.game !== 'string' || !GAME_ID.test(item.game) || crowns.some((c) => c.game === item.game)) continue;
    const best = parseShelfBest(item.game, item);
    // Never the caller's own crown (the server leaves them out; a stray one is dropped here too).
    if (best && !best.mine) crowns.push({ game: item.game, best });
  }
  return { day: value.day, dayGame, trending, crowns };
}

/** A search query as the server reads it: no "@" in front, lower case, trimmed, 30 characters at most. */
export const tidyQuery = (raw: string): string => raw.trim().replace(/^@+/, '').toLowerCase().slice(0, SEARCH_QUERY_MAX);

export type HomeRpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

/** The five calls over an RPC; a failure (or an answer that does not read) is null, never a throw. */
export function homeSourceOf(rpc: HomeRpc): HomeSource {
  const call = async <T>(fn: string, args: Record<string, unknown>, parse: (value: unknown) => T | null): Promise<T | null> => {
    try {
      return parse(await rpc(fn, args));
    } catch {
      return null;
    }
  };
  return {
    page: (cursor, limit) => call(HOME_FEED_RPC, { p_cursor: cursor, p_limit: limit }, parseHomePage),
    rising: () => call(RISING_CREATORS_RPC, {}, parseRising),
    playerOfWeek: () => call(PLAYER_OF_WEEK_RPC, {}, parseWeekPlayer),
    searchPlayers: (query) => {
      const q = tidyQuery(query);
      return q ? call(SEARCH_PLAYERS_RPC, { p_query: q }, parsePlayers) : Promise.resolve([]);
    },
    shelves: () => call(HOME_SHELVES_RPC, {}, parseShelves),
  };
}

declare global {
  interface Window {
    /** Dev builds only: the end-to-end specs' stand-in for Home's server calls (part 4a). */
    __sapHome?: HomeSource;
  }
}

/** Dev and design-lint builds: `?people=seed` gives Home seeded people (circles, Rising creators, the Player of the week, search). */
export const PEOPLE_SEED_PARAM = 'people';

/** The app's source: the cloud's, else the dev stand-in (dev builds), else the seed (dev and lint builds), else null. */
export function appHome(): HomeSource | null {
  const cloud = appCloud();
  if (cloud) {
    return homeSourceOf(async (fn, args) => {
      await cloud.session.ready();
      const client = await cloud.client();
      const { data, error } = await client.rpc(fn, args);
      if (error) throw new Error(error.message);
      return data as unknown;
    });
  }
  if (typeof window === 'undefined') return null;
  if (import.meta.env.DEV && window.__sapHome) return window.__sapHome;
  if ((import.meta.env.DEV || import.meta.env.MODE === 'lint') && new URLSearchParams(window.location.search).get(PEOPLE_SEED_PARAM) === 'seed') return seedHome();
  return null;
}

/** The seed's people (never real accounts): adults with names, one verified, and a teen (the handle and drawing only). */
export const SEED_PEOPLE: readonly HomePerson[] = [
  { handle: 'mia_plays', avatar: 'star-pink', house: false, adult: true, verified: true, name: 'Mia' },
  { handle: 'kofi_makes', avatar: 'bolt-lime', house: false, adult: true, verified: false, name: 'Kofi' },
  { handle: 'awa_games', avatar: 'note-ink', house: false, adult: false, verified: false },
  { handle: 'leo_builds', avatar: 'wave-pink', house: false, adult: true, verified: false },
  { handle: 'nina_pixels', avatar: 'moon-paper', house: false, adult: true, verified: false, name: 'Nina' },
  { handle: 'sam_jumps', avatar: 'leaf-lime', house: false, adult: true, verified: false },
];

const HOUSE_PERSON: HomePerson = { handle: HOUSE_HANDLE, avatar: HOUSE_AVATAR, house: true, adult: true, verified: false, name: HOUSE_NAME };
const HOUR = 60 * 60 * 1000;

/**
 * The seeded server (dev and lint builds, `?people=seed`): the catalog in its own order, the first three posts new games by
 * people "you follow", every 4th a game in its trial, the rest the house's; six seeded people for the cards and the search.
 * Stand-in data to look at, never a real number.
 */
export function seedHome(now: () => number = Date.now): HomeSource {
  let ids: Promise<string[]> | null = null;
  const catalog = () => (ids ??= loadCatalogIndex(undefined, { studio: null }).then((index) => index.games.map((game) => game.id)));
  const people = [...SEED_PEOPLE];
  return {
    async page(cursor, limit) {
      const all = await catalog();
      const dealt = new Set((cursor ?? '').replace(/^h1:/, '').split(',').filter(Boolean));
      const rest = all.filter((id) => !dealt.has(id));
      const page = rest.slice(0, Math.max(1, Math.min(limit, 30)));
      const posts: HomePost[] = page.map((game, i) => {
        const at = dealt.size + i;
        if (at < 3) return { game, why: 'followed', at: now() - (at + 1) * 5 * HOUR, creator: people[at] };
        if (at % 4 === 3) return { game, why: 'trial', at: now() - (at + 2) * 9 * HOUR, creator: people[3 + ((at >> 2) % 3)] };
        return { game, why: at < 6 ? 'hot' : 'recent', creator: HOUSE_PERSON };
      });
      const next = [...dealt, ...page];
      return { posts, cursor: `h1:${next.join(',')}`, done: next.length >= all.length };
    },
    rising: async () =>
      people.map((person, i) => ({ ...person, followers: person.adult ? [120, 64, 0, 31, 18, 9][i] ?? 0 : null, plays: person.adult ? [4820, 2210, 0, 960, 640, 300][i] ?? 0 : null })),
    playerOfWeek: async () => ({ ...people[1]!, crowns: 4, improved: 3 }),
    // Home B: the game of the day turns with the date over the catalog's first ten (Kofi's best on it), the catalog's first
    // twelve trend (the 4th by the teen: no plays shown), five crowns up for grabs (the teen's: the handle and drawing only).
    shelves: async () => {
      const all = await catalog();
      const day = new Date(now()).toISOString().slice(0, 10);
      const turn = Math.floor(now() / (24 * HOUR));
      const pool = all.slice(0, Math.min(10, all.length));
      const pick = pool.length ? pool[turn % pool.length]! : null;
      const best = (game: string, person: HomePerson, score: number) =>
        parseShelfBest(game, { score, handle: person.handle, avatar: person.avatar, photo: person.photo, verified: person.verified, mine: false });
      const plays = [640, 312, 205, 180, 151, 122, 98, 76, 54, 41, 33, 20];
      return {
        day,
        dayGame: pick ? { game: pick, why: 'played', best: best(pick, people[1]!, 1110) } : null,
        trending: all.slice(0, plays.length).map((game, i) => ({ game, plays: i === 3 ? null : plays[i]! })),
        crowns: all.slice(2, 7).flatMap((game, i) => {
          const record = best(game, people[(i + 1) % people.length]!, [66, 23, 2, 410, 1300][i]!);
          return record ? [{ game, best: record }] : [];
        }),
      };
    },
    searchPlayers: async (query) => {
      const q = tidyQuery(query);
      if (!q) return [];
      return [HOUSE_PERSON, ...people]
        .filter((person) => person.handle.includes(q) || (person.name ?? '').toLowerCase().includes(q))
        .map((person) => ({ ...person, following: false }));
    },
  };
}
