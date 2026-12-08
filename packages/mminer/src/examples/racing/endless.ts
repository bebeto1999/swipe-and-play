/**
 * Shared screens and saving for the racing section's endless games (Hill Climber, Drift Line,
 * Traffic Rush): a pause overlay and a results overlay that go back to the game's own hub scene
 * (garage or menu) instead of a level select, and the rule that saves whenever a script bumps
 * `saveTick`.
 */
import { newScreen, newVariable } from '../../core/defaults';
import type { Rule, Screen, Variable } from '../../core/schema';
import { act, el, rule, when, type ScreenColors } from '../arcadekit';

/** Variables every endless racing game shows on its results screen. */
export function endlessVariables(): Variable[] {
  return [
    newVariable('saveTick', 0), newVariable('resultTitle', ''), newVariable('resultStars', ''),
    newVariable('resultLine1', ''), newVariable('resultLine2', ''), newVariable('won', false), newVariable('newBest', false),
  ];
}

/** Pasted into the play scripts: ask the save rule to save now. */
export const SAVE_JS = `function saveNow(game) { game.set("saveTick", Number(game.get("saveTick") || 0) + 1); }
function medalLine(n) { return ["☆☆☆ no medal yet", "★☆☆ Bronze", "★★☆ Silver", "★★★ Gold"][Math.max(0, Math.min(3, n))]; }
`;

export function saveTickRule(): Rule {
  return rule('Save', 'progress', [when('varChanged', { name: 'saveTick' })], [act('save')], 'Whenever the game script says so (a run ended, something was bought), save on the device.');
}

/** Pause: resume, restart, and back to the hub scene (and the menu when the hub is not the menu). */
export function endlessPause(c: ScreenColors, hub: { scene: string; label: string }, extra = [] as ReturnType<typeof el>[]): Screen {
  const s = newScreen('Pause', 'overlay');
  s.pausesGame = true;
  s.background = c.panel;
  s.elements = [
    el({ type: 'text', text: 'Paused', anchor: 'center', size: 'huge', color: c.text }),
    ...extra,
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'click' }), act('hideScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
    el({ type: 'button', text: hub.label, anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: hub.scene })] }),
  ];
  return s;
}

/**
 * Results of a run: the script fills resultTitle (how it ended), resultStars (the medal line),
 * resultLine1 (score), resultLine2 (best) and newBest, then shows it.
 */
export function endlessResults(c: ScreenColors, hub: { scene: string; label: string }, menu?: string): Screen {
  const s = newScreen('Results', 'overlay');
  s.pausesGame = false;
  s.background = c.panel;
  s.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'huge', color: c.text }),
    el({ type: 'text', text: '{resultStars}', anchor: 'center', size: 'big', color: c.gold }),
    el({ type: 'text', text: '{resultLine1}', anchor: 'center', size: 'big', color: c.accent }),
    el({ type: 'text', text: 'NEW BEST!', anchor: 'center', size: 'normal', color: c.gold, showWhen: { name: 'newBest', op: 'eq', value: true } }),
    el({ type: 'text', text: '{resultLine2}', anchor: 'center', size: 'small', color: c.dim }),
    el({ type: 'spacer', anchor: 'center' }),
    el({ type: 'button', text: 'Play again', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: hub.label, anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: hub.scene })] }),
    ...(menu ? [el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: menu })] })] : []),
  ];
  return s;
}
