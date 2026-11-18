import { describe, expect, it } from 'vitest';
import { createPerf } from '../perf/perf';
import { labels, testTracker } from '../test/events';
import { eventOfSample, liftPerf } from './fromPerf';

describe('the perf ring feeds the events (step 16)', () => {
  it('lifts every ranking sample into an event about its game, and leaves the load-time diagnostics in the ring', () => {
    let t = 10_000;
    const ring = createPerf({ now: () => t, timeline: null, timers: { set: () => 0, clear: () => {} } });
    const events = testTracker();
    events.knowGames([{ id: 'a', template: 'tap-timing' }]);
    liftPerf(ring, events);

    ring.settle('a', false);
    t += 300;
    ring.firstFrame('a', 'preview'); // preview-ready: a diagnostic
    ring.previewShown('a', 'live');
    t += 2_345;
    ring.playTapped('a');
    ring.previewEnded('a', 'play');
    ring.playStarted('a');
    t += 90;
    ring.firstFrame('a', 'play'); // time-to-play: a diagnostic
    t += 3_000;
    ring.playExited('a', 'swipe', { score: 12 });
    ring.replay('a');
    ring.playStarted('a');
    t += 21_000;
    ring.playExited('a', 'over', { score: 40 });

    expect(labels(events.recent())).toEqual(['preview-watch:a', 'play-start:a', 'play-exit:a', 'replay:a', 'play-start:a', 'hold-20s:a', 'play-exit:a']);
    const [watch, , quick, , , , held] = events.recent();
    expect(watch).toMatchObject({ template: 'tap-timing', data: { kind: 'live', seconds: 2.3, ratio: 0.235, ended: 'play' } });
    expect(quick?.data).toEqual({ reason: 'swipe', secondsPlayed: 3.1, exitSecond: 3, score: 12, swipeOutUnder5s: true });
    expect(held?.data).toEqual({ reason: 'over', secondsPlayed: 21, exitSecond: 21, score: 40, heldPast20s: true });
    expect(ring.samples().map((s) => s.metric)).toContain('time-to-play');
  });

  it('maps samples purely; a diagnostic or a malformed sample is no event', () => {
    const base = { gameId: 'a', ms: 0, warm: false, at: 0, who: 'g' };
    expect(eventOfSample({ ...base, metric: 'warm-ready' })).toBeNull();
    expect(eventOfSample({ ...base, metric: 'preview-ready' })).toBeNull();
    expect(eventOfSample({ ...base, metric: 'time-to-play' })).toBeNull();
    expect(eventOfSample({ ...base, metric: 'preview-watch' })).toBeNull();
    expect(eventOfSample({ ...base, metric: 'play-exit' })).toBeNull();
    expect(eventOfSample({ ...base, metric: 'replay' })).toEqual({ name: 'replay', data: {} });
  });

  it('lifts a ring into a tracker once, however often it is asked, and stops when told', () => {
    const ring = createPerf({ timeline: null, timers: { set: () => 0, clear: () => {} } });
    const events = testTracker();
    const stop = liftPerf(ring, events);
    liftPerf(ring, events);
    ring.replay('a');
    expect(labels(events.recent())).toEqual(['replay:a']);
    stop();
    ring.replay('a');
    expect(events.recent()).toHaveLength(1);
  });
});
