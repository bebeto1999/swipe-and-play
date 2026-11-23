import { HOUSE_HANDLE, HOUSE_NAME } from '@sap/shared';
import type { GameDefinition } from './definitions';

/**
 * The variants' first-party games (v1.2 step 3, `crvarnt`): one per variant family, each playing differently
 * from the catalog's older games of its template, not only looking different: a runner that ducks under
 * hanging bars with a magnet on the track, a runner that jumps twice over wide lava gaps with a shield, a
 * three-lane tap game with hold notes, and a flick game whose goals slide about in the wind. New looks per
 * template (candy and ember runners, a beach tap game, a desert flick table), credited to the house account
 * like every catalog game. `definitions.ts` lists them after the text games, before `pop-parade` and `rope-drop`.
 */
const CLIP = { clip: 'preview.webm', seconds: 7 } as const;

export const VARIANT_DEFINITIONS: ReadonlyArray<GameDefinition> = [
  {
    id: 'candy-limbo',
    template: 'runner',
    title: 'Candy Limbo',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['silly', 'quick-reflex'],
    length: 'short',
    params: { speed: 6, gravity: 1, coins: true, theme: 'dusk', move: 'duck', obstacles: 'crates', powerup: 'magnet' },
    texts: { title: 'Candy Limbo', gameover: 'Sticky end!' },
    levels: [
      { pattern: 'flat', seed: 1510 },
      { pattern: 'hills', seed: 1610, speed: 1.1 },
    ],
    palette: { bg: '#ffb3d9', bg2: '#ff8fb8', primary: '#7fe0ff', secondary: '#c45a9a', accent: '#ffe66d', ink: '#3a1030' },
    look: 'candy',
    sound: 'bubble',
    preview: CLIP,
  },
  {
    id: 'lava-leap',
    template: 'runner',
    title: 'Lava Leap',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['quick-reflex'],
    length: 'short',
    params: { speed: 6.5, gravity: 1.1, coins: true, theme: 'night', move: 'double-jump', obstacles: 'towers', powerup: 'shield' },
    texts: { title: 'Lava Leap', gameover: 'Too hot!' },
    levels: [
      { pattern: 'gaps', seed: 1511 },
      { pattern: 'flat', seed: 1611, speed: 1.1 },
    ],
    palette: { bg: '#1a0a0a', bg2: '#5a1a0a', primary: '#ff8c3a', secondary: '#8a2a1a', accent: '#ffe66d', ink: '#120505' },
    look: 'ember',
    sound: 'buzz',
    preview: CLIP,
  },
  {
    id: 'tide-lanes',
    template: 'tap-timing',
    title: 'Tide Lanes',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['rhythm', 'chill'],
    length: 'medium',
    params: { bpm: 95, 'hit-window': 150, lives: 4, mirror: false, beat: 'bounce', lanes: 'three', holds: true },
    texts: { title: 'Tide Lanes', cheer: 'Riding the wave!' },
    levels: [
      { pattern: 'steady', seed: 1521 },
      { pattern: 'syncopated', seed: 1522 },
      { pattern: 'steady', seed: 1523, speed: 1.2 },
    ],
    palette: { bg: '#43b0ff', bg2: '#f2d39b', primary: '#ff8c5a', secondary: '#1f6fb0', accent: '#ffe66d', ink: '#0a2a40' },
    look: 'beach',
    sound: 'soft',
    preview: CLIP,
  },
  {
    id: 'mesa-gusts',
    template: 'flick',
    title: 'Mesa Gusts',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['aim', 'silly'],
    length: 'short',
    params: { friction: 0.04, power: 3.5, walls: 1, 'tilt-assist': false, table: 'felt', moving: true, wind: true },
    texts: { title: 'Mesa Gusts', win: 'Against the wind!' },
    levels: [
      { pattern: 'open', seed: 1536 },
      { pattern: 'open', seed: 1636 },
      { pattern: 'corridor', seed: 1736 },
    ],
    palette: { bg: '#e3b878', bg2: '#b98646', primary: '#ff4fa3', secondary: '#8a5f2e', accent: '#43e0ff', ink: '#2a1a0a' },
    look: 'desert',
    sound: 'chip',
    // The desert puck is backyard-hoops' own: an ember one here.
    looks: { puck: 'ember' },
    preview: CLIP,
  },
];
