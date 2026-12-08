/**
 * Shared pieces of the puzzle section (Block Drop, Crown Swap, Double Up, Pour Sort, Pin Pull): a
 * seeded random generator for the play scripts, the title screen with its how-to lines, and the
 * pause / game-over screens of the endless games. The level games use the level picker, pause and
 * results screens of ../arcadekit.ts.
 */
import { newScreen } from '../../core/defaults';
import type { Screen, ScreenElement } from '../../core/schema';
import { act, el, rule, when, type ScreenColors } from '../arcadekit';
import { libraryArt } from '../library-art';
import type { Asset, Rule } from '../../core/schema';

/**
 * Pasted into play scripts: makeRng(seed) gives a random function in [0, 1). The same seed deals the
 * same game, so tests and bots can replay it; seed 0 means "a new game every time".
 */
export const RNG_JS = `function makeRng(seed) {
  let s = (Math.floor(Number(seed) || 0) >>> 0) || ((Math.random() * 4294967295) >>> 0) || 1;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
`;

/** Pack images by file id (public/library/pack/<id>.webp). */
const PACK_IMAGES: Record<string, { name: string; width: number; height: number; bytes: number }> = {
  'items-ruby': { name: 'Ruby', width: 128, height: 109, bytes: 5496 },
  'items-emerald': { name: 'Emerald', width: 123, height: 128, bytes: 7190 },
  'items-crystal': { name: 'Crystal', width: 119, height: 128, bytes: 7090 },
  'items-star': { name: 'Star', width: 128, height: 123, bytes: 6576 },
  'items-potion': { name: 'Potion', width: 99, height: 128, bytes: 6786 },
  'items-heart': { name: 'Heart', width: 128, height: 111, bytes: 5438 },
  'items-bomb': { name: 'Bomb', width: 107, height: 128, bytes: 5888 },
  'items-lightning': { name: 'Lightning', width: 95, height: 128, bytes: 6042 },
  'items-small-chest': { name: 'Small chest', width: 128, height: 112, bytes: 8398 },
  'items-key': { name: 'Key', width: 119, height: 128, bytes: 7646 },
  'items-clock': { name: 'Clock', width: 119, height: 128, bytes: 9196 },
  'tiles-crate': { name: 'Crate', width: 128, height: 128, bytes: 6886 },
  'tiles-ice-block': { name: 'Ice block', width: 128, height: 128, bytes: 7300 },
  'tiles-lava-block': { name: 'Lava block', width: 128, height: 128, bytes: 7638 },
  'tiles-stone-block': { name: 'Stone block', width: 128, height: 128, bytes: 5600 },
  'tiles-brick-block': { name: 'Brick block', width: 128, height: 128, bytes: 5452 },
  'space-plasma-ball': { name: 'Plasma ball', width: 128, height: 128, bytes: 8394 },
  'space-sparkle': { name: 'Sparkle', width: 116, height: 128, bytes: 7854 },
  'interface-lock': { name: 'Lock', width: 110, height: 128, bytes: 5742 },
  'interface-trophy-badge': { name: 'Trophy badge', width: 128, height: 121, bytes: 7910 },
  'bg-underwater': { name: 'Underwater background', width: 540, height: 960, bytes: 48468 },
};

/** A pack picture as a project asset. */
export function packImage(id: keyof typeof PACK_IMAGES & string): Asset {
  const f = PACK_IMAGES[id];
  return libraryArt({ file: `pack/${id}.webp`, kind: 'image', bytes: f.bytes, name: f.name, meta: { width: f.width, height: f.height } });
}

/** The bevelled white tile (tinted per block / number). */
export function blockTileArt(): Asset {
  return libraryArt({ file: 'block-tile.webp', kind: 'image', bytes: 1746, name: 'Block tile', meta: { width: 256, height: 256 } });
}

export interface TitleOpts {
  /** One or two big words. */
  title: string[];
  titleColors: string[];
  tagline: string;
  /** Three or four short lines on how to play. */
  howTo: string[];
  /** Where Play goes. */
  playScene: string;
  /** A line under Play (best score, stars). */
  footer: string;
  colors: ScreenColors;
}

/** The start screen: title at the top, how to play and Play at the bottom (the scene shows art in between). */
export function titleScreen(o: TitleOpts): Screen {
  const s = newScreen('Title screen', 'hud');
  const els: ScreenElement[] = [el({ type: 'spacer', anchor: 'top' })];
  o.title.forEach((t, i) => els.push(el({ type: 'text', text: t, anchor: 'top', size: 'huge', color: o.titleColors[i % o.titleColors.length] })));
  els.push(el({ type: 'text', text: o.tagline, anchor: 'top', color: o.colors.accent }));
  els.push(el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: o.colors.gold }));
  for (const line of o.howTo) els.push(el({ type: 'text', text: line, anchor: 'bottom', size: 'small', color: o.colors.dim }));
  els.push(el({ type: 'spacer', anchor: 'bottom' }));
  els.push(el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: o.playScene })] }));
  els.push(el({ type: 'text', text: o.footer, anchor: 'bottom', size: 'small', color: o.colors.gold }));
  s.elements = els;
  return s;
}

/** Pause for an endless game: resume, start over or go back to the title. */
export function endlessPause(c: ScreenColors, extra: ScreenElement[] = []): Screen {
  const s = newScreen('Pause', 'overlay');
  s.pausesGame = true;
  s.background = c.panel;
  s.elements = [
    el({ type: 'text', text: 'Paused', anchor: 'center', size: 'huge', color: c.text }),
    ...extra,
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'click' }), act('hideScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: 'New game', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  return s;
}

/**
 * Game over for an endless game: the play script fills resultTitle, resultMedal and resultLine,
 * keeps score / bestScore up to date and sets newBest; then it shows this screen.
 */
export function endlessResults(c: ScreenColors): Screen {
  const s = newScreen('Results', 'overlay');
  s.pausesGame = false;
  s.background = c.panel;
  s.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'big', color: c.text }),
    el({ type: 'text', text: '{score}', anchor: 'center', size: 'huge', color: c.gold }),
    el({ type: 'text', text: 'New best!', anchor: 'center', color: c.accent, showWhen: { name: 'newBest', op: 'eq', value: true } }),
    el({ type: 'text', text: 'Best {bestScore}', anchor: 'center', color: c.accent, showWhen: { name: 'newBest', op: 'eq', value: false } }),
    el({ type: 'text', text: '{resultMedal}', anchor: 'center', size: 'big', color: c.gold }),
    el({ type: 'text', text: '{resultLine}', anchor: 'center', size: 'small', color: c.dim }),
    el({ type: 'spacer', anchor: 'center' }),
    el({ type: 'button', text: 'Play again', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  return s;
}

/** Saves the best score the moment it changes. */
export function saveBestRule(name = 'bestScore'): Rule {
  return rule('Save best', 'progress', [when('varChanged', { name })], [act('save')], 'A new best score is saved on the device at once.');
}
