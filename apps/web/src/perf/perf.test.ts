import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXIT_STRONG_NO_SECONDS, HELD_YES_SECONDS, PERF_RING_SIZE, PREVIEW_DEFAULT_SECONDS, SKIP_UNDER_MS, WATCH_CAP_SECONDS, createPerf, exposePerf, perf, playExit, previewWatch } from './perf';

function ticking(start = 1_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => void (t += ms) };
}

describe('perf: the load-time ring', () => {
  it('measures settle to the first preview frame, warm or cold, and Play to the first play frame', () => {
    const clock = ticking();
    const measure = vi.fn();
    const ring = createPerf({ now: clock.now, timeline: { measure } });
    const seen: string[] = [];
    const off = ring.subscribe((s) => seen.push(`${s.metric}:${s.gameId}:${s.ms}:${s.warm}`));

    ring.settle('a', false);
    clock.advance(640.26);
    ring.firstFrame('a', 'preview');
    expect(ring.last('preview-ready')).toMatchObject({ metric: 'preview-ready', gameId: 'a', ms: 640.3, warm: false });

    ring.playTapped('a');
    clock.advance(85);
    ring.firstFrame('a', 'play');
    expect(ring.last('time-to-play')).toMatchObject({ gameId: 'a', ms: 85, warm: false });

    ring.settle('b', true);
    clock.advance(12);
    ring.firstFrame('b', 'preview');
    expect(ring.last('preview-ready')).toMatchObject({ gameId: 'b', ms: 12, warm: true });
    expect(seen).toEqual(['preview-ready:a:640.3:false', 'time-to-play:a:85:false', 'preview-ready:b:12:true']);
    expect(measure).toHaveBeenCalledTimes(3);
    expect(measure).toHaveBeenLastCalledWith('sap:preview-ready', expect.objectContaining({ detail: { gameId: 'b', warm: true } }));
    off();
    ring.settle('c', false);
    ring.firstFrame('c', 'preview');
    expect(seen).toHaveLength(3);
    expect(ring.samples()).toHaveLength(4);
  });

  it('ignores frames that answer no pending settle or tap, and a settle cancels a stale tap', () => {
    const clock = ticking();
    const ring = createPerf({ now: clock.now, timeline: null });
    ring.firstFrame('a', 'preview');
    ring.firstFrame('a', 'play');
    expect(ring.samples()).toEqual([]);
    ring.settle('a', false);
    ring.firstFrame('b', 'preview'); // another game's frame: not this settle
    ring.firstFrame('a', 'play'); // a play frame does not answer a settle
    expect(ring.samples()).toEqual([]);
    ring.firstFrame('a', 'preview');
    ring.firstFrame('a', 'preview'); // a second preview frame (a restart) is not measured again
    expect(ring.samples()).toHaveLength(1);
    ring.playTapped('a');
    ring.settle('b', true); // swiped away before the game answered Play
    ring.firstFrame('a', 'play');
    expect(ring.last('time-to-play')).toBeUndefined();
    ring.settle(null, false); // the closing card
    ring.firstFrame('b', 'preview');
    expect(ring.samples()).toHaveLength(1);
  });

  it('measures a held frame from mount to ready, once', () => {
    const clock = ticking();
    const ring = createPerf({ now: clock.now, timeline: null });
    ring.warmReady('a'); // never mounted: nothing
    ring.warmMounted('a');
    clock.advance(310);
    ring.warmReady('a');
    ring.warmReady('a');
    expect(ring.samples()).toEqual([expect.objectContaining({ metric: 'warm-ready', gameId: 'a', ms: 310, warm: true })]);
  });

  it('keeps the newest samples only and can be cleared', () => {
    const clock = ticking();
    const ring = createPerf({ now: clock.now, size: 3, timeline: null });
    for (let i = 0; i < 5; i += 1) {
      ring.warmMounted(`g${i}`);
      clock.advance(i);
      ring.warmReady(`g${i}`);
    }
    expect(ring.samples().map((s) => s.gameId)).toEqual(['g2', 'g3', 'g4']);
    expect(PERF_RING_SIZE).toBeGreaterThanOrEqual(32);
    ring.clear();
    expect(ring.samples()).toEqual([]);
  });

  it('measures a preview visit (step 12): watched time over the clip length or the cap, the skip flag, how it ended', () => {
    const clock = ticking();
    const measure = vi.fn();
    const ring = createPerf({ now: clock.now, timeline: { measure } });

    ring.previewShown('a', 'clip');
    clock.advance(1000);
    ring.previewShown('a', 'clip'); // the same visit: the clock keeps its start
    clock.advance(2500);
    ring.previewEnded('a', 'left', 7);
    expect(ring.last('preview-watch')).toMatchObject({ metric: 'preview-watch', gameId: 'a', ms: 3500, warm: false, watch: { kind: 'clip', seconds: 7, ratio: 0.5, skipped: false, ended: 'left' } });
    expect(measure).toHaveBeenLastCalledWith('sap:preview-watch', expect.objectContaining({ detail: expect.objectContaining({ gameId: 'a', watch: expect.objectContaining({ ratio: 0.5 }) }) }));

    ring.previewShown('b', 'live');
    clock.advance(12_000);
    ring.previewEnded('b', 'play');
    expect(ring.last('preview-watch')?.watch).toEqual({ kind: 'live', seconds: WATCH_CAP_SECONDS, ratio: 1, skipped: false, ended: 'play' });

    ring.previewShown('c', 'poster');
    clock.advance(400);
    ring.previewEnded('c', 'left', 7); // the clip length is ignored unless the kind is clip
    expect(ring.last('preview-watch')?.watch).toEqual({ kind: 'poster', seconds: WATCH_CAP_SECONDS, ratio: 0.04, skipped: true, ended: 'left' });

    ring.previewShown('d', 'clip');
    clock.advance(4000);
    ring.previewEnded('d', 'left', Infinity); // a clip whose length never arrived counts as the default
    expect(ring.last('preview-watch')?.watch).toMatchObject({ seconds: PREVIEW_DEFAULT_SECONDS, ratio: 0.5 });

    // An end without a visit, or for another game, records nothing; a visit ends once.
    ring.previewEnded('zzz', 'left');
    ring.previewEnded('d', 'play');
    ring.previewShown('e', 'live');
    ring.previewEnded('f', 'left');
    expect(ring.samples().filter((s) => s.metric === 'preview-watch')).toHaveLength(4);
    ring.previewEnded('e', 'left');
    expect(ring.samples().filter((s) => s.metric === 'preview-watch')).toHaveLength(5);
    ring.previewEnded('e', 'left');
    expect(ring.samples()).toHaveLength(5);

    expect(previewWatch(999, 'clip', 'left', 7)).toMatchObject({ skipped: true, ratio: 0.143 });
    expect(previewWatch(SKIP_UNDER_MS, 'clip', 'left', 7).skipped).toBe(false);
    expect(previewWatch(-5, 'live', 'left')).toMatchObject({ ratio: 0, skipped: true });
    expect(previewWatch(8000, 'clip', 'play', 0)).toMatchObject({ seconds: PREVIEW_DEFAULT_SECONDS, ratio: 1 });
  });

  it('is exposed on the window on request', () => {
    const target = {} as Window;
    exposePerf(target);
    expect(target.__sapPerf).toBe(perf);
    exposePerf(target);
    expect(target.__sapPerf).toBe(perf);
  });
});

describe('perf: the play session (step 14)', () => {
  const exits = (ring: ReturnType<typeof createPerf>) => ring.samples().filter((s) => s.metric === 'play-exit');

  it('opens on Play, keeps a clock that excludes every pause, and closes once with the reason and the flags', () => {
    const clock = ticking();
    const measure = vi.fn();
    const ring = createPerf({ now: clock.now, timeline: { measure } });
    ring.playStarted('a');
    expect(ring.last('play-start')).toMatchObject({ metric: 'play-start', gameId: 'a', ms: 0, warm: false });
    clock.advance(1200);
    ring.playPaused('a');
    clock.advance(10_000); // the peek, the grace, a hidden tab: not play
    ring.playPaused('a'); // a second pause changes nothing
    ring.playResumed('a');
    clock.advance(1300);
    ring.playResumed('a'); // already running
    const exit = ring.playExited('a', 'swipe');
    expect(exit).toEqual({ reason: 'swipe', secondsPlayed: 2.5, exitSecond: 2, swipeOutUnder5s: true, heldPast20s: false, replayed: false });
    expect(ring.last('play-exit')).toMatchObject({ metric: 'play-exit', gameId: 'a', ms: 2500, warm: false, exit });
    expect(measure).toHaveBeenLastCalledWith('sap:play-exit', expect.objectContaining({ detail: expect.objectContaining({ gameId: 'a', exit }) }));

    expect(ring.playExited('a', 'next'), 'a closed session closes no second time').toBeUndefined();
    ring.playPaused('a');
    ring.playResumed('a');
    expect(ring.playExited('zzz', 'over'), 'no session, no exit').toBeUndefined();
    expect(exits(ring)).toHaveLength(1);
  });

  it('flags: over carries the score and is never a strong no, 20 s of play is the key yes, a replay is not a swipe-out', () => {
    const clock = ticking();
    const ring = createPerf({ now: clock.now, timeline: null });
    ring.playStarted('a');
    clock.advance(3400);
    expect(ring.playExited('a', 'over', { score: 12 })).toMatchObject({ reason: 'over', score: 12, secondsPlayed: 3.4, exitSecond: 3, swipeOutUnder5s: false, heldPast20s: false });
    ring.playStarted('a');
    clock.advance(HELD_YES_SECONDS * 1000);
    expect(ring.playExited('a', 'handle')).toMatchObject({ heldPast20s: true, swipeOutUnder5s: false, exitSecond: 20 });
    ring.playStarted('a');
    clock.advance(800);
    expect(ring.playExited('a', 'escape', { replayed: true })).toMatchObject({ reason: 'escape', replayed: true, swipeOutUnder5s: false });
    ring.replay('a');
    expect(ring.last('replay')).toMatchObject({ metric: 'replay', gameId: 'a', ms: 0 });
    ring.playStarted('a');
    clock.advance(EXIT_STRONG_NO_SECONDS * 1000 - 100);
    expect(ring.playExited('a', 'next')?.swipeOutUnder5s).toBe(true);
    ring.playStarted('a');
    clock.advance(EXIT_STRONG_NO_SECONDS * 1000);
    expect(ring.playExited('a', 'next')).toMatchObject({ swipeOutUnder5s: false, exitSecond: 5 });
    expect(exits(ring)).toHaveLength(5);

    expect(playExit(4940, 'swipe')).toEqual({ reason: 'swipe', secondsPlayed: 4.9, exitSecond: 4, swipeOutUnder5s: true, heldPast20s: false, replayed: false });
    expect(playExit(-5, 'over')).toMatchObject({ secondsPlayed: 0, exitSecond: 0, swipeOutUnder5s: false });
    expect(playExit(500, 'over', { score: 0 }).score).toBe(0);
    expect('score' in playExit(500, 'swipe')).toBe(false);
  });

  it('keeps one session per game: a card paused in its grace closes after the next card has started; a restart drops an open session unrecorded', () => {
    const clock = ticking();
    const ring = createPerf({ now: clock.now, timeline: null });
    ring.playStarted('a');
    clock.advance(2000);
    ring.playPaused('a'); // swiped away: the grace
    ring.playStarted('b');
    clock.advance(6000);
    expect(ring.playExited('a', 'swipe')).toMatchObject({ secondsPlayed: 2, swipeOutUnder5s: true });
    expect(ring.playExited('b', 'over', { score: 3 })).toMatchObject({ secondsPlayed: 6, score: 3 });
    ring.playStarted('c');
    clock.advance(400);
    ring.playStarted('c');
    clock.advance(100);
    expect(ring.playExited('c', 'over')?.secondsPlayed).toBe(0.1);
    expect(exits(ring).filter((s) => s.gameId === 'c')).toHaveLength(1);
    ring.playStarted('d');
    ring.clear();
    expect(ring.playExited('d', 'over')).toBeUndefined();
  });
});

describe('perf: hold-20s, the key yes (step 16)', () => {
  // The ring's clock (`now`) and its hold timer move together: fake timers plus a clock read from them.
  const setup = () => {
    vi.useFakeTimers();
    const ring = createPerf({ now: () => Date.now(), timeline: null });
    const holds = () => ring.samples().filter((s) => s.metric === 'hold-20s');
    return { ring, holds };
  };
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is written once, the moment play reaches 20 s, pauses excluded', () => {
    const { ring, holds } = setup();
    ring.playStarted('a');
    vi.advanceTimersByTime(12_000);
    ring.playPaused('a'); // the peek, the grace, a hidden tab
    vi.advanceTimersByTime(60_000);
    expect(holds(), 'paused time is not play').toHaveLength(0);
    ring.playResumed('a');
    vi.advanceTimersByTime(7_999);
    expect(holds()).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(holds()).toEqual([expect.objectContaining({ metric: 'hold-20s', gameId: 'a', ms: 20_000 })]);
    vi.advanceTimersByTime(60_000);
    ring.playPaused('a');
    ring.playResumed('a');
    vi.advanceTimersByTime(30_000);
    expect(holds(), 'once per run').toHaveLength(1);
    const exit = ring.playExited('a', 'swipe');
    expect(exit?.heldPast20s).toBe(true);
    expect(holds()).toHaveLength(1);
    expect(ring.samples().map((s) => s.metric)).toEqual(['play-start', 'hold-20s', 'play-exit']);
  });

  it('a session that came to nothing is dropped (2026-12-28): no hold, no exit, whatever the clock does after', () => {
    const { ring, holds } = setup();
    ring.playStarted('a');
    vi.advanceTimersByTime(3_000);
    ring.playDropped('a');
    vi.advanceTimersByTime(60_000);
    ring.playResumed('a');
    vi.advanceTimersByTime(60_000);
    expect(holds()).toHaveLength(0);
    expect(ring.playExited('a', 'over', { score: 3 })).toBeUndefined();
    ring.playDropped('b'); // nothing open: nothing said
    expect(ring.samples().map((s) => s.metric)).toEqual(['play-start']);
  });

  it('a run that ends sooner writes none; a new run starts its own clock; a throttled timer is caught up at the exit', () => {
    const { ring, holds } = setup();
    ring.playStarted('a');
    vi.advanceTimersByTime(19_000);
    expect(ring.playExited('a', 'over', { score: 3 })?.heldPast20s).toBe(false);
    vi.advanceTimersByTime(5_000);
    expect(holds()).toHaveLength(0);

    ring.playStarted('b');
    vi.advanceTimersByTime(15_000);
    ring.playStarted('b'); // Play again: a new run, a new clock
    vi.advanceTimersByTime(15_000);
    expect(holds()).toHaveLength(0);
    vi.advanceTimersByTime(5_000);
    expect(holds()).toHaveLength(1);

    // The clock says 25 s were played but the timer never got to run (a throttled background tab).
    let t = 1_000;
    const quiet = createPerf({ now: () => t, timeline: null, timers: { set: () => 0, clear: () => {} } });
    quiet.playStarted('c');
    t += 25_000;
    quiet.playExited('c', 'swipe');
    expect(quiet.samples().map((s) => s.metric), 'the hold precedes the exit that reports it').toEqual(['play-start', 'hold-20s', 'play-exit']);
  });
});
