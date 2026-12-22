import { num, t } from '@sap/shared/i18n';
import { createContext, useEffect, useId, useRef, useState } from 'react';
import { FlagIcon, ShareIcon } from '../feed/icons';

/**
 * The Share sheet (the owner's request of 2026-12-09: Like, Comment, Share, Save as Instagram has them). The rail's Share (a
 * paper plane with the game's share count) opens it; it offers the two ways to hand the game on:
 *
 * - "Share link": the game's link through Share's route (`share.ts`: the phone's share menu, `navigator.share`); where the
 *   browser has none the row says "Copy link" and the link is copied (the card says "Link copied"). Tracked as `share`.
 * - "Challenge a friend": the existing challenge (this run's score on the result, else the player's best on the game), offered
 *   only when there is a score to beat; tracked as `challenge {act: 'sent'}` as before.
 *
 * The primitives' sheet ("Sheets" in design.md), like the report sheet: the app makes the rest inert and holds the game under
 * it still; keys stop at it; Escape, the scrim and Cancel close it; focus starts on the first row and goes back to Share on a
 * close. Each row acts straight from its tap (the share menu needs the tap's activation), then the sheet closes. Both rows
 * are glass: neither is the sheet's one action, so no coral.
 */
export const SHARE_COPY = {
  /** The rail's button (its accessible name; "Share, 12 shares" with a count). */
  button: t('Share'),
  title: t('Share'),
  lead: (title: string) => t`Send ${title} to a friend.`,
  share: t('Share link'),
  shareLine: t('Send it with your phone’s share menu.'),
  copy: t('Copy link'),
  copyLine: t('Paste it anywhere to send it.'),
  challenge: t('Challenge a friend'),
  challengeLine: (score: number) => t`They get your ${num(Math.round(score))} to beat.`,
  cancel: t('Cancel'),
} as const;

/** What the rail hands the sheet: the game's title, how its link goes, and a challenge when there is a score to beat. */
export interface ShareRequest {
  title: string;
  /** The browser has a share menu (`navigator.share`): "Share link"; else "Copy link". */
  native: boolean;
  /** Hands the game's link on (Share's route); called straight from the tap. */
  share: () => void;
  /** This run's score (else the player's best) as a challenge, and its send; absent with no score to beat. */
  challenge?: { score: number; send: () => void };
}

/** Opens the app's Share sheet (the app holds it, as it holds the report sheet); null: the rail draws its own. */
export type ShareOpener = (request: ShareRequest) => void;
export const ShareContext = createContext<ShareOpener | null>(null);

export interface ShareSheetProps {
  request: ShareRequest;
  onClose: () => void;
}

export function ShareSheet({ request, onClose }: ShareSheetProps) {
  const titleId = useId();
  const leadId = useId();
  const shareLineId = useId();
  const challengeLineId = useId();
  const first = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // The control that opened the sheet (Share on the rail), read once at the first render.
  const [opener] = useState(() => (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null));

  useEffect(() => {
    first.current?.focus({ preventScroll: true });
    // The app lifts `inert` in the same commit that takes the sheet away, so Share can take focus again.
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  // Keys stop at the sheet: the feed does not page and a card does not take Escape under it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const challenge = request.challenge;
  return (
    <div
      className="sheet"
      data-testid="share-sheet"
      onClick={(event) => {
        if (event.target === event.currentTarget) close.current();
      }}
    >
      <section className="sheet__panel share-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={leadId}>
        <h2 className="sheet__title" id={titleId}>
          {SHARE_COPY.title}
        </h2>
        <p className="sheet__lead" id={leadId}>
          {SHARE_COPY.lead(request.title)}
        </p>
        <div className="share-sheet__choices">
          <button
            ref={first}
            type="button"
            className="btn btn--ghost share-sheet__choice"
            data-testid="share-link"
            aria-describedby={shareLineId}
            onClick={() => {
              // Straight from the tap: the share menu needs the tap's activation.
              request.share();
              close.current();
            }}
          >
            <span className="share-sheet__icon" aria-hidden="true">
              <ShareIcon width={20} height={20} />
            </span>
            <span className="share-sheet__text">
              <span className="share-sheet__name">{request.native ? SHARE_COPY.share : SHARE_COPY.copy}</span>
              {/* The line describes the row (its name stays the row's words). */}
              <span className="share-sheet__line" id={shareLineId} aria-hidden="true">
                {request.native ? SHARE_COPY.shareLine : SHARE_COPY.copyLine}
              </span>
            </span>
          </button>
          {challenge ? (
            <button
              type="button"
              className="btn btn--ghost share-sheet__choice"
              data-testid="share-challenge"
              aria-describedby={challengeLineId}
              onClick={() => {
                challenge.send();
                close.current();
              }}
            >
              <span className="share-sheet__icon share-sheet__icon--challenge" aria-hidden="true">
                <FlagIcon width={20} height={20} />
              </span>
              <span className="share-sheet__text">
                <span className="share-sheet__name">{SHARE_COPY.challenge}</span>
                <span className="share-sheet__line" id={challengeLineId} aria-hidden="true">
                  {SHARE_COPY.challengeLine(challenge.score)}
                </span>
              </span>
            </button>
          ) : null}
        </div>
        <button type="button" className="btn btn--ghost sheet__back" onClick={() => close.current()}>
          {SHARE_COPY.cancel}
        </button>
      </section>
    </div>
  );
}
