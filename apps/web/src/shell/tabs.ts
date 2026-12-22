import { t } from '@sap/shared/i18n';
import type { NavTab } from '@sap/shared';
import { CREATE_PARAM, CREATE_PARAMS, CREATE_SEED_PARAM } from '../create/route';
import { GAME_PARAM } from '../feed/session';
import { PROFILE_PARAM } from '../profile/Profile';
import { SAVED_PARAM } from '../saved/Saved';
import { SETTINGS_PARAM } from '../settings/Settings';
import { CREATOR_PARAM } from '../social/CreatorLine';

/**
 * The bottom tab bar's routes (v1.1 step 2, `soctabs`; part 4a, 2026-12-09): Home, Feed, + Create, Activity, Profile.
 * One URL per tab, all of them deep links that keep working in a new tab:
 * - the LANDING tab is the bare address (`/`): Home, the Instagram-style page every player lands on since part 4a (the owner:
 *   "that page becomes the landing page"; the swipe-versus-grid test of step 18 that chose between the feed and the grid
 *   ended with it);
 * - a game's link (`/?g=<id>`, a shared card, a challenge) opens the Feed at that game, as it always did;
 * - the other tabs are `?feed=1` (with the feed's `?g=` card), `?create=1` (with Create's own screens, `create/route.ts`),
 *   `?activity=1`, `?profile=1`; an old `?discover=1` (the grid's tab, gone) opens Home;
 * - the Profile tab keeps two screens of its own: `?saved=1` (the Saved screen) and `?settings=1` (Settings).
 * Pure: the app keeps the state and the history (`shell/history.ts` says how deep an entry is).
 */
export type Tab = Exclude<NavTab, 'discover'>;
/** The bar's order: Home first, Create in the middle. */
export const TABS: readonly Tab[] = ['home', 'feed', 'create', 'activity', 'profile'];

/** `/?home=1`: Home where it is not the landing tab (the dev hook below). */
export const HOME_PARAM = 'home';
/** `/?feed=1`: the Feed tab. */
export const FEED_PARAM = 'feed';
/** `/?discover=1`: the step 18 grid's tab, gone with part 4a; an old link to it opens Home. */
export const DISCOVER_PARAM = 'discover';
/** `/?activity=1`: the Activity tab. */
export const ACTIVITY_PARAM = 'activity';

/** The short words under the icons (each tab's accessible name). */
export const TAB_LABELS: Readonly<Record<Tab, string>> = {
  home: t('Home'),
  feed: t('Feed'),
  create: t('Create'),
  activity: t('Activity'),
  profile: t('Profile'),
};

/** The bar's own name for assistive tech. */
export const TAB_BAR_LABEL = t('Main');

/** The screens the app keeps inside a tab itself (the lists' opened games and Create's screens keep their own). */
export type TabSub = 'saved' | 'settings' | null;

export interface TabRoute {
  tab: Tab;
  sub: TabSub;
}

/** Each tab's own parameter. */
const PARAM_OF: Readonly<Record<Tab, string>> = {
  home: HOME_PARAM,
  feed: FEED_PARAM,
  create: CREATE_PARAM,
  activity: ACTIVITY_PARAM,
  profile: PROFILE_PARAM,
};

/** Every parameter that names a tab or a screen in one (dropped when the app moves to another tab), the lint's seed, and (v1.1 step 3) a creator page. */
export const TAB_PARAMS: readonly string[] = [...new Set([HOME_PARAM, FEED_PARAM, DISCOVER_PARAM, ACTIVITY_PARAM, PROFILE_PARAM, SAVED_PARAM, SETTINGS_PARAM, ...CREATE_PARAMS, CREATE_SEED_PARAM, CREATOR_PARAM])];

export const isTab = (value: unknown): value is Tab => typeof value === 'string' && (TABS as readonly string[]).includes(value);

declare global {
  interface Window {
    /**
     * Dev builds only (part 4a): `'feed'` makes the Feed the landing tab on this page, as it was before Home, for the
     * end-to-end specs written for a feed at `/` (`tests/e2e/helpers/variant.ts` sets it). Production always lands on Home.
     */
    __sapLanding?: string;
  }
}

/** The tab the bare address shows: Home (the dev hook above may make it the Feed for the older specs). */
export function landingTab(win: Window | undefined = typeof window === 'undefined' ? undefined : window): Tab {
  return import.meta.env.DEV && win?.__sapLanding === 'feed' ? 'feed' : 'home';
}

/** Whether the URL names a tab or a screen in one (not the landing): such a link beats the welcome a new visitor would see first. */
export function namesTab(search: string): boolean {
  const query = new URLSearchParams(search);
  return [HOME_PARAM, FEED_PARAM, DISCOVER_PARAM, ACTIVITY_PARAM, PROFILE_PARAM, SAVED_PARAM, SETTINGS_PARAM, CREATE_PARAM].some((name) => query.get(name) === '1');
}

/** The tab (and the app's own screen in it) a URL shows, for a page whose landing tab is `home`. */
export function routeOf(search: string, home: Tab): TabRoute {
  const query = new URLSearchParams(search);
  const on = (name: string) => query.get(name) === '1';
  if (on(SETTINGS_PARAM)) return { tab: 'profile', sub: 'settings' };
  if (on(CREATE_PARAM)) return { tab: 'create', sub: null };
  if (on(SAVED_PARAM)) return { tab: 'profile', sub: 'saved' };
  if (on(PROFILE_PARAM)) return { tab: 'profile', sub: null };
  if (on(ACTIVITY_PARAM)) return { tab: 'activity', sub: null };
  if (on(HOME_PARAM) || on(DISCOVER_PARAM)) return { tab: 'home', sub: null };
  if (on(FEED_PARAM)) return { tab: 'feed', sub: null };
  // A game's link (a shared card, a challenge, a creator's Play their games) is the Feed at that game.
  if (query.get(GAME_PARAM)) return { tab: 'feed', sub: null };
  return { tab: home, sub: null };
}

/**
 * `href` showing `route` (the other parameters, `debug`, `order` and the like, kept). The feed's `?g=` card stays with
 * every tab but the landing Home: there it would read as the Feed's link (the app keeps the feed's card for its return).
 */
export function tabUrl(route: TabRoute, href: string, home: Tab): URL {
  const url = new URL(href);
  for (const name of TAB_PARAMS) url.searchParams.delete(name);
  if (route.sub === 'saved') url.searchParams.set(SAVED_PARAM, '1');
  else if (route.sub === 'settings') url.searchParams.set(SETTINGS_PARAM, '1');
  else if (route.tab !== home) url.searchParams.set(PARAM_OF[route.tab], '1');
  else if (home === 'home') url.searchParams.delete(GAME_PARAM);
  return url;
}

/** A link's address for a tab's root (relative: what the bar's links carry, so a new tab opens it). */
export function tabHref(tab: Tab, href: string, home: Tab): string {
  const url = tabUrl({ tab, sub: null }, href, home);
  return `${url.pathname}${url.search}`;
}

/** The same route (a tab and its screen). */
export const sameRoute = (a: TabRoute | null, b: TabRoute | null): boolean => a === b || (!!a && !!b && a.tab === b.tab && a.sub === b.sub);
