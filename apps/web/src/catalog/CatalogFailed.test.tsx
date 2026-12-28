import { act, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Activity } from '../activity/Activity';
import { Feed } from '../feed/Feed';
import { Home } from '../home/Home';
import { Profile } from '../profile/Profile';
import { Saved } from '../saved/Saved';
import { testTracker } from '../test/events';

// 2026-12-28: without the list of games no screen is a dead end.
const GAMES = [{ id: 'pop-parade', template: 'html5', title: 'Pop Parade', creator: 'Swipe And Play', tags: [], length: 'short', url: '/catalog/pop-parade.json', build: '/builds/pop-parade/' }];

const SCREENS: Record<string, () => ReactNode> = {
  Feed: () => <Feed events={testTracker()} ranking={null} />,
  Home: () => <Home source={null} studio={null} actions={null} events={testTracker()} onPlay={() => {}} />,
  Saved: () => <Saved events={testTracker()} studio={null} />,
  Profile: () => <Profile events={testTracker()} studio={null} profile={null} social={null} />,
  Activity: () => <Activity events={testTracker()} studio={null} social={null} profile={null} />,
};

/** The first `times` asks for the list fail as a phone without internet does. */
const failing = (times: number) => {
  let asks = 0;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    if (String(input).endsWith('/catalog/index.json')) {
      asks += 1;
      if (asks <= times) throw new TypeError('Failed to fetch');
    }
    return new Response(JSON.stringify({ games: GAMES }), { status: 200 });
  });
};

afterEach(() => {
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('a screen whose list of games did not come', () => {
  it.each(Object.keys(SCREENS))('%s: says why in plain words, tries again with the button, and by itself once the phone is back online', async (name) => {
    failing(2);
    render(SCREENS[name]!());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('No connection. Check your internet and try again.Try again');
    act(() => screen.getByRole('button', { name: 'Try again' }).click());
    await screen.findByRole('alert');
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    await waitFor(() => expect(document.querySelector('.feed__note--failed')).toBeNull());
    if (name === 'Feed' || name === 'Home') await waitFor(() => expect(document.querySelector('[data-game="pop-parade"]')).not.toBeNull());
    else await waitFor(() => expect(document.querySelector('.feed__note')?.textContent ?? '').not.toMatch(/^Finding/));
  });

  it('the line comes back while a try that will fail is still under way: the screen tries once more by itself', async () => {
    let asks = 0;
    let fail = () => {};
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      if (!String(input).endsWith('/catalog/index.json')) return new Response(JSON.stringify({ games: GAMES }), { status: 200 });
      asks += 1;
      if (asks === 1) throw new TypeError('Failed to fetch');
      if (asks === 2) return new Promise<Response>((_, no) => (fail = () => no(new TypeError('Failed to fetch'))));
      return new Response(JSON.stringify({ games: GAMES }), { status: 200 });
    });
    render(SCREENS.Feed!());
    await screen.findByRole('alert');
    act(() => screen.getByRole('button', { name: 'Try again' }).click());
    await waitFor(() => expect(asks).toBe(2));
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => void window.dispatchEvent(new Event('online')));
    await act(async () => fail());
    await waitFor(() => expect(document.querySelector('[data-game="pop-parade"]')).not.toBeNull());
    expect(asks).toBe(3);
  });

  it('the browser’s own words show with ?debug=1 only', async () => {
    failing(1);
    window.history.replaceState({}, '', '/?debug=1');
    render(SCREENS.Feed!());
    expect((await screen.findByRole('alert')).textContent).toContain('Failed to fetch');
  });
});
