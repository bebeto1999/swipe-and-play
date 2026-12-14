import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SubBack } from './SubBack';
import { TabBar } from './TabBar';
import type { Tab } from './tabs';

const hrefOf = (tab: Tab) => (tab === 'home' ? '/' : `/?${tab}=1`);

describe('TabBar (v1.1 step 2; part 4a: Home first)', () => {
  it('the Profile tab wears the player: their photo when given (16 and over), else the drawn avatar, else the person (owner feedback 2026-12-11)', () => {
    const photo = 'photos/00000000-0000-4000-8000-000000000001/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.webp';
    const { rerender } = render(<TabBar current="home" hrefOf={hrefOf} onSelect={() => undefined} avatar="a1" photo={photo} />);
    const img = screen.getByTestId('tab-avatar').querySelector('img');
    expect(img?.getAttribute('data-face')).toBe('photo');
    expect(img?.getAttribute('src')).toContain(photo);
    expect(screen.getByRole('link', { name: 'Profile' }).textContent).toBe('Profile');

    rerender(<TabBar current="home" hrefOf={hrefOf} onSelect={() => undefined} photo={photo} />);
    expect(screen.getByTestId('tab-avatar').querySelector('img[data-face="photo"]')).not.toBeNull();

    rerender(<TabBar current="home" hrefOf={hrefOf} onSelect={() => undefined} avatar="a1" photo={null} />);
    expect(screen.getByTestId('tab-avatar').querySelector('img')).toBeNull();

    rerender(<TabBar current="home" hrefOf={hrefOf} onSelect={() => undefined} />);
    expect(screen.queryByTestId('tab-avatar')).toBeNull();
  });

  it('renders five links with their short words under icons (no emoji), Create in the middle as the pink sticker, the current tab marked', () => {
    render(<TabBar current="activity" hrefOf={hrefOf} onSelect={() => undefined} />);
    const bar = screen.getByRole('navigation', { name: 'Main' });
    expect(bar.getAttribute('data-testid')).toBe('tab-bar');
    const links = within(bar).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Home', 'Feed', 'Create', 'Activity', 'Profile']);
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/', '/?feed=1', '/?create=1', '/?activity=1', '/?profile=1']);
    expect(links[0]?.getAttribute('data-tab')).toBe('home');
    for (const link of links) {
      expect(link.querySelector('svg[aria-hidden="true"]'), `${link.textContent}: a drawn icon`).not.toBeNull();
      expect(link.textContent ?? '').toMatch(/^[A-Za-z]+$/);
    }
    expect(links[2]?.classList.contains('tabbar__tab--create')).toBe(true);
    expect(links.filter((l) => l.classList.contains('tabbar__tab--create'))).toHaveLength(1);
    expect(links.map((l) => l.getAttribute('aria-current'))).toEqual([null, null, null, 'page', null]);
    expect(bar.getAttribute('data-variant')).toBe('solid');
    expect(bar.className).toBe('tabbar tabbar--solid');
  });

  it('a plain tap selects in place (the current tab too: back to its root); a modified click is left to the link (a new tab)', () => {
    const onSelect = vi.fn();
    render(<TabBar current="feed" hrefOf={hrefOf} onSelect={onSelect} />);
    const home = screen.getByRole('link', { name: 'Home' });
    const plain = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    act(() => void home.dispatchEvent(plain));
    expect(plain.defaultPrevented).toBe(true);
    expect(onSelect).toHaveBeenLastCalledWith('home');
    act(() => screen.getByRole('link', { name: 'Feed' }).click());
    expect(onSelect).toHaveBeenLastCalledWith('feed');
    const modified = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true });
    act(() => void screen.getByRole('link', { name: 'Profile' }).dispatchEvent(modified));
    expect(modified.defaultPrevented).toBe(false);
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('is keyboard reachable in the bar’s order (real links, nothing taken out of the Tab order)', () => {
    render(<TabBar current="feed" hrefOf={hrefOf} onSelect={() => undefined} />);
    const links = screen.getAllByRole('link');
    for (const link of links) expect(link.getAttribute('tabindex')).toBeNull();
    links[3]?.focus();
    expect(document.activeElement).toBe(links[3]);
    fireEvent.keyDown(links[3]!, { key: 'Enter' });
  });

  it('over a game card it is the translucent overlay; in play it is hidden and inert (every touch the game’s), and back with the sticker', () => {
    const view = render(<TabBar current="feed" hrefOf={hrefOf} onSelect={() => undefined} variant="overlay" hidden />);
    const bar = screen.getByTestId('tab-bar');
    expect(bar.getAttribute('data-variant')).toBe('overlay');
    expect(bar.classList.contains('tabbar--overlay')).toBe(true);
    expect(bar.getAttribute('data-hidden')).toBe('true');
    expect(bar.hasAttribute('inert')).toBe(true);
    view.rerender(<TabBar current="feed" hrefOf={hrefOf} onSelect={() => undefined} variant="overlay" hidden={false} />);
    expect(bar.hasAttribute('data-hidden')).toBe(false);
    expect(bar.hasAttribute('inert')).toBe(false);
    view.rerender(<TabBar current="feed" hrefOf={hrefOf} onSelect={() => undefined} inert />);
    expect(bar.hasAttribute('inert'), 'a sheet over the app').toBe(true);
    expect(bar.hasAttribute('data-hidden'), 'but not faded').toBe(false);
  });

  it('marks nothing when no tab is on screen', () => {
    render(<TabBar current={null} hrefOf={hrefOf} onSelect={() => undefined} />);
    expect(screen.getAllByRole('link').some((l) => l.hasAttribute('aria-current'))).toBe(false);
  });
});

describe('a screen’s way back (v1.1 step 2; the profile’s sub-tabs became its grid’s tabs on 2026-12-09)', () => {
  it('a screen inside a tab keeps one small round way back, named by the whole sentence, no words on it', () => {
    const onBack = vi.fn();
    render(<SubBack label="Back to your games" onBack={onBack} name="Create" />);
    const back = screen.getByRole('button', { name: 'Back to your games' });
    expect(back.textContent).toBe('');
    expect(back.classList.contains('sub-back__btn')).toBe(true);
    expect(screen.getByRole('navigation', { name: 'Create' }).contains(back)).toBe(true);
    act(() => back.click());
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
