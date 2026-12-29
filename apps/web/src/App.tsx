import { language, t } from '@sap/shared/i18n';
import { LINK_LANGUAGE_PARAM } from '@sap/shared/links';
import { deviceSays } from './i18n/start';
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { APP_NAME, createChallenge, HOUSE_NAME, isHandle, tasteSteers, type ReportReason } from '@sap/shared';
import { Activity } from './activity/Activity';
import { AdsContext, appAds, type Ads } from './ads/ads';
import { loadCatalogIndex, type CatalogEntry } from './catalog/catalog';
import { CREATOR_SEED_PARAM, CreatorPage } from './creator/CreatorPage';
import { PHOTOS_DB_NAME } from './create/photoRefs';
import { appEvents, exposeEvents } from './events/app';
import type { Tracker } from './events/track';
import { trackAppOpen } from './events/visits';
import { Feed, GAME_PARAM, initialIndex, isSeedOverKind, type FeedSeed, type MoodCardSlot, type SeedOverKind } from './feed/Feed';
import { isTipId, seedAppTutorial } from './feed/tutorial';
import { gamePrefetcher, prefetchEntry } from './feed/prefetch';
import { applyPlan, planFeed, planWithMode, planWithStats, planWithSteer, planWithTaste, saveFeedStats, saveFeedSteer, saveFeedTasteAt, steerable, type FeedPlan } from './feed/session';
import { appGameStats, useSessionStats } from './feed/stats';
import { useSteering, type SteeringNow } from './feed/steer';
import { PlayingContext } from './feed/playing';
import { HostDemo } from './game/HostDemo';
import { Home } from './home/Home';
import { appHome } from './home/homeSource';
import { ACCOUNT_NOTES, type Accounts } from './identity/account';
import { CreatorIdentitySheet } from './identity/CreatorIdentitySheet';
import { underAgeOnDevice } from './identity/age';
import { appAccounts } from './identity/appAccounts';
import { appGuestStore, forgetGuest, getGuest, isNewGuest, safeLocalStorage } from './identity/guest';
import { SignInPromptContext, createSignInPrompt, promptReason, type PromptOffer } from './identity/prompt';
import { SignInSheet } from './identity/SignInSheet';
import { useAccount } from './identity/useAccount';
import { appReports, creatorReportTarget, type ReportsStore } from './moderation/reports';
import { ReportSheet, reportedNote } from './moderation/ReportSheet';
import { momentReportTarget } from '@sap/shared/moments';
import { appMoments, type MomentView } from './moments/momentSource';
import { MomentsContext, type MomentActions } from './moments/offer';
import { teaserReportTarget, type StoryCreator, type StoryRow } from '@sap/shared/teasers';
import { appTeasers } from './teasers/teaserSource';
import { storyRingStore } from './teasers/storyRings';
import { shownTeasers } from './teasers/useTeasers';
import { TeasersContext, teaserSeenStore, type TeaserAccount, type TeaserActions, type TeaserMakeRequest, type TeaserViewRequest } from './teasers/teaserState';
import { isStudioGameId } from './catalog/studioGames';
import { appStudioCatalog } from './supabase/studioGamesSource';
import { ReportContext } from './moderation/useReports';
import { clearEverything, pageStorages } from './settings/clear';
import { applyReduceMotion } from './settings/motion';
import { appSettings, type SettingsStore } from './settings/prefs';
import { BACK_TO_PROFILE_FROM_SETTINGS, SETTINGS_SEED_PARAM, Settings } from './settings/Settings';
import { SettingsContext, useSettings } from './settings/useSettings';
import { appHistory, type HistoryStore } from './profile/history';
import { BACK_TO_PROFILE, PROFILE_SEED_PARAM, Profile } from './profile/Profile';
import { appProfile } from './profile/profileData';
import { useMyProfile } from './profile/useMyProfile';
import { SAVED_SEED_PARAM, Saved } from './saved/Saved';
import { CHALLENGE_PARAM, readChallengeLink, trackChallengeArrival, type ChallengeArrival } from './social/challengeLink';
import { appChallenges, type ChallengesStore } from './social/challenges';
import { CREATOR_PARAM, CreatorContext, creatorLabel, type CreatorActions } from './social/CreatorLine';
import { appSocial } from './social/creators';
import { appFollows, type FollowsStore } from './social/follows';
import { ShareContext, ShareSheet, type ShareRequest } from './social/ShareSheet';
import { RemixWall, RemixWallContext, type RemixWallRequest } from './social/RemixWall';
import { remixFrom } from './social/ActionRail';
import { COMMENTS_SEED_PARAM, CommentsContext, appComments, commentsViewer, createCommentCountsCache, seedComments, type CommentTarget, type CommentsActions, type CommentsSource } from './social/comments';
import { CommentSheet } from './social/CommentSheet';
import { appReactions, type ReactionsStore } from './social/reactions';
import { ARRIVAL_PARAM, arrivalOf } from './social/share';
import { deeperState, depthOf, stateAt } from './shell/history';
import { catchGhostTaps } from './shell/ghostTap';
import { ImmersiveContext } from './shell/immersive';
import { useLongAway } from './shell/longAway';
import { OfflineToast } from './shell/OfflineToast';
import { InstallOffer } from './shell/InstallOffer';
import { useOfflineReady } from './shell/offline';
import { PartBoundary } from './shell/PartBoundary';
import { useQuietUpdate, writing } from './shell/quietUpdate';
import { sending } from './shell/sending';
import { SheetBackContext, createSheetBack, useSheetBack } from './shell/sheetBack';
import { TabBar } from './shell/TabBar';
import { landingTab, namesTab, routeOf, sameRoute, tabHref, tabUrl, type Tab, type TabRoute } from './shell/tabs';
import { MOOD_CARD_AFTER, SKIPPED_ANSWER, TASTE_CARD_FLOW, TASTE_PARAM, readTaste, saveTaste, tasteOf, tasteWanted, type TasteAnswer } from './taste/answer';
import { WELCOME_PARAM, Welcome, hasWelcomed, markWelcomed, welcomeWanted } from './welcome/Welcome';
import { WhatsNew } from './updates/WhatsNew';
import { appUpdates, markUpdatesSeen, updatesToShow, type UpdateNote } from './updates/updates';

/** Where the wordmark goes: the welcome again (the About entry). */
export const ABOUT_HREF = `/?${WELCOME_PARAM}=1`;
/** `/?events=1`: the dev page listing the events this browser tracked (dev builds only, step 16). */
export const EVENTS_PARAM = 'events';
/** Each App mount's own number (what Home keeps is one app's). */
let appMounts = 0;

/** `/?results=1`: the swipe-versus-grid results of this device (step 18's test, ended by part 4a: the events already kept still read there; every build). */
export const RESULTS_PARAM = 'results';
/** `/?record=<catalog id>`: the clip recorder's host page, one game framed as the feed frames it and nothing else (dev builds only, step 22). */
export const RECORD_PARAM = 'record';
/** The canvas parity step: the record's dev seeds share the param; on the feed they are the seed, not the clip recorder. */
const RECORD_SEEDS = ['seed', 'mine', 'beaten', 'crown'];

// The events page exists in dev builds only: in production `import.meta.env.DEV` is false, the branch
// is dropped and the page's module (and its stylesheet) never reach the bundle.
const EventsPage = import.meta.env.DEV ? lazy(() => import('./events/EventsPage').then((module) => ({ default: module.EventsPage }))) : null;
// The clip recorder's host page (step 22, `/?record=<id>`): dev builds only, like the two above.
const RecordPage = import.meta.env.DEV ? lazy(() => import('./record/RecordPage').then((module) => ({ default: module.RecordPage }))) : null;
// The results page is its own chunk (and stylesheet), loaded only on `/?results=1`.
const ResultsPage = lazy(() => import('./abtest/ResultsPage').then((module) => ({ default: module.ResultsPage })));
// Step 35: the Create screens are their own chunk (branch app-without-engine: the root and Submit a game; the makers went with the engine).
// Part 2, "Teasers" (stories since 2026-12-11): the maker and the viewer load when first opened.
const StoryMaker = lazy(() => import('./teasers/StoryMaker').then((module) => ({ default: module.StoryMaker })));
const loadTeaserViewer = () => import('./teasers/TeaserViewer');
const LazyTeaserViewer = lazy(() => loadTeaserViewer().then((module) => ({ default: module.TeaserViewer })));
/**
 * The viewer itself, loaded ahead once the app is quiet (2026-12-29): an iPhone gives the first story its sound only when its video
 * starts inside the tap that opens it, and a viewer still on its way comes after that.
 */
let readyTeaserViewer: typeof LazyTeaserViewer | Awaited<ReturnType<typeof loadTeaserViewer>>['TeaserViewer'] = LazyTeaserViewer;
const VIEWER_AHEAD_MS = 4_000;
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
  /** What's new (2026-12-22): the update notes, newest first; the app's own list by default (tests pass theirs). */
  updates?: readonly UpdateNote[];
}

/** The shell's screen for a tab route (its `app--<screen>` and `stage--<screen>` classes). */
const screenOf = (route: TabRoute): string => (route.tab === 'profile' ? (route.sub ?? 'profile') : route.tab);

/** A move the app asked the history for (`history.go`): where it lands, and what it shows there. */
interface PendingMove {
  route: TabRoute;
  /** The depth the move lands on (`shell/history.ts`). */
  depth: number;
  /** The address to show there (the mood card: the feed with `?taste=1`); the route's own otherwise. */
  url?: string;
}

/** Dev and design-lint builds: `/?g=<id>&report=seed` opens the report sheet on that game's card at load (the lint renders the sheet). */
export const REPORT_SEED_PARAM = 'report';
/** Step 34, dev and design-lint builds (with `ads=placeholder`): `?ad=seed` opens the feed on a placeholder break before its first card. */
export const AD_SEED_PARAM = 'ad';
/** Step 34, the same builds: `?continue=seed` opens the feed's first card in view on its result sticker with the rewarded Continue offer. */
export const CONTINUE_SEED_PARAM = 'continue';
/** The canvas parity step, the same builds: `?continue=record` and `?continue=beaten` are the result sticker's drawn states (A2, with `&record=seed` and `&record=beaten`). (Branch app-without-engine: A4's `?remixseed=card`, a remix's credit, went with Studio.) */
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

/** Step 25: how long focus waits for the landing's first control after onboarding (Home's first post, or the ranked feed's first card). */
export const FOCUS_WAIT_MS = 3000;

const fullLoad = (href: string) => window.location.replace(href);

/** A run recorded for the design lint's profile (`?profile=1&seed=<id>`): a best, held past 20 s. */
const SEED_RUN = { seconds: 42, score: 120, held: true } as const;
/** The design lint's profile also lists a challenge received and beaten by that run, and one sent with its score (step 31). */
const SEED_RECEIVED_TARGET = 100;

/** The Saved screen's and the profile's seed (`?saved=1&seed=<id>`, `?profile=1&seed=<id>`) works in dev builds and the design lint's build (`vite build --mode lint`), never in production. */
const SEED_ALLOWED = import.meta.env.DEV || import.meta.env.MODE === 'lint';
/** Part 2 (dev and lint builds): `?teasers=view` opens the teasers' viewer at load. */
const TEASERS_SEED_PARAM = 'teasers';

const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

// The app shell in the locked Sticker theme (design.md): a top bar (the wordmark, which opens the
// welcome; Saved and Profile on the right) and a stage. On `/` the stage is the
// welcome on first open (step 15: until the visitor chooses Play as guest, or with `?welcome=1`),
// then the feed, a vertical snap scroller of full-screen game cards over the catalog (`/?g=<id>`
// opens on a game and skips the welcome; `/?debug=1` exposes the perf and event logs for the e2e proofs
// outside dev builds too). `/?host=<catalog id>` keeps the game host demo (a dev route) on a scrolling stage.
// Sign in opens the Sign in screen over either screen (step 24: `identity/SignInSheet.tsx`, Google linked to the
// guest's own user; a gentle prompt after a personal best or a saved game, once a session). Every app open
// on the welcome or the feed tracks `app-open` (step 16: a first visit or a return); the dev page
// `/?events=1` (dev builds only) lists what was tracked. The feed's order is planned once per app
// open (step 17, `feed/session.ts`: the tab session's seed, kept across reloads) and handed to the
// feed, which deals the catalog in that order and logs it as `feed-order`. The swipe-versus-grid
// test (step 18) ended with part 4a (2026-12-09): every player lands on Home; `/?results=1` (every build) still shows
// the numbers per arm this device kept. The mood question (step 20's screen after Play
// as guest; since v1.1 step 5 `socmood` a card in the feed, `taste/MoodCard.tsx`): the feed deals it 4th
// to a player who has not answered (kept in `sap:taste`; a swipe past it is the skip, shown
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
// v1.1 step 2 (`soctabs`): a bottom tab bar (`shell/TabBar.tsx`) on every screen after onboarding; since part 4a
// (2026-12-09): Home (`home/Home.tsx`, the Instagram-style landing: search, circles, posts), Feed, + Create (Create's
// screens, their root Your games), Activity (`activity/Activity.tsx`) and Profile (the profile and Saved as its two
// sub-tabs, Settings an entry on it). One URL per tab (`shell/tabs.ts`); Home is the bare address (the LANDING tab),
// a game's link (`?g=`) the Feed at that game. A post opens the full-screen Feed at its game. The history stays shallow (`shell/history.ts`): another tab is
// one entry above the home, tabs replace each other there, so the phone's back from any tab lands on the
// home and a deep link to a tab gets the home put under it. Over a game card (the feed, a game opened
// from a list) the bar lies translucent over the card's foot; it fades while a game plays and comes back
// with the sticker. The "Back to ..." pill bars went; a screen inside a tab keeps one small way back to
// the tab's root (`shell/SubBack.tsx`). Tab moves are logged as `nav {tab, from}`.
export function App({ events: eventsProp, reactions: reactionsProp, history: historyProp, challenges: challengesProp, settings: settingsProp, reports: reportsProp, navigate = fullLoad, ads: adsProp, accounts: accountsProp, follows: followsProp, comments: commentsProp, updates: updatesProp }: AppProps = {}) {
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
  const { offlineReady, needRefresh, updateServiceWorker } = useRegisterSW();
  // v1.1 step 1: whether the app opens offline on this device (the first install now, or a worker already active).
  const offline = useOfflineReady(offlineReady[0]);
  // Step 32: the games being played right now (each card says so); v1.1: the overlay icons fade and the offline note waits meanwhile.
  const [playing, setPlaying] = useState<ReadonlySet<string>>(() => new Set());
  // Whether a game was played since the screen on show opened: a run on pause, its result and what is made of it may be there still.
  const played = useRef(false);
  const reportPlaying = useCallback((game: string, on: boolean) => {
    if (on) played.current = true;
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
  // v1.1 step 3: the follows of the signed-in account (Follow on cards and creator pages).
  const follows = followsProp ?? appFollows();
  const search = window.location.search;
  const query = new URLSearchParams(search);
  const eventsPage = EventsPage !== null && query.get(EVENTS_PARAM) === '1';
  const resultsPage = !eventsPage && query.get(RESULTS_PARAM) === '1';
  // `?record=seed` and `?record=mine` are the record's seeds (records/source.ts), never a game to record: the feed with them.
  const recordPage = !eventsPage && !resultsPage && RecordPage !== null && query.has(RECORD_PARAM) && !RECORD_SEEDS.includes(query.get(RECORD_PARAM) ?? '');
  const hostDemo = !eventsPage && !resultsPage && !recordPage && query.has('host');
  // The tool routes: no welcome, no home, no app open.
  const devRoute = hostDemo || eventsPage || resultsPage || recordPage;
  const debug = query.get('debug') === '1';
  // The welcome: asked for, or a visitor who has not chosen to play yet, unless the URL asks for the
  // mood-and-session screen (step 20: `?taste=1` wins over that default; `?welcome=1` wins over it)
  // or names a tab or a screen in one (step 29's `?saved=1`, step 30's `?profile=1`, v1.1 step 2's tabs).
  // 2026-12-09 (the owner): a signed-in device goes straight to its home; only `?welcome=1` (the wordmark) shows it the welcome.
  const [welcome, setWelcome] = useState(
    () =>
      !devRoute &&
      welcomeWanted(search) &&
      (query.get(WELCOME_PARAM) === '1' || (accounts.view().kind !== 'account' && !tasteWanted(search) && !namesTab(search) && creatorOf(search) === null)),
  );
  // v1.1 step 5: `?taste=1` (the profile's "Change your moods", tests, the lint): the feed with the mood card at its top.
  // What's new (the owner, 2026-12-22): the update notes this device has not seen, read once at the app's open. Only a
  // device that has used the app before has something "new" (the welcome done, or an account); a first-time visitor's
  // device silently notes the newest one. Shown after the welcome, never on a tool route; closing it marks it seen.
  const [news, setNews] = useState<readonly UpdateNote[]>(() => (devRoute ? [] : updatesToShow({ returning: hasWelcomed() || accounts.view().kind === 'account', updates: updatesProp ?? appUpdates() })));
  const closeNews = () => {
    markUpdatesSeen(undefined, updatesProp ?? appUpdates());
    setNews([]);
  };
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
  // 2026-12-09, the feed's Stage 1: the games' records (Thompson sampling), decided once for the tab session (a first visit
  // waits for them a moment), and fetched fresh for the next visit; then the visit's own signals (fast skips, long plays).
  const sessionStats = useSessionStats(
    basePlan ? { initial: basePlan.statsPending ? undefined : (basePlan.stats ?? null), fetch: basePlan.algo === 'hand' ? null : appGameStats(), local: safeLocalStorage(), decided: (decided) => void saveFeedStats(decided) } : null,
  );
  const steerNow = useRef<SteeringNow>({ enabled: false, onFeed: false, tasteApplied: false });
  const steps = useSteering(devRoute ? null : events, { initial: basePlan?.steer ?? [], now: () => steerNow.current, save: (next) => void saveFeedSteer(next) });
  // Step 32: the Settings screen's "Personalized feed" decides the mode (off: the taste and the seen games do not count).
  const plan = useMemo(
    () => (basePlan ? planWithMode(planWithTaste(planWithSteer(planWithStats(basePlan, sessionStats), steps), taste, tasteAt), settings.personalized) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [basePlan, sessionStats, steps, tasteKey, tasteAt, settings.personalized],
  );
  // Part 4a (2026-12-09): every player lands on Home (the bare address), the swipe-versus-grid test of step 18 ended; a
  // game's link (`?g=`) is the Feed at that game. (A dev hook may make the Feed the landing for the older e2e specs.)
  const [home] = useState<Tab>(() => landingTab());
  // The tab on screen (and the app's own screen in it: Saved or Settings in the Profile tab), from the URL
  // (v1.1 step 5: `?taste=1` is the feed's mood card).
  const [route, setRoute] = useState<TabRoute>(() => (moodTop && !namesTab(search) ? { tab: 'feed', sub: null } : routeOf(search, home)));
  // Create's screens start over at Your games when its tab is tapped again (it keeps its own view); Home starts over at its
  // top with fresh pages the same way.
  const [createKey, setCreateKey] = useState(0);
  const [homeKey, setHomeKey] = useState(0);
  // What Home keeps for the way back from a game in the Feed is this app's (`home/Home.tsx` `keep`).
  const [homeKeep] = useState(() => (appMounts += 1));
  // The feed's card when the player left the Feed for another tab (Home's address carries no `?g=`): the Feed comes back to it.
  const feedGame = useRef<string | null>(null);
  // A move the app asked of the history (`history.go`), settled when the browser lands there.
  const pending = useRef<PendingMove | null>(null);
  // 2026-12-28: the phone's Back closes the sheet over the app (each one a history entry of its own).
  const [sheetBack] = useState(() => createSheetBack());
  // Step 34: one provider and one frequency policy per app open, for both arms (none on the tool routes).
  const [ads] = useState<Ads | null>(() => (adsProp !== undefined ? adsProp : devRoute ? null : appAds(search)));
  // Step 34: the design lint's seeds (dev and lint builds): a break before the first card, or the first card on its result with the Continue offer.
  const [feedSeed] = useState<FeedSeed | undefined>(() => (SEED_ALLOWED && !devRoute ? { adBreak: query.get(AD_SEED_PARAM) === 'seed', over: isSeedOverKind(query.get(CONTINUE_SEED_PARAM)) ? (query.get(CONTINUE_SEED_PARAM) as SeedOverKind) : false } : undefined));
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
    if (!devRoute) trackAppOpen(events, { newGuest: isNewGuest(), from: arrival, flow: TASTE_CARD_FLOW });
    // Step 31: a challenge new to this device is kept (the profile lists it) and logged as opened; one
    // that does not read is logged as invalid and otherwise ignored (the game opens without a target).
    trackChallengeArrival(events, challengeLink, challenges);
    if (import.meta.env.DEV || debug) exposeEvents(window, events);
    // The share mark (and a challenge's token, step 31) have done their job: a reload, or a copy of the
    // address bar, is not another shared arrival or another opened challenge. So has the sharer's language (2026-12-29, `l=fr`):
    // it was for the link's preview in a chat, this app speaks the player's own.
    if (arrival || challengeLink.status !== 'none' || query.has(LINK_LANGUAGE_PARAM)) {
      const url = new URL(window.location.href);
      url.searchParams.delete(ARRIVAL_PARAM);
      url.searchParams.delete(CHALLENGE_PARAM);
      url.searchParams.delete(LINK_LANGUAGE_PARAM);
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

  /** A tab route's address from here: the route's own, and the Feed back on the card the player left it on. */
  const urlOf = (next: TabRoute): URL => {
    const url = tabUrl(next, window.location.href, home);
    if (next.tab === 'feed' && next.sub === null && !url.searchParams.get(GAME_PARAM) && feedGame.current) url.searchParams.set(GAME_PARAM, feedGame.current);
    return url;
  };

  /** Shows `next` at the history entry the browser is on (its depth kept, nothing of what was open over it). */
  const settle = (next: TabRoute, url?: string) => {
    const depth = depthOf(window.history.state);
    window.history.replaceState(stateAt(depth), '', url ?? urlOf(next));
    if (next.sub !== 'settings') settingsPushed.current = false;
    setCreator(null);
    setRoute(next);
  };

  // Back and forward (the phone's back included): the welcome the wordmark opened, the mood screen, or a
  // tab and its screen, as the URL says. A move the app asked for itself (`history.go`, a tab switch from
  // deeper in the history) is settled where it lands: the tab it was for is shown there, in place.
  const onPop = useRef<() => void>(() => undefined);
  onPop.current = () => {
    // 2026-12-28: a sheet over the app takes the Back first (`shell/sheetBack.ts`); the screen under it stays.
    if (sheetBack.tookPop()) return;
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
  // Home's first post (part 4a), or the first card's Play. Step 25: the ranked feed's first page may still be
  // on its way (the home shows its finding note), so the control is looked for over a few frames, up to
  // `FOCUS_WAIT_MS`; past that (the catalog itself still loading) focus stays put.
  const landsHome = route.tab === 'home';
  useEffect(() => {
    if (onboarding || !focusPlay.current) return;
    focusPlay.current = false;
    const until = performance.now() + FOCUS_WAIT_MS;
    let frame = 0;
    const look = () => {
      const target = document.querySelector<HTMLElement>(landsHome ? '[data-testid="post-media"]' : '[data-active="true"] .card__play');
      if (target) target.focus({ preventScroll: true });
      else if (performance.now() < until) frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [onboarding, landsHome]);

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

  // The mood card the feed deals: at its top when asked for (`?taste=1`), else 4th for a player who has not
  // answered, while Personalized feed is on (off, nothing would steer). Part 4a: every player, Home being the landing
  // (step 18's grid arm, which had none, went with the test).
  const moodCard: MoodCardSlot | undefined =
    !devRoute && (moodTop || (answer === null && settings.personalized))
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
    if (route.tab === 'feed' && !creator) feedGame.current = new URLSearchParams(window.location.search).get(GAME_PARAM) ?? feedGame.current;
    if (tab === route.tab) {
      if (tab === 'create') setCreateKey((key) => key + 1);
      // Part 4a: Home tapped again starts over at its top with fresh pages (Instagram's).
      if (tab === 'home' && !creator) setHomeKey((key) => key + 1);
      if (depth > root) {
        pending.current = { route: target, depth: root };
        window.history.go(root - depth);
      } else if (!sameRoute(route, target) || tab === 'create') settle(target);
      return;
    }
    if (depth > root) {
      pending.current = { route: target, depth: root, url: urlOf(target).href };
      window.history.go(root - depth);
      return;
    }
    if (depth < root) {
      window.history.pushState(stateAt(root), '', urlOf(target));
      settingsPushed.current = false;
      setCreator(null);
      setRoute(target);
      return;
    }
    settle(target);
  };

  // 2026-12-09: Saved is a tab of the profile's grid now (Games, Liked, Saved); its "See all saved" opens the Saved screen
  // (`?saved=1`, its filters) in place, a sibling of the profile as the sub-tab was (never a history entry), and its way back
  // returns to the profile.
  const openSaved = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    settle({ tab: 'profile', sub: 'saved' });
  };
  const leaveSaved = () => settle({ tab: 'profile', sub: null });

  // Step 32: the profile's Settings pill: Settings over the profile, as a history entry of its own (the
  // phone's back and the screen's way back return to the profile).
  const openSettings = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    window.history.pushState(deeperState(window.history.state), '', tabUrl({ tab: 'profile', sub: 'settings' }, window.location.href, home));
    settingsPushed.current = true;
    setRoute({ tab: 'profile', sub: 'settings' });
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
  const openCreator = useCallback(
    (handle: string) =>
      sheetBack.leave(() => {
        const url = new URL(window.location.href);
        url.searchParams.set(CREATOR_PARAM, handle);
        window.history.pushState(deeperState(window.history.state), '', url);
        setCreator(handle);
      }),
    [sheetBack],
  );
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
  // Part 4a: a game on Home (a post, a circle, a search result): the full-screen Feed at that game (`?g=`), one entry above
  // Home as the Feed's tab is (from a screen over Home, the search, in its place). The game joins the loaded catalog when
  // it is not in it (a Studio game older than the newest the catalog reads), so the Feed deals it.
  const playFromHome = (entry: CatalogEntry) => {
    if (held) return;
    goPlay(entry);
  };
  // Part 2: the same from a teaser's Play <game> (the viewer closes in the same breath, so `held` is not asked).
  const goPlay = (entry: CatalogEntry) => sheetBack.leave(() => showInFeed(entry));
  const showInFeed = (entry: CatalogEntry) => {
    setCatalog((list) => (list && !list.some((game) => game.id === entry.id) ? [...list, entry] : list));
    const target: TabRoute = { tab: 'feed', sub: null };
    const url = tabUrl(target, window.location.href, home);
    url.searchParams.set(GAME_PARAM, entry.id);
    const root = home === 'feed' ? 0 : 1;
    if (depthOf(window.history.state) < root) {
      window.history.pushState(stateAt(root), '', url);
      settingsPushed.current = false;
      setCreator(null);
      setRoute(target);
      return;
    }
    settle(target, url.href);
  };

  // 2026-12-09: a creator page's Play their games: the feed, at their newest game (`?g=`, the feed's deep link), in this history entry.
  const playCreatorGames = (game: string) => {
    const url = tabUrl({ tab: 'feed', sub: null }, window.location.href, home);
    url.searchParams.delete(CREATOR_PARAM);
    url.searchParams.set(GAME_PARAM, game);
    setWelcome(false);
    settle({ tab: 'feed', sub: null }, url.href);
  };

  // v1.1 step 3: Follow and the creator line's link, for every card and creator page (a guest's Follow asks to sign in).
  const view = accounts.view();
  const signedIn = view.kind === 'account';
  const ownHandle = view.kind === 'account' ? view.handle : undefined;
  const creatorActions = useMemo<CreatorActions>(
    () => ({ follows, account: signedIn ? (ownHandle ? { handle: ownHandle } : {}) : null, open: openCreator, signIn: () => setSignIn(true) }),
    [follows, signedIn, ownHandle, openCreator],
  );

  // v1.1 step 6 (`soctap`): comments, only for a signed-in account of 16 and over (for anyone else the
  // context is null: no Comment button, no count, no sheet, nothing asked). `?comments=seed` (dev and lint
  // builds) is an in-memory thread that opens over the `g` game's card at load.
  const [commentsSource] = useState<CommentsSource | null>(() => {
    if (commentsProp !== undefined) return commentsProp;
    // The canvas parity step: `?comments=rail` is the same thread with the sheet shut (A4's rail with its Comments for 16 and over).
    if (SEED_ALLOWED && !devRoute && (query.get(COMMENTS_SEED_PARAM) === 'seed' || query.get(COMMENTS_SEED_PARAM) === 'rail')) return seedComments();
    return devRoute ? null : appComments();
  });
  const [commenting, setCommenting] = useState<CommentTarget | null>(null);
  // 2026-12-09: the rail's Share sheet (the game's link, Challenge a friend), held here like the other sheets.
  const [sharing, setSharing] = useState<ShareRequest | null>(null);
  // Remix, rethought (2026-12-16): the face wall a card's "N remixes" opened, over the app.
  const [wall, setWall] = useState<RemixWallRequest | null>(null);
  const [commentsTick, setCommentsTick] = useState(0);
  const mayComment = !devRoute && commentsViewer(view) && commentsSource !== null;
  const commentCounts = useMemo(() => (commentsSource ? createCommentCountsCache(commentsSource) : null), [commentsSource, commentsTick]);
  // Part 6, "Share my run": players' moments (the offer on a card, the composer, Home's moment posts, the profile's
  // Moments tab, Activity's lines), for any session the server knows; the offer only for an account with a handle. A face
  // and voice only for 16 and over (the device's band here; the server reads the database's). Report on a moment opens the
  // app's report sheet (the target `moment:<id>`).
  const [momentsSource] = useState(() => (devRoute ? null : appMoments()));
  const [reportingMoment, setReportingMoment] = useState<MomentView | null>(null);
  const momentBand = view.kind === 'account' ? view.band : undefined;
  const momentActions = useMemo<MomentActions | null>(
    () =>
      momentsSource
        ? {
            source: momentsSource,
            account: () => (signedIn && ownHandle ? { handle: ownHandle, adult: momentBand === 'adult' } : null),
            report: setReportingMoment,
            failed: setReportNote,
          }
        : null,
    [momentsSource, signedIn, ownHandle, momentBand],
  );
  const submitMomentReport = (reason: ReportReason, note: string) => {
    const moment = reportingMoment;
    if (!moment) return;
    reports.report(momentReportTarget(moment.id), reason, note);
    setReportingMoment(null);
    setReportNote(reportedNote(t`@${moment.player.handle}’s moment`));
  };

  // Part 2 of docs/home-b-and-teasers.md, "Teasers", and docs/stories.md (2026-12-11): 24-hour STORIES, a photo or a video
  // about anything, from every account with a handle (the names in the code stay "teaser"). Home's circles row reads them
  // (`teasers/useTeasers.ts`); the maker (the "Your story" circle, a result's "Share to my story") and the viewer are held
  // here like the other sheets. A face, a voice and a caption only for 16 and over (the device's band here; the server
  // reads the database's). Report on a story opens the app's report sheet (the target `teaser:<id>`).
  const [teasersSource] = useState(() => (devRoute ? null : appTeasers()));
  const [teaserSeen] = useState(() => teaserSeenStore());
  const [teaserMake, setTeaserMake] = useState<TeaserMakeRequest | null>(null);
  const [teaserView, setTeaserView] = useState<TeaserViewRequest | null>(null);
  const viewing = teaserView !== null;
  // One kind of viewer for as long as it is open.
  const TeaserViewer = useMemo(() => (viewing ? readyTeaserViewer : LazyTeaserViewer), [viewing]);
  const [reportingTeaser, setReportingTeaser] = useState<{ teaser: StoryRow; creator: StoryCreator } | null>(null);
  const [teasersVersion, setTeasersVersion] = useState(0);
  const ownAvatar = view.kind === 'account' ? view.avatar : undefined;
  // The player's own screened photo (the owner's 2026-12-11 feedback: it was missing from the Profile tab and the "Your
  // teaser" circle). Only the server's word that they are 16 or over lets it show; it is read again after every save.
  const myProfile = useMyProfile(devRoute ? null : appProfile(), view.kind === 'account' ? view.id : null);
  const ownPhoto = myProfile?.adult ? myProfile.photo : null;
  // The handle and avatar the SERVER has for this account win over the device's copy (found live on 2026-12-15: the house
  // account's handle was changed on the server and the device kept showing the old one until a new sign-in).
  const serverHandle = myProfile?.handle ?? null;
  const serverAvatar = myProfile?.avatar ?? null;
  const deviceHandle = view.kind === 'account' ? view.handle : undefined;
  const deviceAvatar = view.kind === 'account' ? view.avatar : undefined;
  useEffect(() => {
    if (!serverHandle || !serverAvatar || deviceHandle === undefined) return;
    if (serverHandle !== deviceHandle || serverAvatar !== deviceAvatar) accounts.setCreatorIdentity(serverHandle, serverAvatar);
  }, [accounts, serverHandle, serverAvatar, deviceHandle, deviceAvatar]);
  // Whether the server lets this account post a story (`my_teaser_status().can`: a handle, 13 and over, not held; no game
  // needed): read once signed in. Until it is read (and where it cannot be) a result still offers "Share to my story" to
  // an account with a handle; the maker reads it again and the server has the last word.
  const [teaserCan, setTeaserCan] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    if (!teasersSource || !signedIn) {
      setTeaserCan(undefined);
      return;
    }
    let on = true;
    void teasersSource.status().then(
      (answer) => {
        if (on) setTeaserCan(answer ? answer.can : undefined);
      },
      () => undefined,
    );
    return () => {
      on = false;
    };
  }, [teasersSource, signedIn]);
  const teaserAccount = useCallback(
    (): TeaserAccount | null =>
      signedIn && ownHandle
        ? { handle: ownHandle, adult: momentBand === 'adult', ...(teaserCan === undefined ? {} : { can: teaserCan }), ...(ownAvatar ? { avatar: ownAvatar } : {}), ...(ownPhoto ? { photo: ownPhoto } : {}) }
        : null,
    [signedIn, ownHandle, momentBand, ownAvatar, ownPhoto, teaserCan],
  );
  // Stories everywhere (the owner, 2026-12-16: "clicking a profile will lead you to the profile story no matter where it
  // is"): who has a live story, for every face in the app (`teasers/storyRings.ts`); read again when a story was posted or
  // deleted.
  const [storyRings] = useState(() => (teasersSource?.storiesOf ? storyRingStore((handles) => teasersSource.storiesOf?.(handles) ?? Promise.resolve(null), { reports }) : null));
  const ringsVersion = useRef(teasersVersion);
  useEffect(() => {
    if (ringsVersion.current === teasersVersion) return;
    ringsVersion.current = teasersVersion;
    storyRings?.reset();
  }, [storyRings, teasersVersion]);
  const teaserActions = useMemo<TeaserActions | null>(
    () =>
      teasersSource
        ? { source: teasersSource, account: teaserAccount, make: (request) => setTeaserMake(request ?? {}), view: setTeaserView, seen: teaserSeen, version: teasersVersion, ...(storyRings ? { rings: storyRings } : {}) }
        : null,
    [teasersSource, teaserAccount, teaserSeen, teasersVersion, storyRings],
  );
  const storiesHere = teaserActions !== null;
  useEffect(() => {
    if (!storiesHere || settings.saveData) return;
    const ahead = setTimeout(() => {
      loadTeaserViewer().then(
        (module) => {
          readyTeaserViewer = module.TeaserViewer;
        },
        () => undefined, // offline or a new release: the tap asks for it again
      );
    }, VIEWER_AHEAD_MS);
    return () => clearTimeout(ahead);
  }, [storiesHere, settings.saveData]);
  const teaserWho = (creator: StoryCreator) => (creator.person.house ? HOUSE_NAME : `@${creator.person.handle}`);
  const submitTeaserReport = (reason: ReportReason, note: string) => {
    const reported = reportingTeaser;
    if (!reported) return;
    reports.report(teaserReportTarget(reported.teaser.id), reason, note);
    setReportingTeaser(null);
    setReportNote(reportedNote(t`${teaserWho(reported.creator)}’s story`));
  };
  const removeTeaser = async (teaser: StoryRow): Promise<boolean> => {
    if (!teasersSource) return false;
    const gone = await teasersSource.remove(teaser.id);
    if (gone) setTeasersVersion((n) => n + 1);
    return gone;
  };
  // `?teasers=view` (dev and lint builds): the viewer opens at load on the circles' creators (the stand-in's, or the
  // server's), for the design lint and the end-to-end specs (Home's circles open it too).
  useEffect(() => {
    if (!SEED_ALLOWED || !teasersSource || query.get(TEASERS_SEED_PARAM) !== 'view') return;
    let on = true;
    void teasersSource.home().then((read) => {
      const hidden = reports.hiddenIds();
      const shown = read ? shownTeasers(read, (target) => hidden.has(target), Date.now()) : null;
      if (on && shown && shown.creators.length > 0) setTeaserView({ creators: shown.creators, start: 0 });
    });
    return () => {
      on = false;
    };
    // At load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teasersSource]);
  // A story's tagged game: the loaded catalog's, else a Studio game read by id (a creator's game older than the newest read).
  const teaserGame = async (game: string): Promise<CatalogEntry | null> => {
    const known = catalog?.find((entry) => entry.id === game);
    if (known) return known;
    // The app holds the catalog only from the welcome: the index (in the HTTP cache once a screen read it, with the newest
    // Studio games), then an older Studio game by its id.
    const listed = await loadCatalogIndex().then((index) => index.games.find((entry) => entry.id === game) ?? null, () => null);
    if (listed || !isStudioGameId(game)) return listed;
    try {
      return (await appStudioCatalog()?.byIds([game]))?.[0] ?? null;
    } catch {
      return null;
    }
  };
  // Play <game> and swipe up in the viewer: the game in the Feed. On the Feed already (only the dev seed opens the viewer
  // there), the viewer only closes.
  const playTeaserGame = (game: string) => {
    setTeaserView(null);
    setTeaserMake(null);
    if (screenOf(route) === 'feed' && !creator && !welcome) return;
    void teaserGame(game).then((entry) => {
      if (entry) goPlay(entry);
    });
  };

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
  // The sign-in ends after the first render (`boot.tsx`): its line (`accountNote`) is what says it did, so this waits for it.
  const identityAsked = useRef(false);
  useEffect(() => {
    if (devRoute || identityAsked.current) return;
    const account = accounts.view();
    if (account.kind !== 'account' || account.handle || (accountNote !== ACCOUNT_NOTES.linked && accountNote !== ACCOUNT_NOTES.merged)) return;
    identityAsked.current = true;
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
    // Once per page load (the ref), whatever else changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountNote]);

  // v1.1 step 3: Report and hide on a creator's page: their page and games hidden on this device at once,
  // the report queued (the server holds the page and games for review on the first report); back to where
  // the page was opened, with the thanks.
  const submitCreatorReport = (reason: ReportReason, note: string) => {
    const handle = reportingCreator;
    if (!handle) return;
    reports.report(creatorReportTarget(handle), reason, note);
    setReportingCreator(null);
    setReportNote(reportedNote(creatorLabel(handle)));
    sheetBack.leave(leaveCreator);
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
    // 2026-12-22: the picked language went too. When the device speaks another one, the app opens again in it.
    if (language() !== deviceSays()) return void window.location.assign('/');
    navigate('/');
  };

  const screen = welcome ? 'welcome' : creator ? 'creator' : screenOf(route);
  // 2026-12-09: what the visit's signals read when they come (`steer.ts`): on with the Thompson order, personalized, on the feed.
  steerNow.current = { enabled: plan !== null && steerable(plan), onFeed: screen === 'feed', tasteApplied: plan?.tasteAt !== undefined };
  // A sheet is over the app (Sign in, step 32's report, v1.1 step 3's creator report and handle, comments, 2026-12-09's Share): the rest is inert and the game under it holds still.
  const newsShown = news.length > 0 && !onboarding && !devRoute;
  // The phone's Back closes each of them. (What's new has no entry: it opens by itself, before any tap.)
  useSheetBack(sheetBack, signIn, () => setSignIn(false));
  useSheetBack(sheetBack, reporting !== null, () => setReporting(null));
  useSheetBack(sheetBack, reportingCreator !== null, () => setReportingCreator(null));
  useSheetBack(sheetBack, reportingMoment !== null, () => setReportingMoment(null));
  useSheetBack(sheetBack, reportingTeaser !== null, () => setReportingTeaser(null));
  useSheetBack(sheetBack, identityOpen, () => setIdentityOpen(false));
  useSheetBack(sheetBack, commenting !== null, () => setCommenting(null));
  useSheetBack(sheetBack, sharing !== null, () => setSharing(null));
  useSheetBack(sheetBack, wall !== null, () => setWall(null));
  useSheetBack(sheetBack, teaserMake !== null, () => setTeaserMake(null));
  useSheetBack(sheetBack, teaserView !== null, () => setTeaserView(null));
  const held = newsShown || signIn || reporting !== null || reportingCreator !== null || reportingMoment !== null || identityOpen || commenting !== null || sharing !== null || wall !== null || teaserMake !== null || teaserView !== null || reportingTeaser !== null;
  // 2026-12-28: a new release that waits is taken when nothing would be lost by loading the page again (shell/quietUpdate.ts):
  // no sheet, no game on this screen, no friend's challenge (its token has left the address), nothing written, no upload and
  // no sign-in under way.
  useEffect(() => {
    played.current = false;
  }, [screen]);
  useQuietUpdate({
    waiting: needRefresh[0],
    // `held` knows the app's own sheets; one that a screen draws itself (a milestone's picture, an open moment) is asked for here.
    busy: () => held || sheetBack.open() || playing.size > 0 || played.current || immersed > 0 || screen === 'create' || challenge !== undefined || accounts.status() !== 'idle' || Boolean(accountNote) || sending() || writing(),
    apply: () => void updateServiceWorker(true),
  });
  // 2026-12-28: Home starts over after an hour or more out of sight (shell/longAway.ts), as a tap on its tab does. Not under the
  // player's finger, nor under a sheet or the search (each an entry above Home's own); another screen is not touched by it.
  useLongAway({
    reach: async () => Boolean(await appHome()?.shelves?.()),
    busy: (touched) => screen === 'home' && (touched || held || depthOf(window.history.state) > (home === 'home' ? 0 : 1)),
    startOver: () => setHomeKey((key) => key + 1),
  });
  // A tap never lands on what opened, or lay under what closed, in the same breath (shell/ghostTap.ts).
  useEffect(() => catchGhostTaps(), []);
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
      <Suspense fallback={<p className="feed__note">{t('Opening the events')}</p>}>
        <EventsPage events={events} />
      </Suspense>
    );
  } else if (resultsPage) {
    stage = (
      <Suspense fallback={<p className="feed__note">{t('Opening the results')}</p>}>
        <ResultsPage events={events} />
      </Suspense>
    );
  } else if (hostDemo) stage = <HostDemo search={search} />;
  else if (welcome) stage = <Welcome onPlay={playAsGuest} onSignIn={() => setSignIn(true)} events={events} games={catalog} />;
  else if (creator) stage = <CreatorPage key={creator} handle={creator} games={catalog} actions={creatorActions} onBack={leaveCreator} onPlay={playCreatorGames} onReport={setReportingCreator} paused={held} events={events} reactions={reactions} reports={reports} seed={SEED_ALLOWED && !devRoute && query.get(CREATOR_SEED_PARAM) === 'seed'} />;
  else if (route.tab === 'create') {
    stage = (
      <Suspense fallback={<p className="feed__note">{t('Opening Create')}</p>}>
        <CreatePage key={createKey} seedAllowed={SEED_ALLOWED} accounts={accounts} onSignIn={() => setSignIn(true)} />
      </Suspense>
    );
  } else if (route.sub === 'settings') stage = <Settings games={catalog} backLabel={BACK_TO_PROFILE_FROM_SETTINGS} onBack={leaveSettings} onClear={clearDevice} settings={settingsStore} reports={reports} events={events} offline={offline} />;
  else if (route.sub === 'saved') stage = <Saved games={catalog} backLabel={BACK_TO_PROFILE} onBack={leaveSaved} paused={held} events={events} reactions={reactions} reports={reports} />;
  else if (route.tab === 'profile') stage = <Profile games={catalog} onSaved={openSaved} onSignIn={() => setSignIn(true)} onSettings={openSettings} onMoods={openMoods} onIdentity={() => setIdentityOpen(true)} paused={held} events={events} reactions={reactions} history={history} challenges={challenges} reports={reports} accounts={accounts} />;
  else if (route.tab === 'activity') stage = <Activity games={catalog} paused={held} events={events} reactions={reactions} history={history} challenges={challenges} reports={reports} />;
  else if (route.tab === 'home') stage = <Home key={homeKey} keep={`${homeKeep}:${homeKey}`} games={catalog} order={plan ?? undefined} paused={held} events={events} reactions={reactions} reports={reports} onPlay={playFromHome} />;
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
    <div className={shellClass} data-testid="shell">
      {immersive ? (
        // The page's one h1 stays (elsewhere it is the bar's wordmark).
        <h1 className="visually-hidden">{APP_NAME}</h1>
      ) : (
        <header className="topbar" inert={held}>
          <h1 className="wordmark">
            <a className="wordmark__link" href={ABOUT_HREF} title={t`About ${APP_NAME}`} aria-current={welcome ? 'page' : undefined} onClick={openAbout}>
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
                        <MomentsContext.Provider value={momentActions}>
                          <TeasersContext.Provider value={teaserActions}>
                            <ShareContext.Provider value={devRoute ? null : setSharing}>
                              <RemixWallContext.Provider value={devRoute ? null : setWall}>
                                {/* A screen that breaks leaves the tab bar and the others standing; another screen starts afresh. */}
                                <SheetBackContext.Provider value={devRoute ? null : sheetBack}>
                                  <PartBoundary key={screen}>{stage}</PartBoundary>
                                </SheetBackContext.Provider>
                              </RemixWallContext.Provider>
                            </ShareContext.Provider>
                          </TeasersContext.Provider>
                        </MomentsContext.Provider>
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
        <TabBar current={route.tab} hrefOf={(tab) => tabHref(tab, window.location.href, home)} onSelect={(tab) => sheetBack.leave(() => selectTab(tab))} variant={immersive ? 'overlay' : 'solid'} hidden={playing.size > 0} inert={held} avatar={view.kind === 'account' ? view.avatar : undefined} photo={view.kind === 'account' ? ownPhoto : null} />

      ) : null}
      {/* Step 32: the report's thanks, a white note under the top bar (a polite live region, empty at rest). */}
      <p className="app__toast" aria-live="polite" data-testid="report-note">
        {reportNote ? <span className="card__note">{reportNote}</span> : null}
      </p>
      {/* Step 24: the account's line (signed in, merged, signed out, deleted), a white note under the top bar. */}
      <p className="app__toast" aria-live="polite" data-testid="account-note">
        {accountNote ? <span className="card__note">{accountNote}</span> : null}
      </p>
      {/* v1.1 step 1: "Offline ready", once per install, never during play (the tool routes have none). */}
      {devRoute ? null : <OfflineToast ready={offline} playing={playing.size > 0} />}
      {/* 2026-12-09: the install offer (`shell/install.ts`), between games, never on the welcome or under a sheet. */}
      {devRoute ? null : <InstallOffer playing={playing.size > 0} blocked={onboarding || held} />}
      {/* What's new: the update notice, once per update, at the first open after it (updates/updates.ts). */}
      {newsShown ? <WhatsNew updates={news} onClose={closeNews} /> : null}
      {signIn ? <SignInSheet onClose={() => setSignIn(false)} accounts={accounts} /> : null}
      {reporting ? <ReportSheet title={reporting.title} onReport={submitReport} onCancel={() => setReporting(null)} /> : null}
      {reportingCreator ? <ReportSheet target="creator" title={creatorLabel(reportingCreator)} onReport={submitCreatorReport} onCancel={() => setReportingCreator(null)} /> : null}
      {reportingMoment ? <ReportSheet target="moment" title={t`@${reportingMoment.player.handle}’s moment`} onReport={submitMomentReport} onCancel={() => setReportingMoment(null)} /> : null}
      {reportingTeaser ? <ReportSheet target="teaser" title={t`${teaserWho(reportingTeaser.creator)}’s story`} onReport={submitTeaserReport} onCancel={() => setReportingTeaser(null)} /> : null}
      {teaserMake && teaserActions && teaserAccount() ? (
        <PartBoundary onClose={() => setTeaserMake(null)}>
          <Suspense fallback={null}>
            <SheetBackContext.Provider value={sheetBack}>
              <StoryMaker
                source={teaserActions.source}
                account={teaserAccount() as TeaserAccount}
                {...(teaserMake.game ? { game: teaserMake.game } : {})}
                {...(teaserMake.title ? { title: teaserMake.title } : {})}
                {...(teaserMake.clip ? { clip: teaserMake.clip } : {})}
                // Tag a game searches the catalog the app holds (the index: in the HTTP cache once a screen read it).
                games={() => (catalog ? Promise.resolve(catalog) : loadCatalogIndex().then((index) => index.games))}
                onClose={() => setTeaserMake(null)}
                onPosted={() => setTeasersVersion((n) => n + 1)}
                onFailed={setReportNote}
              />
            </SheetBackContext.Provider>
          </Suspense>
        </PartBoundary>
      ) : null}
      {identityOpen ? <CreatorIdentitySheet accounts={accounts} social={appSocial()} profile={devRoute ? null : appProfile()} onClose={() => setIdentityOpen(false)} /> : null}
      {commenting && commentActions ? (
        // Stories everywhere: the sheet is outside the stage's providers; a commenter's face needs the stories to wear its ring.
        <TeasersContext.Provider value={teaserActions}>
          <CommentSheet game={commenting} source={commentActions.source} me={commentActions.me} onClose={() => setCommenting(null)} onChanged={() => setCommentsTick((n) => n + 1)} />
        </TeasersContext.Provider>
      ) : null}
      {/* Stories everywhere (2026-12-16): the viewer after the comment sheet, so a commenter's story opens over the comments. */}
      {teaserView && teaserActions ? (
        <PartBoundary onClose={() => setTeaserView(null)}>
          <Suspense fallback={null}>
            <SettingsContext.Provider value={settingsStore}>
              <TeaserViewer
                creators={teaserView.creators}
                start={teaserView.start}
                seen={teaserSeen}
                reactions={reactions}
                events={events}
                creatorActions={creatorActions}
                onClose={() => setTeaserView(null)}
                onPlay={playTeaserGame}
                onReport={(teaser, creator) => {
                  setTeaserView(null);
                  setReportingTeaser({ teaser, creator });
                }}
                onDelete={removeTeaser}
                onMake={() => {
                  setTeaserView(null);
                  setTeaserMake({});
                }}
              />
            </SettingsContext.Provider>
          </Suspense>
        </PartBoundary>
      ) : null}
      {sharing ? <ShareSheet request={sharing} onClose={() => setSharing(null)} /> : null}
      {wall ? (
        <RemixWall
          request={wall}
          signedIn={signedIn}
          onClose={() => setWall(null)}
          onRemix={() => remixFrom(wall.game, creatorActions)}
          onPlayOriginal={() => {
            setWall(null);
            void teaserGame(wall.game).then((entry) => entry && goPlay(entry));
          }}
          onPlay={(id) => {
            setWall(null);
            void teaserGame(id).then((entry) => entry && goPlay(entry));
          }}
        />
      ) : null}
    </div>
  );
}
