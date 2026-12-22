import { t } from '@sap/shared/i18n';
import { useId } from 'react';

/**
 * Point 5 of the owner's polish plan (2026-12-09): a weekly challenge on the Create tab. Each week names one small thing that
 * makes a game feel good (one tap, a clear goal, juice, a short run), so a beginner has a target that is also a polish lesson.
 * Players are the judges: the games they keep playing become Players' picks (`feed/picks.ts`), with the chip on the card and
 * a place on Discover. No prizes yet (the money parts are not built). The week runs Monday to Sunday, UTC; every device picks
 * the same challenge from the date alone.
 */
export interface Challenge {
  title: string;
  tip: string;
}

export const CHALLENGES: readonly Challenge[] = [
  { title: t('One tap to play'), tip: t('The whole game works with a single tap. Easy to learn, hard to put down.') },
  { title: t('Clear in 5 seconds'), tip: t('A new player knows what to do in the first 5 seconds, without reading.') },
  { title: t('Make it juicy'), tip: t('Every tap answers with a sound, a flash or a little shake.') },
  { title: t('One more try'), tip: t('A run lasts under a minute and the next try is one tap away.') },
  { title: t('Chase the score'), tip: t('The score climbs fast and the best score is worth beating.') },
  { title: t('Getting faster'), tip: t('Start gentle, then speed up a little every few seconds.') },
  { title: t('Tiny puzzle'), tip: t('One small idea, a few levels that each teach something new.') },
  { title: t('Calm game'), tip: t('No timer, soft sounds: a game to relax with.') },
];

export const CHALLENGE_COPY = {
  title: t('This week’s challenge'),
  judges: t('Players decide: games they keep playing become Players’ picks, with a badge and a place on Discover.'),
  daysLeft: (days: number): string => (days <= 1 ? t('Last day') : t`${days} days left`),
};

const DAY_MS = 86_400_000;
/** 1970-01-05 was a Monday: weeks are counted from it. */
const FIRST_MONDAY = 4;

/** The week's challenge and the days left in it (Sunday counts 1), from the UTC date. */
export function challengeOf(now: number = Date.now()): { challenge: Challenge; week: number; daysLeft: number } {
  const day = Math.floor(now / DAY_MS) - FIRST_MONDAY;
  const week = Math.floor(day / 7);
  const index = ((week % CHALLENGES.length) + CHALLENGES.length) % CHALLENGES.length;
  return { challenge: CHALLENGES[index] as Challenge, week, daysLeft: 7 - (((day % 7) + 7) % 7) };
}

export function WeeklyChallenge({ now }: { now?: number }) {
  const titleId = useId();
  const { challenge, week, daysLeft } = challengeOf(now);
  return (
    <section className="create__section create__challenge" aria-labelledby={titleId} data-testid="weekly-challenge" data-week={week}>
      <h3 className="create__section-title" id={titleId}>
        {CHALLENGE_COPY.title}
      </h3>
      <div className="create__challenge-card">
        <p className="create__challenge-head">
          <span className="create__challenge-name" data-testid="weekly-challenge-name">
            {challenge.title}
          </span>
          <span className="create__challenge-days">{CHALLENGE_COPY.daysLeft(daysLeft)}</span>
        </p>
        <p className="create__challenge-tip">{challenge.tip}</p>
        <p className="create__challenge-judges">{CHALLENGE_COPY.judges}</p>
      </div>
    </section>
  );
}
