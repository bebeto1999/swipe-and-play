import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoryCreator, StoryRow } from '@sap/shared/teasers';
import { HOUSE_HANDLE, HOUSE_NAME } from '@sap/shared';
import { ProfileFace, STORY_RING_COPY, StoryFace, storyWho } from './StoryRing';
import { RING_GATHER_MS, storyRingStore } from './storyRings';
import { TeasersContext, teaserSeenStore, type TeaserActions, type TeaserSeenStore } from './teaserState';
import type { TeasersSource } from './teaserSource';

const row = (id: string): StoryRow => ({ id, kind: 'video', source: 'run', game: null, title: null, sticker: null, best: null, caption: null, video: 'v', poster: 'p', picture: null, face: false, at: '2026-12-16T10:00:00Z', until: '2099-12-17T10:00:00Z', mine: false });
const kofi: StoryCreator = { person: { handle: 'kofi', avatar: 'a1', house: false, adult: true, verified: false, photo: null, name: null }, followed: false, rising: false, suggested: false, stories: [row('k1'), row('k2')] };

function actionsWith(seen: TeaserSeenStore, view: TeaserActions['view']): TeaserActions {
  const rings = storyRingStore(async (handles) => (handles.includes('kofi') ? [kofi] : []));
  return { source: {} as TeasersSource, account: () => null, make: () => undefined, view, seen, version: 0, rings };
}

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

describe('stories everywhere: a face opens its person’s story (the owner, 2026-12-16)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('the words: "View @kofi’s story", the house by its name', () => {
    expect(STORY_RING_COPY.open(storyWho('kofi'))).toBe('View @kofi’s story');
    expect(storyWho(HOUSE_HANDLE)).toBe(HOUSE_NAME);
  });

  it('without the app’s stories, or for a person with none, the face alone (no ring, no button)', async () => {
    const { container, rerender } = render(
      <StoryFace handle="kofi">
        <i data-testid="face" />
      </StoryFace>,
    );
    expect(screen.queryByTestId('story-ring')).toBeNull();
    expect(container.firstElementChild?.getAttribute('data-testid')).toBe('face');
    const actions = actionsWith(teaserSeenStore(memory()), vi.fn());
    rerender(
      <TeasersContext.Provider value={actions}>
        <StoryFace handle="ama">
          <i data-testid="face" />
        </StoryFace>
      </TeasersContext.Provider>,
    );
    await act(() => vi.advanceTimersByTimeAsync(RING_GATHER_MS));
    expect(screen.queryByTestId('story-ring')).toBeNull();
    expect(screen.getByTestId('face')).toBeTruthy();
  });

  it('a person with a live story: the ring is a button that opens their stories at the first not seen, then turns grey', async () => {
    const seen = teaserSeenStore(memory());
    const view = vi.fn();
    render(
      <TeasersContext.Provider value={actionsWith(seen, view)}>
        <StoryFace handle="kofi">
          <i data-testid="face" />
        </StoryFace>
      </TeasersContext.Provider>,
    );
    await act(() => vi.advanceTimersByTimeAsync(RING_GATHER_MS));
    const ring = screen.getByTestId('story-ring');
    expect(ring.tagName).toBe('BUTTON');
    expect(ring.getAttribute('aria-label')).toBe('View @kofi’s story');
    expect(ring.getAttribute('data-seen')).toBeNull();
    expect(ring.querySelector('[data-testid="face"]')).not.toBeNull();
    act(() => seen.mark('k1'));
    fireEvent.click(ring);
    expect(view).toHaveBeenCalledWith({ creators: [kofi], start: 1 });
    act(() => seen.mark('k2'));
    expect(screen.getByTestId('story-ring').getAttribute('data-seen')).toBe('true');
  });

  it('inside a link the ring takes the tap (the stories open, the link does not go), and the name keeps the link', async () => {
    const view = vi.fn();
    const go = vi.fn((event: { preventDefault(): void }) => event.preventDefault());
    render(
      <TeasersContext.Provider value={actionsWith(teaserSeenStore(memory()), view)}>
        <a href="/?creator=kofi" onClick={go}>
          <StoryFace handle="kofi" inside>
            <i data-testid="face" />
          </StoryFace>
          <span data-testid="name">@kofi</span>
        </a>
      </TeasersContext.Provider>,
    );
    await act(() => vi.advanceTimersByTimeAsync(RING_GATHER_MS));
    const ring = screen.getByTestId('story-ring');
    expect(ring.tagName).toBe('SPAN');
    expect(ring.closest('a')).not.toBeNull();
    fireEvent.click(screen.getByTestId('face'));
    expect(view).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('name'));
    expect(go).toHaveBeenCalledTimes(1);
    expect(view).toHaveBeenCalledTimes(1);
  });

  it('a page’s big face: its ring box only with a story (a button then), none without', async () => {
    const view = vi.fn();
    const actions = actionsWith(teaserSeenStore(memory()), view);
    const { rerender } = render(
      <TeasersContext.Provider value={actions}>
        <ProfileFace handle="ama" className="creator__face">
          <i />
        </ProfileFace>
      </TeasersContext.Provider>,
    );
    await act(() => vi.advanceTimersByTimeAsync(RING_GATHER_MS));
    const plain = document.querySelector('.creator__face');
    expect(plain?.tagName).toBe('SPAN');
    expect(plain?.getAttribute('data-story')).toBeNull();
    rerender(
      <TeasersContext.Provider value={actions}>
        <ProfileFace handle="kofi" className="creator__face">
          <i />
        </ProfileFace>
      </TeasersContext.Provider>,
    );
    await act(() => vi.advanceTimersByTimeAsync(RING_GATHER_MS));
    const face = screen.getByTestId('story-ring');
    expect(face.tagName).toBe('BUTTON');
    expect(face.className).toContain('creator__face');
    expect(face.getAttribute('data-story')).toBe('new');
    fireEvent.click(face);
    expect(view).toHaveBeenCalledWith({ creators: [kofi], start: 0 });
  });
});
