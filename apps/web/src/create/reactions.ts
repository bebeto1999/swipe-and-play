/**
 * Creator numbers with plain advice (the owner's polish plan, point 4, 2026-12-09): "polished games without forcing
 * creators". Under Create, an account sees for each of its own games how players react (saw it, started it, kept playing
 * past 20 s, left within 5 s, played again), next to what is typical on Swipe & Play, with one to three lines of plain,
 * friendly advice so a beginner knows what to try next.
 *
 * The numbers come from the server's `public.my_games_reactions()` (`supabase/migrations/20261209020000_creator_advice.sql`:
 * signed-in callers, the caller's own games only, `game_scores`' counts over the score window, each rate null under the
 * advice's minimum of players, the typical rates the medians over the published games with enough players). The advice is
 * chosen here, from those numbers alone: plain TS, no React, so the rules are tested on their own.
 */

import { num, t } from '@sap/shared/i18n';

export const MY_GAMES_REACTIONS_RPC = 'my_games_reactions';

/** The advice's minimum (the SQL's `v_min`; `schema.test.ts` keeps them equal): a rate, and advice from it, needs this many players. */
export const ADVICE_MIN_PLAYERS = 30;
/** At most this many advice lines a game. */
export const ADVICE_MAX_LINES = 3;

/** published: in the feed; review: a report holds it; hidden: the owner took it down; private: its creator hid it (2026-12-16). */
export type ReactionStatus = 'published' | 'review' | 'hidden' | 'private';

/** A game's rates (0 to 1), each null under the minimum of its base (seen for `start`, plays for the rest). */
export interface ReactionRates {
  start: number | null;
  hold: number | null;
  quickExit: number | null;
  replay: number | null;
}

/** One of the caller's games: its counts over the window and its rates. */
export interface GameReactions {
  game: string;
  title: string;
  status: ReactionStatus;
  publishedAt: string | null;
  /** Times its card was seen (impressions). */
  seen: number;
  /** Runs started from the card (plays minus replays). */
  started: number;
  /** Every run, replays included: the base of the hold, quick-exit and replay rates. */
  plays: number;
  /** Runs past 20 s. */
  held: number;
  /** Runs left within 5 s. */
  quickExits: number;
  /** Play again. */
  replays: number;
  rates: ReactionRates;
}

/** What is typical: the medians over the published games with enough players (`games`), or the ranking's priors (`defaults`). */
export interface TypicalRates {
  from: 'games' | 'defaults';
  /** How many games the medians are over (fewer than five: the defaults stand in). */
  games: number;
  start: number;
  hold: number;
  quickExit: number;
  replay: number;
}

export interface Reactions {
  /** The window the counts are over, in days. */
  days: number;
  minPlayers: number;
  /** When the scores were last counted. */
  at: string | null;
  typical: TypicalRates;
  games: GameReactions[];
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null);
/** A rate: 0 to 1, or null; undefined when it is neither. */
const rate = (value: unknown): number | null | undefined => (value === null || value === undefined ? null : typeof value === 'number' && value >= 0 && value <= 1 ? value : undefined);
const isStatus = (value: unknown): value is ReactionStatus => value === 'published' || value === 'review' || value === 'hidden' || value === 'private';

function readGame(row: unknown): GameReactions | null {
  if (!isRecord(row) || typeof row.game !== 'string' || !row.game || !isStatus(row.status)) return null;
  const [seen, started, plays, held, quickExits, replays] = ['seen', 'started', 'plays', 'held', 'quick_exits', 'replays'].map((key) => count(row[key]));
  const [start, hold, quickExit, replay] = ['start_rate', 'hold_rate', 'quick_exit_rate', 'replay_rate'].map((key) => rate(row[key]));
  if (seen == null || started == null || plays == null || held == null || quickExits == null || replays == null) return null;
  if (start === undefined || hold === undefined || quickExit === undefined || replay === undefined) return null;
  return {
    game: row.game,
    title: typeof row.title === 'string' && row.title.trim() ? row.title : t('Untitled game'),
    status: row.status,
    publishedAt: typeof row.published_at === 'string' ? row.published_at : null,
    seen,
    started,
    plays,
    held,
    quickExits,
    replays,
    rates: { start, hold, quickExit, replay },
  };
}

function readTypical(value: unknown): TypicalRates | null {
  if (!isRecord(value) || (value.from !== 'games' && value.from !== 'defaults')) return null;
  const [start, hold, quickExit, replay] = ['start_rate', 'hold_rate', 'quick_exit_rate', 'replay_rate'].map((key) => rate(value[key]));
  if (start == null || hold == null || quickExit == null || replay == null) return null;
  return { from: value.from, games: count(value.games) ?? 0, start, hold, quickExit, replay };
}

/** The server's answer; throws when it does not read as one (a malformed game is left out). */
export function parseReactions(data: unknown): Reactions {
  if (!isRecord(data) || !Array.isArray(data.games)) throw new Error('not an answer of my_games_reactions');
  const typical = readTypical(data.typical);
  if (!typical) throw new Error('my_games_reactions: no typical rates');
  const days = count(data.days);
  const minPlayers = count(data.min_players);
  return {
    days: days && days > 0 ? days : 90,
    minPlayers: minPlayers && minPlayers > 0 ? minPlayers : ADVICE_MIN_PLAYERS,
    at: typeof data.at === 'string' ? data.at : null,
    typical,
    games: data.games.flatMap((row) => readGame(row) ?? []),
  };
}

// ---------------------------------------------------------------------------------------------
// What the screen shows.
// ---------------------------------------------------------------------------------------------

/** 1,240 (the app's en-US grouping). */
export const figure = (value: number): string => num(value);
/** "45%" (whole percent). */
export const percent = (value: number): string => `${Math.round(value * 100)}%`;

export type NumberId = 'seen' | 'started' | 'held' | 'quick' | 'again';

/** One number of a game: its label, the count, and once there are enough players its share and the typical share. */
export interface NumberLine {
  id: NumberId;
  label: string;
  count: string;
  share?: string;
  typical?: string;
}

export const NUMBER_LABELS: Readonly<Record<NumberId, string>> = {
  seen: t('Saw it'),
  started: t('Started it'),
  held: t('Kept playing past 20 s'),
  quick: t('Left within 5 s'),
  again: t('Played again'),
};

/** The five numbers of a game in plain words. The typical share shows only when it is measured on the platform's games. */
export function numberLines(game: GameReactions, typical: TypicalRates): NumberLine[] {
  const measured = typical.from === 'games';
  const line = (id: NumberId, n: number, value: number | null, of: string, usual: number): NumberLine => ({
    id,
    label: NUMBER_LABELS[id],
    count: figure(n),
    ...(value !== null ? { share: t`${percent(value)} of ${of}` } : {}),
    ...(value !== null && measured ? { typical: t`Typical: ${percent(usual)}` } : {}),
  });
  return [
    { id: 'seen', label: NUMBER_LABELS.seen, count: figure(game.seen) },
    line('started', game.started, game.rates.start, t('those who saw it'), typical.start),
    line('held', game.held, game.rates.hold, t('runs'), typical.hold),
    line('quick', game.quickExits, game.rates.quickExit, t('runs'), typical.quickExit),
    line('again', game.replays, game.rates.replay, t('runs'), typical.replay),
  ];
}

// ---------------------------------------------------------------------------------------------
// The advice.
// ---------------------------------------------------------------------------------------------

export type AdviceId = 'starts' | 'quick' | 'hold' | 'replays' | 'praise-starts' | 'praise-quick' | 'praise-hold' | 'praise-replays' | 'praise' | 'wait' | 'more';

export interface Advice {
  id: AdviceId;
  /** A tip to try, praise, or a line saying the advice waits for more players. */
  tone: 'tip' | 'praise' | 'wait';
  text: string;
}

/** The advice's words: short, friendly, one thing to try each. */
export const ADVICE_COPY = {
  starts: t('The cover and first moment don’t invite a tap. Show the action in the very first second.'),
  quick: t('Make the start clearer: show the goal in the first 5 seconds.'),
  hold: t('Add feedback: sounds, effects, a score that climbs.'),
  replays: t('Keep a run short and the next try one tap away.'),
  praiseStarts: t('More players tap it than on most games. Your first moment works!'),
  praiseQuick: t('Few players leave in the first seconds. Your start is clear!'),
  praiseHold: t('Players keep playing longer than on most games. Great work!'),
  praiseReplays: t('Players go for another try more than on most games. Nice!'),
  praise: t('Players like it as much as most games here. Keep polishing!'),
  wait: (min: number, seen: number) => t`Advice after ${figure(min)} players (${figure(seen)} so far).`,
  more: (min: number, plays: number) => t`More advice after ${figure(min)} plays (${figure(plays)} so far).`,
} as const;

/**
 * How far from typical a rate must be to count as clearly lower or higher: one standard error of the typical rate over the
 * game's base (small bases need a bigger gap), never under 15% of the typical rate or 2 points.
 */
export function adviceMargin(typical: number, base: number): number {
  const spread = base > 0 ? Math.sqrt((typical * (1 - typical)) / base) : 1;
  return Math.max(spread, typical * 0.15, 0.02);
}

type Metric = 'starts' | 'quick' | 'hold' | 'replays';
/** The funnel's order: the tap, the first seconds, the hold, the next try. */
const FUNNEL: readonly Metric[] = ['starts', 'quick', 'hold', 'replays'];

const TIPS: Readonly<Record<Metric, Advice>> = {
  starts: { id: 'starts', tone: 'tip', text: ADVICE_COPY.starts },
  quick: { id: 'quick', tone: 'tip', text: ADVICE_COPY.quick },
  hold: { id: 'hold', tone: 'tip', text: ADVICE_COPY.hold },
  replays: { id: 'replays', tone: 'tip', text: ADVICE_COPY.replays },
};
const PRAISE: Readonly<Record<Metric, Advice>> = {
  starts: { id: 'praise-starts', tone: 'praise', text: ADVICE_COPY.praiseStarts },
  quick: { id: 'praise-quick', tone: 'praise', text: ADVICE_COPY.praiseQuick },
  hold: { id: 'praise-hold', tone: 'praise', text: ADVICE_COPY.praiseHold },
  replays: { id: 'praise-replays', tone: 'praise', text: ADVICE_COPY.praiseReplays },
};

/**
 * One to three lines from the numbers:
 * - under the minimum of players who saw it: one line saying when advice comes ("Advice after 30 players");
 * - each rate clearly worse than typical is a tip (fewer taps, more quick exits, a shorter hold, fewer replays); three at
 *   most, the furthest from typical kept, shown in the funnel's order;
 * - the rate clearly best against typical is praised first, while there is room beside the tips;
 * - nothing clearly worse: praise (the best rate's, else a general line); with too few plays yet for the rest, a line
 *   saying more advice comes after the minimum of plays.
 */
export function adviceFor(game: GameReactions, typical: TypicalRates, minPlayers: number = ADVICE_MIN_PLAYERS): Advice[] {
  if (game.seen < minPlayers || game.rates.start === null) return [{ id: 'wait', tone: 'wait', text: ADVICE_COPY.wait(minPlayers, game.seen) }];
  const checks: Readonly<Record<Metric, { value: number | null; typical: number; base: number; higherIsBetter: boolean }>> = {
    starts: { value: game.rates.start, typical: typical.start, base: game.seen, higherIsBetter: true },
    quick: { value: game.rates.quickExit, typical: typical.quickExit, base: game.plays, higherIsBetter: false },
    hold: { value: game.rates.hold, typical: typical.hold, base: game.plays, higherIsBetter: true },
    replays: { value: game.rates.replay, typical: typical.replay, base: game.plays, higherIsBetter: true },
  };
  // How many margins better (positive) or worse (negative) than typical each known rate is.
  const scores = FUNNEL.flatMap((metric) => {
    const check = checks[metric];
    if (check.value === null) return [];
    const gap = (check.higherIsBetter ? check.value - check.typical : check.typical - check.value) / adviceMargin(check.typical, check.base);
    return [{ metric, gap }];
  });
  const worse = scores.filter((s) => s.gap < -1);
  const tips = [...worse]
    .sort((x, y) => x.gap - y.gap)
    .slice(0, ADVICE_MAX_LINES)
    .map((s) => s.metric);
  const best = [...scores].filter((s) => s.gap > 1).sort((x, y) => y.gap - x.gap)[0];
  const lines: Advice[] = [];
  if (best && tips.length < ADVICE_MAX_LINES) lines.push(PRAISE[best.metric]);
  for (const metric of FUNNEL) if (tips.includes(metric)) lines.push(TIPS[metric]);
  const playsKnown = game.rates.hold !== null;
  if (!tips.length && !playsKnown) lines.push({ id: 'more', tone: 'wait', text: ADVICE_COPY.more(minPlayers, game.plays) });
  else if (!lines.length) lines.push({ id: 'praise', tone: 'praise', text: ADVICE_COPY.praise });
  return lines.slice(0, ADVICE_MAX_LINES);
}

/** Where a game stands, when it is not live: a tag and a line over its numbers. */
export const STATUS_COPY: Readonly<Record<Exclude<ReactionStatus, 'published'>, { tag: string; line: string }>> = {
  review: { tag: t('In review'), line: t('Back in review after a report. These are its numbers so far.') },
  hidden: { tag: t('Taken down'), line: t('Taken down after a review. These are its numbers from before.') },
  private: { tag: t('Hidden'), line: t('Only you can see it. It’s off the feed, Discover, search and your profile, and its links stop working, until you show it again.') },
};

/** The section's words. */
export const YOUR_GAMES_COPY = {
  title: t('Your games'),
  line: (days: number) => t`How players reacted over the last ${figure(days)} days, next to a typical game here, with tips to make yours better.`,
  lineDefaults: (days: number) => t`How players reacted over the last ${figure(days)} days, with tips to make your games better.`,
  loading: t('Getting your games’ numbers.'),
  failed: t('Your games’ numbers didn’t load. Check your connection and try again.'),
  tryAgain: t('Try again'),
  empty: t('Publish a game from the game maker and you’ll see here how players react to it, with tips to make it better.'),
  adviceTitle: t('Tips'),
} as const;

// ---------------------------------------------------------------------------------------------
// Where the numbers come from.
// ---------------------------------------------------------------------------------------------

/** The caller's games and how players react; null when this server has no such function yet (the section stays out). */
export interface ReactionsSource {
  load(): Promise<Reactions | null>;
}

/** An RPC call (`client.rpc` behind the session, or a stand-in): resolves with the data, rejects with the error. */
export type ReactionsRpc = (fn: string) => Promise<unknown>;

/** A server without the migration: PostgREST's "function not found" (PGRST202, 404). */
export function isMissingFunction(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const e = error as { code?: unknown; status?: unknown };
  return e.code === 'PGRST202' || e.status === 404;
}

export function createRpcReactionsSource(rpc: ReactionsRpc): ReactionsSource {
  return {
    async load() {
      let data: unknown;
      try {
        data = await rpc(MY_GAMES_REACTIONS_RPC);
      } catch (error) {
        if (isMissingFunction(error)) return null;
        throw error;
      }
      return parseReactions(data);
    },
  };
}

/** Dev and design-lint builds without a server: three games (one doing well, one with things to fix, one too new to say). */
export function seedReactionsAnswer(now: number = Date.now()): Record<string, unknown> {
  const at = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
  const game = (id: string, title: string, hours: number, n: { seen: number; plays: number; replays: number; held: number; quick: number }) => {
    const started = Math.max(n.plays - n.replays, 0);
    const share = (part: number, whole: number) => (whole >= ADVICE_MIN_PLAYERS ? Math.round(Math.min(part / whole, 1) * 1000) / 1000 : null);
    return {
      game: id,
      title,
      status: 'published',
      published_at: at(hours),
      seen: n.seen,
      started,
      plays: n.plays,
      held: n.held,
      quick_exits: n.quick,
      replays: n.replays,
      start_rate: share(started, n.seen),
      hold_rate: share(n.held, n.plays),
      quick_exit_rate: share(n.quick, n.plays),
      replay_rate: share(n.replays, n.plays),
    };
  };
  return {
    days: 90,
    min_players: ADVICE_MIN_PLAYERS,
    at: at(0),
    typical: { from: 'games', games: 24, start_rate: 0.38, hold_rate: 0.41, quick_exit_rate: 0.22, replay_rate: 0.11 },
    games: [
      game('u-seed00000003', 'Lantern Leap', 20, { seen: 12, plays: 5, replays: 1, held: 2, quick: 1 }),
      game('u-seed00000002', 'Moon Mortar', 120, { seen: 410, plays: 120, replays: 4, held: 22, quick: 48 }),
      game('u-seed00000001', 'Dune Dash', 400, { seen: 860, plays: 520, replays: 110, held: 300, quick: 60 }),
    ],
  };
}

export function seedReactionsSource(now: number = Date.now()): ReactionsSource {
  return createRpcReactionsSource(async () => seedReactionsAnswer(now));
}
