import type { Project } from '../core/schema';
import { Game, type GameOptions } from './game';

export { Game } from './game';
export type { GameOptions } from './game';
export * from './bridge';
export { BUILTINS, builtinsFor, builtinDefaults } from './builtins';
export { compileScript, violatesPolicy, findImports, SCRIPT_TEMPLATE } from './scripts';
export { describeRule, describeCondition, describeAction } from './rules';
export { CHARACTER_CLIPS, PRESETS } from './characters';
export { detectTier, PROFILES } from './quality';
export { runScriptTest } from './test';

/** Boots a project into a container and returns the running game. */
export async function boot(container: HTMLElement, project: Project, opts: GameOptions = {}): Promise<Game> {
  const game = new Game(container, project, opts);
  await game.start();
  return game;
}
