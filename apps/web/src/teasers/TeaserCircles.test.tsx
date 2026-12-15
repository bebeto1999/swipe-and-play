import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { StoryCreator, StoryRow } from '@sap/shared/teasers';
import { TEASER_CIRCLE_COPY, TeaserCircle, YourTeaserCircle, ownTeaserCreator } from './TeaserCircles';
import { teaserSeenStore } from './teaserState';

const row = (id: string): StoryRow => ({ id, kind: 'video', source: 'run', game: 'g', title: 'G', sticker: null, best: null, caption: null, video: 'v', poster: 'p', picture: null, face: false, at: '2026-12-10T10:00:00Z', until: '2026-12-11T10:00:00Z', mine: false });

describe('the teasers’ circles (Part 2)', () => {
  it('"Your story": a plus and the maker while none is live; the viewer once one is', () => {
    const onMake = vi.fn();
    const onWatch = vi.fn();
    const { rerender } = render(
      <ul>
        <YourTeaserCircle account={{ handle: 'me', adult: true, avatar: 'a1' }} mine={[]} seen={null} onMake={onMake} onWatch={onWatch} />
      </ul>,
    );
    const button = screen.getByTestId('your-teaser');
    expect(button.getAttribute('aria-label')).toBe(TEASER_CIRCLE_COPY.make);
    expect(TEASER_CIRCLE_COPY.make).toBe('New story');
    expect(button.textContent).toContain('Your story');
    expect(button.querySelector('.circle__add')).not.toBeNull();
    fireEvent.click(button);
    expect(onMake).toHaveBeenCalled();
    rerender(
      <ul>
        <YourTeaserCircle account={{ handle: 'me', adult: true }} mine={[row('m1')]} seen={null} onMake={onMake} onWatch={onWatch} />
      </ul>,
    );
    expect(screen.getByTestId('your-teaser').getAttribute('aria-label')).toBe('Your story, 1 live');
    expect(screen.getByTestId('your-teaser').querySelector('.circle__add')).toBeNull();
    fireEvent.click(screen.getByTestId('your-teaser'));
    expect(onWatch).toHaveBeenCalled();
  });

  it('"Your story" shows the account’s photo when it has one, else its drawn avatar (owner feedback 2026-12-11)', () => {
    const photo = 'photos/00000000-0000-4000-8000-000000000001/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.webp';
    const { rerender } = render(
      <ul>
        <YourTeaserCircle account={{ handle: 'me', adult: true, avatar: 'a1', photo }} mine={[]} seen={null} onMake={() => undefined} onWatch={() => undefined} />
      </ul>,
    );
    const img = screen.getByTestId('your-teaser').querySelector('img[data-face="photo"]');
    expect(img?.getAttribute('src')).toContain(photo);
    rerender(
      <ul>
        <YourTeaserCircle account={{ handle: 'me', adult: true, avatar: 'a1' }} mine={[]} seen={null} onMake={() => undefined} onWatch={() => undefined} />
      </ul>,
    );
    expect(screen.getByTestId('your-teaser').querySelector('img[data-face="photo"]')).toBeNull();
  });

  it('one’s own stories open in the viewer with one’s photo', () => {
    const photo = 'photos/00000000-0000-4000-8000-000000000001/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.webp';
    expect(ownTeaserCreator({ handle: 'me', adult: true, avatar: 'a1', photo }, []).person).toMatchObject({ handle: 'me', avatar: 'a1', photo, adult: true });
    expect(ownTeaserCreator({ handle: 'me', adult: true, avatar: 'a1' }, []).person.photo).toBeNull();
    expect(ownTeaserCreator({ handle: 'me', adult: true }, [row('m1')]).stories.map((story) => story.id)).toEqual(['m1']);
  });

  it('the house account’s own stories show as the house: its name and mark, never the owner’s photo', () => {
    const photo = 'photos/00000000-0000-4000-8000-000000000001/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.webp';
    expect(ownTeaserCreator({ handle: 'swipeandplay', adult: true, avatar: 'a1', photo }, []).person).toEqual({ handle: 'swipeandplay', avatar: 'mark', house: true, adult: true, verified: false, photo: null, name: 'Swipe And Play' });
  });

  it('a person’s circle keeps its ring until every story of theirs was seen here', () => {
    const seen = teaserSeenStore(null);
    const creator: StoryCreator = { person: { handle: 'ana', avatar: 'a2', house: false, adult: false, verified: false, photo: null, name: null }, followed: true, rising: false, suggested: false, stories: [row('1'), row('2')] };
    const onOpen = vi.fn();
    render(
      <ul>
        <TeaserCircle creator={creator} seen={seen} onOpen={onOpen} />
      </ul>,
    );
    const button = screen.getByTestId('teaser-circle');
    expect(button.getAttribute('data-seen')).toBeNull();
    expect(button.getAttribute('aria-label')).toBe('ana: 2 stories, new');
    expect(button.querySelector('img.face__photo'), 'a teen: the drawn avatar only').toBeNull();
    act(() => seen.mark('1'));
    expect(button.getAttribute('data-seen')).toBeNull();
    act(() => seen.mark('2'));
    expect(button.getAttribute('data-seen')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('ana: 2 stories');
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalled();
  });
});
