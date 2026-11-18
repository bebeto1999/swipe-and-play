import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { APP_NAME, createChallenge, type Taste as PlayerTaste } from '@sap/shared';
import { decideVariant, trackVariant, type Variant } from './abtest/variant';
import { loadCatalogIndex, type CatalogEntry } from './catalog/catalog';
import { appEvents, exposeEvents } from './events/app';
import type { Tracker } from './events/track';
import { trackAppOpen } from './events/visits';
import { Feed, initialIndex } from './feed/Feed';
import { gamePrefetcher, prefetchEntry } from './feed/prefetch';
import { applyPlan, planFeed, planWithTaste, type FeedPlan } from './feed/session';
import { PersonIcon, SaveIcon } from './feed/icons';
import { HostDemo } from './game/HostDemo';
import { BACK_TO_GRID, Grid } from './grid/Grid';
import { getGuest, getGuestId, isNewGuest } from './identity/guest';
import { SignInSheet } from './identity/SignInSheet';
import { appHistory, type HistoryStore } from './profile/history';
import { PROFILE_ENTRY, PROFILE_HREF, PROFILE_PARAM, PROFILE_SEED_PARAM, Profile, profileWanted } from './profile/Profile';
import { BACK_TO_FEED, SAVED_ENTRY, SAVED_HREF, SAVED_PARAM, SAVED_SEED_PARAM, Saved, savedWanted } from './saved/Saved';
import { CHALLENGE_PARAM, readChallengeLink, trackChallengeArrival, type ChallengeArrival } from './social/challengeLink';
import { appChallenges, type ChallengesStore } from './social/challenges';
import { appReactions, type ReactionsStore } from './social/reactions';
import { ARRIVAL_PARAM, arrivalOf } from './social/share';
import { Taste } from './taste/Taste';
import { TASTE_PARAM, readTaste, saveTaste, tasteOf, tasteWanted, type TasteAnswer } from './taste/answer';
import { WELCOME_PARAM, Welcome, markWelcomed, welcomeWanted } from './welcome/Welcome';

/** Where the wordmark goes: the welcome again (the About entry). */
export const ABOUT_HREF = `/?${WELCOME_PARAM}=1`;
/** `/?events=1`: the dev page listing the events this browser tracked (dev builds only, step 16). */
export const EVENTS_PARAM = 'events';
/** `/?results=1`: the swipe-versus-grid results of this device (step 18; every build: the owner reads it on testers' phones). */
export const RESULTS_PARAM = 'results';
/** `/?library=1`: the gallery of the built-in asset library (dev builds only, step 19). */
export const LIBRARY_PARAM = 'library';
/** `/?record=<catalog id>`: the clip recorder's host page, one game framed as the feed frames it and nothing else (dev builds only, step 22). */
export const RECORD_PARAM = 'record';

// The events page exists in dev builds only: in production `import.meta.env.DEV` is false, the branch
// is dropped and the page's module (and its stylesheet) never reach the bundle.
const EventsPage = import.meta.env.DEV ? lazy(() => import('./events/EventsPage').then((module) => ({ default: module.EventsPage }))) : null;
// The library gallery likewise: dev builds only, dropped from production with its stylesheet.
const LibraryPage = import.meta.env.DEV ? lazy(() => import('./library/LibraryPage').then((module) => ({ default: module.LibraryPage }))) : null;
// The clip recorder's host page (step 22, `/?record=<id>`): dev builds only, like the two above.
const RecordPage = import.meta.env.DEV ? lazy(() => import('./record/RecordPage').then((module) => ({ default: module.RecordPage }))) : null;
// The results page is its own chunk (and stylesheet), loaded only on `/?results=1`.
const ResultsPage = lazy(() => import('./abtest/ResultsPage').then((module) => ({ default: module.ResultsPage })));

export interface AppProps {
  /** The event pipeline; the app's own by default (tests pass theirs). */
  events?: Tracker;
  /** The player's likes and saves (step 29); the app's store by default (tests pass theirs). */
  reactions?: ReactionsStore;
  /** The player's play history and bests (step 30); the app's store by default (tests pass theirs). */
  history?: HistoryStore;
  /** The challenges sent and received on this device (step 31); the app's store by default (tests pass theirs). */
  challenges?: ChallengesStore;
}

/** The two screens the top bar opens in place of the home: Saved (step 29) and the profile (step 30). */
type Panel = 'saved' | 'profile';

/** The screen the URL asks for, if any. */
const panelOf = (search: string): Panel | null => (profileWanted(search) ? 'profile' : savedWanted(search) ? 'saved' : null);

/** A run recorded for the design lint's profile (`?profile=1&seed=<id>`): a best, held past 20 s. */
const SEED_RUN = { seconds: 42, score: 120, held: true } as const;
/** The design lint's profile also lists a challenge received and beaten by that run, and one sent with its score (step 31). */
const SEED_RECEIVED_TARGET = 100;

/** The Saved screen's and the profile's seed (`?saved=1&seed=<id>`, `?profile=1&seed=<id>`) works in dev builds and the design lint's build (`vite build --mode lint`), never in production. */
const SEED_ALLOWED = import.meta.env.DEV || import.meta.env.MODE === 'lint';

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
// step 19) is the gallery of the built-in asset library. The mood-and-session screen (step 20,
// `taste/Taste.tsx`) follows Play as guest once, until it is answered (Start playing or Skip, kept
// in `sap:taste`); `?taste=1` and the welcome's link open it again; the answer seeds the plan's taste
// (the feed's opening, the same for both arms) and is logged as `taste`. Step 29: the top bar's Saved
// entry (beside Sign in, on the feed, the grid and the screen itself) opens the Saved screen
// (`saved/Saved.tsx`, `/?saved=1`, a history entry like About) in place of the home, so one game runs
// at a time; a link shared from a card's rail (`/?g=<id>&s=share`) logs `app-open` with `from: 'share'`
// and the `s` parameter is dropped from the address bar. Step 30: the top bar's Profile entry, in Sign
// in's place (Sign in moved onto the profile; the welcome keeps its own), opens the profile
// (`profile/Profile.tsx`, `/?profile=1`: the device's private play history and bests) the same way.
export function App({ events: eventsProp, reactions: reactionsProp, history: historyProp, challenges: challengesProp }: AppProps = {}) {
  const events = eventsProp ?? appEvents();
  const reactions = reactionsProp ?? appReactions();
  const history = historyProp ?? appHistory();
  const challenges = challengesProp ?? appChallenges();
  const { offlineReady } = useRegisterSW();
  const search = window.location.search;
  const query = new URLSearchParams(search);
  const eventsPage = EventsPage !== null && query.get(EVENTS_PARAM) === '1';
  const libraryPage = !eventsPage && LibraryPage !== null && query.get(LIBRARY_PARAM) === '1';
  const resultsPage = !eventsPage && !libraryPage && query.get(RESULTS_PARAM) === '1';
  const recordPage = !eventsPage && !libraryPage && !resultsPage && RecordPage !== null && query.has(RECORD_PARAM);
  const hostDemo = !eventsPage && !libraryPage && !resultsPage && !recordPage && query.has('host');
  // The tool routes: no welcome, no home, no app open.
  const devRoute = hostDemo || eventsPage || libraryPage || resultsPage || recordPage;
  const debug = query.get('debug') === '1';
  // The welcome: asked for, or a visitor who has not chosen to play yet, unless the URL asks for the
  // mood-and-session screen (step 20: `?taste=1` wins over that default; `?welcome=1` wins over it)
  // or the Saved screen (step 29: `?saved=1`, the same way) or the profile (step 30: `?profile=1`).
  const [welcome, setWelcome] = useState(() => !devRoute && welcomeWanted(search) && (query.get(WELCOME_PARAM) === '1' || (!tasteWanted(search) && !panelOf(search))));
  // The mood-and-session screen (step 20): asked for by `?taste=1`, or reached by Play as guest.
  const [tasteOpen, setTasteOpen] = useState(() => !devRoute && !welcome && tasteWanted(search));
  // The Saved screen (step 29: `?saved=1`) or the profile (step 30: `?profile=1`), or the top bar's entries.
  const [panel, setPanel] = useState<Panel | null>(() => (!devRoute && !welcome && !tasteOpen ? panelOf(search) : null));
  const savedOpen = panel === 'saved';
  const profileOpen = panel === 'profile';
  // Whether the screen is a history entry this page pushed (its Back then pops it).
  const panelPushed = useRef(false);
  // How the visitor arrived, read once from the URL the app opened on (step 29: `?s=share`).
  const [arrival] = useState(() => (devRoute ? undefined : arrivalOf(search)));
  // A friend's challenge in the link (step 31: `?c=<token>`), read once; one that does not read is ignored (no target).
  const [challengeLink] = useState<ChallengeArrival>(() => (devRoute ? { status: 'none' } : readChallengeLink(search, { seedAllowed: SEED_ALLOWED })));
  const challenge = challengeLink.status === 'valid' ? challengeLink.challenge : undefined;
  // The answer kept on this device (null until the screen was answered once).
  const [answer, setAnswer] = useState<TasteAnswer | null>(() => (devRoute ? null : readTaste()));
  const [signIn, setSignIn] = useState(false);
  // The session's order plan, read or drawn once per app open from the URL it opened on (the feed
  // rewrites `?g=` later), with the player's taste (step 20) once it is known. The dev routes deal no feed.
  const [basePlan] = useState<FeedPlan | null>(() => (devRoute ? null : planFeed({ search })));
  const plan = useMemo(() => (basePlan ? planWithTaste(basePlan, tasteOf(answer)) : null), [basePlan, answer]);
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
    if (!devRoute) trackAppOpen(events, { newGuest: isNewGuest(), arm: variant?.arm, from: arrival });
    if (variant) trackVariant(events, variant);
    // Step 31: a challenge new to this device is kept (the profile lists it) and logged as opened; one
    // that does not read is logged as invalid and otherwise ignored (the game opens without a target).
    trackChallengeArrival(events, challengeLink, challenges);
    if (import.meta.env.DEV || debug) exposeEvents(window, events);
    // The share mark (and a challenge's token, step 31) have done their job: a reload, or a copy of the
    // address bar, is not another shared arrival or another opened challenge.
    if (arrival || challengeLink.status !== 'none') {
      const url = new URL(window.location.href);
      url.searchParams.delete(ARRIVAL_PARAM);
      url.searchParams.delete(CHALLENGE_PARAM);
      window.history.replaceState(window.history.state, '', url);
    }
    // Dev and design-lint builds: `?saved=1&seed=<id>` saves a game, so the screen shows a tile;
    // `?profile=1&seed=<id>` records a run of it with a best (once), so the profile shows its lists.
    const seed = SEED_ALLOWED && panel ? query.get(panel === 'saved' ? SAVED_SEED_PARAM : PROFILE_SEED_PARAM) : null;
    if (seed && panel === 'saved') reactions.set('save', seed, true);
    if (seed && panel === 'profile' && !history.get(seed)) {
      history.started(seed);
      history.ended(seed, SEED_RUN);
    }
    if (seed && panel === 'profile' && challenges.list().length === 0) {
      const received = createChallenge({ game: seed, target: SEED_RECEIVED_TARGET });
      challenges.addReceived(received);
      challenges.addTry(received, SEED_RUN.score);
      challenges.addSent(createChallenge({ game: seed, target: SEED_RUN.score }));
    }
    // Once per page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // While the welcome (or the mood-and-session screen) is up: the catalog index and the first game's
  // JSON and assets, into memory and the HTTP cache. The feed then mounts on the loaded list and its
  // first frame loads from the cache.
  const onboarding = welcome || tasteOpen;
  useEffect(() => {
    if (!onboarding || catalog) return;
    const controller = new AbortController();
    loadCatalogIndex(controller.signal)
      .then((index) => {
        if (controller.signal.aborted) return;
        const ordered = plan ? applyPlan(index.games, plan) : index.games;
        const first = ordered[initialIndex(ordered, window.location.search)];
        if (first) void prefetchEntry(gamePrefetcher, first);
        setCatalog(index.games);
      })
      .catch(() => {
        // The feed loads the catalog itself and says so when it cannot.
      });
    return () => controller.abort();
  }, [onboarding, catalog, plan]);

  // Back and forward between the feed and the welcome the wordmark opened (or the screen it links to).
  useEffect(() => {
    if (devRoute) return;
    const onPop = () => {
      const query = new URLSearchParams(window.location.search);
      const back = query.get(WELCOME_PARAM) === '1';
      const taste = !back && tasteWanted(window.location.search);
      const next = !back && !taste ? panelOf(window.location.search) : null;
      if (!next) panelPushed.current = false;
      setWelcome(back);
      setTasteOpen(taste);
      setPanel(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [devRoute]);

  // After Play as guest (and the mood-and-session screen): keyboard and screen reader users land on
  // the first card's Play, or the grid's first tile (when the catalog was ready behind the welcome;
  // otherwise the home is still finding it and focus stays put).
  useEffect(() => {
    if (onboarding || !focusPlay.current) return;
    focusPlay.current = false;
    document.querySelector<HTMLElement>(grid ? '[data-testid="grid"] .tile' : '[data-active="true"] .card__play')?.focus({ preventScroll: true });
  }, [onboarding, grid]);

  /** The URL without the onboarding parameters (`?welcome=1`, `?taste=1`), in place. */
  const dropOnboardingParams = () => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(WELCOME_PARAM) && !url.searchParams.has(TASTE_PARAM)) return;
    url.searchParams.delete(WELCOME_PARAM);
    url.searchParams.delete(TASTE_PARAM);
    window.history.replaceState(window.history.state, '', url);
  };

  const playAsGuest = () => {
    markWelcomed();
    getGuest();
    dropOnboardingParams();
    focusPlay.current = true;
    // A new player answers the mood-and-session screen once (step 20); after that Play goes straight home.
    if (!readTaste()) setTasteOpen(true);
    setWelcome(false);
  };

  // Start playing or Skip: kept on the device, the plan takes the taste, the home shows.
  const finishTaste = (next: TasteAnswer) => {
    saveTaste(next);
    markWelcomed();
    getGuest();
    dropOnboardingParams();
    focusPlay.current = true;
    setAnswer(next);
    setTasteOpen(false);
  };

  // The picks as they change: warm the first card they would deal (the prefetcher fetches a URL once).
  const warmTaste = (draft: PlayerTaste) => {
    if (!catalog || !basePlan) return;
    const ordered = applyPlan(catalog, planWithTaste(basePlan, draft));
    const first = ordered[initialIndex(ordered, window.location.search)];
    if (first) void prefetchEntry(gamePrefetcher, first);
  };

  // The welcome's link to the screen (once answered): the screen in place of the welcome, same history entry.
  const openTaste = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    const url = new URL(window.location.href);
    url.searchParams.delete(WELCOME_PARAM);
    url.searchParams.set(TASTE_PARAM, '1');
    window.history.replaceState(window.history.state, '', url);
    setWelcome(false);
    setTasteOpen(true);
  };

  const openAbout = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return; // a new tab or window opens the link itself
    event.preventDefault();
    if (welcome) return;
    const url = new URL(window.location.href);
    url.searchParams.delete(TASTE_PARAM);
    url.searchParams.delete(SAVED_PARAM);
    url.searchParams.delete(PROFILE_PARAM);
    url.searchParams.set(WELCOME_PARAM, '1');
    window.history.pushState(window.history.state, '', url);
    setTasteOpen(false);
    setPanel(null);
    setWelcome(true);
  };

  /** The URL without the two screens' parameters (and the lint's seed). */
  const homeUrl = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete(SAVED_PARAM);
    url.searchParams.delete(PROFILE_PARAM);
    url.searchParams.delete(SAVED_SEED_PARAM);
    return url;
  };

  // The top bar's Saved and Profile entries: the screen in place of the home, as a history entry (the
  // phone's back returns to the home; the URL keeps the home's `?g=`, so the feed comes back on the
  // same card). From one of the two screens to the other the entry is replaced, so Back still goes home.
  const openPanel = (which: Panel) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return; // a new tab or window opens the link itself
    event.preventDefault();
    if (panel === which) return;
    const url = homeUrl();
    url.searchParams.set(which === 'saved' ? SAVED_PARAM : PROFILE_PARAM, '1');
    if (panel) window.history.replaceState(window.history.state, '', url);
    else {
      window.history.pushState(window.history.state, '', url);
      panelPushed.current = true;
    }
    setPanel(which);
  };

  // The screen's Back: our history entry pops (the popstate shows the home), or, on a page that opened
  // on `?saved=1` or `?profile=1`, the parameter goes in place.
  const leavePanel = () => {
    if (panelPushed.current) {
      window.history.back();
      return;
    }
    window.history.replaceState(window.history.state, '', homeUrl());
    setPanel(null);
  };

  const home = grid ? 'grid' : 'feed';
  const screen = welcome ? 'welcome' : tasteOpen ? 'taste' : (panel ?? home);
  const backHome = grid ? BACK_TO_GRID : BACK_TO_FEED;
  const shellClass = devRoute ? 'app' : `app app--${screen}`;
  const stageClass = devRoute ? 'stage' : `stage stage--${screen}`;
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
  else if (welcome) stage = <Welcome onPlay={playAsGuest} onSignIn={() => setSignIn(true)} events={events} onTaste={answer ? openTaste : undefined} />;
  else if (tasteOpen) stage = <Taste initial={answer} onDone={finishTaste} onChange={warmTaste} events={events} />;
  else if (savedOpen) stage = <Saved games={catalog} backLabel={backHome} onBack={leavePanel} paused={signIn} events={events} reactions={reactions} debug={debug} />;
  else if (profileOpen) stage = <Profile games={catalog} backLabel={backHome} onBack={leavePanel} onSignIn={() => setSignIn(true)} paused={signIn} events={events} reactions={reactions} history={history} challenges={challenges} debug={debug} />;
  else if (grid) stage = <Grid debug={debug} games={catalog} order={plan ?? undefined} paused={signIn} events={events} reactions={reactions} challenge={challenge} />;
  else stage = <Feed debug={debug} games={catalog} order={plan ?? undefined} paused={signIn} events={events} challenge={challenge} />;

  // The recorder's page has no shell: every pixel in the viewport is the game's.
  if (recordPage && RecordPage) {
    return (
      <Suspense fallback={null}>
        <RecordPage id={query.get(RECORD_PARAM) ?? ''} />
      </Suspense>
    );
  }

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
          {onboarding || devRoute ? null : (
            <a className="btn btn--ghost topbar__saved" href={SAVED_HREF} aria-current={savedOpen ? 'page' : undefined} onClick={openPanel('saved')}>
              <SaveIcon width={20} height={20} />
              <span className="topbar__saved-label">{SAVED_ENTRY}</span>
            </a>
          )}
          {onboarding || devRoute ? null : (
            // Step 30: the Profile entry takes Sign in's place (Sign in lives on the profile and the welcome).
            <a className="btn btn--ghost topbar__profile" href={PROFILE_HREF} aria-current={profileOpen ? 'page' : undefined} onClick={openPanel('profile')}>
              <PersonIcon width={20} height={20} />
              <span className="topbar__profile-label">{PROFILE_ENTRY}</span>
            </a>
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
