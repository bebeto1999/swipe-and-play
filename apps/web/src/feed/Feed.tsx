import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import { GameCard } from './GameCard';

/**
 * Feed: the home screen, a vertical snap scroller of GameCards over the catalog (TikTok's one card
 * per screen; the order is the catalog's hand order until the logged shuffle of step 17). The
 * scroll is the browser's own in every state: touch, wheel, trackpad and the scrollbar move the
 * stage with `scroll-snap-type: y mandatory`, and nothing here listens to touch or calls
 * `preventDefault`, so the input rule (a vertical swipe is the feed's, even over a game) holds by
 * construction. The feed adds what the browser cannot know:
 * - the active card: the item the scroller has settled on (`scrollend`, or a short settle timer
 *   where `scrollend` is missing), the only card that mounts a GameHost, so one game runs at a time;
 * - a window of cards in the DOM around it (`FEED_WINDOW`, about ten), the rest as blank items of
 *   the same height so the scroll length stays honest (the next card's warm frame is step 11);
 * - keyboard paging (ArrowDown / PageDown / j, ArrowUp / PageUp / k, Home, End), a polite live
 *   region naming the active card, `inert` on the other items so Tab stays on the card in view;
 * - the active game's id in the URL (`?g=<id>`, replaceState): a reload returns to it and a link
 *   opens a game; a closing card after the last game (the ranked, endless feed comes with step 25).
 */
export const FEED_WINDOW = { before: 1, after: 8 } as const;
/** The query parameter that names the active game: `/?g=<id>`. */
export const GAME_PARAM = 'g';
/** Without `scrollend`, the scroller counts as settled this long after its last scroll event. */
export const FEED_SETTLE_MS = 150;
export const END_TITLE = 'You’ve played them all';

export interface FeedProps {
  /** Adds `debug=1` to the player pages (`/?debug=1`, for the e2e proofs). */
  debug?: boolean;
  /** Passed through to every GameCard (tests). */
  gamesOrigin?: string;
  /** The games to page through (tests). Without it the feed loads `/catalog/index.json`. */
  games?: CatalogEntry[];
}

type Lookup = { status: 'loading' } | { status: 'empty' } | { status: 'failed'; message: string } | { status: 'found'; games: CatalogEntry[] };

function found(games: CatalogEntry[]): Lookup {
  return games.length ? { status: 'found', games } : { status: 'empty' };
}

export function Feed({ debug = false, gamesOrigin, games }: FeedProps) {
  const [lookup, setLookup] = useState<Lookup>(() => (games ? found(games) : { status: 'loading' }));

  useEffect(() => {
    if (games) {
      setLookup(found(games));
      return;
    }
    const controller = new AbortController();
    loadCatalogIndex(controller.signal)
      .then((index) => setLookup(found(index.games)))
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setLookup({ status: 'failed', message: reason instanceof Error ? reason.message : String(reason) });
      });
    return () => controller.abort();
  }, [games]);

  if (lookup.status === 'loading') return <p className="feed__note">Finding a game</p>;
  if (lookup.status === 'empty') {
    return (
      <p className="feed__note" role="alert">
        The catalog has no games yet.
      </p>
    );
  }
  if (lookup.status === 'failed') {
    return (
      <p className="feed__note" role="alert">
        The catalog could not be read: {lookup.message}
      </p>
    );
  }
  return <FeedList games={lookup.games} debug={debug} gamesOrigin={gamesOrigin} />;
}

/** The index the scroller has settled on: items are one scroller height each. */
export function indexAt(scrollTop: number, height: number, count: number, fallback: number): number {
  if (!(height > 0) || count <= 0) return fallback;
  return Math.max(0, Math.min(count - 1, Math.round(scrollTop / height)));
}

/** The cards kept in the DOM around the active index: `[index - before, index + after]`, clamped. */
export function windowAround(index: number, total: number, window: { before: number; after: number } = FEED_WINDOW): { first: number; last: number } {
  return { first: Math.max(0, index - window.before), last: Math.min(total - 1, index + window.after) };
}

/** The card a page opens on: `?g=<id>` when it names a catalog game, else the first. */
export function initialIndex(games: readonly CatalogEntry[], search: string): number {
  const id = new URLSearchParams(search).get(GAME_PARAM);
  if (!id) return 0;
  const at = games.findIndex((game) => game.id === id);
  return at < 0 ? 0 : at;
}

/** Where a key takes the feed from `index` (`endIndex` is the closing card); null for other keys. */
export function keyTarget(key: string, index: number, endIndex: number): number | null {
  switch (key) {
    case 'ArrowDown':
    case 'PageDown':
    case 'j':
      return index + 1;
    case 'ArrowUp':
    case 'PageUp':
    case 'k':
      return index - 1;
    case 'Home':
      return 0;
    case 'End':
      return endIndex;
    default:
      return null;
  }
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable === true || /^(input|textarea|select)$/i.test(target.tagName);
}

/** Scrolls the feed to an item's top. The CSS `scroll-behavior` decides smooth or not (reduced motion: at once). */
function scrollFeedTo(el: HTMLElement, top: number, behavior?: ScrollBehavior) {
  if (typeof el.scrollTo === 'function') el.scrollTo(behavior ? { top, behavior } : { top });
  else el.scrollTop = top; // jsdom has no Element.scrollTo
}

export interface FeedListProps {
  games: CatalogEntry[];
  debug?: boolean;
  gamesOrigin?: string;
}

/** The scroller over a loaded catalog. `Feed` wraps it with the loading and failure notes. */
export function FeedList({ games, debug = false, gamesOrigin }: FeedListProps) {
  const endId = useId();
  const scroller = useRef<HTMLOListElement>(null);
  const total = games.length;
  const endIndex = total; // the closing card
  const count = total + 1;
  const [index, setIndex] = useState(() => Math.min(initialIndex(games, window.location.search), endIndex));
  const indexRef = useRef(index);
  indexRef.current = index;
  // A keyboard move or Next wants focus on the new card's control once it has rendered.
  const focusWanted = useRef<number | null>(null);

  // The start card from the URL, in place before the first paint (no smooth scroll on load).
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || indexRef.current === 0) return;
    scrollFeedTo(el, indexRef.current * el.clientHeight, 'instant');
  }, []);

  // The active card is the item the scroller settled on. Chrome and Firefox say so with
  // `scrollend` (after the snap, after a fling); elsewhere a short quiet spell after the last scroll
  // event stands in. Nothing here touches the scroll itself.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const commit = () => setIndex((current) => indexAt(el.scrollTop, el.clientHeight, count, current));
    if ('onscrollend' in window) {
      el.addEventListener('scrollend', commit);
      return () => el.removeEventListener('scrollend', commit);
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        commit();
      }, FEED_SETTLE_MS);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (timer !== null) clearTimeout(timer);
    };
  }, [count]);

  const goTo = useCallback(
    (next: number, focus = false) => {
      const target = Math.max(0, Math.min(count - 1, next));
      if (focus) focusWanted.current = target;
      setIndex(target);
      const el = scroller.current;
      if (el) scrollFeedTo(el, target * el.clientHeight);
    },
    [count],
  );

  // The URL names the active game so a reload returns to it and a link can open one.
  useEffect(() => {
    const id = games[index]?.id ?? null;
    const url = new URL(window.location.href);
    if (id) url.searchParams.set(GAME_PARAM, id);
    else url.searchParams.delete(GAME_PARAM);
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
  }, [index, games]);

  // Keyboard paging from anywhere on the page that is not a text field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || isTyping(event.target)) return;
      const target = keyTarget(event.key, indexRef.current, endIndex);
      if (target === null) return;
      event.preventDefault();
      goTo(target, true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, endIndex]);

  useEffect(() => {
    if (focusWanted.current !== index) return;
    focusWanted.current = null;
    const control = scroller.current?.querySelector<HTMLElement>(`[data-index="${index}"] .card__play, [data-index="${index}"] .btn`);
    control?.focus({ preventScroll: true });
  }, [index]);

  const { first, last } = windowAround(index, total);
  const active = games[index];
  const announcement = active ? `${active.title}, ${index + 1} of ${total}` : END_TITLE;
  const atEnd = index === endIndex;

  return (
    <>
      <ol className="feed" ref={scroller} role="list" aria-label="Games" data-testid="feed" data-active-index={index}>
        {games.map((entry, i) => {
          const isActive = i === index;
          return (
            <li key={entry.id} className={isActive ? 'feed__item feed__item--active' : 'feed__item'} data-index={i} data-active={isActive ? 'true' : 'false'} aria-label={entry.title} aria-current={isActive ? 'true' : undefined} inert={!isActive}>
              {i >= first && i <= last ? (
                <GameCard entry={entry} active={isActive} debug={debug} gamesOrigin={gamesOrigin} onNext={() => goTo(i + 1, true)} />
              ) : (
                <div className="card card--blank" aria-hidden="true" />
              )}
            </li>
          );
        })}
        <li className={atEnd ? 'feed__item feed__item--active' : 'feed__item'} data-index={endIndex} data-active={atEnd ? 'true' : 'false'} aria-label={END_TITLE} aria-current={atEnd ? 'true' : undefined} inert={!atEnd}>
          <section className="card card--end" aria-labelledby={endId} data-testid="feed-end">
            <div className="feed__end diecut">
              <h2 className="feed__end-title" id={endId}>
                {END_TITLE}
              </h2>
              <p className="feed__end-line">That is every game in the catalog for now. New ones land here as creators publish them.</p>
              <button type="button" className="btn btn--ghost" onClick={() => goTo(0, true)}>
                Back to the first game
              </button>
            </div>
          </section>
        </li>
      </ol>
      <p className="visually-hidden" aria-live="polite" aria-atomic="true" data-testid="feed-live">
        {announcement}
      </p>
    </>
  );
}
