/**
 * Creator stats per game (step 39, `crstats`): the numbers a creator sees for each of their OWN games, read
 * from the server's `public.my_game_stats(p_id)` / `my_games_stats()` (security definer, signed-in callers,
 * rows only for games whose `submitted_by` is the caller; `supabase/migrations/20261119010000_creator_stats.sql`).
 * The server counts from its durable per-game aggregates (`event_hourly`, `game_exit_hist`), never per player,
 * for the last 7 and 28 UTC days, and applies the small numbers rule itself: a rate is null while the count it
 * is a share of is under `STATS_MIN_SAMPLE`, and the screen then says `NOT_ENOUGH`.
 *
 * Plain TS, no zod: what the screen shows is derived here (the funnel, the chart's bars, one or two plain
 * sentences of advice) from the numbers alone, so every figure on screen is one the server sent.
 */

export const MY_GAME_STATS_RPC = 'my_game_stats';
export const MY_GAMES_STATS_RPC = 'my_games_stats';
/** v2.0 step 22: how many published games remix one of the caller's games (`public.my_game_remixes`, `20261127020000_remix.sql`). */
export const MY_GAME_REMIXES_RPC = 'my_game_remixes';

/** The two windows the server counts: the last 7 and 28 UTC days, today included. */
export const STATS_WINDOWS = [7, 28] as const;
export type StatsWindow = (typeof STATS_WINDOWS)[number];
export const STATS_DEFAULT_WINDOW: StatsWindow = 28;
export const WINDOW_LABELS: Readonly<Record<StatsWindow, string>> = { 7: 'Last 7 days', 28: 'Last 28 days' };

/** The small numbers rule (the SQL's `min_sample`; `schema.test.ts` keeps them equal): a rate needs 20 of its base. */
export const STATS_MIN_SAMPLE = 20;
export const NOT_ENOUGH = 'Not enough plays yet';

/** The exit-second buckets of `game_exit_hist` (`to` null: and over). */
export const EXIT_BUCKETS = [
  { from: 0, to: 1 },
  { from: 1, to: 2 },
  { from: 2, to: 3 },
  { from: 3, to: 5 },
  { from: 5, to: 10 },
  { from: 10, to: 20 },
  { from: 20, to: 30 },
  { from: 30, to: 60 },
  { from: 60, to: null },
] as const;

export type ServerStatus = 'review' | 'published' | 'hidden';

/** One bucket: runs the player left early (`left`) and runs that reached game over (`over`). */
export interface ExitBucket {
  from: number;
  to: number | null;
  left: number;
  over: number;
}

/** One game's numbers over one window, as the server counted them. Rates are 0 to 1, or null under the small numbers rule. */
export interface GameStats {
  game: string;
  title: string;
  status: ServerStatus;
  days: StatsWindow;
  /** The first UTC day counted (the window's, or the day the game reached the server). */
  since: string;
  impressions: number;
  previewWatches: number;
  previewRatio: number | null;
  plays: number;
  /** Plays minus replays: the runs started from the card's Play. */
  playTaps: number;
  playRate: number | null;
  holds: number;
  holdRate: number | null;
  replays: number;
  replayRate: number | null;
  quickExits: number;
  quickExitRate: number | null;
  playedReturns: number;
  comebacks: number;
  comebackRate: number | null;
  likes: number;
  saves: number;
  exits: ExitBucket[];
  smallSample: boolean;
  minSample: number;
  /** Events received up to this time are counted (the hourly aggregation's watermark). */
  countedUntil: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null);
const rate = (value: unknown): number | null | undefined => (value === null ? null : typeof value === 'number' && value >= 0 && value <= 1 ? value : undefined);
const isStatus = (value: unknown): value is ServerStatus => value === 'review' || value === 'published' || value === 'hidden';
const isWindow = (value: unknown): value is StatsWindow => (STATS_WINDOWS as readonly unknown[]).includes(value);

function readExits(value: unknown): ExitBucket[] | null {
  if (!Array.isArray(value) || value.length !== EXIT_BUCKETS.length) return null;
  const out: ExitBucket[] = [];
  for (const [i, bucket] of EXIT_BUCKETS.entries()) {
    const item: unknown = value[i];
    if (!isRecord(item) || item.from !== bucket.from || (item.to ?? null) !== bucket.to) return null;
    const left = count(item.left);
    const over = count(item.over);
    if (left === null || over === null) return null;
    out.push({ from: bucket.from, to: bucket.to, left, over });
  }
  return out;
}

/** One row of the RPCs (snake_case, as PostgREST sends it), or null when it is not one. */
export function readGameStats(row: unknown): GameStats | null {
  if (!isRecord(row) || typeof row.game !== 'string' || !isStatus(row.status) || !isWindow(row.days)) return null;
  const counts = ['impressions', 'preview_watches', 'plays', 'play_taps', 'holds', 'replays', 'quick_exits', 'played_returns', 'comebacks', 'likes', 'saves', 'min_sample'].map((key) => count(row[key]));
  const rates = ['preview_ratio', 'play_rate', 'hold_rate', 'replay_rate', 'quick_exit_rate', 'comeback_rate'].map((key) => rate(row[key]));
  const exits = readExits(row.exits);
  if (counts.some((c) => c === null) || rates.some((r) => r === undefined) || !exits || typeof row.small_sample !== 'boolean') return null;
  const [impressions, previewWatches, plays, playTaps, holds, replays, quickExits, playedReturns, comebacks, likes, saves, minSample] = counts as number[];
  const [previewRatio, playRate, holdRate, replayRate, quickExitRate, comebackRate] = rates as Array<number | null>;
  return {
    game: row.game,
    title: typeof row.title === 'string' ? row.title : '',
    status: row.status,
    days: row.days,
    since: typeof row.since === 'string' ? row.since : '',
    impressions: impressions ?? 0,
    previewWatches: previewWatches ?? 0,
    previewRatio: previewRatio ?? null,
    plays: plays ?? 0,
    playTaps: playTaps ?? 0,
    playRate: playRate ?? null,
    holds: holds ?? 0,
    holdRate: holdRate ?? null,
    replays: replays ?? 0,
    replayRate: replayRate ?? null,
    quickExits: quickExits ?? 0,
    quickExitRate: quickExitRate ?? null,
    playedReturns: playedReturns ?? 0,
    comebacks: comebacks ?? 0,
    comebackRate: comebackRate ?? null,
    likes: likes ?? 0,
    saves: saves ?? 0,
    exits,
    smallSample: row.small_sample,
    minSample: minSample ?? STATS_MIN_SAMPLE,
    countedUntil: typeof row.counted_until === 'string' ? row.counted_until : null,
  };
}

/** The rows of an RPC answer that read as stats (the rest dropped). */
export function parseGameStats(data: unknown): GameStats[] {
  return Array.isArray(data) ? data.flatMap((row) => readGameStats(row) ?? []) : [];
}

/** One game's row for a window. */
export const statsFor = (rows: readonly GameStats[], game: string, days: StatsWindow): GameStats | undefined => rows.find((row) => row.game === game && row.days === days);

/** Where the numbers come from: the server's two RPCs (or, in dev and the lint, a stand-in). */
export interface StatsSource {
  /** One of the caller's games (two rows: 7 and 28 days), none for a game the caller did not send. */
  game(id: string): Promise<GameStats[]>;
  /** Every game of the caller. */
  all(): Promise<GameStats[]>;
  /** v2.0 step 22: how many published games remix one of the caller's games (null: not the caller's, or none to say). */
  remixes?(id: string): Promise<RemixCounts | null>;
}

/**
 * v2.0 step 22 (`e2remix`): a game's remixes in its creator's stats: how many published games carry it in their chain of credit
 * (`remixes`: remixes of remixes too) and how many were made straight from it (`direct`). Only its creator reads them (a
 * teen's counts are never shown to anyone else); no small-numbers rule (they are games, not players).
 */
export interface RemixCounts {
  game: string;
  remixes: number;
  direct: number;
}

const wholeCount = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null);

/** `my_game_remixes`'s answer, or null when it does not read. */
export function parseRemixCounts(data: unknown): RemixCounts | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const v = data as Record<string, unknown>;
  const remixes = wholeCount(v.remixes);
  const direct = wholeCount(v.direct);
  if (typeof v.game !== 'string' || remixes === null || direct === null || direct > remixes) return null;
  return { game: v.game, remixes, direct };
}

export const REMIXES_TITLE = 'Remixes';
/** "No one has remixed it yet.", "1 game remixes it, made straight from it.", "5 games remix it, 3 of them straight from it." */
export function remixesLine(counts: RemixCounts): string {
  if (counts.remixes === 0) return 'No one has remixed it yet. A remix carries your name on its card.';
  const games = counts.remixes === 1 ? '1 game remixes it' : `${figure(counts.remixes)} games remix it`;
  if (counts.direct === counts.remixes) return counts.remixes === 1 ? `${games}, made straight from it.` : `${games}, every one straight from it.`;
  if (counts.direct === 0) return `${games}, each a remix of a remix.`;
  return `${games}, ${figure(counts.direct)} of them straight from it.`;
}

/** An RPC call (`client.rpc` behind the session, or the e2e's stand-in): resolves with the data, rejects on failure. */
export type StatsRpc = (fn: string, args?: Record<string, unknown>) => Promise<unknown>;

export function createRpcStatsSource(rpc: StatsRpc): StatsSource {
  return {
    game: async (id) => parseGameStats(await rpc(MY_GAME_STATS_RPC, { p_id: id })).filter((row) => row.game === id),
    all: async () => parseGameStats(await rpc(MY_GAMES_STATS_RPC)),
    remixes: async (id) => {
      const counts = parseRemixCounts(await rpc(MY_GAME_REMIXES_RPC, { p_id: id }));
      return counts && counts.game === id ? counts : null;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// What the screen shows.
// ---------------------------------------------------------------------------------------------

/** "45%" (whole percent), or `NOT_ENOUGH` for a rate the small numbers rule held back. */
export const percent = (value: number | null): string => (value === null ? NOT_ENOUGH : `${Math.round(value * 100)}%`);

/** 1,240 (the app's en-US grouping). */
export const figure = (value: number): string => value.toLocaleString('en-US');

export interface FunnelStep {
  id: 'saw' | 'tapped' | 'held' | 'back';
  label: string;
  count: number;
  /** The share line under the count: "45% of views", or `NOT_ENOUGH`. Absent for the first step. */
  line?: string;
}

/** The headline funnel: saw it, tapped Play, held past 20 s, came back. */
export function funnelOf(stats: GameStats): FunnelStep[] {
  const share = (value: number | null, of: string) => (value === null ? NOT_ENOUGH : `${percent(value)} of ${of}`);
  return [
    { id: 'saw', label: 'Saw it', count: stats.impressions },
    { id: 'tapped', label: 'Tapped Play', count: stats.playTaps, line: share(stats.playRate, 'views') },
    { id: 'held', label: 'Held past 20 s', count: stats.holds, line: share(stats.holdRate, 'runs') },
    { id: 'back', label: 'Came back', count: stats.comebacks, line: share(stats.comebackRate, 'return visits') },
  ];
}

export interface StatLine {
  id: string;
  label: string;
  value: string;
}

/** The other numbers, as plain rows. */
export function otherNumbers(stats: GameStats): StatLine[] {
  const withShare = (n: number, value: number | null, of: string) => (value === null ? `${figure(n)}` : `${figure(n)}, ${percent(value)} of ${of}`);
  return [
    { id: 'preview', label: 'Preview watched', value: stats.previewRatio === null ? NOT_ENOUGH : `${percent(stats.previewRatio)} of it, on average` },
    { id: 'replays', label: 'Played again at once', value: withShare(stats.replays, stats.replayRate, 'runs') },
    { id: 'quick', label: 'Left within 5 s', value: withShare(stats.quickExits, stats.quickExitRate, 'runs') },
    { id: 'likes', label: 'Likes', value: figure(stats.likes) },
    { id: 'saves', label: 'Saves', value: figure(stats.saves) },
  ];
}

/** The axis label under a bar: the bucket's first second, at the bar's left edge ("0", "3", "60+"). */
export const bucketLabel = (bucket: { from: number; to: number | null }): string => (bucket.to === null ? `${bucket.from}+` : `${bucket.from}`);
/** The same in words, for the table and assistive tech: "0 to 1 s", "60 s and over". */
export const bucketWords = (bucket: { from: number; to: number | null }): string => (bucket.to === null ? `${bucket.from} s and over` : `${bucket.from} to ${bucket.to} s`);

export interface ChartBar extends ExitBucket {
  label: string;
  words: string;
  /** The bar's height: `left` over the tallest bar (0 to 1). */
  share: number;
}

export interface ExitChart {
  bars: ChartBar[];
  /** The tallest bar (the y axis' top). */
  max: number;
  /** Runs left early, and runs that reached game over, in the window. */
  left: number;
  over: number;
  /** The bucket most players left in (the first such when tied), when any left. */
  peak?: ChartBar;
}

/** The bar chart of where players left (runs left before the end, per second bucket). */
export function chartOf(exits: readonly ExitBucket[]): ExitChart {
  const max = Math.max(0, ...exits.map((b) => b.left));
  const bars = exits.map((b) => ({ ...b, label: bucketLabel(b), words: bucketWords(b), share: max > 0 ? b.left / max : 0 }));
  const peak = max > 0 ? bars.find((b) => b.left === max) : undefined;
  return { bars, max, left: exits.reduce((n, b) => n + b.left, 0), over: exits.reduce((n, b) => n + b.over, 0), ...(peak ? { peak } : {}) };
}

/** The chart's summary for assistive tech and the caption: where most left, from the numbers only. */
export function chartSummary(chart: ExitChart): string {
  if (!chart.peak) return chart.over > 0 ? 'No player left a run early: every run ended at game over.' : 'No runs ended yet.';
  const players = (n: number) => `${figure(n)} ${n === 1 ? 'player' : 'players'}`;
  return `${players(chart.left)} left a run early; the most, ${figure(chart.peak.left)}, at ${chart.peak.words}.`;
}

// The advice rules: each needs `STATS_MIN_SAMPLE` of its base, and says only what the numbers say.
export const ADVICE = {
  early: 'Most players who leave do so in the first 3 seconds: make the first second clearer.',
  hard: 'Most runs end in a game over within 5 seconds: make the start easier.',
  taps: (rate: string) => `Only ${rate} of players who see it tap Play: make the first seconds of your first level show the fun, since the preview plays them.`,
  hold: (rate: string) => `Only ${rate} of runs last past 20 seconds: give players something new to do before then.`,
  quick: (rate: string) => `${rate} of runs end within 5 seconds of starting: the feed shows a game like that less often. Make the start clearer.`,
  strong: (rate: string) => `${rate} of runs last past 20 seconds: players stay. A longer last level could keep them even longer.`,
  calm: 'Nothing stands out yet. Check back after more players meet it.',
  wait: 'Not enough plays yet to say what works. Advice shows here once 20 players have met your game.',
} as const;

/** Thresholds of the advice (the ranking's own priors: docs/metrics.md, `private.rank_config`). */
export const ADVICE_LIMITS = { tapsBelow: 0.2, holdBelow: 0.25, quickAbove: 0.35, strongFrom: 0.5, earlyShare: 0.5 } as const;

/** One or two plain sentences from the numbers (never an invented figure): the first rules that hold, funnel order. */
export function adviceFor(stats: GameStats): string[] {
  if (stats.impressions < STATS_MIN_SAMPLE && stats.plays < STATS_MIN_SAMPLE) return [ADVICE.wait];
  const chart = chartOf(stats.exits);
  const share = (part: number, whole: number) => (whole > 0 ? part / whole : 0);
  const leftEarly = stats.exits.filter((b) => b.to !== null && b.to <= 3).reduce((n, b) => n + b.left, 0);
  const overEarly = stats.exits.filter((b) => b.to !== null && b.to <= 5).reduce((n, b) => n + b.over, 0);
  const out: string[] = [];
  if (chart.left >= STATS_MIN_SAMPLE && share(leftEarly, chart.left) > ADVICE_LIMITS.earlyShare) out.push(ADVICE.early);
  if (chart.over >= STATS_MIN_SAMPLE && share(overEarly, chart.over) > ADVICE_LIMITS.earlyShare) out.push(ADVICE.hard);
  if (stats.playRate !== null && stats.playRate < ADVICE_LIMITS.tapsBelow) out.push(ADVICE.taps(percent(stats.playRate)));
  if (stats.holdRate !== null && stats.holdRate < ADVICE_LIMITS.holdBelow) out.push(ADVICE.hold(percent(stats.holdRate)));
  if (!out.includes(ADVICE.early) && stats.quickExitRate !== null && stats.quickExitRate > ADVICE_LIMITS.quickAbove) out.push(ADVICE.quick(percent(stats.quickExitRate)));
  if (!out.length && stats.holdRate !== null && stats.holdRate >= ADVICE_LIMITS.strongFrom) out.push(ADVICE.strong(percent(stats.holdRate)));
  if (!out.length) out.push(ADVICE.calm);
  return out.slice(0, 2);
}

// ---------------------------------------------------------------------------------------------
// The empty states: when there is nothing to count, say why.
// ---------------------------------------------------------------------------------------------

/** Why a game has no numbers to show (its state on this device when the server has no row for the caller; `review` from the server). */
export type StatsEmpty = 'draft' | 'device' | 'held' | 'refused' | 'unknown' | 'review';

export const EMPTY_COPY: Readonly<Record<StatsEmpty, { title: string; line: string }>> = {
  draft: { title: 'Not published yet', line: 'Publish it first. Once its checks pass it is live for everyone, and its numbers show here.' },
  device: { title: 'Only on this device so far', line: 'It is checked and goes live once you’re online. It gets impressions only once it is live for everyone, and its numbers show here then.' },
  held: { title: 'Only on this device', line: 'Its picture wasn’t checked, so it stays here and nobody else sees it: there is nothing to count.' },
  refused: { title: 'Not published', line: 'It did not pass its checks, so nobody else sees it and there is nothing to count. Fix it and publish again.' },
  unknown: { title: 'No numbers for this game', line: 'The server has no game of yours with this name. It may have been sent from another account.' },
  review: { title: 'In review', line: 'It gets impressions only once it is published for everyone. Its numbers show here then.' },
};

/** The line under the head for a game with numbers, by where it stands on the server. */
export const STATUS_LINES: Readonly<Record<ServerStatus, string>> = {
  published: 'Published for everyone.',
  review: 'Back in review: these are its numbers from before.',
  hidden: 'Taken down after review: these are its numbers from before.',
};

/**
 * Who is counted. v1.1 step 3: published creator games reach every player's app (their definitions are
 * loaded from the server), so step 39's reach note ("other players' feeds don't show games made here
 * yet") went; the line says only who counts.
 */
export const STATS_COUNTED_NOTE = 'Counted for every player who meets your game, you included.';

/** The empty state for a game with no server rows, from its state on this device. */
export function emptyOf(localState: 'draft' | 'local' | 'sending' | 'waiting' | 'review' | 'published' | 'refused' | 'held' | 'checking' | 'live' | 'clip' | undefined): StatsEmpty {
  switch (localState) {
    case 'draft':
      return 'draft';
    case 'held':
      return 'held';
    case 'refused':
      return 'refused';
    case 'local':
    case 'sending':
    case 'waiting':
    case 'checking':
      return 'device';
    default:
      return 'unknown';
  }
}

/** Whether a server row has numbers worth a screen: a game in review with nothing counted is the review's empty state. */
export const hasNumbers = (rows: readonly GameStats[]): boolean => rows.some((row) => row.status !== 'review' || row.impressions > 0 || row.plays > 0);

// ---------------------------------------------------------------------------------------------
// Dev and the design lint: a stand-in for the server.
// ---------------------------------------------------------------------------------------------

/** The numbers a seeded draft (`seed-<template>`) shows in dev and lint builds (no server there). */
export function seedStatsRows(game: string, title: string): Record<string, unknown>[] {
  const exits7 = [14, 9, 6, 4, 3, 2, 1, 1, 0];
  const exits28 = [31, 20, 13, 9, 8, 5, 3, 2, 1];
  const overs28 = [0, 1, 2, 4, 6, 3, 1, 0, 0];
  const row = (days: StatsWindow, n: Record<string, number | null>, exits: number[], overs: number[]) => ({
    game,
    title,
    status: 'published',
    days,
    since: '2026-11-01',
    ...Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v])),
    exits: EXIT_BUCKETS.map((b, i) => ({ from: b.from, to: b.to, left: exits[i] ?? 0, over: overs[i] ?? 0 })),
    small_sample: (n.impressions ?? 0) < STATS_MIN_SAMPLE,
    min_sample: STATS_MIN_SAMPLE,
    counted_until: '2026-11-18T23:55:00Z',
  });
  return [
    row(7, { impressions: 64, preview_watches: 58, preview_ratio: 0.47, plays: 46, play_taps: 40, play_rate: 0.625, holds: 9, hold_rate: 0.196, replays: 6, replay_rate: 0.13, quick_exits: 22, quick_exit_rate: 0.478, played_returns: 7, comebacks: 2, comeback_rate: null, likes: 5, saves: 2 }, exits7, overs28.map((o) => Math.floor(o / 3))),
    row(28, { impressions: 180, preview_watches: 160, preview_ratio: 0.52, plays: 131, play_taps: 112, play_rate: 0.622, holds: 30, hold_rate: 0.229, replays: 19, replay_rate: 0.145, quick_exits: 58, quick_exit_rate: 0.443, played_returns: 26, comebacks: 6, comeback_rate: 0.231, likes: 14, saves: 6 }, exits28, overs28),
  ];
}

/** The stand-in: seeded drafts have numbers, every other game none (the server's answer for a game it does not know as the caller's). */
export function seedStatsSource(titleOf: (id: string) => string): StatsSource {
  return createRpcStatsSource(async (fn, args) => {
    const id = typeof args?.p_id === 'string' ? args.p_id : null;
    if (fn === MY_GAME_STATS_RPC && id?.startsWith('seed-')) return seedStatsRows(id, titleOf(id));
    // v2.0 step 22: a seeded game is remixed five times, three straight from it.
    if (fn === MY_GAME_REMIXES_RPC) return id?.startsWith('seed-') ? { game: id, remixes: 5, direct: 3 } : null;
    return [];
  });
}
