import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { GameRecord, WeekBoard } from '@sap/shared';
import { CrownTag, RecordTag, WeekBoardView } from './RecordTag';

// Part 4b (faces everywhere): the champion's face on the best's pill, the crown pill and the week's board, with the badge.

const PHOTO = `photos/2f1c9a2e-1111-4222-8333-944455556666/${'f'.repeat(64)}.webp`;

describe('the holder’s face on the record and the crown', () => {
  it('the best’s pill: the photo before the handle (16 and over: the server sent it), the badge after it', () => {
    const record: GameRecord = { game: 'hop', score: 1300, holder: { handle: 'sam', avatar: 'star-pink', photo: PHOTO, verified: true, page: true, house: false }, mine: false };
    render(<RecordTag record={record} />);
    const tag = screen.getByTestId('record-tag');
    expect(tag.textContent).toContain('Best · @sam');
    const face = tag.querySelector('.record-tag__avatar');
    expect(face?.getAttribute('data-face')).toBe('photo');
    expect(face?.getAttribute('src')).toContain(PHOTO);
    // The badge right after the handle: "@sam" then the badge then " · 1,300".
    const badge = within(tag).getByTestId('verified');
    expect(badge.previousSibling?.textContent?.endsWith('@sam')).toBe(true);
  });

  it('a teen holder: the drawn avatar, never a photo, no badge without one', () => {
    const record: GameRecord = { game: 'hop', score: 1300, holder: { handle: 'kid', avatar: 'note-ink', page: true, house: false }, mine: false };
    render(<RecordTag record={record} />);
    const tag = screen.getByTestId('record-tag');
    expect(tag.querySelector('[data-face="photo"]')).toBeNull();
    expect(tag.querySelector('[data-avatar="note-ink"]')).not.toBeNull();
    expect(within(tag).queryByTestId('verified')).toBeNull();
  });

  it('the crown pill and the week’s board: the champion’s face and badge; the viewer’s own place none', () => {
    const week: WeekBoard = {
      week: '2026-12-07',
      top: [
        { place: 1, score: 1250, handle: 'kim', avatar: 'wave-pink', photo: PHOTO, verified: true, mine: false },
        { place: 2, score: 1100, handle: null, mine: true },
      ],
      mine: { place: 2, score: 1100 },
    };
    render(<CrownTag week={week} />);
    const crown = screen.getByTestId('crown-tag');
    expect(crown.querySelector('[data-face="photo"]')).not.toBeNull();
    expect(within(crown).getByTestId('verified')).toBeTruthy();
    render(<WeekBoardView week={week} />);
    const [first, second] = screen.getAllByTestId('week-place');
    expect(first?.querySelector('[data-face="photo"]')).not.toBeNull();
    expect(within(first!).getByTestId('verified')).toBeTruthy();
    expect(second?.querySelector('.week-board__avatar')).toBeNull();
  });
});
