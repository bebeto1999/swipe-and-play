import { t } from '@sap/shared/i18n';
import { createContext } from 'react';
import type { SapEvent } from '@sap/shared';

/**
 * The gentle sign-in prompt (step 24): after a personal best or a saved game, a guest sees once, at
 * the top of that game's card (the share note's place: clear of the rail, the Play row and the
 * screens' Back bars), "Keep your bests on any device" with Sign in and Not now. Never nagging: at most
 * once per tab session (`sessionStorage`; memory where it refuses), never to an account or to a device
 * told the player is under 13, never during onboarding, and it steps aside when a game starts.
 */
export const PROMPT_KEY = 'sap:signin-prompt';
export const PROMPT_TEXT = t('Keep your bests on any device');
export const PROMPT_SIGN_IN = t('Sign in');
export const PROMPT_NOT_NOW = t('Not now');

export type PromptReason = 'best' | 'save';

/** The prompt on offer: the game whose card shows it, and what its two pills do. */
export interface PromptOffer {
  game: string;
  onSignIn: () => void;
  onDismiss: () => void;
}

/** The app's offer (null: none); the active card of that game shows it (`feed/GameCard.tsx`). */
export const SignInPromptContext = createContext<PromptOffer | null>(null);

/** The moment worth a prompt, if `event` is one: a beaten personal best, or a game saved (not un-saved). */
export function promptReason(event: Pick<SapEvent, 'name' | 'data'>): PromptReason | null {
  if (event.name === 'best') return 'best';
  if (event.name === 'save' && !(event.data as { undo?: boolean }).undo) return 'save';
  return null;
}

export interface SignInPrompt {
  /** Asks to show the prompt for `reason`: true (and remembered for the session) when it may show now. */
  offer(reason: PromptReason): boolean;
  /** Whether it was shown in this session. */
  shown(): boolean;
}

export interface SignInPromptOptions {
  /** The tab session's storage; null: memory only. */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** Whether a prompt may show at all now (a guest, not under 13, not onboarding, no sheet open). */
  eligible: () => boolean;
}

const pageSession = (): Pick<Storage, 'getItem' | 'setItem'> | null => {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch {
    return null;
  }
};

export function createSignInPrompt(options: SignInPromptOptions): SignInPrompt {
  const storage = options.storage === undefined ? pageSession() : options.storage;
  let memory = false;
  const shown = (): boolean => {
    if (memory) return true;
    try {
      return Boolean(storage?.getItem(PROMPT_KEY));
    } catch {
      return false;
    }
  };
  return {
    shown,
    offer() {
      if (shown() || !options.eligible()) return false;
      memory = true;
      try {
        storage?.setItem(PROMPT_KEY, '1');
      } catch {
        // Memory keeps it for the page.
      }
      return true;
    },
  };
}
