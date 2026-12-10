import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TeaserCreator, TeaserRow } from '@sap/shared/teasers';
import { TEASER_CIRCLE_COPY, TeaserCircle, YourTeaserCircle } from './TeaserCircles';
import { teaserSeenStore } from './teaserState';

const row = (id: string): TeaserRow => ({ id, game: 'g', title: 'G', sticker: null, best: null, video: 'v', poster: 'p', face: false, at: '2026-12-10T10:00:00Z', until: '2026-12-11T10:00:00Z', mine: false });

describe('the teasers’ circles (Part 2)', () => {
  it('"Your teaser": a plus and the maker while none is live; the viewer once one is', () => {
    const onMake = vi.fn();
    const onWatch = vi.fn();
    const { rerender } = render(
      <ul>
        <YourTeaserCircle account={{ handle: 'me', adult: true, avatar: 'a1' }} mine={[]} seen={null} onMake={onMake} onWatch={onWatch} />
      </ul>,
    );
    const button = screen.getByTestId('your-teaser');
    expect(button.getAttribute('aria-label')).toBe(TEASER_CIRCLE_COPY.make);
    expect(button.querySelector('.circle__add')).not.toBeNull();
    fireEvent.click(button);
    expect(onMake).toHaveBeenCalled();
    rerender(
      <ul>
        <YourTeaserCircle account={{ handle: 'me', adult: true }} mine={[row('m1')]} seen={null} onMake={onMake} onWatch={onWatch} />
      </ul>,
    );
    expect(screen.getByTestId('your-teaser').getAttribute('aria-label')).toBe('Your teaser, 1 live');
    expect(screen.getByTestId('your-teaser').querySelector('.circle__add')).toBeNull();
    fireEvent.click(screen.getByTestId('your-teaser'));
    expect(onWatch).toHaveBeenCalled();
  });

  it('a creator’s circle keeps its ring until every teaser of theirs was seen here', () => {
    const seen = teaserSeenStore(null);
    const creator: TeaserCreator = { person: { handle: 'ana', avatar: 'a2', house: false, adult: false, verified: false, photo: null, name: null }, followed: true, rising: false, suggested: false, teasers: [row('1'), row('2')] };
    const onOpen = vi.fn();
    render(
      <ul>
        <TeaserCircle creator={creator} seen={seen} onOpen={onOpen} />
      </ul>,
    );
    const button = screen.getByTestId('teaser-circle');
    expect(button.getAttribute('data-seen')).toBeNull();
    expect(button.getAttribute('aria-label')).toBe('ana: 2 teasers, new');
    expect(button.querySelector('img.face__photo'), 'a teen: the drawn avatar only').toBeNull();
    act(() => seen.mark('1'));
    expect(button.getAttribute('data-seen')).toBeNull();
    act(() => seen.mark('2'));
    expect(button.getAttribute('data-seen')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('ana: 2 teasers');
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalled();
  });
});
