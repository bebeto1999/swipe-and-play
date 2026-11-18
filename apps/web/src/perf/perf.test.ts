import { describe, expect, it, vi } from 'vitest';
import { PERF_RING_SIZE, PREVIEW_DEFAULT_SECONDS, SKIP_UNDER_MS, WATCH_CAP_SECONDS, createPerf, exposePerf, perf, previewWatch } from './perf';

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
