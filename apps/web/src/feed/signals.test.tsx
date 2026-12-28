import { StrictMode } from 'react';
import { act, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { liftPerf } from '../events/fromPerf';
import { SCORE_DEBOUNCE_MS } from '../events/score';
import { DAY_MS, SEEN_KEY } from '../events/visits';
import { createPerf, type Perf } from '../perf/perf';
import { labels, named, testTracker } from '../test/events';
import { Feed } from './Feed';
import { GRACE_MS, GameCard, type GameCardProps, type PreviewEnv } from './GameCard';
import type { Prefetcher } from './prefetch';

// The emitters (step 16), through the real Feed and GameCard: the feed's visits (impression, skip,
// return) and the card's run (preview-watch, play-start, hold-20s, score, play-exit, replay, lifted
// from its perf ring). The game side of a frame is played with MessageEvents whose `source` is that
// frame's window (the GameHost.test pattern); the feed's scroller is stubbed as in Feed.test.tsx.

const GAMES = 'http://games.test';
const HEIGHT = 800;
const MOVING: PreviewEnv = { reducedMotion: false, saveData: false };
const CATALOG: CatalogEntry[] = ['tap-timing', 'runner', 'flick'].map((template, i) => ({
  id: `game-${i + 1}`,
  template,
  title: `Game ${i + 1}`,
  creator: 'Studio SAP',
  tags: ['one'],
  length: 'short',
  url: `/catalog/game-${i + 1}.json`, build: `/builds/game-${i + 1}/`,
}));
const ENTRY = CATALOG[0]!;
const FIRST_FRAME = { type: 'sap:event', name: 'first-frame', data: { mode: 'play' } };

const prefetcher: Prefetcher = { prefetch: async (url) => ({ url, assets: [], ok: true }), has: () => false, size: 0 };

/** A ring and a tracker wired the way the app wires them, both on the fake clock. */
function pipeline() {
  const perf: Perf = createPerf({ now: () => Date.now(), timeline: null });
  const events = testTracker();
  events.knowGames(CATALOG);
  liftPerf(perf, events);
  return { perf, events };
}

/** Speaks for the game inside `iframe`. */
function gameIn(iframe: Element | null | undefined) {
  const win = (iframe as HTMLIFrameElement | null | undefined)?.contentWindow;
  if (!win) throw new Error('no game frame');
  vi.spyOn(win, 'postMessage').mockImplementation((() => {}) as typeof win.postMessage);
  const say = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
  return { say, ready: () => say({ type: 'sap:ready', needsVerticalInput: false }) };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 10, 18, 9, 0, 0));
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(HEIGHT);
  Object.defineProperty(Element.prototype, 'scrollTo', {
    configurable: true,
    writable: true,
    value: function scrollToStub(this: Element, options: ScrollToOptions) {
      if (typeof options.top === 'number') this.scrollTop = options.top;
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, 'scrollTo');
  window.history.replaceState({}, '', '/');
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('the feed’s visits as events', () => {
  function mountFeed(strict = false) {
    const { perf, events } = pipeline();
    const feedEl = <Feed games={CATALOG} gamesOrigin={GAMES} prefetcher={prefetcher} perf={perf} events={events} settle="scrollend" />;
    const utils = render(strict ? <StrictMode>{feedEl}</StrictMode> : feedEl);
    const feed = screen.getByRole('list', { name: 'Games' });
    const settleAt = (i: number) => {
      feed.scrollTop = i * HEIGHT;
      act(() => void feed.dispatchEvent(new Event('scrollend')));
    };
    const activeCard = () => feed.querySelector<HTMLElement>('[data-testid="game-card"][data-active="true"]')!;
    const frameOf = (i: number) => feed.querySelector(`[data-index="${i}"] iframe`);
    return { ...utils, feed, settleAt, activeCard, frameOf, perf, events };
  }

  it('an impression when a card settles (its position, warm when preloaded), a skip with under1s when it is left without Play, none for a played card', () => {
    const { settleAt, activeCard, frameOf, events } = mountFeed();
    expect(labels(events.recent())).toEqual(['impression:game-1']);
    expect(events.recent()[0]).toMatchObject({ template: 'tap-timing', data: { position: 0 } });
    gameIn(frameOf(0)).ready(); // it came: the next card is preloaded

    act(() => void vi.advanceTimersByTime(400));
    settleAt(1); // a flick past the first card
    act(() => void vi.advanceTimersByTime(1_500));
    gameIn(frameOf(1)).ready();
    act(() => within(activeCard()).getByRole('button', { name: 'Play' }).click());
    settleAt(2);

    const seen = events.recent();
    expect(labels(seen).filter((l) => !l.startsWith('preview-watch'))).toEqual(['impression:game-1', 'skip:game-1', 'impression:game-2', 'play-start:game-2', 'impression:game-3']);
    expect(named(seen, 'skip')[0]?.data).toEqual({ seconds: 0.4, under1s: true });
    expect(named(seen, 'impression').map((e) => e.data)).toEqual([{ position: 0 }, { position: 1, warm: true }, { position: 2, warm: true }]);
    expect(named(seen, 'preview-watch').map((e) => `${e.game}:${e.data.ended}`)).toEqual(['game-1:left', 'game-2:play']);
    for (const event of seen) expect(event.session).toBe(events.session);
  });

  it('a game seen in an earlier session is a return; a later visit in the same session is not', () => {
    // The device saw game-2 two days ago and played it.
    window.localStorage.setItem(SEEN_KEY, JSON.stringify({ 'game-2': [Date.now() - 2 * DAY_MS - 60_000, 1] }));
    const { settleAt, events } = mountFeed();
    settleAt(1);
    settleAt(0);
    settleAt(1);
    expect(labels(events.recent()).filter((l) => !l.startsWith('preview-watch') && !l.startsWith('skip'))).toEqual(['impression:game-1', 'impression:game-2', 'return:game-2', 'impression:game-1', 'impression:game-2']);
    expect(named(events.recent(), 'return')[0]?.data).toEqual({ daysSince: 2, played: true });
  });

  it('under React’s development double effects (StrictMode) the first card makes one impression and no zero-length watch', () => {
    const { events, unmount } = mountFeed(true);
    expect(labels(events.recent())).toEqual(['impression:game-1']);
    act(() => void vi.advanceTimersByTime(10));
    expect(labels(events.recent()), 'nothing ended in the re-run').toEqual(['impression:game-1']);
    act(() => void vi.advanceTimersByTime(2_000));
    unmount();
    act(() => void vi.advanceTimersByTime(1));
    // The feed went (the About entry): the visit ends as a leave, the preview watch with it.
    expect(labels(events.recent())).toEqual(['impression:game-1', 'skip:game-1', 'preview-watch:game-1']);
    expect(named(events.recent(), 'skip')[0]?.data).toEqual({ seconds: 2 });
  });
});

describe('the card’s run as events', () => {
  function mountCard(props: Partial<GameCardProps> = {}, strict = false, came = true) {
    const { perf, events } = pipeline();
    const card = <GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} events={events} {...props} />;
    const utils = render(strict ? <StrictMode>{card}</StrictMode> : card);
    const game = gameIn(document.querySelector('iframe'));
    if (came) game.ready();
    const root = screen.getByTestId('game-card');
    const play = () => act(() => within(root).getByRole('button', { name: /^(Play|Play again)$/ }).click());
    const rerender = (next: Partial<GameCardProps>) => {
      const again = <GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} events={events} {...props} {...next} />;
      utils.rerender(strict ? <StrictMode>{again}</StrictMode> : again);
    };
    return { ...utils, ...game, root, play, rerender, perf, events };
  }
  const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  it('hold-20s comes at 20 s of play, the paused time (the peek, the grace) excluded; one play-exit per run carries the flags', () => {
    const { play, rerender, events } = mountCard();
    tick(1_200);
    play();
    tick(15_000);
    rerender({ paused: true }); // the peek holds the game still
    tick(30_000);
    rerender({ paused: false });
    tick(4_999);
    expect(named(events.recent(), 'hold-20s'), 'paused time is not play').toHaveLength(0);
    tick(1);
    expect(named(events.recent(), 'hold-20s')).toHaveLength(1);
    rerender({ active: false }); // swiped away mid-run: the grace
    tick(GRACE_MS);
    const exits = named(events.recent(), 'play-exit');
    expect(exits).toHaveLength(1);
    expect(exits[0]?.data).toEqual({ reason: 'swipe', secondsPlayed: 20, exitSecond: 20, heldPast20s: true });
    expect(labels(events.recent())).toEqual(['preview-watch:game-1', 'play-start:game-1', 'hold-20s:game-1', 'play-exit:game-1']);
    expect(named(events.recent(), 'preview-watch')[0]?.data).toEqual({ kind: 'live', seconds: 1.2, ratio: 0.12, ended: 'play' });
  });

  it('scores are debounced into one event; the last one precedes the exit, which carries it; Play again is a replay and a new run, exited once', () => {
    const { play, say, events } = mountCard();
    play();
    say(FIRST_FRAME);
    for (const score of [1, 2, 3]) {
      say({ type: 'sap:score', score });
      tick(200);
    }
    tick(SCORE_DEBOUNCE_MS);
    say({ type: 'sap:score', score: 5 });
    tick(300);
    say({ type: 'sap:over', score: 6, seconds: 3 });
    expect(named(events.recent(), 'score').map((e) => e.data.score)).toEqual([3, 6]);
    play(); // Play again
    tick(1_000);
    say({ type: 'sap:score', score: 2 });
    tick(100);
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))); // no feed: Next is a placeholder, the run stays stopped
    play(); // Play again on the Paused sticker: the stopped run closes, replayed
    const seen = labels(events.recent()).filter((l) => l !== 'preview-watch:game-1');
    expect(seen).toEqual([
      'play-start:game-1',
      'score:game-1',
      'score:game-1',
      'play-exit:game-1',
      'replay:game-1',
      'play-start:game-1',
      'score:game-1',
      'play-exit:game-1',
      'replay:game-1',
      'play-start:game-1',
    ]);
    const exits = named(events.recent(), 'play-exit');
    expect(exits[0]?.data).toEqual({ reason: 'over', score: 6, secondsPlayed: 2.9, exitSecond: 2 });
    expect(exits[1]?.data).toEqual({ reason: 'escape', secondsPlayed: 1.1, exitSecond: 1, score: 2 });
    expect(exits[1]?.data, 'a replay is not a strong no').not.toHaveProperty('swipeOutUnder5s');
  });

  it('a wait for the game is not play (2026-12-28): left while it loaded, failed, or opened late, no hold comes of it', () => {
    // Tapped, still loading after 3 s, swiped away: nothing but the start.
    const left = mountCard({}, false, false);
    left.play();
    tick(3_000);
    left.rerender({ active: false });
    tick(30_000);
    expect(labels(left.events.recent())).toEqual(['preview-watch:game-1', 'play-start:game-1']);
    left.unmount();

    // Tapped, failed, the player looks at the error for 25 s.
    const failed = mountCard({}, false, false);
    failed.play();
    failed.say({ type: 'sap:event', name: 'load-error', data: {} });
    tick(25_000);
    failed.rerender({ active: false });
    expect(labels(failed.events.recent())).toEqual(['preview-watch:game-1', 'play-start:game-1']);
    failed.unmount();

    // Ready (a Unity page says so early) but never drawn, then swiped away: no exit, so a slow line is no strong no either.
    const undrawn = mountCard({ entry: { ...ENTRY, creatorHandle: 'swipeandplay' } });
    undrawn.play();
    tick(4_000);
    undrawn.rerender({ entry: { ...ENTRY, creatorHandle: 'swipeandplay' }, active: false });
    tick(GRACE_MS + 30_000);
    expect(labels(undrawn.events.recent())).toEqual(['preview-watch:game-1', 'play-start:game-1']);
    undrawn.unmount();

    // 18 s of loading, 3 s of play: a run of 3 s.
    const late = mountCard({}, false, false);
    late.play();
    tick(18_000);
    late.ready();
    late.say(FIRST_FRAME);
    tick(3_000);
    late.rerender({ active: false });
    tick(GRACE_MS);
    expect(named(late.events.recent(), 'hold-20s')).toHaveLength(0);
    expect(named(late.events.recent(), 'play-exit').map((e) => e.data)).toEqual([{ reason: 'swipe', secondsPlayed: 3, exitSecond: 3, swipeOutUnder5s: true }]);
  });

  it('a score from a game still in preview is not the player’s', () => {
    const { say, events } = mountCard();
    say({ type: 'sap:score', score: 9 });
    tick(SCORE_DEBOUNCE_MS * 2);
    expect(named(events.recent(), 'score')).toHaveLength(0);
  });

  it('under StrictMode the card logs no zero-length preview watch on mount; leaving ends the visit once', () => {
    const { rerender, events } = mountCard({}, true);
    tick(10);
    expect(events.recent()).toEqual([]);
    tick(2_990);
    rerender({ active: false });
    expect(named(events.recent(), 'preview-watch').map((e) => e.data)).toEqual([{ kind: 'live', seconds: 3, ratio: 0.3, ended: 'left' }]);
  });
});
