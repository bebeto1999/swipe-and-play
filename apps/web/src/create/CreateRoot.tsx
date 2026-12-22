import { t } from '@sap/shared/i18n';
import { useId, type MouseEvent } from 'react';
import { SubBack } from '../shell/SubBack';
import { ChevronRightIcon, PlusIcon, RemixIcon, UploadIcon } from '../feed/icons';
import { REMIX_WORDS } from '@sap/shared/remix';
import { pictureUrls, type CatalogEntry } from '../catalog/catalog';
import { remixUrl } from '../catalog/remix';
import { creatorLabel } from '../social/CreatorLine';
import type { GameActions } from './gameActions';
import type { GameLooks } from './gameLooks';
import type { SubmitAccess } from './submissions';
import type { ReactionsSource } from './reactions';
import { createUrl } from './route';
import { SUBMIT_COPY } from './submissions';
import { YourGames } from './YourGames';
import { WeeklyChallenge } from './WeeklyChallenge';

/**
 * The Create tab's root (`/?create=1`). Branch app-without-engine (2026-12-07): the makers that lived here (Your games,
 * the starters, Lite's New game, the classic templates, Remix one you liked) went with the engine, by the owner's
 * decision; what works without it stays: a game made elsewhere (an HTML5 build) is sent from Submit a game, which also
 * lists where every submission stands. The new engine's makers come back above this section.
 * Afterglow (2026-12-07, AfterglowCreate without the makers' parts): the head "Make a game" and its muted line, then
 * "Made a game elsewhere?" over the artboard's glass row (the upload icon, Submit a game, its muted line, a chevron), the
 * whole row one link to Submit a game.
 * The merge (2026-12-08): the game maker is back above it, "Make your own": for an account a glass row that opens mMiner
 * Studio (`STUDIO_URL`), for a guest the same row asking them to sign in (the owner's rule: only accounts create).
 * The owner's polish plan, point 4 (2026-12-09): for an account, "Your games" under it (`YourGames.tsx`): how players react
 * to each of its games, next to a typical game, with one to three lines of plain advice.
 */
export const ROOT_COPY = {
  title: t('Make a game'),
  line: t('Start something new, or keep going on one of yours. Every game gets a quick check before it goes live.'),
} as const;

/**
 * The merge (2026-12-08): the game maker, mMiner Studio, served by this origin at `/studio/` (`apps/studio`, the
 * `/studio/*` rule in `hosting/headers.ts`); it shares the app's sign-in. The owner's rule ("Only user signin can creat
 * game"): an account opens it from here; a guest is asked to sign in first (accounts are for 13 and over).
 */
export const STUDIO_URL = '/studio/';
export const MAKER_COPY = {
  title: t('Make your own'),
  entry: t('Open the game maker'),
  line: t('Build a game, play it, then publish it for everyone after a quick check.'),
  signIn: t('Sign in to make games'),
  guestLine: t('The game maker is for accounts, for players 13 and over.'),
} as const;

export interface CreateRootProps {
  onSubmit: () => void;
  /** Who is here: an account opens the game maker, a guest is asked to sign in (the default: no maker door without one). */
  maker?: 'account' | 'guest';
  /** Opens the app's Sign in (a guest's way to the game maker). */
  onSignIn?: () => void;
  /** The polish plan, point 4: an account's numbers and advice ("Your games"); none: the section is left out. */
  reactions?: ReactionsSource | null;
  /** 2026-12-16: Hide, Show again and Delete on each of Your games' cards; none: the cards show no actions. */
  gameActions?: GameActions | null;
  /** 2026-12-22: each game's own screenshot, on Your games' cards, and who may add one; none: no pictures there. */
  gameLooks?: GameLooks | null;
  coverAccess?: SubmitAccess;
  /**
   * Remix, rethought (2026-12-16): games the player liked that can be remixed, newest like first (at most `LIKED_MAX`), for
   * "Remix a game you liked" (an account's); none or empty: the section is left out.
   */
  liked?: readonly CatalogEntry[];
  /** A way back from the root (its name); with `onBack`. The app passes none (the root is the + Create tab's). */
  backLabel?: string;
  onBack?: () => void;
}

/** A plain left click (not a new tab or window): the screens move in place. */
const plainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
const inPlace = (event: MouseEvent, act: () => void) => {
  if (!plainClick(event)) return;
  event.preventDefault();
  act();
};

/** How many liked games "Remix a game you liked" shows. */
export const LIKED_MAX = 6;

export function CreateRoot({ backLabel, onBack, onSubmit, maker = 'guest', onSignIn, reactions = null, gameActions = null, gameLooks = null, coverAccess = 'unknown', liked = [] }: CreateRootProps) {
  const likedId = useId();
  const titleId = useId();
  const submitId = useId();
  const lineId = useId();
  const makerId = useId();
  const makerLineId = useId();
  return (
    <div className="create__screen">
      {onBack ? <SubBack label={backLabel ?? t('Back')} onBack={onBack} name={t('Create')} /> : null}
      <section className="create create--root" aria-labelledby={titleId} data-testid="create">
        <div className="create__body create__root">
          <div className="page-head create__head">
            <h2 className="create__title" id={titleId} tabIndex={-1}>
              {ROOT_COPY.title}
            </h2>
            <p className="page-head__line">{ROOT_COPY.line}</p>
          </div>
          {/* The merge: the game maker (mMiner Studio at /studio/, a page of its own), the same glass row as Submit a game. */}
          <section className="create__section" aria-labelledby={makerId}>
            <h3 className="create__section-title" id={makerId}>
              {MAKER_COPY.title}
            </h3>
            <div className="create__door">
              <span className="create__door-icon" aria-hidden="true">
                <PlusIcon width={20} height={20} />
              </span>
              <span className="create__door-text">
                {maker === 'account' ? (
                  <a className="create__door-link" href={STUDIO_URL} aria-describedby={makerLineId} data-testid="create-maker">
                    {MAKER_COPY.entry}
                  </a>
                ) : onSignIn ? (
                  <button type="button" className="create__door-link create__door-button" aria-describedby={makerLineId} data-testid="create-maker-signin" onClick={onSignIn}>
                    {MAKER_COPY.signIn}
                  </button>
                ) : (
                  <span className="create__door-link" data-testid="create-maker-signin">
                    {MAKER_COPY.signIn}
                  </span>
                )}
                <span className="create__door-line" id={makerLineId}>
                  {maker === 'account' ? MAKER_COPY.line : MAKER_COPY.guestLine}
                </span>
              </span>
              <ChevronRightIcon className="create__door-chevron" width={18} height={18} strokeWidth={2.4} />
            </div>
          </section>
          {/* Remix, rethought (2026-12-16): put yourself in a game you liked; each tile opens the studio's remix screen. */}
          {maker === 'account' && liked.length ? (
            <section className="create__section create__remix" aria-labelledby={likedId} data-testid="create-remix">
              <h3 className="create__section-title" id={likedId}>
                {REMIX_WORDS.createTitle}
              </h3>
              <p className="create__door-line">{REMIX_WORDS.createLine}</p>
              <ul className="create__remix-row" role="list">
                {liked.slice(0, LIKED_MAX).map((game) => {
                  const picture = pictureUrls(game)[0];
                  return (
                    <li key={game.id} className="create__remix-item">
                      <a className="create__remix-tile" href={remixUrl(game.id)} data-testid="create-remix-game" data-game={game.id} aria-label={t`Remix ${game.title}`}>
                        <span className="create__remix-picture" aria-hidden="true">
                          {picture ? <img src={picture} alt="" loading="lazy" decoding="async" /> : null}
                        </span>
                        <span className="create__remix-title">{game.title}</span>
                        <span className="create__remix-maker">{game.creatorHandle ? creatorLabel(game.creatorHandle) : game.creator}</span>
                        <span className="create__remix-pill" aria-hidden="true">
                          <RemixIcon width={14} height={14} strokeWidth={2.4} />
                          {REMIX_WORDS.button}
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {/* The polish plan, point 4: an account's games, how players react and what to try next. */}
          {/* The polish plan, point 5 (2026-12-09): this week's challenge, for everyone (WeeklyChallenge.tsx). */}
          <WeeklyChallenge />
          {maker === 'account' && reactions ? <YourGames source={reactions} actions={gameActions} looks={gameLooks} coverAccess={coverAccess} /> : null}
          {/* Step 41: a game made elsewhere (an HTML5 build) is uploaded from Submit a game, which also lists where every submission stands. */}
          <section className="create__elsewhere" aria-labelledby={submitId}>
            <h3 className="create__section-title" id={submitId}>
              {SUBMIT_COPY.entryTitle}
            </h3>
            <div className="create__door">
              <span className="create__door-icon" aria-hidden="true">
                <UploadIcon width={20} height={20} />
              </span>
              <span className="create__door-text">
                <a className="create__door-link" href={createUrl({ kind: 'submit' }, window.location.href).toString()} aria-describedby={lineId} data-testid="create-submit" onClick={(event) => inPlace(event, onSubmit)}>
                  {SUBMIT_COPY.entry}
                </a>
                <span className="create__door-line" id={lineId}>
                  {SUBMIT_COPY.entryLine}
                </span>
              </span>
              <ChevronRightIcon className="create__door-chevron" width={18} height={18} strokeWidth={2.4} />
            </div>
          </section>
        </div>
      </section>
    </div>
  );
}
