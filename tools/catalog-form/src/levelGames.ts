import { HOUSE_HANDLE, HOUSE_NAME } from '@sap/shared';
import type { GameDefinition } from './definitions';

/**
 * The level painter's first-party game (v1.2 step 4, `crlevel`): a runner made with the painter and rule cards,
 * as a creator would make it in the editor's advanced tools. Its first and last levels are painted (every crate,
 * gap, tower, row, coin arc and power-up placed on the timeline by the second the runner meets it), the middle
 * one is built from its pattern; five cards turn the boardwalk from day to dusk at 10 s and to night at 30 s
 * (with bubbly sounds), send a boss crate at 60 s and speed the run up once 12 coins are taken. Credited to the
 * house account like every catalog game; `definitions.ts` lists it after the variants' games, before
 * `pop-parade` and `rope-drop`.
 */
export const LEVEL_DEFINITIONS: ReadonlyArray<GameDefinition> = [
  {
    id: 'midnight-boardwalk',
    template: 'runner',
    title: 'Midnight Boardwalk',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['quick-reflex', 'silly'],
    length: 'medium',
    params: { speed: 6.5, gravity: 0.9, coins: true, theme: 'day' },
    texts: { title: 'Midnight Boardwalk', gameover: 'Wiped out!' },
    levels: [
      {
        pattern: 'flat',
        seed: 1701,
        pieces: [
          { at: 3, kind: 'crate' },
          { at: 5, kind: 'coins' },
          { at: 7, kind: 'crate' },
          { at: 9.5, kind: 'gap' },
          { at: 11.5, kind: 'coins' },
          { at: 13.5, kind: 'row' },
          { at: 16, kind: 'shield' },
          { at: 18, kind: 'tower' },
        ],
      },
      { pattern: 'hills', seed: 1702 },
      {
        pattern: 'gaps',
        seed: 1703,
        pieces: [
          { at: 3, kind: 'gap' },
          { at: 4.5, kind: 'coins' },
          { at: 7, kind: 'crate' },
          { at: 10, kind: 'gap' },
          { at: 12.5, kind: 'gap' },
          { at: 14, kind: 'magnet' },
          { at: 15.5, kind: 'coins' },
          { at: 17, kind: 'coins' },
          { at: 20, kind: 'tower' },
          { at: 23, kind: 'crate' },
          { at: 26, kind: 'gap' },
          { at: 28, kind: 'coins' },
        ],
      },
    ],
    rules: [
      { when: 'time', value: 10, effect: 'sky', to: 'dusk' },
      { when: 'time', value: 30, effect: 'sky', to: 'night' },
      { when: 'time', value: 30, effect: 'sounds', to: 'bubble' },
      { when: 'time', value: 60, effect: 'boss' },
      { when: 'coins', value: 12, effect: 'speed', to: 'faster' },
    ],
    palette: { bg: '#ff9a6b', bg2: '#3a2850', primary: '#ffe66d', secondary: '#1f6fb0', accent: '#b6f542', ink: '#1a1030' },
    look: 'beach',
    sound: 'soft',
    preview: { clip: 'preview.webm', seconds: 7 },
  },
];
