import { t } from '@sap/shared/i18n';
import { LINK_CREATOR_PARAM } from '@sap/shared/links';
import { createContext, useContext, useRef, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { HOUSE_AVATAR, HOUSE_HANDLE, HOUSE_NAME } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { Avatar } from '../identity/Avatar';
import { Face } from '../identity/Face';
import { StoryFace } from '../teasers/StoryRing';
import { VerifiedBadge } from '../identity/VerifiedBadge';
import { useCreatorFace, type FacesStore } from './faces';
import type { FollowsStore } from './follows';

/**
 * v1.1 step 3: the card's creator line, in place of step 9's grey "by <creator>": the creator's avatar and
 * handle (the house account shows "Swipe And Play" with its mark), a link to the creator page, and the
 * Follow pill. Follow needs an account: a guest's tap opens the Sign in sheet instead; a creator never
 * sees it on their own games; a game by a guest (no handle) shows the name on the card, no link, no pill.
 * The app hands the line what it needs through `CreatorContext` (tests render it without: a link, no pill).
 */
export const CREATOR_PARAM = LINK_CREATOR_PARAM;
export const FOLLOW = t('Follow');
export const FOLLOWING = t('Following');

export interface CreatorActions {
  follows: FollowsStore;
  /** The signed-in account's own handle (no Follow on its games), or null for a guest: Follow asks to sign in. */
  account: { handle?: string } | null;
  /** Opens a creator's page (`?creator=<handle>`). */
  open(handle: string): void;
  /** A guest's Follow: the Sign in sheet. */
  signIn(): void;
}

export const CreatorContext = createContext<CreatorActions | null>(null);

/** A creator page's address (relative, so a new tab opens it). */
export const creatorHref = (handle: string): string => `/?${CREATOR_PARAM}=${encodeURIComponent(handle)}`;

/** The name a creator shows: the house account's name, else "@handle". */
export const creatorLabel = (handle: string): string => (handle === HOUSE_HANDLE ? HOUSE_NAME : `@${handle}`);

const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** Re-renders with the follows store. */
export function useFollows(store: FollowsStore | null | undefined): FollowsStore | null {
  const none = () => () => undefined;
  const zero = () => 0;
  useSyncExternalStore(store ? store.subscribe : none, store ? store.version : zero, store ? store.version : zero);
  return store ?? null;
}

export interface FollowPillProps {
  handle: string;
  actions: CreatorActions;
  className?: string;
}

/** Follow / Following (a toggle); for a guest, a way to sign in. */
export function FollowPill({ handle, actions, className }: FollowPillProps) {
  const follows = useFollows(actions.follows);
  const signedIn = actions.account !== null;
  const on = signedIn && !!follows?.has(handle);
  return (
    <button
      type="button"
      className={`follow-pill${className ? ` ${className}` : ''}`}
      data-testid="follow"
      data-state={signedIn ? (on ? 'on' : 'off') : 'guest'}
      aria-pressed={signedIn ? on : undefined}
      aria-haspopup={signedIn ? undefined : 'dialog'}
      onClick={() => (signedIn ? actions.follows.toggle(handle) : actions.signIn())}
    >
      {on ? FOLLOWING : FOLLOW}
      <span className="visually-hidden"> {creatorLabel(handle)}</span>
    </button>
  );
}

export interface CreatorLineProps {
  entry: Pick<CatalogEntry, 'creator' | 'creatorHandle' | 'creatorAvatar'>;
  /** Tests pass theirs; the app's through `CreatorContext` by default. */
  actions?: CreatorActions | null;
  /** Part 4b: where the creator's face comes from (tests pass theirs; the app's store by default; null: the drawn avatar). */
  faces?: FacesStore | null;
  /**
   * v1.1 step 4: what ends the line, on the same row after the Follow pill (the card's length tag). The
   * line stays one row: the handle gives way (it ellipsizes) before anything wraps.
   */
  trailing?: ReactNode;
}

/**
 * Part 4b ("faces everywhere", the owner's decisions of 2026-12-09): the line is the card's creator chip: the creator's Face
 * (their screened photo, 16 and over only, else the drawn avatar; 32px on the card), the handle, the owner's verified badge,
 * and Follow only when the card came in unfollowed (Instagram's way; it stays, as Following, after a tap here, so a mistake
 * can be undone in place). The face is read apart by handle (`faces.ts`); until it answers, the game's own avatar shows.
 */
export function CreatorLine({ entry, actions: actionsProp, trailing, faces }: CreatorLineProps) {
  const fromApp = useContext(CreatorContext);
  const actions = actionsProp === undefined ? fromApp : actionsProp;
  const handle = entry.creatorHandle;
  const face = useCreatorFace(handle, entry.creatorAvatar, faces);
  const follows = useFollows(actions?.follows);
  // Whether each creator came in unfollowed, decided once per handle (a tap on Follow keeps the pill, as Following).
  const offered = useRef(new Map<string, boolean>());
  if (handle && !offered.current.has(handle)) offered.current.set(handle, !(actions?.account && follows?.has(handle)));
  const end = trailing ? (
    <span className="creator-line__end" data-testid="creator-line-end">
      {trailing}
    </span>
  ) : null;
  if (!handle) {
    return (
      <div className="creator-line" data-testid="creator-line">
        <span className="creator-line__who">
          <Avatar id={entry.creatorAvatar} />
          <span className="creator-line__name">{entry.creator}</span>
        </span>
        {end}
      </div>
    );
  }
  const house = handle === HOUSE_HANDLE;
  const own = actions?.account?.handle === handle;
  return (
    <div className="creator-line" data-testid="creator-line" data-creator={handle}>
      <a
        className="creator-line__who"
        href={creatorHref(handle)}
        data-testid="creator-link"
        onClick={(event) => {
          if (!actions || !isPlainClick(event)) return;
          event.preventDefault();
          actions.open(handle);
        }}
      >
        <StoryFace handle={handle} inside>
          <Face id={house ? HOUSE_AVATAR : (face?.avatar ?? entry.creatorAvatar)} photo={house ? null : face?.photo} adult={!house && Boolean(face?.photo)} />
        </StoryFace>
        <span className="creator-line__name">{creatorLabel(handle)}</span>
        {face?.verified ? <VerifiedBadge /> : null}
      </a>
      {actions && !own && offered.current.get(handle) ? <FollowPill handle={handle} actions={actions} /> : null}
      {end}
    </div>
  );
}
