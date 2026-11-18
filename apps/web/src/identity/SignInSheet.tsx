import { useEffect, useId, useRef, useState } from 'react';

/**
 * The Sign in sheet (step 15, the prototype's "signup" screen as a placeholder): accounts arrive with
 * step 24 (one-tap social login), so for now the sheet says so, names what an account will keep and
 * what a guest leaves on the device, and has one way back. It is modal: the app makes everything
 * behind it `inert`, the scrim and Back and Escape close it, and keys stop at the sheet so the feed
 * does not page and a card does not take Escape under it. Focus goes to Back on open and returns to
 * the control that opened it on close. Nothing moves (design.md: still).
 */
export const SIGN_IN_TITLE = 'Accounts arrive soon';
export const SIGN_IN_LEAD = 'Signing in will keep:';
/** What an account will give (the board's reason to sign in later, stated once, never nagged). */
export const SIGN_IN_GIVES = ['Your scores, saved', 'The games you like', 'The games you make'] as const;
export const SIGN_IN_GUEST_NOTE = 'Until then you play as a guest. This device keeps a random guest id, never your name or email.';
export const SIGN_IN_BACK = 'Back';

export interface SignInSheetProps {
  onClose: () => void;
}

export function SignInSheet({ onClose }: SignInSheetProps) {
  const titleId = useId();
  const bodyId = useId();
  const back = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // The control that opened the sheet, read once at the first render (before anything moves focus).
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));

  useEffect(() => {
    back.current?.focus({ preventScroll: true });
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

  return (
    <div
      className="sheet"
      data-testid="sign-in-sheet"
      onClick={(event) => {
        if (event.target === event.currentTarget) close.current();
      }}
    >
      <section className="sheet__panel diecut" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={bodyId}>
        <h2 className="sheet__title" id={titleId}>
          {SIGN_IN_TITLE}
        </h2>
        <div className="sheet__body" id={bodyId}>
          <p>{SIGN_IN_LEAD}</p>
          <ul className="sheet__list">
            {SIGN_IN_GIVES.map((give) => (
              <li key={give}>{give}</li>
            ))}
          </ul>
          <p className="sheet__note">{SIGN_IN_GUEST_NOTE}</p>
        </div>
        <button ref={back} type="button" className="btn btn--ghost sheet__back" onClick={() => close.current()}>
          {SIGN_IN_BACK}
        </button>
      </section>
    </div>
  );
}
