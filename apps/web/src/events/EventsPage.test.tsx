import { act, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SapEvent } from '@sap/shared';
import { testTracker } from '../test/events';
import { EVENTS_SHOWN, EventsPage, clockTime, compactData, describeFlush, mergeEvents } from './EventsPage';
import { createDevSink } from './sink';

const rowsOf = () => screen.getAllByTestId('event-row').map((row) => `${row.dataset.name}:${row.dataset.game ?? 'app'}`);

describe('the dev events page (step 16)', () => {
  it('lists the tracked events newest first with name, game, time and compact data, the queue length and the last flush; Flush now sends the queue', async () => {
    let t = Date.UTC(2026, 10, 18, 9, 0, 0);
    const sink = createDevSink({ log: null });
    const events = testTracker({ sink, now: () => (t += 250) });
    events.track('app-open', { visit: 'first' });
    events.track('impression', { position: 0, warm: true }, { game: 'neon-metronome', template: 'tap-timing' });
    events.track('skip', { seconds: 0.4, under1s: true }, { game: 'neon-metronome', template: 'tap-timing' });
    render(<EventsPage events={events} sink={sink} />);
    await waitFor(() => expect(rowsOf()).toEqual(['skip:neon-metronome', 'impression:neon-metronome', 'app-open:app']));
    const newest = screen.getAllByTestId('event-row')[0]!;
    expect(within(newest).getByText('seconds 0.4, under1s true')).toBeDefined();
    expect(newest.querySelector('time')?.textContent).toMatch(/^\d{2}:\d{2}:\d{2}\.\d{3}$/);
    expect(screen.getByTestId('events-queued').textContent).toBe('3');
    expect(screen.getByTestId('events-flush').textContent).toBe('not yet');
    expect(screen.getByTestId('events-store').textContent).toBe('memory');

    await act(async () => screen.getByRole('button', { name: 'Flush now' }).click());
    await waitFor(() => expect(screen.getByTestId('events-flush').textContent).toMatch(/\(manual\): 3 sent, 0 left$/));
    expect(screen.getByTestId('events-queued').textContent).toBe('0');
    expect(rowsOf(), 'the sent events stay listed (the dev sink keeps them)').toHaveLength(3);

    act(() => void events.track('replay', {}, { game: 'neon-metronome' }));
    await waitFor(() => expect(rowsOf()[0]).toBe('replay:neon-metronome'));
  });

  it('says so when nothing was tracked', async () => {
    render(<EventsPage events={testTracker()} sink={null} />);
    expect(await screen.findByText(/Nothing tracked yet/)).toBeDefined();
  });

  it('merges by id, newest first, capped; prints data and flushes in one line', () => {
    const at = (n: number, id = `id-${n}-xxxxx`): SapEvent => ({ v: 1, id, at: n, who: 'g', session: 'sess', name: 'replay', data: {} });
    expect(mergeEvents([[at(1), at(3)], [at(2), at(3)]]).map((e) => e.at)).toEqual([3, 2, 1]);
    // The same millisecond: the later tracked comes first.
    expect(mergeEvents([[at(5, 'watch-xxxxx'), at(5, 'start-xxxxx')], [at(5, 'start-xxxxx')]]).map((e) => e.id)).toEqual(['start-xxxxx', 'watch-xxxxx']);
    expect(mergeEvents([Array.from({ length: EVENTS_SHOWN + 5 }, (_, i) => at(i))])).toHaveLength(EVENTS_SHOWN);
    expect(compactData({})).toBe('no data');
    expect(compactData({ kind: 'clip', ratio: 0.4 })).toBe('kind clip, ratio 0.4');
    expect(describeFlush(undefined)).toBe('not yet');
    const when = Date.UTC(2026, 10, 18, 9, 0, 0);
    expect(describeFlush({ at: when, reason: 'retry', ok: false, sent: 0, remaining: 4, error: 'offline' })).toBe(`${clockTime(when)} (retry): failed, offline`);
  });
});
