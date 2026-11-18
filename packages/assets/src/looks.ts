import type { LibraryLook } from '@sap/templates';

/**
 * The library's looks. An image look is a themed set (a palette plus a motif per slot: the neon
 * hero is a robot, the ice hero a penguin), drawn for every image slot of every template, so a game
 * can take one look for all its pictures or mix them. A sound look is a synthesis style (a waveform
 * and an envelope) applied to every sound slot's gesture. Ids are stable: game JSON and the editor
 * name them; add looks, never rename one.
 */
export const IMAGE_LOOK_IDS = ['neon', 'desert', 'night-city', 'beach', 'ice', 'candy', 'ember', 'jungle'] as const;
export type ImageLookId = (typeof IMAGE_LOOK_IDS)[number];
export const SOUND_LOOK_IDS = ['chip', 'soft', 'bubble', 'buzz'] as const;
export type SoundLookId = (typeof SOUND_LOOK_IDS)[number];
export type LookId = ImageLookId | SoundLookId;

export interface Palette {
  /** Backdrop sky, top and bottom. */
  sky: string;
  sky2: string;
  /** The hero, runner or puck: the main colour and its shade. */
  body: string;
  body2: string;
  /** A second colour for details. */
  trim: string;
  /** Highlights: coins, rims, flowers. */
  accent: string;
  /** One loud colour for small touches (a scarf, a cherry, a flag). */
  pop: string;
  /** Outlines, eyes, the darkest tone. */
  ink: string;
  /** Shine and white parts. */
  light: string;
  /** Ground and its shade. */
  ground: string;
  ground2: string;
}

export interface ImageLook extends LibraryLook {
  id: ImageLookId;
  kind: 'image';
  palette: Palette;
}

export interface SoundLook extends LibraryLook {
  id: SoundLookId;
  kind: 'sound';
}

export const IMAGE_LOOKS: Readonly<Record<ImageLookId, ImageLook>> = {
  neon: {
    id: 'neon',
    kind: 'image',
    label: 'Neon',
    tags: ['neon', 'night', 'glow', 'synth'],
    palette: { sky: '#120a2e', sky2: '#3a0f6e', body: '#ff4fa3', body2: '#b8237a', trim: '#43e0ff', accent: '#b6f542', pop: '#ffe66d', ink: '#0a0518', light: '#f4f1ea', ground: '#1a0b3a', ground2: '#2b1257' },
  },
  desert: {
    id: 'desert',
    kind: 'image',
    label: 'Desert',
    tags: ['desert', 'sunny', 'warm', 'sand'],
    palette: { sky: '#ffd59a', sky2: '#ff8a50', body: '#3f9b5a', body2: '#2c7443', trim: '#d9713a', accent: '#ffd166', pop: '#ff5d8f', ink: '#3a200e', light: '#fff3df', ground: '#e8b86a', ground2: '#c98a3e' },
  },
  'night-city': {
    id: 'night-city',
    kind: 'image',
    label: 'Night city',
    tags: ['city', 'night', 'urban', 'rooftops'],
    palette: { sky: '#070b1a', sky2: '#26305c', body: '#5b63d9', body2: '#3a3f8f', trim: '#ffd166', accent: '#ff5d8f', pop: '#ff8c42', ink: '#05070f', light: '#e8ecff', ground: '#3a4060', ground2: '#262b44' },
  },
  beach: {
    id: 'beach',
    kind: 'image',
    label: 'Beach',
    tags: ['beach', 'summer', 'sea', 'sunny'],
    palette: { sky: '#bfefff', sky2: '#4cc9f0', body: '#ff6b5a', body2: '#d94a3d', trim: '#2ec4b6', accent: '#ffd166', pop: '#ff9f1c', ink: '#123a4f', light: '#fffaf0', ground: '#f6dca0', ground2: '#e3b96b' },
  },
  ice: {
    id: 'ice',
    kind: 'image',
    label: 'Ice',
    tags: ['ice', 'snow', 'cold', 'winter'],
    palette: { sky: '#e6f6ff', sky2: '#9fd3f0', body: '#2f4f73', body2: '#1d3550', trim: '#7fc4e8', accent: '#ff9f1c', pop: '#ff5a5a', ink: '#10283d', light: '#ffffff', ground: '#f2faff', ground2: '#b9def2' },
  },
  candy: {
    id: 'candy',
    kind: 'image',
    label: 'Candy',
    tags: ['candy', 'sweet', 'cute', 'pastel'],
    palette: { sky: '#ffe3f1', sky2: '#ffa8d5', body: '#ff5fae', body2: '#d93d8c', trim: '#7ad7f0', accent: '#fff07a', pop: '#e5383b', ink: '#5a1f3d', light: '#ffffff', ground: '#7a4a2e', ground2: '#5a3320' },
  },
  ember: {
    id: 'ember',
    kind: 'image',
    label: 'Ember',
    tags: ['fire', 'lava', 'hot', 'volcano'],
    palette: { sky: '#2a0a0a', sky2: '#6a1c07', body: '#ff7a2f', body2: '#d94f14', trim: '#ffd23f', accent: '#ff3d3d', pop: '#fff1a8', ink: '#1a0805', light: '#ffe8c8', ground: '#3a1a12', ground2: '#24100b' },
  },
  jungle: {
    id: 'jungle',
    kind: 'image',
    label: 'Jungle',
    tags: ['jungle', 'green', 'nature', 'wild'],
    palette: { sky: '#c9f29b', sky2: '#4caf50', body: '#3fae49', body2: '#2a7d33', trim: '#ffd23f', accent: '#ff6f3c', pop: '#e5383b', ink: '#0f2a12', light: '#f4ffe8', ground: '#6b4a2b', ground2: '#4a3320' },
  },
};

export const SOUND_LOOKS: Readonly<Record<SoundLookId, SoundLook>> = {
  chip: { id: 'chip', kind: 'sound', label: 'Chiptune', tags: ['chiptune', 'retro', 'arcade'] },
  soft: { id: 'soft', kind: 'sound', label: 'Soft', tags: ['soft', 'mellow', 'calm'] },
  bubble: { id: 'bubble', kind: 'sound', label: 'Bubble', tags: ['bubbly', 'cute', 'playful'] },
  buzz: { id: 'buzz', kind: 'sound', label: 'Buzz', tags: ['buzzy', 'gritty', 'loud'] },
};

/** Every look as the library manifest lists it (no palettes: those are the generator's business). */
export function libraryLooks(): LibraryLook[] {
  return [
    ...IMAGE_LOOK_IDS.map((id) => ({ id, kind: 'image' as const, label: IMAGE_LOOKS[id].label, tags: [...IMAGE_LOOKS[id].tags] })),
    ...SOUND_LOOK_IDS.map((id) => ({ id, kind: 'sound' as const, label: SOUND_LOOKS[id].label, tags: [...SOUND_LOOKS[id].tags] })),
  ];
}

export const isImageLook = (id: string): id is ImageLookId => (IMAGE_LOOK_IDS as ReadonlyArray<string>).includes(id);
export const isSoundLook = (id: string): id is SoundLookId => (SOUND_LOOK_IDS as ReadonlyArray<string>).includes(id);
