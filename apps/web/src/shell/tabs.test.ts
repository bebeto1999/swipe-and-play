import { describe, expect, it } from 'vitest';
import { NAV_TABS } from '@sap/shared';
import { CREATE_PARAMS } from '../create/route';
import { deeperState, depthOf, stateAt } from './history';
import { ACTIVITY_PARAM, DISCOVER_PARAM, FEED_PARAM, HOME_PARAM, TABS, TAB_LABELS, TAB_PARAMS, isTab, landingTab, namesTab, routeOf, sameRoute, tabHref, tabUrl } from './tabs';

const HREF = 'http://localhost/?g=dune-dash&debug=1';

describe('tabs (v1.1 step 2; part 4a): one URL per tab', () => {
  it('the five tabs in the bar’s order, Home first, Create in the middle, each with a short word; all in the schema’s closed list', () => {
    expect(TABS).toEqual(['home', 'feed', 'create', 'activity', 'profile']);
    for (const tab of TABS) expect(NAV_TABS).toContain(tab);
    expect(TABS[2], 'dead centre').toBe('create');
    expect(TABS.map((tab) => TAB_LABELS[tab])).toEqual(['Home', 'Feed', 'Create', 'Activity', 'Profile']);
    expect(isTab('activity')).toBe(true);
    expect(isTab('discover'), 'the grid’s tab went with part 4a').toBe(false);
    expect(isTab('saved')).toBe(false);
  });

  it('every player lands on Home; only a dev page’s hook makes it the Feed (the older specs)', () => {
    expect(landingTab(undefined)).toBe('home');
    expect(landingTab({} as Window)).toBe('home');
    expect(landingTab({ __sapLanding: 'grid' } as unknown as Window)).toBe('home');
    expect(landingTab({ __sapLanding: 'feed' } as unknown as Window), 'tests run a dev build').toBe('feed');
  });

  it('reads every deep link: a game’s link is the Feed at that game, an old Discover link opens Home', () => {
    const home = (search: string) => routeOf(search, 'home');
    expect(home('')).toEqual({ tab: 'home', sub: null });
    expect(home('?g=dune-dash')).toEqual({ tab: 'feed', sub: null });
    expect(home('?feed=1')).toEqual({ tab: 'feed', sub: null });
    expect(home('?discover=1')).toEqual({ tab: 'home', sub: null });
    expect(home('?home=1&g=dune-dash')).toEqual({ tab: 'home', sub: null });
    expect(home('?create=1')).toEqual({ tab: 'create', sub: null });
    expect(home('?create=1&draft=c-1&test=1')).toEqual({ tab: 'create', sub: null });
    expect(home('?activity=1')).toEqual({ tab: 'activity', sub: null });
    expect(home('?profile=1')).toEqual({ tab: 'profile', sub: null });
    expect(home('?saved=1')).toEqual({ tab: 'profile', sub: 'saved' });
    expect(home('?settings=1')).toEqual({ tab: 'profile', sub: 'settings' });
    expect(home('?discover=0')).toEqual({ tab: 'home', sub: null });
    // The dev hook's Feed landing: the bare address is the Feed, Home has its own parameter.
    expect(routeOf('', 'feed')).toEqual({ tab: 'feed', sub: null });
    expect(routeOf('?home=1', 'feed')).toEqual({ tab: 'home', sub: null });
    expect(routeOf('?discover=1', 'feed')).toEqual({ tab: 'home', sub: null });
  });

  it('a link that names a tab or a screen in one beats the welcome; the landing and a game link do not name one', () => {
    for (const search of ['?home=1', '?discover=1', '?activity=1', '?create=1', '?profile=1', '?saved=1', '?settings=1', '?feed=1']) expect(namesTab(search), search).toBe(true);
    for (const search of ['', '?g=dune-dash', '?welcome=1', '?taste=1', '?variant=grid']) expect(namesTab(search), search).toBe(false);
  });

  it('writes a tab’s URL: the landing bare, the others by their parameter, the rest of the address kept, every other tab’s screen dropped', () => {
    expect(tabUrl({ tab: 'feed', sub: null }, HREF, 'home').search).toBe('?g=dune-dash&debug=1&feed=1');
    expect(tabUrl({ tab: 'home', sub: null }, HREF, 'home').search, 'Home bare: the feed’s card would read as the Feed’s link').toBe('?debug=1');
    expect(tabUrl({ tab: 'home', sub: null }, 'http://localhost/?discover=1&debug=1', 'home').search, 'an old Discover link').toBe('?debug=1');
    expect(tabUrl({ tab: 'feed', sub: null }, HREF, 'feed').search, 'the Feed landing').toBe('?g=dune-dash&debug=1');
    expect(tabUrl({ tab: 'home', sub: null }, HREF, 'feed').search).toBe(`?g=dune-dash&debug=1&${HOME_PARAM}=1`);
    expect(tabUrl({ tab: 'activity', sub: null }, 'http://localhost/?create=1&submit=1&seed=runner', 'home').search).toBe(`?${ACTIVITY_PARAM}=1`);
    expect(tabUrl({ tab: 'profile', sub: 'saved' }, 'http://localhost/?profile=1', 'home').search).toBe('?saved=1');
    expect(tabUrl({ tab: 'profile', sub: 'settings' }, 'http://localhost/?saved=1', 'home').search).toBe('?settings=1');
    expect(tabUrl({ tab: 'profile', sub: null }, 'http://localhost/?settings=1&discover=1', 'home').search).toBe('?profile=1');
    for (const name of [HOME_PARAM, FEED_PARAM, DISCOVER_PARAM, ACTIVITY_PARAM, 'profile', 'saved', 'settings', ...CREATE_PARAMS]) expect(TAB_PARAMS).toContain(name);
    expect(tabHref('create', HREF, 'home'), 'the bar’s links are relative').toBe('/?g=dune-dash&debug=1&create=1');
    expect(tabHref('home', HREF, 'home')).toBe('/?debug=1');
    // A route written and read again is the same route, with either landing.
    for (const home of ['home', 'feed'] as const)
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
