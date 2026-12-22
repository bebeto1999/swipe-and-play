import { t } from '@sap/shared/i18n';
import { useContext, useEffect, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { HOUSE_HANDLE, HOUSE_NAME } from '@sap/shared';
import type { StoryCreator } from '@sap/shared/teasers';
import { allSeen, firstUnseen, TeasersContext, useSeen } from './teaserState';

/**
 * Stories everywhere (the owner, 2026-12-16: "the same thing as Instagram where clicking a profile will lead you to the
 * profile story no matter where it is (comment or the profile page)"). A face of a person with a live story wears the
 * story ring (coral-to-cyan while one is not seen on this device, then grey, as Home's circles), and a tap on the face
 * opens their stories at the first one not seen. A face without a story stays as it was: no ring, its old tap.
 *
 * Where the face is not a control (a comment, a creator's page, the week's player) the ring is a button. Where the face
 * sits in a link or a button (a card's creator line, a post's head, the end card, a search row) the ring is a span: a tap
 * on the face opens the stories, a tap on the name still opens the page, and the keyboard keeps the link (the page's big
 * face is a button there).
 */
export const STORY_RING_COPY = {
  open: (who: string) => t`View ${who}’s story`,
} as const;

/** How a face's person is named to a screen reader. */
export const storyWho = (handle: string): string => (handle === HOUSE_HANDLE ? HOUSE_NAME : `@${handle}`);

export interface StoryRingState {
  creator: StoryCreator;
  /** Every story of theirs was seen on this device: the grey ring. */
  seen: boolean;
  open(): void;
}

const none = () => () => undefined;
const zero = () => 0;

/** The person's live stories for a face of theirs (null: no ring, or no stories here). */
export function useStoryRing(handle: string | null | undefined): StoryRingState | null {
  const actions = useContext(TeasersContext);
  const rings = actions?.rings ?? null;
  const key = handle ? handle.trim().toLowerCase() : '';
  useSyncExternalStore(rings ? rings.subscribe : none, rings ? rings.version : zero, rings ? rings.version : zero);
  const seenStore = useSeen(actions?.seen ?? null);
  useEffect(() => {
    if (rings && key) rings.want(key);
  }, [rings, key]);
  if (!actions || !rings || !key) return null;
  const creator = rings.get(key);
  if (!creator) return null;
  return {
    creator,
    seen: allSeen(creator.stories, seenStore),
    open: () => actions.view({ creators: [creator], start: firstUnseen(creator, seenStore) }),
  };
}

export interface StoryFaceProps {
  /** The face's person; none: the face alone. */
  handle: string | null | undefined;
  /** The face sits in a link or a button: the ring is a span that takes the tap from it. */
  inside?: boolean;
  /** The ring's weight: `lg` for the faces of 72px and over. */
  size?: 'sm' | 'lg';
  className?: string;
  children: ReactNode;
}

/** A face (the `children`) in its story ring when its person has a live story; else the face alone, untouched. */
export function StoryFace({ handle, inside = false, size = 'sm', className, children }: StoryFaceProps) {
  const ring = useStoryRing(handle);
  if (!ring || !handle) return <>{children}</>;
  const classes = `story-ring story-ring--${size}${className ? ` ${className}` : ''}`;
  const seen = ring.seen ? 'true' : undefined;
  if (inside) {
    const take = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      ring.open();
    };
    return (
      <span className={classes} data-seen={seen} data-testid="story-ring" data-story-of={handle} onClick={take}>
        {children}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={classes}
      data-seen={seen}
      data-testid="story-ring"
      data-story-of={handle}
      aria-label={STORY_RING_COPY.open(storyWho(handle))}
      aria-haspopup="dialog"
      onClick={(event) => {
        event.stopPropagation();
        ring.open();
      }}
    >
      {children}
    </button>
  );
}

export interface ProfileFaceProps {
  /** The page's person; none: no ring (a hidden creator, a guest). */
  handle: string | null | undefined;
  /** The page's own ring box (`creator__face`, `profile__face`): its coral-to-cyan edge now says "a live story". */
  className: string;
  children: ReactNode;
}

/**
 * A page's big face (a creator's page, the player's own profile). As on Instagram the ring around it is the story's: the
 * coral-to-cyan edge while a story is not seen here, grey once all are, none without a story; with one the face is a
 * button that opens the stories.
 */
export function ProfileFace({ handle, className, children }: ProfileFaceProps) {
  const ring = useStoryRing(handle);
  if (!ring || !handle) return <span className={className}>{children}</span>;
  return (
    <button
      type="button"
      className={`${className} profile-story`}
      data-story={ring.seen ? 'seen' : 'new'}
      data-testid="story-ring"
      data-story-of={handle}
      aria-label={STORY_RING_COPY.open(storyWho(handle))}
      aria-haspopup="dialog"
      onClick={ring.open}
    >
      {children}
    </button>
  );
}
