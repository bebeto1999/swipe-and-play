import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProfileTabs } from '../profile/ProfileTabs';
import { SubBack } from './SubBack';
import { TabBar } from './TabBar';
import type { Tab } from './tabs';

const hrefOf = (tab: Tab) => (tab === 'feed' ? '/' : `/?${tab}=1`);

describe('TabBar (v1.1 step 2)', () => {
  it('renders five links with their short words under icons (no emoji), Create in the middle as the pink sticker, the current tab marked', () => {
    render(<TabBar current="activity" hrefOf={hrefOf} onSelect={() => undefined} />);
    const bar = screen.getByRole('navigation', { name: 'Main' });
    expect(bar.getAttribute('data-testid')).toBe('tab-bar');
    const links = within(bar).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Feed', 'Discover', 'Create', 'Activity', 'Profile']);
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/', '/?discover=1', '/?create=1', '/?activity=1', '/?profile=1']);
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
    const discover = screen.getByRole('link', { name: 'Discover' });
    const plain = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    act(() => void discover.dispatchEvent(plain));
    expect(plain.defaultPrevented).toBe(true);
    expect(onSelect).toHaveBeenLastCalledWith('discover');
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

describe('the Profile tab’s sub-tabs and a screen’s way back (v1.1 step 2)', () => {
  it('Played and Saved as two chip links, the shown one marked; a tap on the other swaps it, the shown one does nothing', () => {
    const onSelect = vi.fn();
    render(<ProfileTabs current="played" hrefOf={(id) => (id === 'saved' ? '/?saved=1' : '/?profile=1')} onSelect={onSelect} />);
    const nav = screen.getByRole('navigation', { name: 'Your profile' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => [l.textContent, l.getAttribute('href'), l.getAttribute('aria-current')])).toEqual([
      ['Played', '/?profile=1', 'page'],
      ['Saved', '/?saved=1', null],
    ]);
    act(() => links[0]!.click());
    expect(onSelect).not.toHaveBeenCalled();
    act(() => links[1]!.click());
    expect(onSelect).toHaveBeenCalledWith('saved');
  });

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
