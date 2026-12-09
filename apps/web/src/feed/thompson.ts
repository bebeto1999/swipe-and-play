/**
 * The feed's Stage 1 (2026-12-09, the owner: "do what you recommend"): Thompson sampling over each game's record. Pure and
 * deterministic: the same records and the same random stream give the same order on any device.
 *
 * A game's record is how often it was shown and how often a player held it past 20 seconds (`game_stats()` on the server,
 * time-decayed with a 14-day half-life). Its hold rate is uncertain, the more so the fewer times it was shown: a Beta
 * distribution around the record, with a weak prior at the catalog's mean (`PRIOR_STRENGTH` imaginary showings). Each session
 * draws one rate per game from its distribution and deals the games in the order of their draws:
 *
 * - a game players hold draws high almost every time, so it comes early in most sessions;
 * - a game players leave draws low almost every time, so it comes late (never removed: the order keeps every game);
 * - a game with few showings (a new one) has a wide distribution, so it draws high in some sessions: it gets its fair trial
 *   without anyone choosing, and its record decides the rest;
 * - with no records at all every game draws from the same prior, so the order is a plain random shuffle.
 *
 * The variety rules (the opening, no two neighbours of a kind, seen games last, a Studio game one card in five) still apply on
 * top, in `order.ts`.
 */

/** One game's record: [shown, held], decayed counts of impressions and holds past 20 s (held at most shown). */
export type GameRecord = readonly [shown: number, held: number];

/** Every game's record at a moment (`at`, the server's scoring time). A game without a record has the prior alone. */
export interface GameStats {
  at: string;
  games: Readonly<Record<string, GameRecord>>;
}

/** How many imaginary showings the prior weighs: a new game's draw spreads widely; a few dozen real showings outweigh it. */
export const PRIOR_STRENGTH = 10;
/** The prior's hold rate while the catalog has fewer than `PRIOR_MIN_SHOWN` showings in all. */
export const PRIOR_MEAN_DEFAULT = 0.3;
/** Below this many showings in all, the catalog's own mean is too noisy for the prior. */
export const PRIOR_MIN_SHOWN = 50;
/** The prior's mean stays within these bounds, whatever the records say. */
export const PRIOR_MEAN_MIN = 0.02;
export const PRIOR_MEAN_MAX = 0.9;

/** The prior's two shapes: the catalog's mean hold rate over `PRIOR_STRENGTH` showings. */
export function priorOf(stats: GameStats): { a: number; b: number } {
  let shown = 0;
  let held = 0;
  for (const [s, h] of Object.values(stats.games)) {
    shown += s;
    held += Math.min(h, s);
  }
  const mean = shown >= PRIOR_MIN_SHOWN ? Math.min(PRIOR_MEAN_MAX, Math.max(PRIOR_MEAN_MIN, held / shown)) : PRIOR_MEAN_DEFAULT;
  return { a: mean * PRIOR_STRENGTH, b: (1 - mean) * PRIOR_STRENGTH };
}

/** A standard normal draw (Box-Muller; one of the pair), from `random` in [0, 1). */
function normal(random: () => number): number {
  const u = 1 - random();
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** A Gamma(shape, 1) draw (Marsaglia and Tsang; a shape under 1 is boosted by one and scaled back). */
export function sampleGamma(shape: number, random: () => number): number {
  if (!(shape > 0)) return 0;
  if (shape < 1) return sampleGamma(shape + 1, random) * Math.pow(1 - random(), 1 / shape);
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      x = normal(random);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = 1 - random();
    if (u < 1 - 0.0331 * x * x * x * x || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

/** A Beta(a, b) draw in [0, 1]. */
export function sampleBeta(a: number, b: number, random: () => number): number {
  const x = sampleGamma(a, random);
  const y = sampleGamma(b, random);
  return x + y > 0 ? x / (x + y) : 0.5;
}

/** One draw per game, in the order of `ids` (the draws depend on that order, so callers pass a stable one). */
export function sampleScores(ids: readonly string[], stats: GameStats, random: () => number): Map<string, number> {
  const { a, b } = priorOf(stats);
  const scores = new Map<string, number>();
  for (const id of ids) {
    const record = stats.games[id];
    const shown = record ? Math.max(0, record[0]) : 0;
    const held = record ? Math.min(Math.max(0, record[1]), shown) : 0;
    scores.set(id, sampleBeta(a + held, b + shown - held, random));
  }
  return scores;
}

/** The games by their draws, best first (ties keep the given order). `games` should come in a stable order (by id). */
export function thompsonOrder<T extends { id: string }>(games: readonly T[], stats: GameStats, random: () => number): T[] {
  const scores = sampleScores(
    games.map((game) => game.id),
    stats,
    random,
  );
  return games
    .map((game, i) => ({ game, i, score: scores.get(game.id) ?? 0 }))
    .sort((x, y) => y.score - x.score || x.i - y.i)
    .map(({ game }) => game);
}

/** The records as the server sends them (`game_stats()`), or null when they are not that shape. Bad rows are dropped. */
export function parseGameStats(value: unknown): GameStats | null {
  if (!value || typeof value !== 'object') return null;
  const { at, games } = value as { at?: unknown; games?: unknown };
  if (typeof at !== 'string' || !games || typeof games !== 'object' || Array.isArray(games)) return null;
  const out: Record<string, GameRecord> = {};
  for (const [id, record] of Object.entries(games as Record<string, unknown>)) {
    if (!Array.isArray(record) || record.length < 2) continue;
    const shown = Number(record[0]);
    const held = Number(record[1]);
    if (!Number.isFinite(shown) || !Number.isFinite(held) || shown <= 0 || held < 0) continue;
    out[id] = [shown, Math.min(held, shown)];
  }
  return { at, games: out };
}
