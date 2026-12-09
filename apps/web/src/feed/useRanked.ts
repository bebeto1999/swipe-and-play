import { useMemo, useSyncExternalStore } from 'react';
import type { EventDataMap } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { dealFor, rankedOrder, wantsRanking, type DealState, type FeedNext, type RankedCard } from './ranked';
import { applyPlan, feedOrderData, type FeedPlan } from './session';

/**
 * The games of the feed and the grid in their order (step 25): the server's ranked deal when the app has
 * one for this plan (`ranked.ts`), else the device's own (step 17's `applyPlan`), else, without a plan,
 * the games as given (tests). `waiting` while the ranked deal's first page is on its way (the screens
 * keep their finding note, so the order never changes under the player); the list keeps its identity
 * while the cards do not change (a page on its way is not a new list).
 */
export type Arranged =
  | { status: 'waiting' }
  | {
      status: 'ready';
      games: CatalogEntry[];
      /** The order's record for `feed-order` (none without a plan). */
      feedOrder?: EventDataMap['feed-order'];
      /** The ranked cards' slots and scores, for their impressions (the ranked deal only). */
      slots?: ReadonlyMap<string, RankedCard>;
      /** More cards may come: ask with `onMore` before the end. */
      more: boolean;
      /** A page is on its way. */
      loading: boolean;
      onMore?: () => void;
    };

const LOCAL: DealState = { status: 'local' };
const none = () => () => undefined;
const local = () => LOCAL;

export function useArrangedGames(listed: CatalogEntry[] | null, plan: FeedPlan | undefined, next: FeedNext | null): Arranged | null {
  const deal = useMemo(() => (plan && next && wantsRanking(plan) ? dealFor(next, plan) : null), [plan, next]);
  const state = useSyncExternalStore(deal ? deal.subscribe : none, deal ? deal.state : local, deal ? deal.state : local);
  const ranked = state.status === 'ranked' ? state : null;
  const cards = ranked?.cards ?? null;
  const failed = ranked?.failed ?? false;
  const opening = ranked?.opening ?? false;
  // The list itself: recomputed only when the cards (or the local tail) change.
  const order = useMemo(() => {
    if (!listed) return null;
    if (!plan) return { games: listed };
    if (cards) return rankedOrder(listed, plan, cards, failed, opening);
    return { games: applyPlan(listed, plan), feedOrder: feedOrderData(listed, plan) };
  }, [listed, plan, cards, failed, opening]);
  const more = ranked !== null && !ranked.done && !ranked.failed;
  const loading = ranked?.loading ?? false;
  return useMemo((): Arranged | null => {
    if (!order) return null;
    // 2026-12-09: a first visit waits for the games' records (at most `STATS_WAIT_MS`), so the order never changes under the player.
    if (state.status === 'waiting' || plan?.statsPending) return { status: 'waiting' };
    return { status: 'ready', ...order, more, loading, ...(ranked && deal ? { onMore: deal.more } : {}) };
    // `ranked` and `state` change with `more`, `loading` and `order`; `deal` with the plan.
  }, [order, state.status, more, loading, ranked !== null, deal, plan?.statsPending]);
}
