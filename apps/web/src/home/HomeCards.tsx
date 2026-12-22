import { t, tn } from '@sap/shared/i18n';
import type { MouseEvent, ReactNode } from 'react';
import { Face } from '../identity/Face';
import { StoryFace } from '../teasers/StoryRing';
import { VerifiedBadge } from '../profile/ProfileBits';
import { FollowPill, creatorHref, type CreatorActions } from '../social/CreatorLine';
import type { Circle } from './homeOrder';
import type { HomePerson, RisingCreator, WeekPlayer } from './homeSource';
import { personLabel } from './HomePost';

/**
 * Home's people (part 4a): the circles row at the top (stories), the Rising creators card and the Player of the week card.
 * Every number on them is the server's real one; a teen's entry shows the handle and the drawn avatar only, and no count.
 */
export const HOME_PEOPLE_COPY = {
  circles: t('New from people you follow'),
  circleOpen: (who: string, title: string) => t`${who}: ${title}, new`,
  circleSeen: (who: string, title: string) => t`${who}: ${title}`,
  rising: t('Rising creators'),
  risingLine: t('Most new followers and plays this week'),
  risingFollowers: (n: number) => tn(n, '+{n} follower this week', '+{n} followers this week'),
  risingPlays: (n: number) => tn(n, '{n} play this week', '{n} plays this week'),
  risingTeen: t('Rising this week'),
  week: t('Player of the week'),
  crowns: (n: number) => tn(n, '{n} crown this week', '{n} crowns this week'),
  improved: (n: number) => tn(n, '{n} more than last week', '{n} more than last week'),
  seeProfile: t('See profile'),
} as const;

const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** A rising creator's one line: their new followers, else their plays (a teen: no figure). */
export function risingReason(person: RisingCreator): string {
  if (!person.adult) return HOME_PEOPLE_COPY.risingTeen;
  if (person.followers && person.followers > 0) return HOME_PEOPLE_COPY.risingFollowers(person.followers);
  if (person.plays && person.plays > 0) return HOME_PEOPLE_COPY.risingPlays(person.plays);
  return HOME_PEOPLE_COPY.risingTeen;
}

/** A person's link to their page (a plain click opens it in place). */
function PersonLink({ person, actions, className, children }: { person: HomePerson; actions: CreatorActions | null; className: string; children: ReactNode }) {
  return (
    <a
      className={className}
      href={creatorHref(person.handle)}
      onClick={(event) => {
        if (!actions || !isPlainClick(event)) return;
        event.preventDefault();
        actions.open(person.handle);
      }}
    >
      {children}
    </a>
  );
}

export interface CirclesRowProps {
  circles: readonly Circle[];
  /** Shown when there is no circle: Rising creators as circles (their page on a tap). */
  rising: readonly RisingCreator[];
  /** Whether this device opened a circle (its ring goes quiet). */
  seen: (circle: Circle) => boolean;
  onOpen: (circle: Circle) => void;
  actions: CreatorActions | null;
  /**
   * Part 2, "Teasers" (stories since 2026-12-11): their circles (`teasers/TeaserCircles.tsx` `useTeaserCircles`: "Your
   * story", then the people with a live story), each an `li`, first in the row; today's circles come after them.
   */
  teasers?: readonly ReactNode[];
}

/** The top row: followed creators with a new game (a coral-to-cyan ring until opened here), else Rising creators. */
export function CirclesRow({ circles, rising, seen, onOpen, actions, teasers = [] }: CirclesRowProps) {
  if (circles.length > 0 || teasers.length > 0) {
    return (
      <section className="circles" aria-label={HOME_PEOPLE_COPY.circles} data-testid="circles">
        <ul className="circles__list" role="list">
          {teasers}
          {circles.map((circle) => {
            const done = seen(circle);
            const who = personLabel(circle.person);
            return (
              <li key={circle.person.handle} className="circles__item">
                <button type="button" className="circle" data-seen={done ? 'true' : undefined} data-testid="circle" aria-label={done ? HOME_PEOPLE_COPY.circleSeen(who, circle.entry.title) : HOME_PEOPLE_COPY.circleOpen(who, circle.entry.title)} onClick={() => onOpen(circle)}>
                  <span className="circle__ring">
                    <Face id={circle.person.avatar} photo={circle.person.photo} adult={circle.person.adult} size="lg" className="circle__face" />
                  </span>
                  <span className="circle__name" aria-hidden="true">
                    {who}
                  </span>
                </button>
              </li>
            );
          })}
          {/* Part 2: teasers but no circle of today's: the Rising creators still follow, as the row without teasers shows them. */}
          {circles.length === 0
            ? rising.map((person) => (
                <li key={`rising:${person.handle}`} className="circles__item">
                  <PersonLink person={person} actions={actions} className="circle circle--person">
                    <span className="circle__ring circle__ring--quiet">
                      <Face id={person.avatar} photo={person.photo} adult={person.adult} size="lg" className="circle__face" />
                    </span>
                    <span className="circle__name">{personLabel(person)}</span>
                  </PersonLink>
                </li>
              ))
            : null}
        </ul>
      </section>
    );
  }
  if (rising.length === 0) return null;
  return (
    <section className="circles circles--rising" aria-labelledby="circles-rising" data-testid="circles-rising">
      <h2 className="circles__head" id="circles-rising">
        {HOME_PEOPLE_COPY.rising}
      </h2>
      <ul className="circles__list" role="list">
        {rising.map((person) => (
          <li key={person.handle} className="circles__item">
            <PersonLink person={person} actions={actions} className="circle circle--person">
              <span className="circle__ring circle__ring--quiet">
                <Face id={person.avatar} photo={person.photo} adult={person.adult} size="lg" className="circle__face" />
              </span>
              <span className="circle__name">{personLabel(person)}</span>
            </PersonLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The card between posts: Rising creators side by side, each with their reason and Follow. */
export function RisingCard({ rising, actions }: { rising: readonly RisingCreator[]; actions: CreatorActions | null }) {
  if (rising.length === 0) return null;
  return (
    <section className="home-card" aria-labelledby="home-rising" data-testid="rising-card">
      <div className="home-card__head">
        <h2 className="home-card__title" id="home-rising">
          {HOME_PEOPLE_COPY.rising}
        </h2>
        <p className="home-card__line">{HOME_PEOPLE_COPY.risingLine}</p>
      </div>
      <ul className="rising" role="list">
        {rising.map((person) => (
          <li key={person.handle} className="rising__item" data-testid="rising-person">
            <PersonLink person={person} actions={actions} className="rising__who">
              <Face id={person.avatar} photo={person.photo} adult={person.adult} size="lg" />
              <span className="rising__handle">
                <span className="rising__handle-text">{personLabel(person)}</span>
                {person.verified ? <VerifiedBadge /> : null}
              </span>
              <span className="rising__reason">{risingReason(person)}</span>
            </PersonLink>
            {actions && actions.account?.handle !== person.handle ? <FollowPill handle={person.handle} actions={actions} className="rising__follow" /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The card between posts: the Player of the week, their crowns, and their page. */
export function WeekPlayerCard({ player, actions }: { player: WeekPlayer; actions: CreatorActions | null }) {
  return (
    <section className="home-card home-card--week" aria-labelledby="home-week" data-testid="week-card">
      <h2 className="home-card__title" id="home-week">
        {HOME_PEOPLE_COPY.week}
      </h2>
      <div className="week">
        <StoryFace handle={player.handle} size="lg" className="week__ring">
          <Face id={player.avatar} photo={player.photo} adult={player.adult} size="xl" className="week__face" />
        </StoryFace>
        <div className="week__body">
          <p className="week__handle">
            <span>{personLabel(player)}</span>
            {player.verified ? <VerifiedBadge /> : null}
          </p>
          <p className="week__crowns">{HOME_PEOPLE_COPY.crowns(player.crowns)}</p>
          {player.improved > 0 ? <p className="week__line">{HOME_PEOPLE_COPY.improved(player.improved)}</p> : null}
        </div>
      </div>
      <PersonLink person={player} actions={actions} className="btn btn--ghost week__see">
        {HOME_PEOPLE_COPY.seeProfile}
      </PersonLink>
    </section>
  );
}
