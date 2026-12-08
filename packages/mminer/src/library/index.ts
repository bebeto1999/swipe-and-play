/**
 * The built-in asset library. Everything here is procedural: characters, props and effects add
 * 0 bytes to an export; a library sprite adds its PNG only once it is used in a scene.
 */
import { CHARACTERS } from './characters';
import { MODELS } from './models';
import { SPRITES } from './sprites';
import { SOUNDS } from './sounds';
import { EFFECTS } from './effects';
import { packCount } from './pack';

export * from './characters';
export * from './models';
export * from './sprites';
export * from './sounds';
export * from './effects';
export * from './pack';

export const LIBRARY = {
  characters: CHARACTERS,
  models: MODELS,
  sprites: SPRITES,
  sounds: SOUNDS,
  effects: EFFECTS,
} as const;

/** How many items the library holds (for the search placeholder). */
export function libraryCount(): number {
  return CHARACTERS.length + MODELS.length + SPRITES.length + SOUNDS.length + EFFECTS.length + packCount();
}
