import { useContext, type ReactNode } from 'react';
import { HOUSE_NAME } from '@sap/shared';
import type { TeaserCreator, TeaserRow } from '@sap/shared/teasers';
import { PlusIcon } from '../feed/icons';
import { Face } from '../identity/Face';
import type { ReportsStore } from '../moderation/reports';
import { allSeen, TeasersContext, useSeen, type TeaserAccount, type TeaserSeenStore } from './teaserState';
import { useTeasers } from './useTeasers';

/**
 * Part 2, "Teasers": the circles at the start of Home's circles row (the board `HomeB.dc.html`). Each is an `li` for
 * `CirclesRow`'s list (home/HomeCards.tsx), with Home's own circle look (styles/home.css `.circle`):
 * - "Your teaser" first, only for an account that can post one: the account's drawn face with a small plus; a tap opens
 *   the viewer on its own live teasers, or the maker when it has none.
 * - Then each creator with a live teaser (the server's order: followed creators, then Rising ones, then for a new player
 *   the suggested ones, Part 3, which look the same): the coral-to-cyan ring
 *   until all their teasers were seen on this device, then a hairline; a tap opens the viewer at them. Under 16: the drawn
 *   avatar only (the server sends no photo, and `Face` shows none without `adult`).
 */
export const TEASER_CIRCLE_COPY = {
  yours: 'Your teaser',
  make: 'Make a teaser',
  watchMine: (n: number) => (n === 1 ? 'Your teaser, 1 live' : `Your teaser, ${n} live`),
  open: (who: string, n: number) => `${who}: ${n === 1 ? '1 teaser' : `${n} teasers`}, new`,
  seen: (who: string, n: number) => `${who}: ${n === 1 ? '1 teaser' : `${n} teasers`}`,
} as const;

export interface YourTeaserCircleProps {
  account: TeaserAccount;
  mine: readonly TeaserRow[];
  seen: TeaserSeenStore | null;
  onMake: () => void;
  onWatch: () => void;
}

export function YourTeaserCircle({ account, mine, seen: store, onMake, onWatch }: YourTeaserCircleProps) {
  const seen = useSeen(store);
  const live = mine.length > 0;
  const done = !live || allSeen(mine, seen);
  return (
    <li className="circles__item">
      <button
        type="button"
        className="circle circle--yours"
        data-seen={done ? 'true' : undefined}
        data-live={live ? 'true' : undefined}
        data-testid="your-teaser"
        aria-label={live ? TEASER_CIRCLE_COPY.watchMine(mine.length) : TEASER_CIRCLE_COPY.make}
        aria-haspopup="dialog"
        onClick={() => (live ? onWatch() : onMake())}
      >
        <span className={live ? 'circle__ring' : 'circle__ring circle__ring--quiet'}>
          <Face id={account.avatar} size="lg" className="circle__face" />
          {live ? null : (
            <span className="circle__add" aria-hidden="true">
              <PlusIcon width={14} height={14} strokeWidth={3} />
            </span>
          )}
        </span>
        <span className="circle__name" aria-hidden="true">
          {TEASER_CIRCLE_COPY.yours}
        </span>
      </button>
    </li>
  );
}

export interface TeaserCircleProps {
  creator: TeaserCreator;
  seen: TeaserSeenStore | null;
  onOpen: () => void;
}

export function TeaserCircle({ creator, seen: store, onOpen }: TeaserCircleProps) {
  const seen = useSeen(store);
  const done = allSeen(creator.teasers, seen);
  const { person } = creator;
  const who = person.house ? HOUSE_NAME : person.handle;
  const n = creator.teasers.length;
  return (
    <li className="circles__item">
      <button
        type="button"
        className="circle circle--teaser"
        data-seen={done ? 'true' : undefined}
        data-creator={person.handle}
        data-suggested={creator.suggested ? 'true' : undefined}
        data-testid="teaser-circle"
        aria-label={done ? TEASER_CIRCLE_COPY.seen(who, n) : TEASER_CIRCLE_COPY.open(who, n)}
        aria-haspopup="dialog"
        onClick={onOpen}
      >
        <span className="circle__ring">
          <Face id={person.avatar} photo={person.photo} adult={person.adult} size="lg" className="circle__face" />
        </span>
        <span className="circle__name" aria-hidden="true">
          {who}
        </span>
      </button>
    </li>
  );
}

/** The caller's own teasers as the viewer shows them (the account's drawn avatar; no photo needed on one's own). */
export function ownTeaserCreator(account: TeaserAccount, mine: TeaserRow[]): TeaserCreator {
  return { person: { handle: account.handle, avatar: account.avatar ?? null, house: false, adult: account.adult, verified: false, photo: null, name: null }, followed: false, rising: false, suggested: false, teasers: mine };
}

/**
 * The circles for Home's row (`CirclesRow`'s `teasers`), in the spec's order: "Your teaser" (an account that can post
 * one), then each creator with a live teaser as the server orders them (followed creators, then Rising ones, then the
 * suggested ones for a new player). Nothing
 * without the app's teasers (`TeasersContext` null: no server, tests).
 */
export function useTeaserCircles(reports: ReportsStore): ReactNode[] {
  const actions = useContext(TeasersContext);
  const { mine, creators, can } = useTeasers(actions, reports);
  if (!actions) return [];
  const account = actions.account();
  const circles: ReactNode[] = [];
  if (can && account) {
    circles.push(<YourTeaserCircle key="your-teaser" account={account} mine={mine} seen={actions.seen} onMake={() => actions.make()} onWatch={() => actions.view({ creators: [ownTeaserCreator(account, mine)], start: 0 })} />);
  }
  creators.forEach((creator, i) => {
    circles.push(<TeaserCircle key={`teaser:${creator.person.handle}`} creator={creator} seen={actions.seen} onOpen={() => actions.view({ creators, start: i })} />);
  });
  return circles;
}
