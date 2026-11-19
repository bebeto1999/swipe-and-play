import { act, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PersonIcon, SaveIcon } from '../feed/icons';
import { OverlayButton, OverlayIcons, OverlayLink } from './OverlayIcons';

// v1.1 step 1: the small overlay icons that stand in for the top bar where a game owns the screen.

describe('OverlayIcons', () => {
  const feedIcons = (faded: boolean, extra: { inert?: boolean; onSaved?: () => void } = {}) =>
    render(
      <OverlayIcons label="Your games" faded={faded} inert={extra.inert}>
        <OverlayLink label="Saved" icon={<SaveIcon />} href="/?saved=1" onClick={(event) => {
          event.preventDefault();
          extra.onSaved?.();
        }} />
        <OverlayLink label="Profile" icon={<PersonIcon />} href="/?profile=1" />
      </OverlayIcons>,
    );

  it('renders a labelled group of icon links, each named by its word, at the card’s top right', () => {
    feedIcons(false);
    const nav = screen.getByRole('navigation', { name: 'Your games' });
    expect(nav.classList.contains('overlay-icons--end')).toBe(true);
    expect(nav.getAttribute('data-testid')).toBe('overlay-icons');
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual(['Saved', 'Profile']);
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/?saved=1', '/?profile=1']);
    expect(links.every((link) => link.classList.contains('overlay-icon'))).toBe(true);
    expect(links.every((link) => link.textContent === ''), 'icon only: the word is the name, not text over the game').toBe(true);
    expect(links.every((link) => link.querySelector('svg[aria-hidden="true"]') !== null)).toBe(true);
    expect(screen.getByRole('link', { name: 'Profile' })).toBe(links[1]);
  });

  it('shows and takes taps at rest (preview, paused, over)', () => {
    const onSaved = vi.fn();
    feedIcons(false, { onSaved });
    const nav = screen.getByTestId('overlay-icons');
    expect(nav.hasAttribute('data-faded')).toBe(false);
    expect(nav.hasAttribute('inert')).toBe(false);
    act(() => screen.getByRole('link', { name: 'Saved' }).click());
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('in play fades with the card’s chrome and steps aside (inert: the game gets every touch)', () => {
    const view = feedIcons(true);
    const nav = screen.getByTestId('overlay-icons');
    expect(nav.getAttribute('data-faded')).toBe('true');
    expect(nav.hasAttribute('inert')).toBe(true);
    view.rerender(
      <OverlayIcons label="Your games" faded={false}>
        <OverlayLink label="Saved" icon={<SaveIcon />} href="/?saved=1" />
      </OverlayIcons>,
    );
    expect(nav.hasAttribute('data-faded'), 'back when the chrome returns').toBe(false);
    expect(nav.hasAttribute('inert')).toBe(false);
  });

  it('can be unreachable without fading (a sheet over the app)', () => {
    feedIcons(false, { inert: true });
    const nav = screen.getByTestId('overlay-icons');
    expect(nav.hasAttribute('data-faded')).toBe(false);
    expect(nav.hasAttribute('inert')).toBe(true);
  });

  it('a link marks its own screen; a button (an opened game’s Back) sits at the top left', () => {
    const onBack = vi.fn();
    render(
      <>
        <OverlayIcons label="Game" faded={false} align="start" testId="player-overlay">
          <OverlayButton label="Back to the grid" icon={<SaveIcon />} onClick={onBack} />
        </OverlayIcons>
        <OverlayIcons label="Here" faded={false}>
          <OverlayLink label="Saved" icon={<SaveIcon />} href="/?saved=1" current />
        </OverlayIcons>
      </>,
    );
    const player = screen.getByTestId('player-overlay');
    expect(player.classList.contains('overlay-icons--start')).toBe(true);
    const back = within(player).getByRole('button', { name: 'Back to the grid' });
    expect(back.getAttribute('type')).toBe('button');
    act(() => back.click());
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Saved' }).getAttribute('aria-current')).toBe('page');
  });
});
