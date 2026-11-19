import type { MouseEvent, ReactNode } from 'react';
import { BellIcon, DiscoverIcon, FeedIcon, PersonIcon, PlusIcon } from '../feed/icons';
import { TABS, TAB_BAR_LABEL, TAB_LABELS, type Tab } from './tabs';

/**
 * The bottom tab bar (v1.1 step 2, `soctabs`): Feed, Discover, + Create (dead centre, the app's one
 * standing action: the plus on a pink sticker), Activity, Profile. Each tab is a real link (a new tab
 * opens its URL) with an icon and its short word under it, at least 48px a side, keyboard reachable in
 * the bar's order; the shown tab is `aria-current="page"` and its icon sits in an ink-filled pill (a
 * chosen chip). Two looks: `solid` on the screens that are not a game (paper under a dashed rule, in the
 * shell's flow), `overlay` over a game card (the feed, a game opened from a list): the dim's 60% ink with
 * white icons and words, so the game keeps the whole screen behind it. While a game plays it fades and
 * steps aside (`hidden`: opacity, inert), and it comes back with the Paused or result sticker. Safe-area
 * aware at the bottom. Styles: `styles/shell.css` (`.tabbar`).
 */
export type TabBarVariant = 'solid' | 'overlay';

export interface TabBarProps {
  /** The tab on screen (null: none, nothing marked). */
  current: Tab | null;
  /** A tab's address (the link's `href`). */
  hrefOf: (tab: Tab) => string;
  /** A plain tap or click on a tab (the current one too: the app takes it back to the tab's root). */
  onSelect: (tab: Tab) => void;
  variant?: TabBarVariant;
  /** A game is in play: the bar fades out and is inert (every touch is the game's). */
  hidden?: boolean;
  /** Unreachable without fading (a sheet is over the app). */
  inert?: boolean;
}

const ICONS: Readonly<Record<Tab, ReactNode>> = {
  feed: <FeedIcon width={24} height={24} />,
  discover: <DiscoverIcon width={24} height={24} />,
  create: <PlusIcon width={24} height={24} />,
  activity: <BellIcon width={24} height={24} />,
  profile: <PersonIcon width={24} height={24} />,
};

/** A plain left click (not a new tab or window): the app moves in place. */
const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export function TabBar({ current, hrefOf, onSelect, variant = 'solid', hidden = false, inert = false }: TabBarProps) {
  return (
    <nav className={`tabbar tabbar--${variant}`} aria-label={TAB_BAR_LABEL} data-testid="tab-bar" data-variant={variant} data-hidden={hidden ? 'true' : undefined} inert={hidden || inert}>
      <ul className="tabbar__list" role="list">
        {TABS.map((tab) => (
          <li key={tab} className="tabbar__item">
            <a
              className={tab === 'create' ? 'tabbar__tab tabbar__tab--create' : 'tabbar__tab'}
              href={hrefOf(tab)}
              data-tab={tab}
              aria-current={current === tab ? 'page' : undefined}
              onClick={(event) => {
                if (!isPlainClick(event)) return; // a new tab or window opens the link itself
                event.preventDefault();
                onSelect(tab);
              }}
            >
              <span className="tabbar__pill">{ICONS[tab]}</span>
              <span className="tabbar__label">{TAB_LABELS[tab]}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
