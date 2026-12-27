import { t } from '@sap/shared/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HOUSE_AVATAR, HOUSE_HANDLE } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { Face } from '../identity/Face';
import { StoryFace } from '../teasers/StoryRing';
import { ChevronRightIcon, RemixIcon } from './icons';
import { REMIX_WORDS } from '@sap/shared/remix';
import { VerifiedBadge } from '../identity/VerifiedBadge';
import { useCreatorFace, type FacesStore } from '../social/faces';
import { FollowPill, creatorLabel, useFollows, type CreatorActions } from '../social/CreatorLine';

/**
 * "Made by" cards (part 4b, "fame Phase 1", the owner's decisions of 2026-12-09: a face on every creation, so the platform makes
 * its own celebrities). Two moments on the feed card:
 *
 * - The title card: when a game starts from the player's tap, a short overlay (`TITLE_CARD_MS`, about 1.2 s) at the card's
 *   top: the creator's Face, "Made by @handle" and the badge. It takes no tap and no focus (`pointer-events: none`, hidden
 *   from assistive tech: the card named its creator before the tap) and it never waits on anything: the game starts under
 *   it. Once per visit of the card (a Play again does not show it again: the end card just named the maker). Not on the
 *   house's games (the 81 catalog games are the team's: an intro on each would be noise; the end card still names the team)
 *   nor on a game without a creator's handle.
 * - The end card: when the game reports game over (`sap:over`, the card's end state), under the result panel, never over it:
 *   one row with the Face, "Made by @handle" with the badge and a chevron, which is the button to their page ("More from
 *   @handle" to a screen reader), then Follow (or Following; never on one's own game nor the house's); under it one row of
 *   actions side by side: Play again (for the eye: the result's quiet Play again stays the keyboard's and a screen reader's,
 *   so there is one Play again to hear), or what the card puts in its place. The house's games: "Made by Swipe And Play"
 *   with its mark, no Follow. Compact on purpose (the owner's 2026-12-11 feedback: it ran under the result panel).
 *
 * Remix, rethought (the owner, 2026-12-16): on a game made in the studio the end card's row also holds "Remix this game", the
 * one red pill (the rail's fifth button's colour), with its line under the row ("Put your face and your voice in it. @maker
 * stays credited."). Play again keeps its quiet ghost look beside it, so the red stays the remix's alone.
 *
 * Teen rules hold through the face (`faces.ts`: the server sends a photo for 16 and over only; a teen is the handle and the
 * drawn avatar), and neither card shows a count.
 */
export const TITLE_CARD_MS = 1200;
export const MADE_BY = (label: string) => t`Made by ${label}`;
export const MORE_FROM = (label: string) => t`More from ${label}`;
export const PLAY_AGAIN = t('Play again');

/**
 * Whether the title card is up: it comes when the card's run starts playing for the first time since the card became the
 * active one, and goes after `TITLE_CARD_MS`, or at once when the run stops playing (paused, over, gone).
 */
export function useTitleCard(active: boolean, playing: boolean, ms: number = TITLE_CARD_MS): boolean {
  const [shown, setShown] = useState(false);
  const done = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!active) done.current = false;
  }, [active]);
  useEffect(() => {
    if (!playing) {
      setShown(false);
      return;
    }
    if (done.current) return;
    done.current = true;
    setShown(true);
    timer.current = setTimeout(() => setShown(false), ms);
  }, [playing, ms]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return shown;
}

type Creator = Pick<CatalogEntry, 'creator' | 'creatorHandle' | 'creatorAvatar'>;

export interface MadeByTitleProps {
  entry: Creator;
  faces?: FacesStore | null;
}

/** The title card: the creator's face, "Made by @handle", the badge. Nothing for the house's games or a game without a handle. */
export function MadeByTitle({ entry, faces }: MadeByTitleProps) {
  const handle = entry.creatorHandle;
  const face = useCreatorFace(handle === HOUSE_HANDLE ? undefined : handle, entry.creatorAvatar, faces);
  if (!handle || handle === HOUSE_HANDLE || !face) return null;
  return (
    <div className="made-by-title" aria-hidden="true" data-testid="made-by-title" data-creator={handle}>
      <Face id={face.avatar} photo={face.photo} adult={Boolean(face.photo)} size="md" className="made-by__face" />
      <span className="made-by-title__words">
        <span className="made-by__lead">{t('Made by')}</span>
        <span className="made-by__name">{creatorLabel(handle)}</span>
      </span>
      {face.verified ? <VerifiedBadge className="made-by__verified" /> : null}
    </div>
  );
}

export interface MadeByEndProps {
  entry: Creator;
  /** Follow and the creator's page (the app's, through `CreatorContext`); null: neither (a test, a page without them). */
  actions: CreatorActions | null;
  /** Play again, as the card's tap does. */
  onPlayAgain: () => void;
  faces?: FacesStore | null;
  /**
   * Part 6: what takes the Play again pill's place for this end ("Share my run", then the line that the moment is being
   * checked), so the end card keeps its height and never runs under the result; the screen's tap and the result's quiet Play
   * again still play again. Shown alone when the end card has nothing to show (a game without a handle).
   */
  lead?: ReactNode;
  /** One line over the actions (the one-time share tip). */
  tip?: ReactNode;
  /** Remix, rethought: "Remix this game" in the row (a game made in the studio); none: no remix pill. */
  onRemix?: () => void;
  /** The maker the remix credits (the original's, for a remix), for the line under the row. */
  remixCredit?: string | null;
}

/** The end card's red pill and its line (Remix, rethought). */
function RemixPill({ onRemix }: { onRemix: () => void }) {
  return (
    <button type="button" className="btn btn--primary made-by-end__remix" data-testid="end-remix" onClick={onRemix}>
      <RemixIcon width={18} height={18} strokeWidth={2.2} />
      <span>{REMIX_WORDS.endButton}</span>
    </button>
  );
}

/** The end card under the result: who made it (the row opens their page), Follow, then Play again or the card's offers. Nothing for a game without a handle. */
export function MadeByEnd({ entry, actions, onPlayAgain, faces, lead, tip, onRemix, remixCredit }: MadeByEndProps) {
  const handle = entry.creatorHandle;
  const house = handle === HOUSE_HANDLE;
  const face = useCreatorFace(handle, entry.creatorAvatar, faces);
  useFollows(actions?.follows);
  const remixLine = onRemix ? (
    <p className="made-by-end__remix-line" data-testid="end-remix-line">
      {REMIX_WORDS.endLine(remixCredit === undefined ? (handle && handle !== HOUSE_HANDLE ? handle : null) : remixCredit)}
    </p>
  ) : null;
  if (!handle || !face) {
    if (!lead && !onRemix) return null;
    return (
      <div className="made-by-end__lead">
        {tip}
        {lead}
        {onRemix ? <RemixPill onRemix={onRemix} /> : null}
        {remixLine}
      </div>
    );
  }
  const label = creatorLabel(handle);
  const own = actions?.account?.handle === handle;
  const who = (
    <>
      <StoryFace handle={handle} inside={Boolean(actions)}>
        <Face id={house ? HOUSE_AVATAR : face.avatar} photo={house ? null : face.photo} adult={!house && Boolean(face.photo)} size="md" className="made-by__face" />
      </StoryFace>
      <span className="made-by-end__words">
        <span className="made-by__lead">{t('Made by')}</span>
        <span className="made-by__name">
          {label}
          {face.verified ? <VerifiedBadge className="made-by__verified" /> : null}
        </span>
      </span>
    </>
  );
  return (
    <section className="made-by-end diecut" aria-label={MADE_BY(label)} data-testid="made-by-end" data-creator={handle}>
      <div className="made-by-end__who">
        {actions ? (
          // The whole row opens their page (it was a pill of its own, "More from @handle", until 2026-12-11).
          <button type="button" className="made-by-end__open" data-testid="made-by-more" aria-label={MORE_FROM(label)} onClick={() => actions.open(handle)}>
            {who}
            <ChevronRightIcon className="made-by-end__chevron" width={18} height={18} />
          </button>
        ) : (
          <div className="made-by-end__open">{who}</div>
        )}
        {actions && !own && !house ? <FollowPill handle={handle} actions={actions} className="made-by-end__follow" /> : null}
      </div>
      {tip}
      <div className="made-by-end__actions">
        {/* For the eye: the result's quiet Play again is the keyboard's and a screen reader's (one Play again to hear). */}
        {lead ?? (
          <button type="button" className="btn btn--ghost made-by-end__again" data-testid="made-by-again" aria-hidden="true" tabIndex={-1} onClick={onPlayAgain}>
            {PLAY_AGAIN}
          </button>
        )}
        {onRemix ? <RemixPill onRemix={onRemix} /> : null}
      </div>
      {remixLine}
    </section>
  );
}
