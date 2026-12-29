import { describe, expect, it } from 'vitest';
import { capsFrames, KEEP, KEEP_MIN_MS, KEEP_PACE, KEEP_SLOW_EVENT, Keeper, PaceWatch, installKeeper, openPageSource, pickKeepType, type KeepAnswer, type KeepSource, type Segment } from '../src/play/keep-clip';

// Swipe And Play part 6 ("Share my run"): the game origin's rolling recorder, its two staggered recorders driven over a
// fake clock with fake segments (the page's MediaRecorder is a browser's: the feed's e2e run covers it).

interface FakeSegment extends Segment { id: number; state: 'recording' | 'paused' | 'finished' | 'dropped' }

function fakeSource(options: { sound?: boolean; fail?: boolean } = {}) {
  const made: FakeSegment[] = [];
  let closed = 0;
  let ticks = 0;
  const source: KeepSource = {
    width: 480,
    height: 854,
    tick() { ticks += 1; },
    segment() {
      if (options.fail) return null;
      const segment: FakeSegment = {
        id: made.length,
        state: 'recording',
        sound: options.sound ?? true,
        pause() { segment.state = 'paused'; },
        resume() { segment.state = 'recording'; },
        async finish() { segment.state = 'finished'; return new Blob([`clip-${segment.id}`], { type: 'video/webm' }); },
        drop() { segment.state = 'dropped'; },
      };
      made.push(segment);
      return segment;
    },
    close() { closed += 1; },
  };
  return { source, made, closed: () => closed, ticks: () => ticks };
}

function keeperAt(source: KeepSource | { problem: 'unsupported' }) {
  let t = 0;
  const keeper = new Keeper({ open: () => source, now: () => t });
  const advance = (ms: number) => {
    for (let left = ms; left > 0; left -= 250) {
      t += Math.min(250, left);
      keeper.tick();
    }
  };
  return { keeper, advance };
}

describe('the rolling recorder keeps the last 30 seconds with two staggered recorders', () => {
  it('starts one recorder with the run, a second 30 s later, and restarts each at 60 s: never more than two', () => {
    const f = fakeSource();
    const { keeper, advance } = keeperAt(f.source);
    keeper.arm(true);
    keeper.startRun();
    expect(f.made).toHaveLength(1);
    advance(29_750);
    expect(f.made).toHaveLength(1);
    advance(250);
    expect(f.made).toHaveLength(2);
    advance(30_000); // 60 s: the first one restarted
    expect(f.made.map((s) => s.state)).toEqual(['dropped', 'recording', 'recording']);
    for (let i = 0; i < 40; i += 1) {
      advance(1_000);
      expect(keeper.segmentCount).toBe(2);
      expect(f.made.filter((s) => s.state === 'recording')).toHaveLength(2);
    }
  });

  it('the clip is the older recorder: always 30 to 60 s of the latest play once the run is 30 s long; the others dropped and the run stopped', async () => {
    for (const runMs of [30_000, 44_500, 59_750, 60_000, 93_000, 181_250]) {
      const f = fakeSource();
      const { keeper, advance } = keeperAt(f.source);
      keeper.arm(true);
      keeper.startRun();
      advance(runMs);
      const answer = (await keeper.clip(7)) as Extract<KeepAnswer, { clip: Blob }>;
      expect(answer.type).toBe('sap:clip');
      expect(answer.id).toBe(7);
      expect(answer.ms, `${runMs}`).toBeGreaterThanOrEqual(KEEP.windowMs);
      expect(answer.ms, `${runMs}`).toBeLessThanOrEqual(KEEP.segmentMs);
      expect([answer.width, answer.height, answer.sound]).toEqual([480, 854, true]);
      expect(f.made.filter((s) => s.state === 'finished')).toHaveLength(1);
      expect(f.made.filter((s) => s.state === 'recording')).toHaveLength(0);
      expect(f.closed()).toBe(1);
      expect(keeper.recording).toBe(false);
    }
  });

  it('a game whose sound starts at the first touch: the silent recorder starts again with it, once; one already 10 s old is kept as it is', async () => {
    for (const [at, ms, sound] of [[2_000, 18_000, true], [12_000, 20_000, false]] as const) {
      const f = fakeSource();
      let on = false;
      const source: KeepSource = { ...f.source, hasSound: () => on, segment: () => { const s = f.source.segment(); return s && { ...s, sound: on }; } };
      const { keeper, advance } = keeperAt(source);
      keeper.arm(true);
      keeper.startRun();
      advance(at - 250);
      on = true;
      advance(20_250 - at);
      expect(f.made, `${at}`).toHaveLength(sound ? 2 : 1);
      expect(await keeper.clip(3)).toMatchObject({ ms, sound });
    }
  });

  it('a weak phone (segments of 20 s) keeps the last 10 to 20 s', async () => {
    const f = fakeSource();
    const { keeper, advance } = keeperAt({ ...f.source, segmentMs: 20_000 });
    keeper.arm(true);
    keeper.startRun();
    advance(47_000);
    expect(await keeper.clip(4)).toMatchObject({ ms: 17_000 });
  });

  it('a short run gives all of it; under 2 s none (short); disarmed none (off); a page that cannot record says why', async () => {
    const f = fakeSource({ sound: false });
    const { keeper, advance } = keeperAt(f.source);
    keeper.arm(true);
    keeper.startRun();
    advance(6_000);
    expect(await keeper.clip(1)).toMatchObject({ ms: 6_000, sound: false });
    keeper.startRun();
    advance(KEEP_MIN_MS - 250);
    expect(await keeper.clip(2)).toEqual({ type: 'sap:clip', id: 2, problem: 'short' });
    keeper.arm(false);
    keeper.startRun();
    expect(f.made.filter((s) => s.state === 'recording')).toHaveLength(0);
    expect(await keeper.clip(3)).toEqual({ type: 'sap:clip', id: 3, problem: 'off' });

    const none = keeperAt({ problem: 'unsupported' });
    none.keeper.arm(true);
    none.keeper.startRun();
    expect(await none.keeper.clip(4)).toEqual({ type: 'sap:clip', id: 4, problem: 'unsupported' });
    const failing = keeperAt(fakeSource({ fail: true }).source);
    failing.keeper.arm(true);
    failing.keeper.startRun();
    expect(await failing.keeper.clip(5)).toEqual({ type: 'sap:clip', id: 5, problem: 'failed' });
  });

  it('a pause stops the clock and the recorders; a restart records afresh', async () => {
    const f = fakeSource();
    const { keeper, advance } = keeperAt(f.source);
    keeper.arm(true);
    keeper.startRun();
    advance(5_000);
    keeper.pause();
    expect(f.made[0]!.state).toBe('paused');
    advance(60_000);
    expect(f.made).toHaveLength(1);
    keeper.resume();
    advance(25_000);
    expect(f.made).toHaveLength(2);
    keeper.startRun();
    expect(f.made.slice(0, 2).map((s) => s.state)).toEqual(['dropped', 'dropped']);
    expect(keeper.active()).toBe(0);
    advance(3_000);
    expect(await keeper.clip(9)).toMatchObject({ ms: 3_000 });
  });

  it('Play again while the file still closes: the first run’s clip comes, and the next run is recorded and gives its own (2026-12-28)', async () => {
    let t = 0;
    let runs = 0;
    const keeper = new Keeper({
      now: () => t,
      open: () => {
        runs += 1;
        const run = runs;
        return {
          width: 480,
          height: 854,
          close: () => undefined,
          segment: () => ({ sound: true, pause() {}, resume() {}, drop() {}, finish: () => new Promise<Blob>((resolve) => setTimeout(() => resolve(new Blob([`run-${run}`], { type: 'video/webm' })), 30)) }),
        };
      },
    });
    const play = (ms: number) => { for (let left = ms; left > 0; left -= 250) { t += 250; keeper.tick(); } };
    keeper.arm(true);
    keeper.startRun();
    play(5_000);
    const first = keeper.clip(1);
    keeper.startRun();
    const one = (await first) as Extract<KeepAnswer, { clip: Blob }>;
    expect(await one.clip.text()).toBe('run-1');
    expect(keeper.recording, 'the next run is still recorded').toBe(true);
    expect(keeper.segmentCount).toBe(1);
    play(4_000);
    const two = (await keeper.clip(2)) as Extract<KeepAnswer, { clip: Blob }>;
    expect(two).toMatchObject({ id: 2, ms: 4_000 });
    expect(await two.clip.text()).toBe('run-2');
    expect(keeper.recording).toBe(false);
  });

  it('prefers VP8 (two encoders at once), with or without sound, then MP4', () => {
    expect(pickKeepType(() => true, true)).toBe('video/webm;codecs=vp8,opus');
    expect(pickKeepType((t) => t.startsWith('video/mp4'), false)).toBe('video/mp4;codecs=avc1.42E01E');
    expect(pickKeepType(() => false, true)).toBeNull();
  });
});

describe('the adaptive stop: the game’s pace while a run is kept', () => {
  /** Frames every `every` ms for `ms` from `from`; the first time the watch trips, or null. */
  const run = (watch: PaceWatch, from: number, ms: number, every: number): number | null => {
    for (let t = from; t <= from + ms; t += every) if (watch.frame(t)) return t;
    return null;
  };

  it('trips after about 3 s below 50 fps, never at 60 fps, and not in the first second', () => {
    const watch = new PaceWatch();
    watch.reset(0);
    expect(run(watch, 0, 30_000, 1000 / 60)).toBeNull();
    const slow = new PaceWatch();
    slow.reset(0);
    const at = run(slow, 0, 10_000, 1000 / 40);
    expect(at).not.toBeNull();
    expect(at!).toBeGreaterThanOrEqual(KEEP_PACE.graceMs + KEEP_PACE.slowMs);
    expect(at!).toBeLessThan(KEEP_PACE.graceMs + KEEP_PACE.slowMs + 2 * KEEP_PACE.windowMs);
  });

  it('never trips on one hiccup: a slow frame, or a stall of a few seconds, then the pace again', () => {
    const watch = new PaceWatch();
    watch.reset(0);
    expect(run(watch, 0, 5_000, 1000 / 60)).toBeNull();
    expect(watch.frame(5_400)).toBe(false); // one 400 ms frame
    expect(run(watch, 5_400, 5_000, 1000 / 60)).toBeNull();
    expect(watch.frame(14_000)).toBe(false); // a 3.6 s stall: one window, not a streak
    expect(run(watch, 14_000, 5_000, 1000 / 60)).toBeNull();
    expect(watch.frame(30_000)).toBe(false); // hidden for 11 s: starts again
    expect(run(watch, 30_000, 5_000, 1000 / 60)).toBeNull();
    // Slow for 2 s, fast for 1 s, slow for 2 s: never 3 s in a row.
    let t = 35_000;
    for (let round = 0; round < 4; round += 1) {
      expect(run(watch, t, 2_000, 1000 / 30)).toBeNull();
      t += 2_000;
      expect(run(watch, t, 1_000, 1000 / 60)).toBeNull();
      t += 1_000;
    }
  });

  it('Safari holds a frame nobody touched yet at an even 30 a second: a cap, not a struggle', () => {
    const capped = new PaceWatch(true);
    capped.reset(0);
    expect(run(capped, 0, 30_000, 1000 / 30)).toBeNull();
    // With a late frame now and then, as every game has them, it is still the cap.
    const lively = new PaceWatch(true);
    lively.reset(0);
    for (let t = 0, i = 0; t < 60_000; t += i++ % 20 === 19 ? 50 : 1000 / 30) expect(lively.frame(t)).toBe(false);
    // A real struggle there still trips: frames of 20 to 70 ms by turns.
    let at: number | null = null;
    for (let t = 31_000, i = 0; t < 45_000 && at === null; t += [20, 70, 45][i++ % 3]!) if (capped.frame(t)) at = t;
    expect(at).not.toBeNull();
    // Elsewhere an even 30 is a phone that cannot keep up.
    const other = new PaceWatch();
    other.reset(0);
    expect(run(other, 0, 10_000, 1000 / 30)).not.toBeNull();
    expect([capsFrames({ vendor: 'Apple Computer, Inc.' }), capsFrames({ vendor: 'Google Inc.' }), capsFrames({}), capsFrames(null)]).toEqual([true, false, false, false]);
  });

  it('trips on a streak of long tasks, not on a few', () => {
    const watch = new PaceWatch();
    watch.reset(0);
    expect(watch.longTask(500)).toBe(false); // the grace
    for (const at of [2_000, 4_000, 6_000, 8_000, 10_000, 12_000, 14_000]) expect(watch.longTask(at)).toBe(false);
    const trips = [20_000, 20_400, 20_800, 21_200, 21_600, 22_000].map((at) => watch.longTask(at));
    expect(trips).toEqual([false, false, false, false, false, true]);
  });

  it('stops the run, says slow at the game over, calls onSlow once and keeps nothing more in that page', async () => {
    const f = fakeSource();
    let t = 0;
    let slowCalls = 0;
    let frame: ((at: number) => void) | null = null;
    const keeper = new Keeper({
      open: (hook) => { frame = hook; return f.source; },
      now: () => t,
      onSlow: () => { slowCalls += 1; },
    });
    keeper.arm(true);
    keeper.startRun();
    for (; t < 6_000 && !keeper.slow; t += 1000 / 30) frame!(t);
    expect(keeper.slow).toBe(true);
    expect(slowCalls).toBe(1);
    expect(keeper.recording).toBe(false);
    expect(f.made.every((s) => s.state === 'dropped')).toBe(true);
    expect(f.closed()).toBe(1);
    expect(await keeper.clip(4)).toEqual({ type: 'sap:clip', id: 4, problem: 'slow' });
    keeper.startRun(); // the next run in this page: not kept
    expect(f.made).toHaveLength(1);
    expect(await keeper.clip(5)).toEqual({ type: 'sap:clip', id: 5, problem: 'slow' });
    keeper.longTask(t + 1);
    expect(slowCalls).toBe(1);
  });

  it('does not watch while paused, and a resume starts the watch again', () => {
    const f = fakeSource();
    let t = 0;
    let frame: ((at: number) => void) | null = null;
    const keeper = new Keeper({ open: (hook) => { frame = hook; return f.source; }, now: () => t });
    keeper.arm(true);
    keeper.startRun();
    for (; t < 3_000; t += 1000 / 60) frame!(t);
    keeper.pause();
    for (; t < 10_000; t += 1000 / 10) frame!(t);
    expect(keeper.slow).toBe(false);
    keeper.resume();
    for (const end = t + 3_000; t < end; t += 1000 / 60) frame!(t);
    expect(keeper.slow).toBe(false);
    expect(keeper.recording).toBe(true);
  });
});

describe('the page’s own recorder', () => {
  /** A page with one canvas and a recorder that hands over its last piece only once it has stopped, as a browser's does. */
  function page() {
    const track = { requestFrame: () => undefined, stop: () => undefined };
    const context = { fillRect: () => undefined, drawImage: () => undefined, getImageData: () => undefined };
    const canvas = () => ({ width: 0, height: 0, getContext: () => context, getBoundingClientRect: () => ({ width: 360, height: 640 }), captureStream: () => ({ getVideoTracks: () => [track], getTracks: () => [track] }) });
    const recorders: FakeRecorder[] = [];
    class FakeRecorder {
      static isTypeSupported = () => true;
      state = 'inactive';
      mimeType = 'video/webm';
      ondataavailable: ((ev: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      constructor() { recorders.push(this); }
      start() { this.state = 'recording'; }
      requestData() { this.ondataavailable?.({ data: new Blob(['first']) }); }
      stop() { this.state = 'inactive'; }
      closed() { this.ondataavailable?.({ data: new Blob([' last']) }); this.onstop?.(); }
    }
    class Canvas { captureStream() { return null; } }
    const win = {
      document: { createElement: canvas },
      MediaRecorder: FakeRecorder,
      MediaStream: class {},
      HTMLCanvasElement: Canvas,
      navigator: {},
      performance,
      mminer: { game: { canvas: canvas(), app: { on: () => undefined, off: () => undefined } } },
    } as unknown as Parameters<typeof openPageSource>[0];
    return { win, recorders };
  }

  it('dropped while its file still closes, it hands the whole file over all the same; dropped before, none', async () => {
    const { win, recorders } = page();
    const source = openPageSource(win);
    if ('problem' in source) throw new Error(source.problem);
    const asked = source.segment()!;
    const file = asked.finish();
    asked.drop(); // Play again: the next run drops what it finds
    recorders[0]!.closed();
    expect(await (await file)?.text()).toBe('first last');
    const left = source.segment()!;
    recorders[1]!.requestData();
    left.drop();
    expect(await left.finish()).toBeNull();
  });
});

describe('the page listens to its frame’s host alone', () => {
  function fakeWindow() {
    const listeners: Array<(ev: MessageEvent) => void> = [];
    const posted: Array<{ data: unknown; origin: string }> = [];
    const parent = { postMessage: (data: unknown, origin: string) => posted.push({ data, origin }) };
    const intervals: Array<() => void> = [];
    const win = {
      parent,
      addEventListener: (_: string, fn: (ev: MessageEvent) => void) => listeners.push(fn),
      removeEventListener: () => undefined,
      setInterval: (fn: () => void) => intervals.push(fn),
      clearInterval: () => undefined,
    } as unknown as Window & typeof globalThis;
    const send = (data: unknown, source: unknown = parent, origin = 'https://play.example') => {
      for (const fn of listeners) fn({ data, source, origin } as MessageEvent);
    };
    return { win, send, posted, tick: () => intervals.forEach((fn) => fn()) };
  }

  it('records a run of play when armed, answers the clip to the host’s origin, and ignores any other sender', async () => {
    const f = fakeSource();
    const w = fakeWindow();
    installKeeper(w.win, () => f.source);
    w.send({ type: 'sap:keep', on: true }, {});
    w.send({ type: 'sap:mode', mode: 'play' });
    expect(f.made).toHaveLength(0); // the keep came from another window: not armed
    w.send({ type: 'sap:keep', on: true });
    w.send({ type: 'sap:mode', mode: 'preview' });
    expect(f.made).toHaveLength(0); // the card's attract preview is never recorded
    w.send({ type: 'sap:mode', mode: 'play' });
    expect(f.made).toHaveLength(1);
    w.send({ type: 'sap:clip', id: 3 }, {}, 'https://evil.example');
    w.send({ type: 'sap:clip', id: 'x' });
    await Promise.resolve();
    expect(w.posted).toEqual([]);
    w.send({ type: 'sap:clip', id: 3 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Under 2 s of fake time: short, but answered, to the host's origin only.
    expect(w.posted).toEqual([{ data: { type: 'sap:clip', id: 3, problem: 'short' }, origin: 'https://play.example' }]);
  });

  it('tells the host once when the game is too slow to keep, to the host’s origin', async () => {
    const f = fakeSource();
    const w = fakeWindow();
    let frame: ((at: number) => void) | null = null;
    installKeeper(w.win, (hook) => { frame = hook; return f.source; });
    w.send({ type: 'sap:keep', on: true });
    w.send({ type: 'sap:mode', mode: 'play' });
    const start = performance.now();
    for (let t = start; t < start + 8_000; t += 1000 / 25) frame!(t);
    expect(w.posted).toEqual([{ data: { type: 'sap:event', name: KEEP_SLOW_EVENT }, origin: 'https://play.example' }]);
    w.send({ type: 'sap:clip', id: 8 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(w.posted[1]).toEqual({ data: { type: 'sap:clip', id: 8, problem: 'slow' }, origin: 'https://play.example' });
  });
});
