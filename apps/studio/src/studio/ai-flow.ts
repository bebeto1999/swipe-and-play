/**
 * What the AI maker's screens share: the check before a build or a change starts, the plain words for
 * what went wrong, and the words for each stage of a streamed answer. Used by the build (CreateWithAI)
 * and by "Change with AI" (change.tsx).
 */
import { t } from '@sap/shared/i18n';
import { MakerError } from '@/ai/game-maker';
import { aiHealth } from '@/ai/client';
import { aiMode } from './store';
import { accessToken, accountsOn } from './account';

export interface AiTrouble { title: string; text: string; retry: 'idea' | 'outline' | 'build'; signIn?: boolean }

/** Asks the server again whether the AI is there (it may have been started since). */
export async function aiReady(): Promise<boolean> {
  // Inside Swipe & Play only accounts use the AI (a guest's request would come back 401 session).
  if (accountsOn() && !(await accessToken().catch(() => null))) throw new MakerError('', 'signin');
  if (aiMode.value !== 'claude') await aiHealth();
  return (aiMode.value as string) === 'claude';
}

/** For a player inside Swipe & Play: whatever keeps the AI away (a bad line, a slow answer), there is nothing to set up. */
export const AI_SILENT = t('The AI is not answering. Check your connection and try again.');

/** The words for an AI error: `build` for a new game, `change` for "Change with AI" (the game stays as it was). */
export function explainAiError(e: unknown, what: 'build' | 'change' = 'build'): AiTrouble {
  const err = e instanceof MakerError ? e : new MakerError((e as Error)?.message ?? t('Something went wrong.'));
  const change = what === 'change';
  // The words about .env and npm run dev are for the studio on its maker's own computer.
  if (accountsOn() && (err.kind === 'offline' || err.kind === 'network')) return { title: t('Could not reach the AI'), text: AI_SILENT, retry: 'outline' };
  switch (err.kind) {
    case 'offline': return { title: t('The AI is not running'), text: t('The game maker needs the AI, and it is not set up here yet (on your own computer: the Anthropic key in .env and the AI pass-through started with npm run dev). Try again once it is.'), retry: 'outline' };
    case 'network': return { title: t('Could not reach the AI'), text: t('The AI did not answer, or its answer broke off. Check that you are online (on your own computer: that npm run dev is running), then try again.'), retry: 'outline' };
    // The pass-through's own words: the account's (or the app's) AI for today used up, or too many requests running.
    case 'quota': return { title: err.code === 'limit' ? t('No AI left today') : t('The AI is busy'), text: err.message || t('Too many requests right now. Wait a minute and try again.'), retry: 'outline' };
    case 'signin': return accountsOn()
      ? { title: t('Sign in to use the AI maker'), text: err.message || (change ? t('The AI maker is for Swipe & Play accounts. Sign in on Swipe & Play, then come back: your game is kept.') : t('The AI maker is for Swipe & Play accounts. Sign in on Swipe & Play, then come back to build: your idea and answers are kept in this tab.')), retry: 'outline', signIn: true }
      : { title: t('Sign in again'), text: err.message || (change ? t('Your sign-in ran out. Sign in again, then send your change again.') : t('Your sign-in ran out. Sign in again, then build the game: your idea and answers are kept.')), retry: 'outline' };
    case 'refused': return change
      ? { title: t('The AI would not make that change'), text: t('Try saying it another way: what should be different when you play.'), retry: 'idea' }
      : { title: t('The AI would not build that'), text: t('Try describing the game in a different way, with what the player does and how they win.'), retry: 'idea' };
    default: return { title: change ? t('The change did not finish') : t('The build did not finish'), text: t`${err.message} Nothing was changed. Try again; a second go usually works.`, retry: 'outline' };
  }
}

/** What a streamed answer is doing, in words (AiProgress.stage). */
export const STAGE_WORDS: Record<string, string> = {
  thinking: t('Thinking it through'), writing: t('Sketching the game'), variables: t('Setting up score and lives'), screens: t('Drawing the menus and HUD'),
  scenes: t('Placing the scenes and objects'), rules: t('Wiring up the rules'), scripts: t('Writing the core mechanic'), notes: t('Finishing touches'), done: t('Finished'),
  compact: t('Making the plan more compact'), looking: t('Studying the screenshots'), polishing: t('Writing the improved game'),
};
