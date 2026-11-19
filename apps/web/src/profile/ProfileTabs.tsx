import type { MouseEvent } from 'react';

/**
 * The Profile tab's sub-tabs (v1.1 step 2, `soctabs`): the tab holds the player's profile (Played: the
 * history, bests and challenges of step 30 and 31) and their Saved list (step 29's screen, with its
 * Saved and Liked chips), side by side like a social app's profile tabs. Two links in the row where the
 * "Back to the feed" bar was: the Controls' chips (a 2px inset ink rule, 44px; the one shown ink-filled,
 * `aria-current="page"`); a plain tap swaps the screen in place (siblings in one tab: no history entry),
 * a new tab opens the link. Settings stays an entry on the profile. Styles: `styles/shell.css`
 * (`.subtabs`).
 */
export type ProfileSubTab = 'played' | 'saved';

export const PROFILE_SUBTABS: readonly { id: ProfileSubTab; label: string }[] = [
  { id: 'played', label: 'Played' },
  { id: 'saved', label: 'Saved' },
];

/** The row's name for assistive tech. */
export const PROFILE_TABS_LABEL = 'Your profile';

export interface ProfileTabsProps {
  current: ProfileSubTab;
  /** A sub-tab's address (`/?profile=1`, `/?saved=1`). */
  hrefOf: (id: ProfileSubTab) => string;
  onSelect: (id: ProfileSubTab) => void;
}

const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export function ProfileTabs({ current, hrefOf, onSelect }: ProfileTabsProps) {
  return (
    <nav className="subtabs" aria-label={PROFILE_TABS_LABEL} data-testid="profile-tabs">
      {PROFILE_SUBTABS.map(({ id, label }) => (
        <a
          key={id}
          className="subtabs__chip"
          href={hrefOf(id)}
          data-subtab={id}
          aria-current={current === id ? 'page' : undefined}
          onClick={(event) => {
            if (!isPlainClick(event)) return;
            event.preventDefault();
            if (current !== id) onSelect(id);
          }}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}
