import { language, t, tn } from '@sap/shared/i18n';
import { linkAddress } from '@sap/shared/links';
import { APP_NAME, HOUSE_HANDLE, type PlayerTrophies } from '@sap/shared';
import { CalendarIcon, CrownIcon, StarIcon, TrophyIcon } from '../feed/icons';
import { formatCount } from '../social/creators';

/**
 * Small parts the profile and a creator's page share (the Instagram-style profile, 2026-12-09): the verified badge the owner
 * gives by hand (a cyan disc with a check, beside the name or the handle), and the trophies row (crowns held now, all-time
 * bests held now, weekly top-3 finishes, and, 16 and over only, the daily play streak: `public.player_trophies`).
 */
/** The tag beside a creator's name (a player with a published game). */
export const CREATOR_TAG = t('Creator');
export { VERIFIED } from '../identity/VerifiedBadge';
export const TROPHIES_LABEL = t('Trophies');
export const SHARE_PROFILE = t('Share profile');
/** English says "following" for one as for many; French counts it ("1 abonnement"), so its singular has a line of its own. */
export const followingLabel = (n: number): string => (language() === 'en' ? t('following') : tn(n, 'following (one)', 'following'));

/** The link to a player's page as it is shared (`/?creator=<handle>`, and the sharer's language: `social/share.ts`). */
export const pageShareUrl = (handle: string, origin: string = window.location.origin): string => linkAddress({ kind: 'creator', handle }, origin, language());

/** What Share profile hands on: a player's page link, the house account's under its name. */
export function pageShareData(handle: string, origin: string = window.location.origin): { title: string; text: string; url: string } {
  const who = handle === HOUSE_HANDLE ? APP_NAME : `@${handle}`;
  return { title: handle === HOUSE_HANDLE ? APP_NAME : t`${who} on ${APP_NAME}`, text: t`See ${who}’s games on ${APP_NAME}`, url: pageShareUrl(handle, origin) };
}

/** The badge lives in `identity/VerifiedBadge.tsx` since part 4b (the card, the comments and the records show it too). */
export { VerifiedBadge } from '../identity/VerifiedBadge';

/** A trophy's words for its figure. */
export const trophyWords = {
  crowns: (n: number) => tn(n, 'crown', 'crowns'),
  bests: (n: number) => tn(n, 'all-time best', 'all-time bests'),
  podiums: (n: number) => tn(n, 'top-3 week', 'top-3 weeks'),
  streak: (n: number) => tn(n, 'day in a row', 'days in a row'),
} as const;

export interface TrophiesProps {
  trophies: PlayerTrophies;
  testId: string;
}

export function Trophies({ trophies, testId }: TrophiesProps) {
  const items = [
    { id: 'crowns', n: trophies.crowns, icon: <CrownIcon width={18} height={18} />, words: trophyWords.crowns },
    { id: 'bests', n: trophies.bests, icon: <TrophyIcon width={18} height={18} />, words: trophyWords.bests },
    { id: 'podiums', n: trophies.podiums, icon: <StarIcon width={18} height={18} />, words: trophyWords.podiums },
    ...(trophies.streak !== null ? [{ id: 'streak', n: trophies.streak, icon: <CalendarIcon width={18} height={18} />, words: trophyWords.streak }] : []),
  ];
  return (
    <dl className="trophies" aria-label={TROPHIES_LABEL} data-testid={testId}>
      {items.map(({ id, n, icon, words }) => (
        <div key={id} className="trophies__item" data-trophy={id} data-none={n === 0 ? 'true' : undefined}>
          <dt>
            <span className="trophies__icon" aria-hidden="true">
              {icon}
            </span>
            {words(n)}
          </dt>
          <dd>{formatCount(n)}</dd>
        </div>
      ))}
    </dl>
  );
}
