import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { APP_NAME } from '@sap/shared';
import { decideVariant, trackVariant, type Variant } from './abtest/variant';
import { absoluteGameUrl, loadCatalogIndex, type CatalogEntry } from './catalog/catalog';
import { appEvents, exposeEvents } from './events/app';
import type { Tracker } from './events/track';
import { trackAppOpen } from './events/visits';
import { Feed, initialIndex } from './feed/Feed';
import { gamePrefetcher } from './feed/prefetch';
import { applyPlan, planFeed, type FeedPlan } from './feed/session';
import { HostDemo } from './game/HostDemo';
import { Grid } from './grid/Grid';
import { getGuest, getGuestId, isNewGuest } from './identity/guest';
import { SignInSheet } from './identity/SignInSheet';
import { SIGN_IN, WELCOME_PARAM, Welcome, markWelcomed, welcomeWanted } from './welcome/Welcome';

/** Where the wordmark goes: the welcome again (the About entry). */
export const ABOUT_HREF = `/?${WELCOME_PARAM}=1`;
/** `/?events=1`: the dev page listing the events this browser tracked (dev builds only, step 16). */
export const EVENTS_PARAM = 'events';
/** `/?results=1`: the swipe-versus-grid results of this device (step 18; every build: the owner reads it on testers' phones). */
export const RESULTS_PARAM = 'results';
/** `/?library=1`: the gallery of the built-in asset library (dev builds only, step 19). */
export const LIBRARY_PARAM = 'library';

// The events page exists in dev builds only: in production `import.meta.env.DEV` is false, the branch
// is dropped and the page's module (and its stylesheet) never reach the bundle.
const EventsPage = import.meta.env.DEV ? lazy(() => import('./events/EventsPage').then((module) => ({ default: module.EventsPage }))) : null;
// The library gallery likewise: dev builds only, dropped from production with its stylesheet.
const LibraryPage = import.meta.env.DEV ? lazy(() => import('./library/LibraryPage').then((module) => ({ default: module.LibraryPage }))) : null;
// The results page is its own chunk (and stylesheet), loaded only on `/?results=1`.
const ResultsPage = lazy(() => import('./abtest/ResultsPage').then((module) => ({ default: module.ResultsPage })));

export interface AppProps {
  /** The event pipeline; the app's own by default (tests pass theirs). */
  events?: Tracker;
}

const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

// The app shell in the locked Sticker theme (design.md): a top bar (the wordmark, which opens the
// welcome; a compact Sign in on the right; the offline tag) and a stage. On `/` the stage is the
// welcome on first open (step 15: until the visitor chooses Play as guest, or with `?welcome=1`),
// then the feed, a vertical snap scroller of full-screen game cards over the catalog (`/?g=<id>`
// opens on a game and skips the welcome; `/?debug=1` adds the player's input log to the games for
// the e2e proofs). `/?host=<catalog id>` keeps the game host demo (a dev route) on a scrolling stage.
// Sign in opens a placeholder sheet over either screen (accounts arrive with step 24). Every app open
// on the welcome or the feed tracks `app-open` (step 16: a first visit or a return); the dev page
// `/?events=1` (dev builds only) lists what was tracked. The feed's order is planned once per app
// open (step 17, `feed/session.ts`: the tab session's seed, kept across reloads) and handed to the
// feed, which deals the catalog in that order and logs it as `feed-order`. The swipe-versus-grid
// test (step 18, `abtest/variant.ts`): each guest's home after the welcome is the feed (`swipe`) or
// the grid (`grid`, `grid/Grid.tsx`, the same order), decided once per app open (the seeded split of
// the guest id, or a sticky `?variant=` override) and logged as `variant` right after `app-open`;
// `/?results=1` (every build) shows this device's numbers per arm. `/?library=1` (dev builds only,
// step 19) is the gallery of the built-in asset library.
export function App({ events: eventsProp }: AppProps = {}) {
  const events = eventsProp ?? appEvents();
  const { offlineReady } = useRegisterSW();
  const search = window.location.search;
  const query = new URLSearchParams(search);
  const eventsPage = EventsPage !== null && query.get(EVENTS_PARAM) === '1';
  const libraryPage = !eventsPage && LibraryPage !== null && query.get(LIBRARY_PARAM) === '1';
  const resultsPage = !eventsPage && !libraryPage && query.get(RESULTS_PARAM) === '1';
  const hostDemo = !eventsPage && !libraryPage && !resultsPage && query.has('host');
  // The tool routes: no welcome, no home, no app open.
  const devRoute = hostDemo || eventsPage || libraryPage || resultsPage;
  const debug = query.get('debug') === '1';
  const [welcome, setWelcome] = useState(() => !devRoute && welcomeWanted(search));
  const [signIn, setSignIn] = useState(false);
  // The session's order plan, read or drawn once per app open from the URL it opened on (the feed
  // rewrites `?g=` later). The dev routes deal no feed.
  const [plan] = useState<FeedPlan | null>(() => (devRoute ? null : planFeed({ search })));
  // The guest's arm of the swipe-versus-grid test, once per app open (stored per guest; `?variant=` overrides and sticks).
  const [variant] = useState<Variant | null>(() => (devRoute ? null : decideVariant({ search, guestId: getGuestId() })));
  const grid = variant?.arm === 'grid';
  // The catalog (as published), loaded while the welcome is up so Play lands on a ready first card.
  const [catalog, setCatalog] = useState<CatalogEntry[]>();
  // Play as guest asked for focus on the first card's Play once the feed shows.
  const focusPlay = useRef(false);

  // A guest from the first visit (identity/guest.ts): a random id, nothing personal. The app open is
  // the first event (a layout effect: before the feed's first impression, a passive effect), once
  // per page load; the dev routes are not app opens.
  useLayoutEffect(() => {
    getGuest();
    if (!devRoute) trackAppOpen(events, { newGuest: isNewGuest(), arm: variant?.arm });
    if (variant) trackVariant(events, variant);
    if (import.meta.env.DEV || debug) exposeEvents(window, events);
    // Once per page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // While the welcome is up: the catalog index and the first game's JSON and assets, into memory and
  // the HTTP cache. The feed then mounts on the loaded list and its first frame loads from the cache.
  useEffect(() => {
    if (!welcome || catalog) return;
    const controller = new AbortController();
    loadCatalogIndex(controller.signal)
      .then((index) => {
        if (controller.signal.aborted) return;
        const ordered = plan ? applyPlan(index.games, plan) : index.games;
        const first = ordered[initialIndex(ordered, window.location.search)];
        if (first) void gamePrefetcher.prefetch(absoluteGameUrl(first));
        setCatalog(index.games);
      })
      .catch(() => {
        // The feed loads the catalog itself and says so when it cannot.
      });
    return () => controller.abort();
  }, [welcome, catalog, plan]);

  // Back and forward between the feed and the welcome the wordmark opened.
  useEffect(() => {
    if (devRoute) return;
    const onPop = () => setWelcome(new URLSearchParams(window.location.search).get(WELCOME_PARAM) === '1');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [devRoute]);

  // After Play as guest: keyboard and screen reader users land on the first card's Play, or the
  // grid's first tile (when the catalog was ready behind the welcome; otherwise the home is still
  // finding it and focus stays put).
  useEffect(() => {
    if (welcome || !focusPlay.current) return;
    focusPlay.current = false;
    document.querySelector<HTMLElement>(grid ? '[data-testid="grid"] .tile' : '[data-active="true"] .card__play')?.focus({ preventScroll: true });
  }, [welcome, grid]);

  const playAsGuest = () => {
    markWelcomed();
    getGuest();
    const url = new URL(window.location.href);
    if (url.searchParams.has(WELCOME_PARAM)) {
      url.searchParams.delete(WELCOME_PARAM);
      window.history.replaceState(window.history.state, '', url);
    }
    focusPlay.current = true;
    setWelcome(false);
  };

  const openAbout = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return; // a new tab or window opens the link itself
    event.preventDefault();
    if (welcome) return;
    const url = new URL(window.location.href);
    url.searchParams.set(WELCOME_PARAM, '1');
    window.history.pushState(window.history.state, '', url);
    setWelcome(true);
  };

  const home = grid ? 'grid' : 'feed';
  const shellClass = devRoute ? 'app' : welcome ? 'app app--welcome' : `app app--${home}`;
  const stageClass = devRoute ? 'stage' : welcome ? 'stage stage--welcome' : `stage stage--${home}`;
  let stage: ReactNode;
  if (eventsPage && EventsPage) {
    stage = (
      <Suspense fallback={<p className="feed__note">Opening the events</p>}>
        <EventsPage events={events} />
      </Suspense>
    );
  } else if (libraryPage && LibraryPage) {
    stage = (
      <Suspense fallback={<p className="feed__note">Opening the library</p>}>
        <LibraryPage />
      </Suspense>
    );
  } else if (resultsPage) {
    stage = (
      <Suspense fallback={<p className="feed__note">Opening the results</p>}>
        <ResultsPage events={events} />
      </Suspense>
    );
  } else if (hostDemo) stage = <HostDemo search={search} />;
  else if (welcome) stage = <Welcome onPlay={playAsGuest} onSignIn={() => setSignIn(true)} events={events} />;
  else if (grid) stage = <Grid debug={debug} games={catalog} order={plan ?? undefined} paused={signIn} events={events} />;
  else stage = <Feed debug={debug} games={catalog} order={plan ?? undefined} paused={signIn} events={events} />;

  return (
    <div className={shellClass} data-testid="shell" data-arm={variant?.arm}>
      <header className="topbar" inert={signIn}>
        <h1 className="wordmark">
          <a className="wordmark__link" href={ABOUT_HREF} title={`About ${APP_NAME}`} aria-current={welcome ? 'page' : undefined} onClick={openAbout}>
            {APP_NAME}
          </a>
        </h1>
        <div className="topbar__end">
          {offlineReady[0] ? (
            <p className="tag" role="status">
              Offline ready
            </p>
          ) : null}
          {welcome || devRoute ? null : (
            <button type="button" className="btn btn--ghost topbar__sign-in" aria-haspopup="dialog" onClick={() => setSignIn(true)}>
              {SIGN_IN}
            </button>
          )}
        </div>
      </header>
      <main className={stageClass} inert={signIn}>
        {stage}
      </main>
      {signIn ? <SignInSheet onClose={() => setSignIn(false)} /> : null}
    </div>
  );
}
