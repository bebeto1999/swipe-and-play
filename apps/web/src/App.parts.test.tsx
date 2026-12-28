import { act, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';
import { SKIPPED_ANSWER, TASTE_KEY } from './taste/answer';
import { testTracker } from './test/events';
import { WELCOME_KEY } from './welcome/Welcome';

// 2026-12-28: a part of the app whose file does not come (a line that breaks, a release that took it away).
vi.mock('./create/Create', () => ({
  get Create(): never {
    throw new Error('Failed to fetch dynamically imported module');
  },
}));

beforeEach(() => {
  window.localStorage.setItem(WELCOME_KEY, '1');
  window.localStorage.setItem(TASTE_KEY, JSON.stringify(SKIPPED_ANSWER));
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ games: [] }), { status: 200 }));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('Create’s file does not come: the screen says so with Try again, the tab bar stays and the other screens open', async () => {
  window.history.replaceState({}, '', '/?create=1');
  render(<App events={testTracker()} />);
  const alert = await screen.findByTestId('part-failed');
  expect(alert.textContent).toContain('Could not open this.');
  expect(within(alert).getByRole('button', { name: 'Try again' })).toBeDefined();
  const bar = screen.getByTestId('tab-bar');
  act(() => within(bar).getByRole('link', { name: 'Activity' }).click());
  await act(async () => {});
  expect(screen.queryByTestId('part-failed')).toBeNull();
  expect(screen.getByTestId('shell').className).toContain('app--activity');
});
