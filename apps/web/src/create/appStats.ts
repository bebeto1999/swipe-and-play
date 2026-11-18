import { appCloud } from '../supabase/cloud';
import { createSupabaseStatsSource } from '../supabase/statsSource';
import { createRpcStatsSource, seedStatsSource, type StatsRpc, type StatsSource } from './gameStats';

declare global {
  interface Window {
    /** Dev builds only (the e2e): stands in for the stats RPCs (`my_game_stats`, `my_games_stats`) as PostgREST would answer them. */
    __sapStatsRpc?: StatsRpc;
  }
}

export interface AppStatsOptions {
  /** Dev and design-lint builds: seeded drafts (`seed-<template>`) get stand-in numbers when there is no server. */
  seedAllowed?: boolean;
  /** The title a seeded draft's numbers carry. */
  titleOf?: (id: string) => string;
}

/**
 * The app's source of creator stats (step 39): the server's RPCs whenever Supabase is configured; else, in
 * dev builds, the e2e's stand-in `window.__sapStatsRpc` when one is set; else the seed in dev and lint
 * builds; else none (the screen then shows the game's empty state).
 */
export function appStatsSource(options: AppStatsOptions = {}): StatsSource | null {
  const cloud = appCloud();
  if (cloud) return createSupabaseStatsSource({ client: () => cloud.client(), ready: () => cloud.session.ready() });
  if (import.meta.env.DEV && typeof window !== 'undefined' && typeof window.__sapStatsRpc === 'function') {
    const rpc = window.__sapStatsRpc;
    return createRpcStatsSource((fn, args) => Promise.resolve(rpc(fn, args)));
  }
  return options.seedAllowed ? seedStatsSource(options.titleOf ?? (() => '')) : null;
}
