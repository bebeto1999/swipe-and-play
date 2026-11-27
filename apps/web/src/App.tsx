import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { APP_NAME, createChallenge, isHandle, tasteSteers, type ReportReason } from '@sap/shared';
import { ACTIVITY_MINE_SEED_PARAM, Activity } from './activity/Activity';
import { decideVariant, trackVariant, type Variant } from './abtest/variant';
import { AdsContext, appAds, type Ads } from './ads/ads';
import { loadCatalogIndex, type CatalogEntry } from './catalog/catalog';
import { CREATOR_SEED_PARAM, CreatorPage } from './creator/CreatorPage';
import { STUDIO_PARAM, publishedNote, type PublishedInfo } from './create/route';
import { RemixContext, STUDIO_REMIX_PARAM, remixRequestOf, requestRemix, type RemixActions } from './create/remixStart';
import { CATALOG_V2_ALLOWED, catalogV2Page } from './catalog/gate';
import { PHOTOS_DB_NAME } from './create/photoRefs';
import { appEvents, exposeEvents } from './events/app';
import type { Tracker } from './events/track';
import { trackAppOpen } from './events/visits';
import { Feed, initialIndex, type FeedSeed, type MoodCardSlot } from './feed/Feed';
import { isTipId, seedAppTutorial } from './feed/tutorial';
import { gamePrefetcher, prefetchEntry } from './feed/prefetch';
import { applyPlan, planFeed, planWithMode, planWithTaste, saveFeedTasteAt, type FeedPlan } from './feed/session';
import { PlayingContext } from './feed/playing';
import { HostDemo } from './game/HostDemo';
import { Grid } from './grid/Grid';
import { ACCOUNT_NOTES, type Accounts } from './identity/account';
import { CreatorIdentitySheet } from './identity/CreatorIdentitySheet';
import { underAgeOnDevice } from './identity/age';
import { appAccounts } from './identity/appAccounts';
import { appGuestStore, forgetGuest, getGuest, getGuestId, isNewGuest } from './identity/guest';
import { SignInPromptContext, createSignInPrompt, promptReason, type PromptOffer } from './identity/prompt';
import { SignInSheet } from './identity/SignInSheet';
import { useAccount } from './identity/useAccount';
import { appReports, creatorReportTarget, type ReportsStore } from './moderation/reports';
import { ReportSheet, reportedNote } from './moderation/ReportSheet';
import { ReportContext } from './moderation/useReports';
import { clearEverything, pageStorages } from './settings/clear';
import { applyReduceMotion } from './settings/motion';
import { appSettings, type SettingsStore } from './settings/prefs';
import { BACK_TO_PROFILE_FROM_SETTINGS, SETTINGS_SEED_PARAM, Settings } from './settings/Settings';
import { SettingsContext, useSettings } from './settings/useSettings';
import { appHistory, type HistoryStore } from './profile/history';
import { PROFILE_SEED_PARAM, Profile } from './profile/Profile';
import { ProfileTabs, type ProfileSubTab } from './profile/ProfileTabs';
import { SAVED_SEED_PARAM, Saved } from './saved/Saved';
import { CHALLENGE_PARAM, readChallengeLink, trackChallengeArrival, type ChallengeArrival } from './social/challengeLink';
import { appChallenges, type ChallengesStore } from './social/challenges';
import { CREATOR_PARAM, CreatorContext, creatorLabel, type CreatorActions } from './social/CreatorLine';
import { appSocial } from './social/creators';
import { appFollows, type FollowsStore } from './social/follows';
import { COMMENTS_SEED_PARAM, CommentsContext, appComments, commentsViewer, createCommentCountsCache, seedComments, type CommentTarget, type CommentsActions, type CommentsSource } from './social/comments';
import { CommentSheet } from './social/CommentSheet';
import { appReactions, type ReactionsStore } from './social/reactions';
import { ARRIVAL_PARAM, arrivalOf } from './social/share';
import { deeperState, depthOf, stateAt } from './shell/history';
import { ImmersiveContext } from './shell/immersive';
import { OfflineToast } from './shell/OfflineToast';
import { useOfflineReady } from './shell/offline';
import { TabBar } from './shell/TabBar';
import { homeTab, namesTab, routeOf, sameRoute, tabHref, tabUrl, type Tab, type TabRoute } from './shell/tabs';
import { MOOD_CARD_AFTER, SKIPPED_ANSWER, TASTE_CARD_FLOW, TASTE_PARAM, readTaste, saveTaste, tasteOf, tasteWanted, type TasteAnswer } from './taste/answer';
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
// Step 35: the Create screens (the game editor) are their own chunk: they carry the templates and zod, which the feed never loads.
const CreatePage = lazy(() => import('./create/Create').then((module) => ({ default: module.Create })));

export interface AppProps {
  /** The event pipeline; the app's own by default (tests pass theirs). */
  events?: Tracker;
  /** The player's likes and saves (step 29); the app's store by default (tests pass theirs). */
  reactions?: ReactionsStore;
  /** The player's play history and bests (step 30); the app's store by default (tests pass theirs). */
  history?: HistoryStore;
  /** The challenges sent and received on this device (step 31); the app's store by default (tests pass theirs). */
  challenges?: ChallengesStore;
  /** The player's settings (step 32); the app's store by default (tests pass theirs). */
  settings?: SettingsStore;
  /** The games reported and hidden on this device, and the queued reports (step 32); the app's store by default (tests pass theirs). */
  reports?: ReportsStore;
  /** How the app starts over after Clear everything (step 32): a full page load of `href` by default (tests pass a spy). */
  navigate?: (href: string) => void;
  /** Step 34: the ads of this app open (provider and frequency policy); the app's own by default (tests pass theirs, `null`: none). */
  ads?: Ads | null;
  /** Step 24: the accounts (Sign in with Google, sign out, delete my data); the app's own by default (tests pass theirs). */
  accounts?: Accounts;
  /** v1.1 step 3: the account's follows; the app's store by default (tests pass theirs). */
  follows?: FollowsStore;
  /** v1.1 step 6: where comments come from; the app's by default (`null`: none; tests pass theirs). */
  comments?: CommentsSource | null;
}

/** The shell's screen for a tab route (its `app--<screen>` and `stage--<screen>` classes): Discover is the step 18 grid. */
const screenOf = (route: TabRoute): string => (route.tab === 'discover' ? 'grid' : route.tab === 'profile' ? (route.sub ?? 'profile') : route.tab);

/** A move the app asked the history for (`history.go`): where it lands, and what it shows there. */
interface PendingMove {
  route: TabRoute;
  /** The depth the move lands on (`shell/history.ts`). */
  depth: number;
  /** The address to show there (Publish: the home on the new game); the route's own otherwise. */
  url?: string;
}

/** Dev and design-lint builds: `/?g=<id>&report=seed` opens the report sheet on that game's card at load (the lint renders the sheet). */
export const REPORT_SEED_PARAM = 'report';
/** Step 34, dev and design-lint builds (with `ads=placeholder`): `?ad=seed` opens the feed on a placeholder break before its first card. */
export const AD_SEED_PARAM = 'ad';
/** Step 34, the same builds: `?continue=seed` opens the feed's first card in view on its result sticker with the rewarded Continue offer. */
export const CONTINUE_SEED_PARAM = 'continue';
/** v2.0 step 10+, the same builds: `?tip=play|again|like` opens on that first-games tip due at once (with `continue=seed` the end state's). */
export const TIP_SEED_PARAM = 'tip';
/** How long the report's thanks stays up. */
export const REPORT_NOTE_MS = 4000;
/** Step 24: how long an account's line (signed in, signed out, deleted) stays up. */
export const ACCOUNT_NOTE_MS = 8000;
/** Step 24, dev and design-lint builds: `?signin=1` opens the Sign in screen at load (the lint renders it). */
export const SIGN_IN_SEED_PARAM = 'signin';
/** Step 24, dev and design-lint builds without Supabase: `?account=seed` makes this device a signed-in account (the lint renders the signed-in profile). */
export const ACCOUNT_SEED_PARAM = 'account';
/** The seeded account (never a real user id), its first name and (step 36) its age band: 16 and over, so the lint renders the photo tool. */
export const SEED_ACCOUNT = { id: 'seed-account', name: 'Sam', band: 'adult' } as const;
/** v1.1 step 6, dev and design-lint builds: with `?comments=seed&account=seed` the stand-in account has this handle and avatar (it can post). */
export const COMMENTS_SEED_HANDLE = 'sam_plays';
export const COMMENTS_SEED_AVATAR = 'bolt-lime';
/** v1.1 step 3, dev and design-lint builds: `?handle=seed` opens the handle and avatar sheet at load (with `account=seed`: the lint renders it). */
export const IDENTITY_SEED_PARAM = 'handle';

/** v1.1 step 3: the creator page a URL names (`?creator=<handle>`), or null. */
export function creatorOf(search: string): string | null {
  const value = new URLSearchParams(search).get(CREATOR_PARAM);
  return isHandle(value) ? value : null;
}

/** Step 35: how long the note after Publish stays up. */
export const PUBLISH_NOTE_MS = 6000;
/** Step 25: how long focus waits for the home's first control after onboarding (the ranked feed's first page). */
export const FOCUS_WAIT_MS = 3000;

const fullLoad = (href: string) => window.location.replace(href);

/** A run recorded for the design lint's profile (`?profile=1&seed=<id>`): a best, held past 20 s. */
const SEED_RUN = { seconds: 42, score: 120, held: true } as const;
/** The design lint's profile also lists a challenge received and beaten by that run, and one sent with its score (step 31). */
const SEED_RECEIVED_TARGET = 100;

/** The Saved screen's and the profile's seed (`?saved=1&seed=<id>`, `?profile=1&seed=<id>`) works in dev builds and the design lint's build (`vite build --mode lint`), never in production. */
const SEED_ALLOWED = import.meta.env.DEV || import.meta.env.MODE === 'lint';

const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

// The app shell in the locked Sticker theme (design.md): a top bar (the wordmark, which opens the
// welcome; Saved and Profile on the right) and a stage. On `/` the stage is the
// welcome on first open (step 15: until the visitor chooses Play as guest, or with `?welcome=1`),
// then the feed, a vertical snap scroller of full-screen game cards over the catalog (`/?g=<id>`
// opens on a game and skips the welcome; `/?debug=1` adds the player's input log to the games for
// the e2e proofs). `/?host=<catalog id>` keeps the game host demo (a dev route) on a scrolling stage.
// Sign in opens the Sign in screen over either screen (step 24: `identity/SignInSheet.tsx`, Google linked to the
// guest's own user; a gentle prompt after a personal best or a saved game, once a session). Every app open
// on the welcome or the feed tracks `app-open` (step 16: a first visit or a return); the dev page
// `/?events=1` (dev builds only) lists what was tracked. The feed's order is planned once per app
// open (step 17, `feed/session.ts`: the tab session's seed, kept across reloads) and handed to the
// feed, which deals the catalog in that order and logs it as `feed-order`. The swipe-versus-grid
// test (step 18, `abtest/variant.ts`): each guest's home after the welcome is the feed (`swipe`) or
// the grid (`grid`, `grid/Grid.tsx`, the same order), decided once per app open (the seeded split of
// the guest id, or a sticky `?variant=` override) and logged as `variant` right after `app-open`;
// `/?results=1` (every build) shows this device's numbers per arm. `/?library=1` (dev builds only,
// step 19) is the gallery of the built-in asset library. The mood question (step 20's screen after Play
// as guest; since v1.1 step 5 `socmood` a card in the feed, `taste/MoodCard.tsx`): the feed deals it 4th
// to a swipe-arm player who has not answered (kept in `sap:taste`; a swipe past it is the skip, shown
// once); `?taste=1` and the profile's "Change your moods" put it at the feed's top; an answer re-deals the
// games after the card (`tasteAt` on the plan) and is logged as `taste`; every app open carries
// `flow: 'taste-card'` so time to first play compares before and after. Step 29: the top bar's Saved
// entry (beside Sign in, on the feed, the grid and the screen itself) opens the Saved screen
// (`saved/Saved.tsx`, `/?saved=1`, a history entry like About) in place of the home, so one game runs
// at a time; a link shared from a card's rail (`/?g=<id>&s=share`) logs `app-open` with `from: 'share'`
// and the `s` parameter is dropped from the address bar. Step 30: the top bar's Profile entry, in Sign
// in's place (Sign in moved onto the profile; the welcome keeps its own), opens the profile
// (`profile/Profile.tsx`, `/?profile=1`: the device's private play history and bests) the same way.
// Step 32 (moderation and minors): Settings (`settings/Settings.tsx`, `/?settings=1`, from the profile's
// Settings pill: the feed's mode, sound, motion, hidden games, Clear everything, a privacy note); the
// rail's Report on every card opens the report sheet here (`moderation/ReportSheet.tsx`, through
// `ReportContext`): Report and hide hides the game on this device, queues the report and logs `report`;
// each card tells the app when its game is in play (`PlayingContext`). Step 34 (ads between games, `ads/`):
// one ad provider (this build: the placeholder house cards) and one frequency policy per app open reach
// the feed, the grid and every card through `AdsContext`: the interstitial between games, the rewarded
// Continue on a result sticker; `?ads=off` in dev and lint builds (lint and unit tests default to off).
// v1.1 step 1 (`socnobar`): where a game owns the screen there is no top bar: the feed (its card fills
// the screen from the top; Saved and Profile are two translucent round icons over the card's top right,
// `shell/OverlayIcons.tsx`, fading with the card's chrome while a game plays) and a game opened over a
// list (`grid/GamePlayer.tsx` says so through `ImmersiveContext`; its Back is the same kind of icon). The
// bar stays on the welcome, onboarding, the lists, Settings, Create and the tools. "Offline ready" is a
// one-time note (`shell/OfflineToast.tsx`, never during play) and a line in Settings.
// v1.1 step 2 (`soctabs`): a bottom tab bar (`shell/TabBar.tsx`) on every screen after onboarding: Feed,
// Discover (the step 18 grid), + Create (Create's screens, their root Your games), Activity
// (`activity/Activity.tsx`) and Profile (the profile and Saved as its two sub-tabs, Settings an entry on
// it). One URL per tab (`shell/tabs.ts`); the guest's arm decides only the HOME tab (swipe: the Feed, grid:
// Discover), so both arms see the same bar. The history stays shallow (`shell/history.ts`): another tab is
// one entry above the home, tabs replace each other there, so the phone's back from any tab lands on the
// home and a deep link to a tab gets the home put under it. Over a game card (the feed, a game opened
// from a list) the bar lies translucent over the card's foot; it fades while a game plays and comes back
// with the sticker. The "Back to ..." pill bars went; a screen inside a tab keeps one small way back to
// the tab's root (`shell/SubBack.tsx`). Tab moves are logged as `nav {tab, from}`.
export function App({ events: eventsProp, reactions: reactionsProp, history: historyProp, challenges: challengesProp, settings: settingsProp, reports: reportsProp, navigate = fullLoad, ads: adsProp, accounts: accountsProp, follows: followsProp, comments: commentsProp }: AppProps = {}) {
  const events = eventsProp ?? appEvents();
  // Step 24: the device's account (or guest), its status and the one line it has to say.
  const accounts = useAccount(accountsProp ?? appAccounts());
  const accountNote = accounts.note();
  const reactions = reactionsProp ?? appReactions();
  const history = historyProp ?? appHistory();
  const challenges = challengesProp ?? appChallenges();
  const settingsStore = settingsProp ?? appSettings();
  const settings = useSettings(settingsStore);
  const reports = reportsProp ?? appReports();
  const { offlineReady } = useRegisterSW();
  // v1.1 step 1: whether the app opens offline on this device (the first install now, or a worker already active).
  const offline = useOfflineReady(offlineReady[0]);
  // Step 32: the games being played right now (each card says so); v1.1: the overlay icons fade and the offline note waits meanwhile.
  const [playing, setPlaying] = useState<ReadonlySet<string>>(() => new Set());
  const reportPlaying = useCallback((game: string, on: boolean) => {
    setPlaying((now) => {
      if (now.has(game) === on) return now;
      const next = new Set(now);
      if (on) next.add(game);
      else next.delete(game);
      return next;
    });
  }, []);
  // v1.1 step 1: how many games opened over a list own the screen right now (their players say so): no top bar meanwhile.
  const [immersed, setImmersed] = useState(0);
  const reportImmersive = useCallback((on: boolean) => setImmersed((now) => Math.max(0, now + (on ? 1 : -1))), []);
  // Step 32: the report sheet's game (null: closed), the thanks after a report, and focus to move after it.
  const [reporting, setReporting] = useState<CatalogEntry | null>(null);
  const [reportNote, setReportNote] = useState('');
  const [reportTick, setReportTick] = useState(0);
  const openReport = useCallback((entry: CatalogEntry) => setReporting(entry), []);
  // Settings opened from the profile is a history entry this page pushed (its Back then pops it).
  const settingsPushed = useRef(false);
  // Step 35: the note after Publish.
  const [publishNote, setPublishNote] = useState('');
  // v1.1 step 3: the follows of the signed-in account (Follow on cards and creator pages).
  const follows = followsProp ?? appFollows();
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
  // or names a tab or a screen in one (step 29's `?saved=1`, step 30's `?profile=1`, v1.1 step 2's tabs).
  const [welcome, setWelcome] = useState(() => !devRoute && welcomeWanted(search) && (query.get(WELCOME_PARAM) === '1' || (!tasteWanted(search) && !namesTab(search) && creatorOf(search) === null)));
  // v1.1 step 5: `?taste=1` (the profile's "Change your moods", tests, the lint): the feed with the mood card at its top.
  const [moodTop, setMoodTop] = useState(() => !devRoute && !welcome && tasteWanted(search));
  // How the visitor arrived, read once from the URL the app opened on (step 29: `?s=share`).
  const [arrival] = useState(() => (devRoute ? undefined : arrivalOf(search)));
  // A friend's challenge in the link (step 31: `?c=<token>`), read once; one that does not read is ignored (no target).
  const [challengeLink] = useState<ChallengeArrival>(() => (devRoute ? { status: 'none' } : readChallengeLink(search, { seedAllowed: SEED_ALLOWED })));
  const challenge = challengeLink.status === 'valid' ? challengeLink.challenge : undefined;
  // The answer kept on this device (null until the screen was answered once).
  const [answer, setAnswer] = useState<TasteAnswer | null>(() => (devRoute ? null : readTaste()));
  // Step 24, dev and design-lint builds without Supabase: `?account=seed` signs this device in to a stand-in account first (idempotent).
  useState(() => {
    // v1.1 step 6: with `comments=seed` the stand-in account has a handle (it can post).
    const handle = query.get(COMMENTS_SEED_PARAM) === 'seed' ? { handle: COMMENTS_SEED_HANDLE, avatar: COMMENTS_SEED_AVATAR } : {};
    if (SEED_ALLOWED && !devRoute && query.get(ACCOUNT_SEED_PARAM) === 'seed' && !accounts.available()) appGuestStore().upgrade(SEED_ACCOUNT.id, { name: SEED_ACCOUNT.name, band: SEED_ACCOUNT.band, ...handle });
    return null;
  });
  // The Sign in screen (step 24; `?signin=1` opens it at load in dev and lint builds).
  const [signIn, setSignIn] = useState(() => SEED_ALLOWED && !devRoute && query.get(SIGN_IN_SEED_PARAM) === '1');
  // v1.1 step 3: the creator page over the tab (`?creator=<handle>`), the creator a report sheet is for, and
  // the handle and avatar sheet (right after a first sign-in, or from the profile; `?handle=seed` in dev and lint).
  const [creator, setCreator] = useState<string | null>(() => (devRoute ? null : creatorOf(search)));
  const [reportingCreator, setReportingCreator] = useState<string | null>(null);
  const [identityOpen, setIdentityOpen] = useState(() => SEED_ALLOWED && !devRoute && query.get(IDENTITY_SEED_PARAM) === 'seed');
  // Step 24: the gentle prompt after a personal best or a saved game, once a session.
  // The game whose card shows it (null: none), and what its pills do.
  const [promptFor, setPromptFor] = useState<string | null>(null);
  const promptOffer = useMemo<PromptOffer | null>(
    () =>
      promptFor
        ? {
            game: promptFor,
            onSignIn: () => {
              setPromptFor(null);
              setSignIn(true);
            },
            onDismiss: () => setPromptFor(null),
          }
        : null,
    [promptFor],
  );
  const promptEligible = useRef<() => boolean>(() => false);
  const [prompt] = useState(() => createSignInPrompt({ eligible: () => promptEligible.current() }));
  // The session's order plan, read or drawn once per app open from the URL it opened on (the feed
  // rewrites `?g=` later), with the player's taste (step 20) once it is known. The dev routes deal no feed.
  const [basePlan] = useState<FeedPlan | null>(() => (devRoute ? null : planFeed({ search, personalized: settingsStore.get().personalized })));
  // v1.1 step 5: after how many cards the feed's mood card took the answer (the tab session's, read with the plan).
  const [tasteAt, setTasteAt] = useState<number | undefined>(() => basePlan?.tasteAt);
  // The plan changes with what the taste says, not with the answer object (a skip after none changes nothing).
  const taste = tasteOf(answer);
  const tasteKey = JSON.stringify(taste ?? null);
  // Step 32: the Settings screen's "Personalized feed" decides the mode (off: the taste and the seen games do not count).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => (basePlan ? planWithMode(planWithTaste(basePlan, taste, tasteAt), settings.personalized) : null), [basePlan, tasteKey, tasteAt, settings.personalized]);
  // The guest's arm of the swipe-versus-grid test, once per app open (stored per guest; `?variant=` overrides and sticks).
  const [variant] = useState<Variant | null>(() => (devRoute ? null : decideVariant({ search, guestId: getGuestId() })));
  // v1.1 step 2: the arm decides the HOME tab only (swipe: the Feed, grid: Discover, the same grid); both arms see the same tab bar.
  const home = homeTab(variant?.arm);
  const grid = home === 'discover';
  // The tab on screen (and the app's own screen in it: Saved or Settings in the Profile tab), from the URL
  // (v1.1 step 5: `?taste=1` is the feed's mood card, in both arms).
  const [route, setRoute] = useState<TabRoute>(() => (moodTop && !namesTab(search) ? { tab: 'feed', sub: null } : routeOf(search, home)));
  // Create's screens start over at Your games when its tab is tapped again (it keeps its own view).
  const [createKey, setCreateKey] = useState(0);
  // A move the app asked of the history (`history.go`), settled when the browser lands there.
  const pending = useRef<PendingMove | null>(null);
  // Step 34: one provider and one frequency policy per app open, for both arms (none on the tool routes).
  const [ads] = useState<Ads | null>(() => (adsProp !== undefined ? adsProp : devRoute ? null : appAds(search)));
  // Step 34: the design lint's seeds (dev and lint builds): a break before the first card, or the first card on its result with the Continue offer.
  const [feedSeed] = useState<FeedSeed | undefined>(() => (SEED_ALLOWED && !devRoute ? { adBreak: query.get(AD_SEED_PARAM) === 'seed', over: query.get(CONTINUE_SEED_PARAM) === 'seed' } : undefined));
  // v2.0 step 10+, the design lint's seed (dev and lint builds): the app's tutorial primed for one tip, shown at once.
  useState(() => {
    const tip = query.get(TIP_SEED_PARAM);
    if (SEED_ALLOWED && !devRoute && isTipId(tip)) seedAppTutorial(tip);
    return null;
  });
  // The catalog (as published), loaded while the welcome is up so Play lands on a ready first card.
  const [catalog, setCatalog] = useState<CatalogEntry[]>();
  // Play as guest asked for focus on the first card's Play once the feed shows.
  const focusPlay = useRef(false);

  // A guest from the first visit (identity/guest.ts): a random id, nothing personal. The app open is
  // the first event (a layout effect: before the feed's first impression, a passive effect), once
  // per page load; the dev routes are not app opens.
  useLayoutEffect(() => {
    getGuest();
    if (!devRoute) trackAppOpen(events, { newGuest: isNewGuest(), arm: variant?.arm, from: arrival, flow: TASTE_CARD_FLOW });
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
    // Step 32: `?settings=1&seed=<id>` hides that game (a report), so Settings lists it with Unhide.
    // v1.1 step 2: `?activity=1&seed=<id>` lists the profile seed's two challenges on Activity.
    const onTab = !devRoute && !welcome;
    const seedName = route.sub === 'saved' ? SAVED_SEED_PARAM : route.sub === 'settings' ? SETTINGS_SEED_PARAM : route.tab === 'profile' || route.tab === 'activity' ? PROFILE_SEED_PARAM : null;
    const seed = SEED_ALLOWED && onTab && seedName ? query.get(seedName) : null;
    const profileRoot = route.tab === 'profile' && route.sub === null;
    if (seed && route.sub === 'settings' && !reports.isHidden(seed)) reports.report(seed, 'other');
    if (seed && route.sub === 'saved') reactions.set('save', seed, true);
    if (seed && profileRoot && !history.get(seed)) {
      history.started(seed);
      history.ended(seed, SEED_RUN);
    }
    if (seed && (profileRoot || route.tab === 'activity') && challenges.list().length === 0) {
      const received = createChallenge({ game: seed, target: SEED_RECEIVED_TARGET });
      challenges.addReceived(received);
      challenges.addTry(received, SEED_RUN.score);
      challenges.addSent(createChallenge({ game: seed, target: SEED_RUN.score }));
    }
    // v1.1 step 2: a page opened on another tab than the home (a deep link, a new tab) gets the home put
    // under it, so the phone's back from there lands on the home, not out of the app. Once: a reload keeps
    // the entry's depth (and React's development re-run finds it set).
    if (onTab && (!sameRoute(route, { tab: home, sub: null }) || creator !== null) && depthOf(window.history.state) === 0) {
      const here = window.location.href;
      window.history.replaceState(stateAt(0), '', tabUrl({ tab: home, sub: null }, here, home));
      window.history.pushState(stateAt(1), '', here);
    }
    // Once per page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Step 32: the in-app "Reduce motion" on the root, before the paint (the CSS reads it beside the system's setting).
  useLayoutEffect(() => {
    applyReduceMotion(document.documentElement, settings.reduceMotion);
  }, [settings.reduceMotion]);

  // Dev and design-lint builds: `?g=<id>&report=seed` opens the report sheet on that game (the catalog is read for its entry).
  useEffect(() => {
    if (!SEED_ALLOWED || devRoute || query.get(REPORT_SEED_PARAM) !== 'seed') return;
    const controller = new AbortController();
    loadCatalogIndex(controller.signal)
      .then((index) => {
        const id = query.get('g');
        const entry = index.games.find((game) => game.id === id) ?? index.games[0];
        if (entry && !controller.signal.aborted) setReporting(entry);
      })
      .catch(() => undefined);
    return () => controller.abort();
    // Once per page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Step 35: the note after Publish goes after a moment.
  useEffect(() => {
    if (!publishNote) return;
    const timer = setTimeout(() => setPublishNote(''), PUBLISH_NOTE_MS);
    return () => clearTimeout(timer);
  }, [publishNote]);

  // The report's thanks goes after a moment.
  useEffect(() => {
    if (!reportNote) return;
    const timer = setTimeout(() => setReportNote(''), REPORT_NOTE_MS);
    return () => clearTimeout(timer);
  }, [reportNote]);

  // Step 24: the account's line (signed in, signed out, deleted) goes after a moment too.
  useEffect(() => {
    if (!accountNote) return;
    const timer = setTimeout(() => accounts.clearNote(), ACCOUNT_NOTE_MS);
    return () => clearTimeout(timer);
  }, [accountNote, accounts]);

  // Step 24: a personal best or a saved game may offer the gentle prompt (a guest, once a session).
  useEffect(
    () =>
      events.subscribe((event) => {
        const reason = promptReason(event);
        if (reason && event.game && prompt.offer(reason)) setPromptFor(event.game);
      }),
    [events, prompt],
  );

  // A game starting takes the prompt away (it was offered for the moment that passed).
  useEffect(() => {
    if (playing.size > 0) setPromptFor(null);
  }, [playing]);

  // After a report the reported card is gone: focus goes to the card that took its place (the feed),
  // else to the screen's first control (a list whose player closed).
  useEffect(() => {
    if (reportTick === 0) return;
    const frame = requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>('main [data-active="true"] .card__play') ?? document.querySelector<HTMLElement>('main .tile, main .btn');
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [reportTick]);

  // While the welcome is up: the catalog index and the first game's JSON and assets, into memory and the
  // HTTP cache. The feed then mounts on the loaded list and its first frame loads from the cache.
  const onboarding = welcome;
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

  /** Shows `next` at the history entry the browser is on (its depth kept, nothing of what was open over it). */
  const settle = (next: TabRoute, url?: string) => {
    const depth = depthOf(window.history.state);
    window.history.replaceState(stateAt(depth), '', url ?? tabUrl(next, window.location.href, home));
    if (next.sub !== 'settings') settingsPushed.current = false;
    setCreator(null);
    setRoute(next);
  };

  // Back and forward (the phone's back included): the welcome the wordmark opened, the mood screen, or a
  // tab and its screen, as the URL says. A move the app asked for itself (`history.go`, a tab switch from
  // deeper in the history) is settled where it lands: the tab it was for is shown there, in place.
  const onPop = useRef<() => void>(() => undefined);
  onPop.current = () => {
    const move = pending.current;
    if (move && depthOf(window.history.state) <= move.depth) {
      pending.current = null;
      setWelcome(false);
      settle(move.route, move.url);
      setMoodTop(tasteWanted(window.location.search));
      return;
    }
    const query = new URLSearchParams(window.location.search);
    const back = query.get(WELCOME_PARAM) === '1';
    const taste = !back && tasteWanted(window.location.search);
    const next = taste && !namesTab(window.location.search) ? { tab: 'feed' as const, sub: null } : routeOf(window.location.search, home);
    if (next.sub !== 'settings') settingsPushed.current = false;
    setWelcome(back);
    setMoodTop(taste);
    setCreator(creatorOf(window.location.search));
    setRoute(next);
  };
  useEffect(() => {
    if (devRoute) return;
    const listener = () => onPop.current();
    window.addEventListener('popstate', listener);
    return () => window.removeEventListener('popstate', listener);
  }, [devRoute]);

  // v1.1 step 2: every move between the tab bar's tabs is logged (`nav`, app-level), whatever made it:
  // a tap on the bar, the phone's back, Publish. Not the first tab, nor the way in from onboarding.
  const shownTab: Tab | null = devRoute || welcome ? null : route.tab;
  const lastTab = useRef<Tab | null>(shownTab);
  useEffect(() => {
    if (shownTab === null) return;
    const from = lastTab.current;
    lastTab.current = shownTab;
    if (from && from !== shownTab) events.track('nav', { tab: shownTab, from });
  }, [shownTab, events]);

  // After Play as guest (and the mood-and-session screen): keyboard and screen reader users land on
  // the first card's Play, or the grid's first tile. Step 25: the ranked feed's first page may still be
  // on its way (the home shows its finding note), so the control is looked for over a few frames, up to
  // `FOCUS_WAIT_MS`; past that (the catalog itself still loading) focus stays put.
  useEffect(() => {
    if (onboarding || !focusPlay.current) return;
    focusPlay.current = false;
    const until = performance.now() + FOCUS_WAIT_MS;
    let frame = 0;
    const look = () => {
      const target = document.querySelector<HTMLElement>(grid ? '[data-testid="grid"] .tile' : '[data-active="true"] .card__play');
      if (target) target.focus({ preventScroll: true });
      else if (performance.now() < until) frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [onboarding, grid]);

  /** The URL without the onboarding parameters (`?welcome=1`, `?taste=1`), in place. */
  const dropOnboardingParams = () => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(WELCOME_PARAM) && !url.searchParams.has(TASTE_PARAM)) return;
    url.searchParams.delete(WELCOME_PARAM);
    url.searchParams.delete(TASTE_PARAM);
    window.history.replaceState(window.history.state, '', url);
  };

  // v1.1 step 5: Play as guest goes straight to the home (the mood question waits in the feed, 4th).
  const playAsGuest = () => {
    markWelcomed();
    getGuest();
    dropOnboardingParams();
    focusPlay.current = true;
    setWelcome(false);
  };

  // v1.1 step 5: the feed's mood card. Deal me these: kept on the device; a taste that steers re-deals the
  // games after the card (`tasteAt`, also in the tab session so a reload deals the same); at the feed's top
  // (`?taste=1`) the whole feed is dealt with it, as a new app open would.
  const answerMoods = (next: TasteAnswer, at: number) => {
    saveTaste(next);
    const steersAt = at > 0 && tasteSteers(tasteOf(next)) ? at : undefined;
    saveFeedTasteAt(steersAt);
    setTasteAt(steersAt);
    setAnswer(next);
    setMoodTop(false);
    dropOnboardingParams();
  };

  // Swiped past without an answer: a new player's skip is kept (the card is shown once; the feed logged it);
  // a card opened again from the profile keeps the answer it had.
  const skipMoods = () => {
    if (!readTaste()) {
      saveTaste(SKIPPED_ANSWER);
      setAnswer(SKIPPED_ANSWER);
    }
    setMoodTop(false);
    dropOnboardingParams();
  };

  // v1.1 step 5: the profile's "Change your moods": the feed with the mood card at its top (`?taste=1`), a
  // tab move like the bar's (the history back to the feed's level first).
  const openMoods = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    if (held) return;
    const target: TabRoute = { tab: 'feed', sub: null };
    const url = tabUrl(target, window.location.href, home);
    url.searchParams.set(TASTE_PARAM, '1');
    const depth = depthOf(window.history.state);
    const root = home === 'feed' ? 0 : 1;
    setMoodTop(true);
    if (depth > root) {
      pending.current = { route: target, depth: root, url: url.toString() };
      window.history.go(root - depth);
      return;
    }
    if (depth < root) {
      window.history.pushState(stateAt(root), '', url);
      settingsPushed.current = false;
      setCreator(null);
      setRoute(target);
      return;
    }
    settle(target, url.toString());
  };

  // The mood card the feed deals: at its top when asked for (`?taste=1`, any arm), else 4th for a player of
  // the swipe arm who has not answered, while Personalized feed is on (off, nothing would steer). The grid
  // arm gets no mood prompt in v1.1: its first game comes as fast as the feed's, and nothing else changes there.
  const moodCard: MoodCardSlot | undefined =
    !devRoute && (moodTop || (answer === null && home === 'feed' && settings.personalized))
      ? { at: moodTop ? 0 : MOOD_CARD_AFTER, initial: answer, onAnswer: answerMoods, onSkip: skipMoods }
      : undefined;

  const openAbout = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return; // a new tab or window opens the link itself
    event.preventDefault();
    if (welcome) return;
    const url = tabUrl({ tab: home, sub: null }, window.location.href, home);
    url.searchParams.delete(TASTE_PARAM);
    url.searchParams.set(WELCOME_PARAM, '1');
    window.history.pushState(deeperState(window.history.state), '', url);
    setMoodTop(false);
    setRoute({ tab: home, sub: null });
    setWelcome(true);
  };

  /**
   * v1.1 step 2: a tab on the bar. Another tab than the home is one history entry above it, so: from the
   * home a push, between two other tabs a replace, back to the home a step back; from deeper (a game opened
   * over a list, Settings, a Create screen) the history first goes back to the tab's level (the opened
   * game closes on the way) and the tab is shown where it lands. The tab on screen tapped again goes back
   * to its root the same way (Create starts over at Your games).
   */
  const selectTab = (tab: Tab) => {
    if (held) return;
    const depth = depthOf(window.history.state);
    const root = tab === home ? 0 : 1;
    const target: TabRoute = { tab, sub: null };
    if (tab === route.tab) {
      if (tab === 'create') setCreateKey((key) => key + 1);
      if (depth > root) {
        pending.current = { route: target, depth: root };
        window.history.go(root - depth);
      } else if (!sameRoute(route, target) || tab === 'create') settle(target);
      return;
    }
    if (depth > root) {
      pending.current = { route: target, depth: root };
      window.history.go(root - depth);
      return;
    }
    if (depth < root) {
      window.history.pushState(stateAt(root), '', tabUrl(target, window.location.href, home));
      settingsPushed.current = false;
      setCreator(null);
      setRoute(target);
      return;
    }
    settle(target);
  };

  // The Profile tab's sub-tabs (Played, Saved): siblings in one tab, swapped in place.
  const selectProfileSub = (sub: ProfileSubTab) => settle({ tab: 'profile', sub: sub === 'saved' ? 'saved' : null });
  const profileStrip = (
    <ProfileTabs
      current={route.sub === 'saved' ? 'saved' : 'played'}
      hrefOf={(sub) => {
        const url = tabUrl({ tab: 'profile', sub: sub === 'saved' ? 'saved' : null }, window.location.href, home);
        return `${url.pathname}${url.search}`;
      }}
      onSelect={selectProfileSub}
    />
  );

  // Step 32: the profile's Settings pill: Settings over the profile, as a history entry of its own (the
  // phone's back and the screen's way back return to the profile).
  const openSettings = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    window.history.pushState(deeperState(window.history.state), '', tabUrl({ tab: 'profile', sub: 'settings' }, window.location.href, home));
    settingsPushed.current = true;
    setRoute({ tab: 'profile', sub: 'settings' });
  };

  // Step 35: Publish puts the game in this device's feed: the home opens on it (`?g=<id>`: the feed and the
  // grid put a linked creation first) and the note says where it stands (step 36: a game with the
  // creator's own picture stays on this device). v1.1 step 2: the history goes back to the home first.
  const showPublished = (id: string, title: string, info?: PublishedInfo) => {
    const url = tabUrl({ tab: home, sub: null }, window.location.href, home);
    url.searchParams.set('g', id);
    const depth = depthOf(window.history.state);
    setPublishNote(publishedNote(title, info));
    if (depth > 0) {
      pending.current = { route: { tab: home, sub: null }, depth: 0, url: url.toString() };
      window.history.go(-depth);
    } else settle({ tab: home, sub: null }, url.toString());
  };

  // Settings' way back: to the profile (our entry pops; a page that opened on `?settings=1` swaps it in place).
  const leaveSettings = () => {
    if (settingsPushed.current) {
      settingsPushed.current = false;
      window.history.back();
      return;
    }
    settle({ tab: 'profile', sub: null });
  };

  // v1.1 step 3: a creator's page over the tab, one history entry deeper (the phone's back and its way
  // back return to where it was opened: the feed keeps its card through `?g=`).
  const openCreator = useCallback((handle: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set(CREATOR_PARAM, handle);
    window.history.pushState(deeperState(window.history.state), '', url);
    setCreator(handle);
  }, []);
  const leaveCreator = () => {
    const root = route.tab === home ? 0 : 1;
    if (depthOf(window.history.state) > root) {
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.delete(CREATOR_PARAM);
    window.history.replaceState(window.history.state, '', url);
    setCreator(null);
  };

  // v1.1 step 3: Follow and the creator line's link, for every card and creator page (a guest's Follow asks to sign in).
  const view = accounts.view();
  const signedIn = view.kind === 'account';
  const ownHandle = view.kind === 'account' ? view.handle : undefined;
  const creatorActions = useMemo<CreatorActions>(
    () => ({ follows, account: signedIn ? (ownHandle ? { handle: ownHandle } : {}) : null, open: openCreator, signIn: () => setSignIn(true) }),
    [follows, signedIn, ownHandle, openCreator],
  );

  // v2.0 step 22 (`e2remix`): the card's Remix door, BEHIND THE CATALOG GATE (Studio games open to players with the rebuilt
  // catalog; folded away in a production build without the flag): Studio opens on a remix of the card's game, at
  // `/?create=1&studio=1&remix=<id>` one entry above the tab level, as a tab move from deeper first goes back to it.
  const openRemix = useRef<(entry: CatalogEntry) => void>(() => undefined);
  openRemix.current = (entry) => {
    if (held) return;
    requestRemix(remixRequestOf(entry));
    const target: TabRoute = { tab: 'create', sub: null };
    const url = tabUrl(target, window.location.href, home);
    url.searchParams.set(STUDIO_PARAM, '1');
    url.searchParams.set(STUDIO_REMIX_PARAM, entry.id);
    const depth = depthOf(window.history.state);
    setCreateKey((key) => key + 1);
    if (depth > 1) {
      pending.current = { route: target, depth: 1, url: url.toString() };
      window.history.go(1 - depth);
      return;
    }
    if (depth < 1) {
      window.history.pushState(stateAt(1), '', url);
      settingsPushed.current = false;
      setCreator(null);
      setRoute(target);
      return;
    }
    settle(target, url.toString());
  };
  const [remixActions] = useState<RemixActions | null>(() => (CATALOG_V2_ALLOWED && catalogV2Page() ? { open: (entry) => openRemix.current(entry) } : null));

  // v1.1 step 6 (`soctap`): comments, only for a signed-in account of 16 and over (for anyone else the
  // context is null: no Comment button, no count, no sheet, nothing asked). `?comments=seed` (dev and lint
  // builds) is an in-memory thread that opens over the `g` game's card at load.
  const [commentsSource] = useState<CommentsSource | null>(() => {
    if (commentsProp !== undefined) return commentsProp;
    if (SEED_ALLOWED && !devRoute && query.get(COMMENTS_SEED_PARAM) === 'seed') return seedComments();
    return devRoute ? null : appComments();
  });
  const [commenting, setCommenting] = useState<CommentTarget | null>(null);
  const [commentsTick, setCommentsTick] = useState(0);
  const mayComment = !devRoute && commentsViewer(view) && commentsSource !== null;
  const commentCounts = useMemo(() => (commentsSource ? createCommentCountsCache(commentsSource) : null), [commentsSource, commentsTick]);
  const commentActions = useMemo<CommentsActions | null>(
    () => (mayComment && commentsSource && commentCounts ? { source: commentsSource, counts: commentCounts, me: { ...(view.kind === 'account' && view.handle ? { handle: view.handle } : {}), ...(view.kind === 'account' && view.avatar ? { avatar: view.avatar } : {}) }, open: setCommenting } : null),
    // The view's fields, not the object (a new one each render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mayComment, commentsSource, commentCounts, ownHandle, view.kind === 'account' ? view.avatar : undefined],
  );
  useEffect(() => {
    if (!mayComment) setCommenting(null);
  }, [mayComment]);
  useEffect(() => {
    if (!SEED_ALLOWED || devRoute || query.get(COMMENTS_SEED_PARAM) !== 'seed' || !mayComment) return;
    const controller = new AbortController();
    loadCatalogIndex(controller.signal)
      .then((index) => {
        const id = query.get('g');
        const entry = index.games.find((game) => game.id === id) ?? index.games[0];
        if (entry && !controller.signal.aborted) setCommenting(entry);
      })
      .catch(() => undefined);
    return () => controller.abort();
    // Once per page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // v1.1 step 3: right after an account's first sign-in, the handle and avatar sheet (unless the server already has them).
  useEffect(() => {
    if (devRoute) return;
    const account = accounts.view();
    const note = accounts.note();
    if (account.kind !== 'account' || account.handle || (note !== ACCOUNT_NOTES.linked && note !== ACCOUNT_NOTES.merged)) return;
    const social = appSocial();
    if (!social) {
      setIdentityOpen(true);
      return;
    }
    social
      .myIdentity()
      .then((known) => {
        if (known) accounts.setCreatorIdentity(known.handle, known.avatar);
        else setIdentityOpen(true);
      })
      .catch(() => setIdentityOpen(true));
    // Once per page load (the sign-in's return is read before the first render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // v1.1 step 3: Report and hide on a creator's page: their page and games hidden on this device at once,
  // the report queued (the server holds the page and games for review on the first report); back to where
  // the page was opened, with the thanks.
  const submitCreatorReport = (reason: ReportReason, note: string) => {
    const handle = reportingCreator;
    if (!handle) return;
    reports.report(creatorReportTarget(handle), reason, note);
    setReportingCreator(null);
    setReportNote(reportedNote(creatorLabel(handle)));
    leaveCreator();
  };

  // Step 32: Report and hide. The game is hidden on this device at once (every list follows the
  // store) and the report queued with its note; the event carries the reason only. The sheet closes,
  // the thanks shows, focus moves to what took the card's place.
  const submitReport = (reason: ReportReason, note: string) => {
    const entry = reporting;
    if (!entry) return;
    if (reports.report(entry.id, reason, note)) events.track('report', { reason }, { game: entry.id, template: entry.template });
    setReporting(null);
    setReportNote(reportedNote(entry.title));
    setReportTick((tick) => tick + 1);
  };

  // Step 32: Clear everything on this device (Settings asked first): every store, the event queue and
  // the guest go, then the app starts over as a first visit (the welcome).
  const clearDevice = async () => {
    const { local, session } = pageStorages();
    // Step 24: signed in, this device's copies go but the account's server data stays (the stores'
    // `clear()` would delete it on the server too): only the keys go, and the device is signed out.
    const local_ = (store: { reload(): void }) => ({ reload: () => store.reload() });
    const signedIn = accounts.view().kind === 'account';
    const stores = signedIn ? [local_(history), local_(reactions), local_(challenges), reports, settingsStore] : [history, reactions, challenges, reports, settingsStore];
    // Step 36: the creator's own pictures are on this device only: their database goes too.
    await clearEverything({ local, session, events, guest: { forget: forgetGuest }, stores, databases: [PHOTOS_DB_NAME] });
    navigate('/');
  };

  const screen = welcome ? 'welcome' : creator ? 'creator' : screenOf(route);
  // A sheet is over the app (Sign in, step 32's report, v1.1 step 3's creator report and handle): the rest is inert and the game under it holds still.
  const held = signIn || reporting !== null || reportingCreator !== null || identityOpen || commenting !== null;
  // Step 24: who may be offered the prompt right now (read when a best or a save happens).
  promptEligible.current = () => accounts.view().kind === 'guest' && !underAgeOnDevice() && !onboarding && !devRoute && !held;
  // v1.1 step 2: the tab bar on every screen after onboarding (not on the tool routes).
  const tabsShown = !devRoute && !onboarding;
  // v1.1 step 1: no top bar where a game owns the screen (the feed, a game opened over a list); the tab bar lies over it there.
  const immersive = !devRoute && (screen === 'feed' || immersed > 0);
  const shellClass = devRoute ? 'app' : `app app--${screen}${tabsShown ? ' app--tabs' : ''}${immersive ? ' app--immersive' : ''}`;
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
  else if (welcome) stage = <Welcome onPlay={playAsGuest} onSignIn={() => setSignIn(true)} events={events} />;
  else if (creator) stage = <CreatorPage key={creator} handle={creator} games={catalog} actions={creatorActions} onBack={leaveCreator} onReport={setReportingCreator} paused={held} events={events} reactions={reactions} reports={reports} debug={debug} seed={SEED_ALLOWED && !devRoute && query.get(CREATOR_SEED_PARAM) === 'seed'} />;
  else if (route.tab === 'create') {
    stage = (
      <Suspense fallback={<p className="feed__note">Opening the editor</p>}>
        <CreatePage key={createKey} onPublished={showPublished} debug={debug} paused={held} seedAllowed={SEED_ALLOWED} accounts={accounts} reactions={reactions} {...(catalog ? { games: catalog } : {})} />
      </Suspense>
    );
  } else if (route.sub === 'settings') stage = <Settings games={catalog} backLabel={BACK_TO_PROFILE_FROM_SETTINGS} onBack={leaveSettings} onClear={clearDevice} settings={settingsStore} reports={reports} events={events} offline={offline} />;
  else if (route.sub === 'saved') stage = <Saved games={catalog} strip={profileStrip} paused={held} events={events} reactions={reactions} reports={reports} debug={debug} />;
  else if (route.tab === 'profile') stage = <Profile games={catalog} strip={profileStrip} onSignIn={() => setSignIn(true)} onSettings={openSettings} onMoods={openMoods} onIdentity={() => setIdentityOpen(true)} paused={held} events={events} reactions={reactions} history={history} challenges={challenges} reports={reports} debug={debug} accounts={accounts} />;
  else if (route.tab === 'activity') stage = <Activity games={catalog} paused={held} events={events} reactions={reactions} history={history} challenges={challenges} reports={reports} debug={debug} account={view} seedMine={SEED_ALLOWED && !devRoute && query.get(ACTIVITY_MINE_SEED_PARAM) === 'seed'} />;
  else if (route.tab === 'discover') stage = <Grid debug={debug} games={catalog} order={plan ?? undefined} paused={held} events={events} reactions={reactions} challenge={challenge} reports={reports} />;
  else stage = <Feed debug={debug} games={catalog} order={plan ?? undefined} paused={held} events={events} challenge={challenge} reports={reports} seed={feedSeed} moodCard={moodCard} />;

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
      {immersive ? (
        // The page's one h1 stays (elsewhere it is the bar's wordmark).
        <h1 className="visually-hidden">{APP_NAME}</h1>
      ) : (
        <header className="topbar" inert={held}>
          <h1 className="wordmark">
            <a className="wordmark__link" href={ABOUT_HREF} title={`About ${APP_NAME}`} aria-current={welcome ? 'page' : undefined} onClick={openAbout}>
              {APP_NAME}
            </a>
          </h1>
        </header>
      )}
      <main className={stageClass} inert={held}>
        <SettingsContext.Provider value={settingsStore}>
          <PlayingContext.Provider value={reportPlaying}>
            <ImmersiveContext.Provider value={devRoute ? null : reportImmersive}>
              <AdsContext.Provider value={ads}>
                <ReportContext.Provider value={devRoute ? null : openReport}>
                  <SignInPromptContext.Provider value={promptOffer}>
                    <CreatorContext.Provider value={devRoute ? null : creatorActions}>
                      <CommentsContext.Provider value={commentActions}>
                        <RemixContext.Provider value={devRoute ? null : remixActions}>{stage}</RemixContext.Provider>
                      </CommentsContext.Provider>
                    </CreatorContext.Provider>
                  </SignInPromptContext.Provider>
                </ReportContext.Provider>
              </AdsContext.Provider>
            </ImmersiveContext.Provider>
          </PlayingContext.Provider>
        </SettingsContext.Provider>
      </main>
      {tabsShown ? (
        // v1.1 step 2: the bottom tab bar; over a game card translucent, faded and inert while a game plays.
        <TabBar current={route.tab} hrefOf={(tab) => tabHref(tab, window.location.href, home)} onSelect={selectTab} variant={immersive ? 'overlay' : 'solid'} hidden={playing.size > 0} inert={held} />
      ) : null}
      {/* Step 32: the report's thanks, a white note under the top bar (a polite live region, empty at rest). */}
      <p className="app__toast" aria-live="polite" data-testid="report-note">
        {reportNote ? <span className="card__note">{reportNote}</span> : null}
      </p>
      {/* Step 35: the note after Publish, a white note under the top bar. */}
      <p className="app__toast" aria-live="polite" data-testid="publish-note">
        {publishNote ? <span className="card__note">{publishNote}</span> : null}
      </p>
      {/* Step 24: the account's line (signed in, merged, signed out, deleted), a white note under the top bar. */}
      <p className="app__toast" aria-live="polite" data-testid="account-note">
        {accountNote ? <span className="card__note">{accountNote}</span> : null}
      </p>
      {/* v1.1 step 1: "Offline ready", once per install, never during play (the tool routes have none). */}
      {devRoute ? null : <OfflineToast ready={offline} playing={playing.size > 0} />}
      {signIn ? <SignInSheet onClose={() => setSignIn(false)} accounts={accounts} /> : null}
      {reporting ? <ReportSheet title={reporting.title} onReport={submitReport} onCancel={() => setReporting(null)} /> : null}
      {reportingCreator ? <ReportSheet target="creator" title={creatorLabel(reportingCreator)} onReport={submitCreatorReport} onCancel={() => setReportingCreator(null)} /> : null}
      {identityOpen ? <CreatorIdentitySheet accounts={accounts} social={appSocial()} onClose={() => setIdentityOpen(false)} /> : null}
      {commenting && commentActions ? <CommentSheet game={commenting} source={commentActions.source} me={commentActions.me} onClose={() => setCommenting(null)} onChanged={() => setCommentsTick((n) => n + 1)} /> : null}
    </div>
  );
}
