import { EXIT_BUCKETS } from '../create/gameStats';

/**
 * Step 39, tests: a row of `my_game_stats` as PostgREST sends it (snake_case), for a game with enough of
 * everything; `over` replaces fields, `exits` gives the buckets' [left, over] in order.
 */
export function statsRow(over: Record<string, unknown> = {}, exits: Array<[number, number]> = []): Record<string, unknown> {
  return {
    game: 'c-stats00001',
    title: 'Dune Dash',
    status: 'published',
    days: 28,
    since: '2026-10-22',
    impressions: 200,
    preview_watches: 180,
    preview_ratio: 0.55,
    plays: 120,
    play_taps: 100,
    play_rate: 0.5,
    holds: 48,
    hold_rate: 0.4,
    replays: 20,
    replay_rate: 0.167,
    quick_exits: 18,
    quick_exit_rate: 0.15,
    played_returns: 30,
    comebacks: 9,
    comeback_rate: 0.3,
    likes: 12,
    saves: 4,
    exits: EXIT_BUCKETS.map((b, i) => ({ from: b.from, to: b.to, left: exits[i]?.[0] ?? 0, over: exits[i]?.[1] ?? 0 })),
    small_sample: false,
    min_sample: 20,
    counted_until: '2026-11-18T23:55:00Z',
    ...over,
  };
}

