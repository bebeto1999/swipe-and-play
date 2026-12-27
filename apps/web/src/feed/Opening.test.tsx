import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OPENING_GUESS_MS, OPENING_KNOWN_MS, Opening, openingReason } from './Opening';

const nav = (onLine: boolean, effectiveType?: string) => ({ onLine, connection: effectiveType ? { effectiveType } : undefined }) as unknown as Navigator;

describe('the loading ring', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('says why only after a wait: a fact when the phone knows, a "may" when it does not', () => {
    expect(openingReason(nav(true, '3g'), 0)).toBeNull();
    expect(openingReason(nav(false), OPENING_KNOWN_MS)).toBe('You’re offline. Connect to open this game.');
    expect(openingReason(nav(true, '3g'), OPENING_KNOWN_MS)).toBe('Your connection is slow. The game is on its way.');
    expect(openingReason(nav(true, '4g'), OPENING_KNOWN_MS), 'a good line: wait before guessing').toBeNull();
    expect(openingReason(nav(true), OPENING_GUESS_MS), 'an iPhone says nothing about its line').toBe('This is taking a while. Your connection may be slow.');
  });

  it('turns alone, then the line comes under it', () => {
    vi.useFakeTimers();
    render(<Opening />);
    expect(screen.getByTestId('opening').textContent).toBe('Loading the game');
    act(() => void vi.advanceTimersByTime(OPENING_GUESS_MS));
    expect(screen.getByTestId('opening-why').textContent).toBe('This is taking a while. Your connection may be slow.');
  });
});
