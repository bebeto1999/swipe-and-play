import { t } from '@sap/shared/i18n';
import { named } from '@/i18n/say';
import type { Action, Condition, Rule } from '@sap/mminer/core/schema';
import { songTitle } from '@sap/mminer/library/songs';

/**
 * A rule in the maker's language, for the Logic, Rule and Flow screens. The engine has the same words in English
 * (`runtime/rules.ts`), which the AI reads; `i18n/say.test.ts` holds the two to the same English, type by type.
 */

type Name = (ref: string) => string;

const OPS: Record<string, string> = {
  eq: t('is'), '=': t('is'), '==': t('is'), ne: t('is not'), '!=': t('is not'), lt: t('is under'), '<': t('is under'), lte: t('is at most'), '<=': t('is at most'),
  gt: t('is over'), '>': t('is over'), gte: t('reaches'), '>=': t('reaches'),
};
const SIDES: Record<string, string> = { player: t(' on the player side'), opponent: t(' on the opponent side') };

export function describeCondition(c: Condition, name: Name = (x) => x): string {
  const p = c.params;
  const s = (k: string, d = '') => String(p[k] ?? d);
  switch (c.type) {
    case 'sceneStart': return t('the scene starts');
    case 'every': return t`every ${s('seconds', '1')} s`;
    case 'tap': return s('target', '*') === '*' || s('target') === 'anywhere' ? t('the player taps anywhere') : t`the player taps ${name(s('target'))}`;
    case 'swipe': return s('target', 'anywhere') === 'anywhere' || s('target') === '*' ? t('the player swipes') : t`the player swipes on ${name(s('target'))}`;
    case 'keyDown': return t`key ${s('key', 'any')} is pressed`;
    case 'collide': return t`${name(s('a', 'anything'))} touches ${name(s('b', 'anything'))}`;
    case 'enter': return t`${name(s('a'))} enters ${name(s('b'))}`;
    case 'exit': return t`${name(s('a'))} leaves ${name(s('b'))}`;
    case 'lands': {
      const where = s('in', 'any') === 'in' ? t(' in') : s('in', 'any') === 'out' ? t(' out') : '';
      const side = s('side', 'any');
      return t`${name(s('target', t('the ball')))} lands${where}${side === 'any' ? '' : SIDES[side] ?? t` on the ${side} side`}`;
    }
    case 'near': return t`${name(s('a'))} is within ${s('distance', '1')} m of ${name(s('b'))}`;
    case 'varCompare': return `${s('name')} ${OPS[s('op', 'eq')] ?? s('op')} ${s('value')}`;
    case 'varVsVar': return `${s('name')} ${OPS[s('op', 'gt')] ?? s('op')} ${s('other')}`;
    case 'chance': return t`a ${s('percent', '50')}% chance`;
    case 'belowFloor': return t`${name(s('target'))} falls below ${s('y', '-5')}`;
    case 'animationEnd': return t`${name(s('target'))} finishes ${s('clip')}`;
    case 'timerDone': return t`timer ${s('name')} ends`;
    case 'varChanged': return t`${s('name')} changes`;
    case 'beat': { const n = Number(p.every ?? 1); return n === 0.5 ? t('twice a beat') : n > 1 ? t`every ${n} beats` : t('every beat'); }
    case 'onBeat': return p.window === 'easy' ? t('it is right on the beat (easy)') : p.window === 'strict' ? t('it is right on the beat (strict)') : t('it is right on the beat');
    default: return c.type;
  }
}

export function describeAction(a: Action, name: Name = (x) => x): string {
  const p = a.params;
  const s = (k: string, d = '') => String(p[k] ?? d);
  switch (a.type) {
    case 'setVar': return `${s('name')} = ${s('value')}`;
    case 'addVar': return `${s('name')} ${Number(p.value ?? 1) >= 0 ? '+' : '-'} ${Math.abs(Number(p.value ?? 1))}`;
    case 'toggleVar': return t`toggle ${s('name')}`;
    case 'playAnim': return t`Play animation: ${s('clip')} on ${name(s('target'))}`;
    case 'playSound': return t`Sound: ${p.target ? name(s('target')) : named(s('preset'), 'sound')}`;
    case 'playMusic': return p.song ? t`Change the music to ${songTitle(s('song'))}` : t('Change the music');
    case 'stopMusic': return t('Stop the music');
    case 'goToScene': return t`Go to scene: ${name(s('scene'))}`;
    case 'showScreen': return t`Show screen: ${name(s('screen'))}`;
    case 'hideScreen': return t`Hide screen: ${name(s('screen'))}`;
    case 'spawn': return p.at ? t`Spawn ${name(s('template'))} at ${name(s('at'))}` : t`Spawn ${name(s('template'))}`;
    case 'destroy': return t`Remove ${name(s('target'))}`;
    case 'show': return t`Show ${name(s('target'))}`;
    case 'hide': return t`Hide ${name(s('target'))}`;
    case 'moveTo': return t`Move ${name(s('target'))} to ${name(s('to'))}`;
    case 'teleport': return t`Put ${name(s('target'))} at ${name(s('to'))}`;
    case 'launch': {
      const way = s('direction', 'forward');
      const where = way === 'swipe' ? t('along the swipe') : way === 'forward' ? t('forward') : way === 'up' ? t('up') : way;
      return t`Launch ${name(s('target'))} ${where}`;
    }
    case 'setSpeedScale': {
      const factor = Number(p.factor ?? 1);
      if (p.absolute === true || p.absolute === 'true') return factor === 0 ? t`Stop ${name(s('target'))}` : t`${name(s('target'))} speed = ${factor}× normal`;
      return t`${name(s('target'))} speed ${factor >= 1 ? '+' : '-'} ${Math.round(Math.abs(factor - 1) * 100)}%`;
    }
    case 'addForce': return t`Push ${name(s('target'))}`;
    case 'setLook': return t`Look: ${named(s('look'), 'look')}`;
    case 'log': return t`Log: ${s('text')}`;
    case 'save': return t('Save progress');
    case 'startTimer': return t`Start timer ${s('name')} (${s('seconds')} s)`;
    case 'slowMotion': return t`Slow motion x${s('factor', '0.3')}`;
    case 'pause': return t('Pause');
    case 'resume': return t('Resume');
    case 'restartScene': return t('Restart the scene');
    case 'effect': {
      const what = name(s('target'));
      const verb = s('do', 'play');
      return verb === 'play' ? t`play effect ${what}` : verb === 'burst' ? t`burst effect ${what}` : verb === 'stop' ? t`stop effect ${what}` : `${verb} effect ${what}`;
    }
    case 'vibrate': return t('Vibrate');
    case 'endRun': return t('End the run');
    case 'levelDone': return t('Level done');
    case 'serve': return t`Serve ${name(s('target'))} from ${name(s('from'))} to ${name(s('towards'))}`;
    case 'maxVar': return t`${s('name')} = highest of ${s('name')} and ${s('from')}`;
    case 'shake': return t('Shake the camera');
    case 'flash': return t`Flash ${s('color', t('white'))}`;
    case 'burst': return t`Particles at ${name(s('at', t('it')))}`;
    case 'popText': return t`Show "${s('text', '+1')}" at ${name(s('at', t('it')))}`;
    case 'callScript': return `${name(s('target'))}.${s('method')}()`;
    case 'mulVar': return `${s('name')} × ${s('by', '2')}`;
    case 'clampVar': return t`Keep ${s('name')} between ${s('min', '0')} and ${s('max', '10')}`;
    case 'randomVar': return t`${s('name')} = random ${s('min', '1')} to ${s('max', '6')}`;
    case 'calcVar': return `${s('name')} = ${s('expr')}`;
    case 'pickVar': return t`${s('name')} = one of ${s('values')}`;
    case 'postPulse': return t('Pulse the glow');
    case 'setLight': return `${p.intensity !== undefined ? t`Light ${name(s('target'))} to ${s('intensity')}` : t`Light ${name(s('target'))}`}${p.color ? ` ${s('color')}` : ''}`;
    default: return a.type;
  }
}

export function describeRule(r: Rule, name?: Name): string {
  return t`When ${r.when.map((c) => describeCondition(c, name)).join(t(' and '))} → ${r.then.map((a) => describeAction(a, name)).join(', ')}`;
}
