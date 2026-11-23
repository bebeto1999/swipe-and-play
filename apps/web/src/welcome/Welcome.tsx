import { Fragment, useId, type MouseEvent } from 'react';
import { TAGLINE } from '@sap/shared';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { GAME_PARAM } from '../feed/Feed';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';

/**
 * Welcome (step 15, the prototype's "welcome" screen): the first thing a visitor sees. The promise in
 * the locked system's voice (the tagline as the head, one line on what this is), one pink pill that
 * starts playing as a guest and a ghost Sign in that opens the Sign in screen (accounts since
 * step 24). Value before commitment: nothing here asks for anything.
 *
 * Shown once: Play as guest writes `WELCOME_KEY` in `localStorage` and the app opens on the feed
 * from then on (since v1.1 step 5 straight onto the first game: the mood question is the feed's 4th card). `?welcome=1` shows it again (the wordmark in the top bar links there: the About
 * entry). A deep link (`/?g=<id>`) skips it: the link is the invitation. The dev route `/?host=`
 * never shows it. Without storage the welcome shows on every fresh load (nothing can remember the
 * choice), and Play as guest still plays.
 */
export const WELCOME_KEY = 'sap:welcomed';
/** `?welcome=1` shows the welcome whatever the flag says. */
export const WELCOME_PARAM = 'welcome';
export const WELCOME_LINE = 'One tiny game per screen, ready the moment it appears: swipe up for the next, no account needed.';
export const PLAY_AS_GUEST = 'Play as guest';
export const SIGN_IN = 'Sign in';
/** The link back to the mood question (step 20); since v1.1 step 5 the profile carries it (the app passes the welcome no `onTaste`). */
export const CHANGE_MOODS = 'Change your moods';
/** Where it goes: `/?taste=1` (`TASTE_PARAM` in taste/answer.ts): since v1.1 step 5 the feed with the mood card at its top. */
export const TASTE_HREF = '/?taste=1';

/** The visitor chose to play before (the flag is set). */
export function hasWelcomed(storage: KeyValueStore | null = safeLocalStorage()): boolean {
  try {
    return storage?.getItem(WELCOME_KEY) === '1';
  } catch {
    return false;
  }
}

/** Remembers that the visitor chose to play. Returns false when nothing could be stored. */
export function markWelcomed(storage: KeyValueStore | null = safeLocalStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(WELCOME_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

/** Whether a page opened at `search` starts on the welcome: asked for, else not for a deep link, else until the visitor chose to play. */
export function welcomeWanted(search: string, storage: KeyValueStore | null = safeLocalStorage()): boolean {
  const query = new URLSearchParams(search);
  if (query.get(WELCOME_PARAM) === '1') return true;
  if (query.get(GAME_PARAM)) return false;
  return !hasWelcomed(storage);
}

export interface WelcomeProps {
  /** Play as guest: the app remembers the choice and shows the feed. */
  onPlay: () => void;
  /** Sign in: the app opens the sheet. */
  onSignIn: () => void;
  /** Where Play as guest is tracked (`welcome-play`, step 16); the app's pipeline by default. */
  events?: Tracker;
  /**
   * Step 20: once the mood-and-session screen was answered, the welcome (the About entry) links back
   * to it (`TASTE_HREF`); a plain click calls this. Absent: no link. Since v1.1 step 5 the app passes
   * none: the profile carries "Change your moods" (the mood question is a feed card now).
   */
  onTaste?: (event: MouseEvent<HTMLAnchorElement>) => void;
}

export function Welcome({ onPlay, onSignIn, events, onTaste }: WelcomeProps) {
  const titleId = useId();
  const playAsGuest = () => {
    (events ?? appEvents()).track('welcome-play', {});
    onPlay();
  };
  // The tagline's three sentences stacked, one a line; the spaces keep the head's text whole.
  const lines = TAGLINE.split(/(?<=\.)\s+/);
  return (
    <section className="welcome" aria-labelledby={titleId} data-testid="welcome">
      <div className="welcome__sticker diecut">
        <h2 className="welcome__title" id={titleId}>
          {lines.map((line, i) => (
            <Fragment key={line}>
              {i > 0 ? ' ' : null}
              <span className="welcome__title-line">{line}</span>
            </Fragment>
          ))}
        </h2>
        <p className="welcome__line">{WELCOME_LINE}</p>
      </div>
      <div className="welcome__actions">
        <button type="button" className="btn btn--primary welcome__play" onClick={playAsGuest}>
          {PLAY_AS_GUEST}
        </button>
        <button type="button" className="btn btn--ghost welcome__sign-in" aria-haspopup="dialog" onClick={onSignIn}>
          {SIGN_IN}
        </button>
        {onTaste ? (
          <a className="welcome__taste" href={TASTE_HREF} onClick={onTaste}>
            {CHANGE_MOODS}
          </a>
        ) : null}
      </div>
    </section>
  );
}
