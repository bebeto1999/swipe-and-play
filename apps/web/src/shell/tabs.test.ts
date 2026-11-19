import { describe, expect, it } from 'vitest';
import { NAV_TABS } from '@sap/shared';
import { CREATE_PARAMS } from '../create/route';
import { deeperState, depthOf, stateAt } from './history';
import { ACTIVITY_PARAM, DISCOVER_PARAM, FEED_PARAM, TABS, TAB_LABELS, TAB_PARAMS, homeTab, isTab, namesTab, routeOf, sameRoute, tabHref, tabUrl } from './tabs';

const HREF = 'http://localhost/?g=dune-dash&debug=1&variant=swipe';

describe('tabs (v1.1 step 2): one URL per tab', () => {
  it('the five tabs in the bar’s order, Create in the middle, each with a short word; the schema’s closed list', () => {
    expect(TABS).toEqual(['feed', 'discover', 'create', 'activity', 'profile']);
    expect(TABS).toBe(NAV_TABS);
    expect(TABS[2], 'dead centre').toBe('create');
    expect(TABS.map((tab) => TAB_LABELS[tab])).toEqual(['Feed', 'Discover', 'Create', 'Activity', 'Profile']);
    expect(isTab('activity')).toBe(true);
    expect(isTab('saved')).toBe(false);
  });

  it('the arm decides the home: the swipe feed, or Discover (the grid) for the grid arm', () => {
    expect(homeTab('swipe')).toBe('feed');
    expect(homeTab(undefined)).toBe('feed');
    expect(homeTab('grid')).toBe('discover');
  });

  it('reads every deep link: the old query routes keep working', () => {
    const feed = (search: string) => routeOf(search, 'feed');
    expect(feed('')).toEqual({ tab: 'feed', sub: null });
    expect(feed('?g=dune-dash')).toEqual({ tab: 'feed', sub: null });
    expect(feed('?discover=1')).toEqual({ tab: 'discover', sub: null });
    expect(feed('?create=1')).toEqual({ tab: 'create', sub: null });
    expect(feed('?create=1&draft=c-1&test=1')).toEqual({ tab: 'create', sub: null });
    expect(feed('?activity=1')).toEqual({ tab: 'activity', sub: null });
    expect(feed('?profile=1')).toEqual({ tab: 'profile', sub: null });
    expect(feed('?saved=1')).toEqual({ tab: 'profile', sub: 'saved' });
    expect(feed('?settings=1')).toEqual({ tab: 'profile', sub: 'settings' });
    expect(feed('?discover=0')).toEqual({ tab: 'feed', sub: null });
    // The grid arm: the bare address is Discover, the feed has its own parameter.
    expect(routeOf('', 'discover')).toEqual({ tab: 'discover', sub: null });
    expect(routeOf('?feed=1', 'discover')).toEqual({ tab: 'feed', sub: null });
    expect(routeOf('?g=x&feed=1', 'feed')).toEqual({ tab: 'feed', sub: null });
  });

  it('a link that names a tab or a screen in one beats the welcome; the home and a game link do not name one', () => {
    for (const search of ['?discover=1', '?activity=1', '?create=1', '?profile=1', '?saved=1', '?settings=1', '?feed=1']) expect(namesTab(search), search).toBe(true);
    for (const search of ['', '?g=dune-dash', '?welcome=1', '?taste=1', '?variant=grid']) expect(namesTab(search), search).toBe(false);
  });

  it('writes a tab’s URL: the home bare, the others by their parameter, the rest of the address kept, every other tab’s screen dropped', () => {
    expect(tabUrl({ tab: 'feed', sub: null }, HREF, 'feed').search).toBe('?g=dune-dash&debug=1&variant=swipe');
    expect(tabUrl({ tab: 'discover', sub: null }, HREF, 'feed').search).toBe('?g=dune-dash&debug=1&variant=swipe&discover=1');
    expect(tabUrl({ tab: 'discover', sub: null }, HREF, 'discover').search, 'the grid arm’s home').toBe('?g=dune-dash&debug=1&variant=swipe');
    expect(tabUrl({ tab: 'feed', sub: null }, HREF, 'discover').search).toBe(`?g=dune-dash&debug=1&variant=swipe&${FEED_PARAM}=1`);
    expect(tabUrl({ tab: 'activity', sub: null }, 'http://localhost/?create=1&draft=c-1&seed=runner', 'feed').search).toBe(`?${ACTIVITY_PARAM}=1`);
    expect(tabUrl({ tab: 'profile', sub: 'saved' }, 'http://localhost/?profile=1', 'feed').search).toBe('?saved=1');
    expect(tabUrl({ tab: 'profile', sub: 'settings' }, 'http://localhost/?saved=1', 'feed').search).toBe('?settings=1');
    expect(tabUrl({ tab: 'profile', sub: null }, 'http://localhost/?settings=1&discover=1', 'feed').search).toBe('?profile=1');
    for (const name of [FEED_PARAM, DISCOVER_PARAM, ACTIVITY_PARAM, 'profile', 'saved', 'settings', ...CREATE_PARAMS]) expect(TAB_PARAMS).toContain(name);
    expect(tabHref('create', HREF, 'feed'), 'the bar’s links are relative').toBe('/?g=dune-dash&debug=1&variant=swipe&create=1');
    // A route written and read again is the same route, in either arm.
    for (const home of ['feed', 'discover'] as const)
      for (const tab of TABS) for (const sub of tab === 'profile' ? ([null, 'saved', 'settings'] as const) : ([null] as const)) {
        const url = tabUrl({ tab, sub }, HREF, home);
        expect(sameRoute(routeOf(url.search, home), { tab, sub }), `${home}: ${tab} ${sub}`).toBe(true);
      }
  });
});

describe('history depth (v1.1 step 2)', () => {
  it('the home is depth 0, every entry pushed over another one deeper; the keys of the state below are kept', () => {
    expect(depthOf(null)).toBe(0);
    expect(depthOf({})).toBe(0);
    expect(depthOf({ sapDepth: 'two' })).toBe(0);
    expect(depthOf({ sapDepth: -1 })).toBe(0);
    expect(depthOf(stateAt(1))).toBe(1);
    expect(stateAt(0)).toEqual({});
    const game = deeperState(stateAt(1), { sapGridGame: 'dune-dash' });
    expect(game).toEqual({ sapDepth: 2, sapGridGame: 'dune-dash' });
    expect(deeperState(game, { sapCreateFrom: { kind: 'home' } })).toEqual({ sapDepth: 3, sapGridGame: 'dune-dash', sapCreateFrom: { kind: 'home' } });
    expect(deeperState(null)).toEqual({ sapDepth: 1 });
  });
});
