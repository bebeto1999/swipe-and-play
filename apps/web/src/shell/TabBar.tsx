import type { MouseEvent, ReactNode } from 'react';
import { BellIcon, FeedIcon, PersonIcon, PlusIcon } from '../feed/icons';
import { HomeIcon } from '../home/icons';
import { Face } from '../identity/Face';
import { TABS, TAB_BAR_LABEL, TAB_LABELS, type Tab } from './tabs';

/**
 * The bottom tab bar (v1.1 step 2, `soctabs`; Afterglow 2026-12-07; part 4a 2026-12-09): Home (a house, first: where every
 * player lands), Feed, + Create (dead centre, the
 * app's one standing action: a dark plus on a 46x30 coral rounded square, light when current), Activity, Profile (the
 * player's face once they have one: their screened photo at 16 and over, else their drawn avatar, else the person). Each tab is a real link (a new tab opens its URL) with an icon
 * and its short word under it (11px), at least 48px a side, keyboard reachable in the bar's order; the shown tab is
 * `aria-current="page"` and turns full light. Two variants on the same ground: `solid` on the screens that are not a game
 * (in the shell's flow), `overlay` over a game card (the feed, a game opened from a list), fixed over its foot. While a game
 * plays it fades and steps aside (`hidden`: opacity, inert), and it comes back with the Paused or result panel. Safe-area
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
  /** The signed-in player's drawn avatar (its id): the Profile tab wears it. Absent (and no photo): the person icon. */
  avatar?: string;
  /**
   * The signed-in player's screened photo (`photos/<id>/<sha256>.<ext>`), given only when the server says they are 16 or over
   * (`ProfileSource.mine`). It wins over the drawing; one that does not load falls back to it (`Face`).
   */
  photo?: string | null;
}

const ICONS: Readonly<Record<Tab, ReactNode>> = {
  home: <HomeIcon width={24} height={24} />,
  feed: <FeedIcon width={24} height={24} />,
  create: <PlusIcon width={24} height={24} />,
  activity: <BellIcon width={24} height={24} />,
  profile: <PersonIcon width={24} height={24} />,
};

/** A plain left click (not a new tab or window): the app moves in place. */
const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export function TabBar({ current, hrefOf, onSelect, variant = 'solid', hidden = false, inert = false, avatar, photo }: TabBarProps) {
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
              <span className="tabbar__pill">
                {tab === 'profile' && (avatar || photo) ? (
                  <span className="tabbar__avatar" data-testid="tab-avatar">
                    <Face id={avatar} photo={photo} adult={Boolean(photo)} />
                  </span>
                ) : (
                  ICONS[tab]
                )}
              </span>

              {/* Icons alone on screen (2026-12-09 owner: players know these icons); the word stays the link's name for a screen reader. */}
              <span className="tabbar__label visually-hidden">{TAB_LABELS[tab]}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
