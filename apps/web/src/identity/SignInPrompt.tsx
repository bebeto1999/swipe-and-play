import { useId } from 'react';
import { PROMPT_NOT_NOW, PROMPT_SIGN_IN, PROMPT_TEXT } from './prompt';

export interface SignInPromptProps {
  /** Opens the Sign in screen. */
  onSignIn: () => void;
  /** Not now: the prompt goes for the rest of the session. */
  onDismiss: () => void;
}

/**
 * The gentle prompt (step 24, `prompt.ts`): a white note sticker at the top of the card, once a session,
 * after a personal best or a saved game: one line and two ghost pills, Sign in and Not now. No pink
 * (the card under it keeps the screen's one action), no timer (it has controls): it goes when the
 * player answers or starts the next game.
 */
export function SignInPrompt({ onSignIn, onDismiss }: SignInPromptProps) {
  const lineId = useId();
  return (
    <div className="card__prompt" data-testid="sign-in-prompt">
      <div className="prompt" role="group" aria-labelledby={lineId}>
        <p className="prompt__line" id={lineId} role="status">
          {PROMPT_TEXT}
        </p>
        <div className="prompt__actions">
          <button type="button" className="btn btn--ghost prompt__sign-in" aria-haspopup="dialog" onClick={onSignIn}>
            {PROMPT_SIGN_IN}
          </button>
          <button type="button" className="btn btn--ghost prompt__dismiss" onClick={onDismiss}>
            {PROMPT_NOT_NOW}
          </button>
        </div>
      </div>
    </div>
  );
}
