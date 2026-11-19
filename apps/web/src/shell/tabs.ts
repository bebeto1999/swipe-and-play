import { NAV_TABS, type NavTab, type VariantArm } from '@sap/shared';
import { CREATE_PARAM, CREATE_PARAMS, CREATE_SEED_PARAM } from '../create/route';
import { PROFILE_PARAM } from '../profile/Profile';
import { SAVED_PARAM } from '../saved/Saved';
import { SETTINGS_PARAM } from '../settings/Settings';
import { CREATOR_PARAM } from '../social/CreatorLine';

/**
 * The bottom tab bar's routes (v1.1 step 2, `soctabs`): Feed, Discover, + Create, Activity, Profile.
 * One URL per tab, all of them deep links that keep working in a new tab:
 * - the HOME tab is the bare address (`/`, with the feed's `?g=` card): the guest's arm of the
 *   swipe-versus-grid test decides which tab that is (`swipe`: the Feed, `grid`: Discover, the step 18
 *   grid), so both arms see the same bar and differ only in where they land;
 * - the other tabs are `?feed=1` (the grid arm's Feed), `?discover=1` (the swipe arm's Discover),
 *   `?create=1` (with Create's own screens, `create/route.ts`), `?activity=1`, `?profile=1`;
 * - the Profile tab keeps two screens of its own: `?saved=1` (its Saved sub-tab, step 29's screen) and
 *   `?settings=1` (Settings, an entry on the profile).
 * Pure: the app keeps the state and the history (`shell/history.ts` says how deep an entry is).
 */
export type Tab = NavTab;
export const TABS: readonly Tab[] = NAV_TABS;

/** `/?feed=1`: the Feed tab where it is not the home (the grid arm). */
export const FEED_PARAM = 'feed';
/** `/?discover=1`: the Discover tab (the grid) where it is not the home (the swipe arm). */
export const DISCOVER_PARAM = 'discover';
/** `/?activity=1`: the Activity tab. */
export const ACTIVITY_PARAM = 'activity';

/** The short words under the icons (each tab's accessible name). */
export const TAB_LABELS: Readonly<Record<Tab, string>> = {
  feed: 'Feed',
  discover: 'Discover',
  create: 'Create',
  activity: 'Activity',
  profile: 'Profile',
};

/** The bar's own name for assistive tech. */
export const TAB_BAR_LABEL = 'Main';

/** The screens the app keeps inside a tab itself (the lists' opened games and Create's screens keep their own). */
export type TabSub = 'saved' | 'settings' | null;

export interface TabRoute {
  tab: Tab;
  sub: TabSub;
}

/** Each tab's own parameter. */
const PARAM_OF: Readonly<Record<Tab, string>> = {
  feed: FEED_PARAM,
  discover: DISCOVER_PARAM,
  create: CREATE_PARAM,
  activity: ACTIVITY_PARAM,
  profile: PROFILE_PARAM,
};

/** Every parameter that names a tab or a screen in one (dropped when the app moves to another tab), the lint's seed, and (v1.1 step 3) a creator page. */
export const TAB_PARAMS: readonly string[] = [...new Set([FEED_PARAM, DISCOVER_PARAM, ACTIVITY_PARAM, PROFILE_PARAM, SAVED_PARAM, SETTINGS_PARAM, ...CREATE_PARAMS, CREATE_SEED_PARAM, CREATOR_PARAM])];

export const isTab = (value: unknown): value is Tab => typeof value === 'string' && (TABS as readonly string[]).includes(value);

/** The tab a guest lands on: the arm's home (the swipe feed, or the grid as Discover). */
export const homeTab = (arm: VariantArm | undefined): Tab => (arm === 'grid' ? 'discover' : 'feed');

/** Whether the URL names a tab or a screen in one (not the home): such a link beats the welcome a new visitor would see first. */
export function namesTab(search: string): boolean {
  const query = new URLSearchParams(search);
  return [FEED_PARAM, DISCOVER_PARAM, ACTIVITY_PARAM, PROFILE_PARAM, SAVED_PARAM, SETTINGS_PARAM, CREATE_PARAM].some((name) => query.get(name) === '1');
}

/** The tab (and the app's own screen in it) a URL shows, for a guest whose home is `home`. */
export function routeOf(search: string, home: Tab): TabRoute {
  const query = new URLSearchParams(search);
  const on = (name: string) => query.get(name) === '1';
  if (on(SETTINGS_PARAM)) return { tab: 'profile', sub: 'settings' };
  if (on(CREATE_PARAM)) return { tab: 'create', sub: null };
  if (on(SAVED_PARAM)) return { tab: 'profile', sub: 'saved' };
  if (on(PROFILE_PARAM)) return { tab: 'profile', sub: null };
  if (on(ACTIVITY_PARAM)) return { tab: 'activity', sub: null };
  if (on(DISCOVER_PARAM)) return { tab: 'discover', sub: null };
  if (on(FEED_PARAM)) return { tab: 'feed', sub: null };
  return { tab: home, sub: null };
}

/** `href` showing `route` (the other parameters, the feed's `g`, `debug`, `order` and `variant`, kept). */
export function tabUrl(route: TabRoute, href: string, home: Tab): URL {
  const url = new URL(href);
  for (const name of TAB_PARAMS) url.searchParams.delete(name);
  if (route.sub === 'saved') url.searchParams.set(SAVED_PARAM, '1');
  else if (route.sub === 'settings') url.searchParams.set(SETTINGS_PARAM, '1');
  else if (route.tab !== home) url.searchParams.set(PARAM_OF[route.tab], '1');
  return url;
}

/** A link's address for a tab's root (relative: what the bar's links carry, so a new tab opens it). */
export function tabHref(tab: Tab, href: string, home: Tab): string {
  const url = tabUrl({ tab, sub: null }, href, home);
  return `${url.pathname}${url.search}`;
}

/** The same route (a tab and its screen). */
export const sameRoute = (a: TabRoute | null, b: TabRoute | null): boolean => a === b || (!!a && !!b && a.tab === b.tab && a.sub === b.sub);
