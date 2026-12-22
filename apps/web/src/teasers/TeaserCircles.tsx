import { t, tn } from '@sap/shared/i18n';
import { useContext, type ReactNode } from 'react';
import { HOUSE_AVATAR, HOUSE_HANDLE, HOUSE_NAME } from '@sap/shared';
import type { StoryCreator, StoryRow } from '@sap/shared/teasers';
import { PlusIcon } from '../feed/icons';
import { Face } from '../identity/Face';
import type { ReportsStore } from '../moderation/reports';
import { allSeen, TeasersContext, useSeen, type TeaserAccount, type TeaserSeenStore } from './teaserState';
import { useTeasers } from './useTeasers';

/**
 * Part 2, "Teasers": the circles at the start of Home's circles row (the board `HomeB.dc.html`). Each is an `li` for
 * `CirclesRow`'s list (home/HomeCards.tsx), with Home's own circle look (styles/home.css `.circle`):
 * - "Your story" first, only for an account that can post one: the account's face (its photo at 16 and over, else its drawn avatar) with a small plus; a tap opens
 *   the viewer on its own live stories, or the maker when it has none.
 * - Then each person with a live story (the server's order: followed creators, then Rising ones, then for a new player
 *   the suggested ones, Part 3, which look the same): the coral-to-cyan ring
 *   until all their stories were seen on this device, then a hairline; a tap opens the viewer at them. Under 16: the drawn
 *   avatar only (the server sends no photo, and `Face` shows none without `adult`).
 *
 * Stories (docs/stories.md, 2026-12-11): the words a player reads say "story"; "Your story" shows for every account the
 * server says may post (`can`), with or without a published game.
 */
export const TEASER_CIRCLE_COPY = {
  yours: t('Your story'),
  make: t('New story'),
  watchMine: (n: number) => tn(n, 'Your story, 1 live', 'Your story, {n} live'),
  open: (who: string, n: number) => t`${who}: ${tn(n, '1 story', '{n} stories')}, new`,
  seen: (who: string, n: number) => t`${who}: ${tn(n, '1 story', '{n} stories')}`,
} as const;

export interface YourTeaserCircleProps {
  account: TeaserAccount;
  mine: readonly StoryRow[];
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
          <Face id={account.avatar} photo={account.photo} adult={Boolean(account.photo)} size="lg" className="circle__face" />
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
  creator: StoryCreator;
  seen: TeaserSeenStore | null;
  onOpen: () => void;
}

export function TeaserCircle({ creator, seen: store, onOpen }: TeaserCircleProps) {
  const seen = useSeen(store);
  const done = allSeen(creator.stories, seen);
  const { person } = creator;
  const who = person.house ? HOUSE_NAME : person.handle;
  const n = creator.stories.length;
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

/**
 * The caller's own stories as the viewer shows them (the account's photo at 16 and over, else its drawn avatar). The house
 * account (2026-12-15: its own stories read "swipy", the device's old handle, with the owner's face) shows as everyone
 * else sees it: the house's name and mark, never a photo.
 */
export function ownTeaserCreator(account: TeaserAccount, mine: StoryRow[]): StoryCreator {
  const house = account.handle === HOUSE_HANDLE;
  const person = house
    ? { handle: HOUSE_HANDLE, avatar: HOUSE_AVATAR, house: true, adult: true, verified: false, photo: null, name: HOUSE_NAME }
    : { handle: account.handle, avatar: account.avatar ?? null, house: false, adult: account.adult || Boolean(account.photo), verified: false, photo: account.photo ?? null, name: null };
  return { person, followed: false, rising: false, suggested: false, stories: mine };
}

/**
 * The circles for Home's row (`CirclesRow`'s `teasers`), in the spec's order: "Your story" (an account that can post
 * one), then each person with a live story as the server orders them (followed creators, then Rising ones, then the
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
