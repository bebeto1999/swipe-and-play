import { useEffect, useRef, useState } from 'react';
import type { SapEvent } from '@sap/shared';
import type { Tracker } from '../events/track';
import { OPENING_SIZE, dealStudio, isStudioGame, orderKey, spreadTemplates, variantKeyOf, type OrderEntry } from './order';

/**
 * The feed's Stage 1, part two (2026-12-09): it learns from what the player does during the visit. A card flicked past in
 * under 2 seconds or left within 5 seconds of play says "less of this"; a game held past 20 seconds says "more of this", a
 * replay more so. Each signal re-ranks the cards still ahead by what they share with that game: its kind (the order key),
 * its moods (tags) and its length. Recent signals count most (each new one weakens the older ones by `STEER_DECAY`).
 *
 * Nothing leaves the device for it: the signals are the app's own events as the tracker emits them, kept in the tab session
 * (`steer` in the plan, `session.ts`) so a reload deals the same order. Only the cards after the one in view and the next
 * `STEER_AHEAD` move (those are loading or loaded), and never the opening's (`OPENING_SIZE`); the rules still hold on what
 * moves: the unseen before the seen, no two neighbours of a kind, a Studio game one card in five. A game's place moves by
 * at most half up or down (`STEER_MIN`, `STEER_MAX` on its Thompson draw), so a signal re-ranks, it never removes.
 *
 * On only with the Thompson order (the session had the games' records) and a personalized feed: the Settings switch off
 * means nothing about the player shapes the order.
 */

/** One signal: the game, its weight and how many cards were locked when it came. */
export interface SteerStep {
  /** The order's first `at` cards keep their places from this signal on. */
  at: number;
  game: string;
  /** -1: a flick past or a fast exit; +1: held past 20 s; +2: a replay. */
  s: number;
  /** 1 when the mood card's answer was already in the plan: replayed after its re-deal (`applySteps`). */
  t?: 1;
}

/** Cards after the one in view that never move (the next ones load ahead). */
export const STEER_AHEAD = 2;
/** Each new signal keeps this much of the older ones. */
export const STEER_DECAY = 0.85;
/** How far one unit of signal moves a game's key. */
export const STEER_RATE = 0.15;
/** A game's key is its draw times a factor within these bounds. */
export const STEER_MIN = 0.5;
export const STEER_MAX = 1.5;
/** A session keeps at most this many signals (later ones are ignored). */
export const STEER_MAX_STEPS = 200;
/** A skip under this many seconds on screen is a flick past. */
export const STEER_SKIP_SECONDS = 2;

/** What a game is, for the signals: its kind (weight 1), each mood (0.5) and its length (0.25). */
export function featuresOf(game: OrderEntry): Array<readonly [string, number]> {
  return [[`k:${orderKey(game)}`, 1], ...(game.tags ?? []).map((tag) => [`m:${tag}`, 0.5] as const), ...(game.length ? [[`l:${game.length}`, 0.25] as const] : [])];
}

/** The weights after one more signal on `game` (the older ones decayed); the same map when the game is unknown. */
export function addSignal(weights: ReadonlyMap<string, number>, game: OrderEntry | undefined, s: number): Map<string, number> {
  if (!game || !s) return new Map(weights);
  const next = new Map<string, number>();
  for (const [feature, w] of weights) next.set(feature, w * STEER_DECAY);
  for (const [feature, fw] of featuresOf(game)) next.set(feature, (next.get(feature) ?? 0) + s * fw);
  return next;
}

/** A game's factor under the weights: 1 without signals, within `STEER_MIN` and `STEER_MAX`. */
export function steerFactor(game: OrderEntry, weights: ReadonlyMap<string, number>): number {
  let sum = 0;
  for (const [feature, fw] of featuresOf(game)) sum += (weights.get(feature) ?? 0) * fw;
  return Math.min(STEER_MAX, Math.max(STEER_MIN, 1 + STEER_RATE * sum));
}

/**
 * The order with its cards from `at` on re-ranked: each by its draw (`scores`; 0.5 without one) times its factor, best first
 * (ties keep their places), the unseen before the seen, spread so no two neighbours share a kind, the Studio games dealt back
 * in at their places. The first `at` cards stay.
 */
export function steerTail<T extends OrderEntry>(order: readonly T[], at: number, weights: ReadonlyMap<string, number>, scores: ReadonlyMap<string, number>, seen: ReadonlySet<string>): T[] {
  const lock = Math.max(0, Math.min(at, order.length));
  const head = order.slice(0, lock);
  const tail = order.slice(lock);
  if (tail.length < 2) return order.slice();
  const ranked = tail
    .map((game, i) => ({ game, i, key: (scores.get(game.id) ?? 0.5) * steerFactor(game, weights) }))
    .sort((x, y) => y.key - x.key || x.i - y.i)
    .map(({ game }) => game);
  const rest = ranked.filter((game) => !isStudioGame(game));
  const studio = ranked.filter(isStudioGame);
  const last = (list: readonly T[]): T | undefined => list[list.length - 1];
  const before = last(head);
  const fresh = spreadTemplates(
    rest.filter((game) => !seen.has(game.id)),
    before ? orderKey(before) : undefined,
    before ? variantKeyOf(before) : undefined,
  );
  const after = last(fresh) ?? before;
  const old = spreadTemplates(
    rest.filter((game) => seen.has(game.id)),
    after ? orderKey(after) : undefined,
    after ? variantKeyOf(after) : undefined,
  );
  const studioOrdered = [...studio.filter((game) => !seen.has(game.id)), ...studio.filter((game) => seen.has(game.id))];
  return [...head, ...dealStudio([...fresh, ...old], studioOrdered, lock)];
}

/** The signal an event carries for the steering: 0 for none. */
export function signalOf(event: SapEvent): number {
  switch (event.name) {
    case 'skip':
      return event.data.under1s || event.data.seconds < STEER_SKIP_SECONDS ? -1 : 0;
    case 'play-exit':
      return event.data.swipeOutUnder5s ? -1 : 0;
    case 'hold-20s':
      return 1;
    case 'replay':
      return 2;
    default:
      return 0;
  }
}

/** The steps as kept in the tab session, or [] when they are not that shape (bad steps dropped). */
export function parseSteps(value: unknown): SteerStep[] {
  if (!Array.isArray(value)) return [];
  const out: SteerStep[] = [];
  for (const step of value.slice(0, STEER_MAX_STEPS)) {
    if (!step || typeof step !== 'object') continue;
    const { at, game, s, t } = step as Partial<SteerStep>;
    if (typeof at !== 'number' || !Number.isInteger(at) || at < 0 || typeof game !== 'string' || !game || typeof s !== 'number' || !Number.isFinite(s) || s === 0) continue;
    out.push({ at, game, s, ...(t === 1 ? { t: 1 as const } : {}) });
  }
  return out;
}

/** What the steering reads at each event (the app's state then). */
export interface SteeringNow {
  /** The steering is on (the Thompson order, personalized). */
  enabled: boolean;
  /** The feed is the screen in view: the signals and positions count only there. */
  onFeed: boolean;
  /** The mood card's answer is in the plan (`tasteAt`): new steps say so (`t`). */
  tasteApplied: boolean;
}

export interface SteeringOptions {
  /** The session's steps so far (a reload's). */
  initial: readonly SteerStep[];
  /** The app's state at the moment of an event. */
  now: () => SteeringNow;
  /** Keeps the steps in the tab session. */
  save: (steps: readonly SteerStep[]) => void;
}

/**
 * The steps for the app's plan: the tracker's events while the feed is in view. The furthest card the feed settled on
 * (`impression`) sets what is locked: it, the next `STEER_AHEAD` and never less than the opening.
 */
export function useSteering(tracker: Pick<Tracker, 'subscribe'> | null, options: SteeringOptions): readonly SteerStep[] {
  const [steps, setSteps] = useState<readonly SteerStep[]>(() => options.initial.slice(0, STEER_MAX_STEPS));
  const latest = useRef(options);
  latest.current = options;
  const stepsRef = useRef(steps);
  const furthest = useRef(-1);
  useEffect(() => {
    if (!tracker) return undefined;
    return tracker.subscribe((event) => {
      const now = latest.current.now();
      if (!now.enabled || !now.onFeed) return;
      if (event.name === 'impression') {
        furthest.current = Math.max(furthest.current, event.data.position);
        return;
      }
      const s = signalOf(event);
      if (!s || !event.game || stepsRef.current.length >= STEER_MAX_STEPS) return;
      const previous = stepsRef.current[stepsRef.current.length - 1]?.at ?? 0;
      const at = Math.max(previous, OPENING_SIZE, furthest.current + 1 + STEER_AHEAD);
      const next = [...stepsRef.current, { at, game: event.game, s, ...(now.tasteApplied ? { t: 1 as const } : {}) }];
      stepsRef.current = next;
      latest.current.save(next);
      setSteps(next);
    });
  }, [tracker]);
  return steps;
}
