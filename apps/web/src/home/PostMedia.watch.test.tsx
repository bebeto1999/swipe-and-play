import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { MediaWatchContext, PostMedia, SETTLE_MS, useMediaWatch } from './PostMedia';

// 2026-12-28: a post flung past asks for no video; the one the page rests on does.
const POSTS = Array.from({ length: 10 }, (_, i): CatalogEntry => ({ id: `g${i}`, template: 'html5', title: `Game ${i}`, creator: 'Swipe And Play', tags: [], length: 'short', url: `/catalog/g${i}.json`, preview: { poster: `/p${i}.svg`, still: `/p${i}.webp`, clips: [`/p${i}.mp4`], seconds: 5 } }) as unknown as CatalogEntry);

let seen: IntersectionObserverCallback = () => undefined;
const nodes: Element[] = [];

class StubObserver {
  constructor(callback: IntersectionObserverCallback) {
    seen = callback;
  }
  observe(node: Element) {
    if (!nodes.includes(node)) nodes.push(node);
  }
  unobserve() {}
  disconnect() {}
}

function Page() {
  const watch = useMediaWatch(true);
  return (
    <MediaWatchContext.Provider value={watch}>
      {POSTS.map((entry) => (
        <PostMedia key={entry.id} entry={entry} label={entry.title} onTap={() => {}} />
      ))}
    </MediaWatchContext.Provider>
  );
}

/** The page at post `at` (-1: at none): that one whole on screen, the others not at all. */
const showPost = (at: number) =>
  act(() => seen(nodes.map((target, i) => ({ target, isIntersecting: i === at, intersectionRatio: i === at ? 1 : 0 }) as unknown as IntersectionObserverEntry), {} as IntersectionObserver));
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const videos = () => [...document.querySelectorAll('video')].map((video) => video.closest('button')?.getAttribute('aria-label'));

beforeEach(() => {
  vi.useFakeTimers();
  nodes.length = 0;
  vi.stubGlobal('IntersectionObserver', StubObserver);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Home’s videos', () => {
  it('ten posts passed at a tenth of a second each start none; the one that stays starts its own', () => {
    render(<Page />);
    for (let i = 0; i < POSTS.length; i += 1) {
      showPost(i);
      pass(100);
      expect(videos(), `at post ${i}`).toEqual([]);
    }
    pass(SETTLE_MS);
    expect(videos()).toEqual(['Game 9']);
  });

  it('the video of a post that leaves stops at once', () => {
    render(<Page />);
    showPost(3);
    pass(SETTLE_MS);
    expect(videos()).toEqual(['Game 3']);
    showPost(4);
    expect(videos()).toEqual([]);
    pass(SETTLE_MS);
    expect(videos()).toEqual(['Game 4']);
  });
});
