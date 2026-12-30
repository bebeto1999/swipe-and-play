import { t } from '@sap/shared/i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { CheckIcon } from '../feed/icons';
import type { Accounts } from './account';
import { browserIntent, isInApp, pageForBrowser } from '../shell/install';
import { copyWithSelection } from '../social/share';
import { AGE_BRACKETS, AGE_BRACKET_LABELS, underAgeOnDevice, type AgeBracket } from './age';
import { appAccounts } from './appAccounts';
import { useAccount } from './useAccount';

/**
 * The Sign in screen (step 24; the placeholder sheet of step 15 made real). A modal sheet over the
 * screen it was opened from (the profile, the welcome, the gentle prompt after a personal best or a
 * saved game): what an account gives, the age question (a neutral bracket picker, `age.ts`), the pink
 * "Continue with Google" (the sheet's one action) and a ghost "Not now". Continue links Google to the
 * guest's own user (`account.ts`: the browser leaves for Google and comes back to the same screen).
 * Under 13: no account, said plainly once, and the device remembers it (the sheet then says only that).
 *
 * Modal like before: the app makes everything behind it `inert`, the scrim, Not now and Escape close
 * it, keys stop at the sheet so the feed does not page and a card does not take Escape under it. Focus
 * goes to Not now on open (the safe answer) and returns to the control that opened it on close.
 * Afterglow (2026-12-07, AfterglowSignIn): the primitives' sheet: the head, the muted lead, the three gains each with a
 * cyan tick, the age question over three choice tiles, the coral Continue with Google, a quiet Not now, and the guest
 * and privacy lines muted at the foot.
 * 2026-12-30: inside another app's browser (a link opened in Instagram or TikTok) Google refuses to sign anyone in and shows
 * its own error page. The sheet then says so and leads to the phone's browser instead: a button on Android, the copied link
 * everywhere.
 */
export const SIGN_IN_TITLE = t('Keep your games');
export const SIGN_IN_LEAD = t('An account keeps them on any device:');
/** What an account gives (the board's reason to sign in, stated once, never nagged). */
export const SIGN_IN_GIVES = [t('Your best scores and the games you played'), t('The games you like and save'), t('Your friend challenges')] as const;
export const SIGN_IN_GUEST_NOTE = t('Until then you play as a guest. This device keeps a random guest id, never your name or email.');
/** The age question (neutral: no answer is hinted at). */
export const AGE_QUESTION = t('How old are you?');
export const CONTINUE_WITH_GOOGLE = t('Continue with Google');
export const OPENING_GOOGLE = t('Opening Google');
/** The way out (step 15's Back). */
export const SIGN_IN_BACK = t('Not now');
export const SIGN_IN_PRIVACY = t('Only your first name is kept, on this device, to say hi. Your email is never shown.');
export const PICK_AGE_FIRST = t('Pick your age first.');
export const UNDER_13_LINE = t('Accounts are for players 13 and over. Keep playing as a guest: your games and bests stay on this device.');
export const KEEP_PLAYING = t('Keep playing');
export const SIGN_IN_UNAVAILABLE = t('Signing in isn’t available here. You can keep playing as a guest.');
export const IN_APP_LINE = t('Google can’t sign you in inside this app. Open Swipe And Play in your phone’s browser and sign in there.');
export const IN_APP_STAYS = t('What you play here as a guest stays here.');
export const OPEN_IN_BROWSER = t('Open in my browser');
export const COPY_THE_LINK = t('Copy the link');
export const IN_APP_COPIED = t('Link copied. Paste it in your browser.');
export const SIGN_IN_FAILED = t('Couldn’t reach Google. Check your connection and try again.');

export interface SignInSheetProps {
  onClose: () => void;
  /** Step 24: the accounts the sheet signs in with; the app's by default (tests pass theirs). */
  accounts?: Accounts;
  /** The page runs in another app's browser (tests say so themselves). */
  inApp?: boolean;
}

type Phase = 'ask' | 'under-13' | 'leaving' | 'in-app';

export function SignInSheet({ onClose, accounts: accountsProp, inApp = isInApp() }: SignInSheetProps) {
  const accounts = useAccount(accountsProp ?? appAccounts());
  const titleId = useId();
  const bodyId = useId();
  const ageId = useId();
  const problemId = useId();
  const footId = useId();
  const back = useRef<HTMLButtonElement>(null);
  const keepPlaying = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // The control that opened the sheet, read once at the first render (before anything moves focus).
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  const [phase, setPhase] = useState<Phase>(() => (underAgeOnDevice() ? 'under-13' : inApp ? 'in-app' : 'ask'));
  const [address, setAddress] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [bracket, setBracket] = useState<AgeBracket | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    (phase === 'under-13' ? keepPlaying : back).current?.focus({ preventScroll: true });
    // Focus follows the phase; the opener gets it back on close (see below).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => {
    // On close the app has lifted `inert` in the same commit, so the opener can take focus again.
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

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

  // Back from Google's page with the phone's Back: some phones show this page again exactly as they left it, the button still
  // on "Opening Google" (2026-12-28). It is ready for another try then.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setPhase((now) => (now === 'leaving' ? 'ask' : now));
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  const pick = (next: AgeBracket) => {
    setBracket(next);
    setProblem(null);
  };

  const continueWithGoogle = async () => {
    if (phase !== 'ask') return;
    if (!bracket) {
      setProblem(PICK_AGE_FIRST);
      return;
    }
    if (bracket !== 'under-13' && !accounts.available()) {
      setProblem(SIGN_IN_UNAVAILABLE);
      return;
    }
    setProblem(null);
    if (bracket !== 'under-13') setPhase('leaving');
    const result = await accounts.start(bracket);
    if (result.outcome === 'under-13') setPhase('under-13');
    else if (result.outcome === 'unavailable') {
      setPhase('ask');
      setProblem(SIGN_IN_UNAVAILABLE);
    } else if (result.outcome === 'failed') {
      setPhase('ask');
      setProblem(SIGN_IN_FAILED);
    } else if (result.outcome === 'already') close.current();
    // `leaving`: the browser is on its way to Google; the sheet stays as it is until the page goes.
  };

  const copyLink = async () => {
    const link = pageForBrowser();
    let done = false;
    try {
      await navigator.clipboard.writeText(link);
      done = true;
    } catch {
      done = copyWithSelection(link);
    }
    setCopied(done);
    // The browser refused both ways: the address itself, to press and copy by hand.
    setAddress(done ? null : link);
  };

  const leaving = phase === 'leaving';
  const intent = phase === 'in-app' ? browserIntent() : null;
  return (
    <div
      className="sheet"
      data-testid="sign-in-sheet"
      onClick={(event) => {
        if (event.target === event.currentTarget) close.current();
      }}
    >
      <section className="sheet__panel sign-in" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={phase === 'under-13' || phase === 'in-app' ? bodyId : `${bodyId} ${footId}`} data-phase={phase}>
        <h2 className="sheet__title" id={titleId}>
          {SIGN_IN_TITLE}
        </h2>
        {phase === 'under-13' ? (
          <>
            <p className="sign-in__line" id={bodyId} data-testid="sign-in-under-13">
              {UNDER_13_LINE}
            </p>
            <button ref={keepPlaying} type="button" className="btn btn--primary sign-in__google" onClick={() => close.current()}>
              {KEEP_PLAYING}
            </button>
          </>
        ) : phase === 'in-app' ? (
          <>
            <p className="sign-in__line" id={bodyId} data-testid="sign-in-in-app">
              {IN_APP_LINE}
            </p>
            {intent ? (
              <a className="btn btn--primary sign-in__google" href={intent} data-testid="sign-in-open-browser">
                {OPEN_IN_BROWSER}
              </a>
            ) : null}
            <button type="button" className={`btn sign-in__google${intent ? '' : ' btn--primary'}`} data-testid="sign-in-copy-link" onClick={() => void copyLink()}>
              {COPY_THE_LINK}
            </button>
            <p className="sign-in__line sign-in__copied" role="status" data-testid="sign-in-copied">
              {copied ? IN_APP_COPIED : (address ?? IN_APP_STAYS)}
            </p>
            <button ref={back} type="button" className="btn sign-in__later" onClick={() => close.current()}>
              {SIGN_IN_BACK}
            </button>
          </>
        ) : (
          <>
            <div className="sheet__body sign-in__body" id={bodyId}>
              <p className="sheet__lead">{SIGN_IN_LEAD}</p>
              <ul className="sheet__list sign-in__gives">
                {SIGN_IN_GIVES.map((give) => (
                  <li key={give} className="sign-in__give">
                    <CheckIcon className="sign-in__tick" width={18} height={18} strokeWidth={2.6} />
                    {give}
                  </li>
                ))}
              </ul>
            </div>
            <div className="sign-in__age" role="group" aria-labelledby={ageId} data-testid="sign-in-age">
              <p className="sign-in__question" id={ageId}>
                {AGE_QUESTION}
              </p>
              <div className="sign-in__ages">
                {AGE_BRACKETS.map((value) => (
                  <button key={value} type="button" className="chip chip--tile sign-in__chip" aria-pressed={bracket === value} data-age={value} disabled={leaving} onClick={() => pick(value)}>
                    {AGE_BRACKET_LABELS[value]}
                  </button>
                ))}
              </div>
            </div>
            {problem ? (
              <p className="sign-in__problem" id={problemId} role="alert" data-testid="sign-in-problem">
                {problem}
              </p>
            ) : null}
            <button
              type="button"
              className="btn btn--primary sign-in__google"
              aria-disabled={leaving || bracket === null ? 'true' : undefined}
              aria-describedby={problem ? problemId : undefined}
              data-testid="sign-in-google"
              onClick={() => void continueWithGoogle()}
            >
              {leaving ? OPENING_GOOGLE : CONTINUE_WITH_GOOGLE}
            </button>
            <button ref={back} type="button" className="btn sign-in__later" onClick={() => close.current()}>
              {SIGN_IN_BACK}
            </button>
            <div className="sign-in__foot" id={footId}>
              <p className="sheet__note">{SIGN_IN_GUEST_NOTE}</p>
              <p className="sheet__note">{SIGN_IN_PRIVACY}</p>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
