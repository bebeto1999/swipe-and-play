import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SapEvent } from '@sap/shared';
import { createMemoryStore } from '../events/store';
import type { DevSink } from '../events/sink';
import type { Tracker } from '../events/track';
import { testTracker } from '../test/events';
import { COPIED, COPY_BY_HAND, ResultsPage, SERVER_METRICS_NOTE } from './ResultsPage';
import { RESULTS_KIND, exportResults, type ResultsExport, type SessionResult } from './results';

// The results page (step 18) over a device's queue: two app opens tracked into one memory store (a
// tracker per session, as the app makes one per page load), read back by the page's own tracker.

const T0 = Date.UTC(2026, 10, 18, 9, 0, 0);

/** Two earlier app opens, queued (their writes settled, as a previous page load's would be). */
async function device() {
  const store = createMemoryStore();
  let t = T0;
  const clock = () => t;
  const session = (id: string) => testTracker({ store, session: id, now: clock });
  const order = { algo: 'hand', mode: 'non-personalized', seed: 1, catalog: '0a1b2c3d', opening: 'variety' } as const;

  const swipe = session('swipe-01');
  swipe.track('app-open', { visit: 'first', arm: 'swipe' });
  swipe.track('variant', { arm: 'swipe', how: 'override' });
  t += 3000;
  swipe.track('welcome-play', {});
  swipe.track('feed-order', order);
  t += 4000;
  swipe.track('play-start', {}, { game: 'neon-metronome' });
  t += 21_000;
  swipe.track('hold-20s', {}, { game: 'neon-metronome' });

  t += 60_000;
  const grid = session('grid-001');
  grid.track('app-open', { visit: 'return', daysSince: 0, arm: 'grid' });
  grid.track('variant', { arm: 'grid', how: 'override' });
  grid.track('feed-order', order);
  t += 12_000;
  grid.track('play-start', {}, { game: 'dune-dash' });
  t += 2000;
  grid.track('play-exit', { reason: 'back', secondsPlayed: 2, exitSecond: 2, swipeOutUnder5s: true }, { game: 'dune-dash' });

  // The page's own app open: tracks nothing.
  const page = session('results1');
  await swipe.settled();
  await grid.settled();
  return { store, page, swipe, grid };
}

const sinkOf = (events: SapEvent[]): DevSink => ({ delivered: () => events, batches: [], send: async () => {} }) as unknown as DevSink;

function mount(events: Tracker, sink: DevSink | null = null) {
  return render(<ResultsPage events={events} sink={sink} now={() => new Date(T0)} />);
}

const rowOf = (table: HTMLElement, arm: string) => table.querySelector<HTMLTableRowElement>(`tr[data-arm="${arm}"]`)!;
const cells = (row: HTMLTableRowElement) => [...row.cells].map((c) => c.textContent);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'execCommand');
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('the results page (step 18)', () => {
  it('reads this device’s queue and shows a row per arm: sessions, time to first play, games, held and quick exits', async () => {
    const { page } = await device();
    mount(page);
    const table = await screen.findByTestId('results-device');
    expect(within(table).getByText('This phone: 2 sessions')).toBeDefined();
    expect([...table.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual(['Arm', 'Sessions', 'With a play', 'First play, median', 'First play, mean', 'Games per session', 'Plays', 'Held past 20 s', 'Quick exits under 5 s']);
    expect(cells(rowOf(table, 'swipe'))).toEqual(['Swipe', '1', '1', '4.0 s', '4.0 s', '1.0', '1', '1 (100%)', '0 (0%)']);
    expect(cells(rowOf(table, 'grid'))).toEqual(['Grid', '1', '1', '12.0 s', '12.0 s', '1.0', '1', '0 (0%)', '1 (100%)']);
    expect(rowOf(table, 'swipe').dataset.sessions).toBe('1');
    // Step 27: one line points to the server's numbers of every player.
    expect(screen.getByTestId('results-server').textContent).toBe(SERVER_METRICS_NOTE);
    expect(SERVER_METRICS_NOTE).toContain('docs/metrics.md');
  });

  it('shows both arms even with nothing yet, and counts what the dev sink took once', async () => {
    const empty = testTracker();
    const view = mount(empty);
    const table = await screen.findByTestId('results-device');
    expect(cells(rowOf(table, 'swipe'))).toEqual(['Swipe', '0', '0', 'none', 'none', 'none', '0', 'none', 'none']);
    view.unmount();

    const { store } = await device();
    const queued = (await store.read(100)).map((row) => row.event);
    // The dev sink took every event (a dev page flushed them), one swipe event is still queued too: each counts once.
    const page = testTracker();
    page.track('replay', {}, { game: 'neon-metronome' });
    mount(page, sinkOf([...queued, queued[0]!]));
    const again = await screen.findByTestId('results-device');
    expect(rowOf(again, 'grid').dataset.sessions).toBe('1');
    expect(rowOf(again, 'swipe').dataset.sessions).toBe('1');
    expect(cells(rowOf(again, 'swipe'))[3]).toBe('4.0 s');
  });

  it('Export copies a small JSON summary (the Clipboard API where it may), shows it, and offers it as a download', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const { page } = await device();
    mount(page);
    await screen.findByTestId('results-device');
    await act(async () => {
      screen.getByRole('button', { name: 'Export summary' }).click();
    });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(COPIED));
    const field = screen.getByTestId('results-export') as HTMLTextAreaElement;
    const summary = JSON.parse(field.value) as ResultsExport;
    expect(writeText).toHaveBeenCalledWith(field.value);
    expect(summary).toMatchObject({ kind: RESULTS_KIND, v: 1, exportedAt: new Date(T0).toISOString() });
    expect(summary.sessions.map((s) => [s.id, s.arm, s.firstPlayS])).toEqual([
      ['swipe-01', 'swipe', 4],
      ['grid-001', 'grid', 12],
    ]);
    expect(field.value).not.toContain('guest-under-test');
    const download = screen.getByTestId('results-download');
    expect(download.getAttribute('href')).toBe(`data:application/json;charset=utf-8,${encodeURIComponent(field.value)}`);
    expect(download.getAttribute('download')).toMatch(/^swipe-vs-grid-\d{4}-\d{2}-\d{2}-\d{4}\.json$/);
  });

  it('without the Clipboard API (plain http on the LAN) it selects the summary and copies it the old way, or says to copy it by hand', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    const execCommand = vi.fn(() => false);
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });
    const { page } = await device();
    mount(page);
    await screen.findByTestId('results-device');
    await act(async () => {
      screen.getByRole('button', { name: 'Export summary' }).click();
    });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(COPY_BY_HAND));
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(document.activeElement).toBe(screen.getByTestId('results-export'));
  });

  it('combines the summaries pasted from every phone into one table per arm, each session once, and names what it cannot read', async () => {
    mount(testTracker());
    await screen.findByTestId('results-device');
    const session = (id: string, arm: 'swipe' | 'grid', firstPlayS: number | null, games: number): SessionResult => ({ id, arm, how: 'override', firstPlayS, games, plays: games, held: 0, quick: 0 });
    const phoneA = exportResults([session('a1', 'swipe', 5, 3), session('a2', 'swipe', 7, 2)]);
    const phoneB = exportResults([session('b1', 'grid', 20, 1), session('b2', 'grid', null, 0)]);
    const field = screen.getByLabelText('Summaries');
    fireEvent.change(field, { target: { value: `${JSON.stringify(phoneA)}\n${JSON.stringify(phoneB)}\n${JSON.stringify(phoneA)}` } });
    act(() => screen.getByRole('button', { name: 'Combine' }).click());
    const table = screen.getByTestId('results-combined');
    expect(within(table).getByText('All phones: 3 summaries, 4 sessions')).toBeDefined();
    expect(cells(rowOf(table, 'swipe'))).toEqual(['Swipe', '2', '2', '6.0 s', '6.0 s', '2.5', '5', '0 (0%)', '0 (0%)']);
    expect(cells(rowOf(table, 'grid'))).toEqual(['Grid', '2', '1', '20.0 s', '20.0 s', '0.5', '1', '0 (0%)', '0 (0%)']);
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.change(field, { target: { value: `${JSON.stringify(phoneB)} {"kind":"other"}` } });
    act(() => screen.getByRole('button', { name: 'Combine' }).click());
    expect(screen.getByRole('alert').textContent).toBe('Summary 2 is not a swipe-versus-grid summary.');
    expect(within(screen.getByTestId('results-combined')).getByText('All phones: 1 summary, 2 sessions')).toBeDefined();

    fireEvent.change(field, { target: { value: 'nothing here' } });
    act(() => screen.getByRole('button', { name: 'Combine' }).click());
    expect(screen.queryByTestId('results-combined')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe('Nothing in the paste looks like a summary.');
  });
});
