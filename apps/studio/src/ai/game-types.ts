/** What the game maker's steps take and give (clarify and build; the prompts are made from these in game-maker.ts). */
import type { GameOutline, GamePlan } from './game-plan';

export interface ClarifyOption { id: string; label: string; detail?: string; emoji?: string }
export interface ClarifyQuestion { id: string; question: string; why?: string; options: ClarifyOption[]; recommended: string }

/** One answer: the option picked, or skipped ("you decide": the recommended option is meant). */
export interface ClarifyAnswer { id: string; question: string; optionId?: string; answer: string; skipped?: boolean }

export interface ClarifyRequest {
  description: string;
  answers: ClarifyAnswer[];
  /** true after one round of questions: the AI must decide the rest and return an outline. */
  mustDecide: boolean;
  capabilities: string;
}

export interface ClarifyResponse {
  ready: boolean;
  /** The request restated in one friendly line. */
  understood: string;
  questions: ClarifyQuestion[];
  outline: GameOutline | null;
  from: 'claude' | 'offline';
}

export interface GameBuildRequest {
  description: string;
  answers: ClarifyAnswer[];
  outline: GameOutline | null;
  capabilities: string;
  /**
   * A repair: the plan that was built and what went wrong with it. With `change`, the creator's own
   * words for what should change in that plan ("Change with AI"); `problems` may then be empty.
   * `song`: the id of the song in the game now; missing or 'none': no music. It may not be the plan's: the creator can pick one by hand.
   */
  previous?: { plan: GamePlan; problems: string[]; change?: string; song?: string };
}

export interface GameBuildResponse { plan: GamePlan; from: 'claude' | 'offline' }
