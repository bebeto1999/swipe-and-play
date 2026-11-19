import type { MouseEvent, ReactNode } from 'react';

/**
 * The overlay icons (v1.1 step 1, `socnobar`): where a game owns the whole screen (the feed, and a game
 * opened from the grid, Saved, the profile or Create's test) there is no top bar; at most two small
 * round icons sit over the top of the card instead, translucent (the dim's 60% ink under a white ring
 * and a white icon, so they read on any game), 44px each, icon only (the word is the accessible name).
 * While the game plays they fade with the card's chrome and are `inert`, so the game gets every touch;
 * they come back when the chrome does (paused, over, preview).
 *
 * One small component on purpose: step 2's tab bar takes the feed's Saved and Profile over and the
 * phone's back gesture an opened game's Back, and then this file and its two uses go (App's feed
 * overlay, `grid/GamePlayer.tsx`). Styles: `styles/shell.css` (`.overlay-icons`, `.overlay-icon`).
 */
export interface OverlayIconsProps {
  /** The group's name for assistive tech (a `nav`). */
  label: string;
  /** The game is in play: the icons fade out and step aside (`inert`). */
  faded: boolean;
  /** Also unreachable without fading (a sheet is over the app). */
  inert?: boolean;
  /** Which top corner of the card: `end` (the feed's Saved and Profile) or `start` (an opened game's Back). */
  align?: 'start' | 'end';
  testId?: string;
  children: ReactNode;
}

export function OverlayIcons({ label, faded, inert = false, align = 'end', testId = 'overlay-icons', children }: OverlayIconsProps) {
  return (
    <nav className={`overlay-icons overlay-icons--${align}`} aria-label={label} data-testid={testId} data-faded={faded ? 'true' : undefined} inert={faded || inert}>
      {children}
    </nav>
  );
}

interface OverlayIconProps {
  /** The accessible name (`aria-label`: the icon says it to a sighted player). */
  label: string;
  /** The icon, drawn in the current colour (`feed/icons.tsx`). */
  icon: ReactNode;
}

export interface OverlayLinkProps extends OverlayIconProps {
  href: string;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  /** This link's screen shows (never on the feed today; kept for a screen that shows the icons). */
  current?: boolean;
}

/** A link among the overlay icons (the feed's Saved and Profile): a real href, so a new tab works. */
export function OverlayLink({ label, icon, href, onClick, current = false }: OverlayLinkProps) {
  return (
    <a className="overlay-icon" href={href} onClick={onClick} aria-label={label} aria-current={current ? 'page' : undefined}>
      {icon}
    </a>
  );
}

export interface OverlayButtonProps extends OverlayIconProps {
  onClick: () => void;
}

/** A button among the overlay icons (an opened game's Back). */
export function OverlayButton({ label, icon, onClick }: OverlayButtonProps) {
  return (
    <button type="button" className="overlay-icon" onClick={onClick} aria-label={label}>
      {icon}
    </button>
  );
}
