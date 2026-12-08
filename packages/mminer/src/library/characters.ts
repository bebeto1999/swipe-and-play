import type { CharacterPreset } from '../core/schema';
import { CHARACTER_CLIPS, PRESETS } from '../runtime/characters';

export interface LibraryCharacter {
  id: CharacterPreset;
  name: string;
  /** Set label: Sports, Adventure, Casual, Sci-fi. */
  set: string;
  blurb: string;
  /** Card background on the Assets screen. */
  bg: string;
  colors: { skin: string; shirt: string; pants: string; hair: string };
  animations: number;
  /** Bytes added to an export: procedural characters add none. */
  bytes: number;
}

const anims = CHARACTER_CLIPS.length;

/** The four rigged, procedural people. Any outfit, any colour: the colours here are the defaults. */
export const CHARACTERS: LibraryCharacter[] = [
  { id: 'striker', name: PRESETS.striker.label, set: PRESETS.striker.set, blurb: 'Quick on the court. Holds a racket or a bat.', bg: '#23304A', colors: { skin: '#E8B894', shirt: '#F2B33D', pants: '#2F5AA8', hair: '#3B2A1E' }, animations: anims, bytes: 0 },
  { id: 'knight', name: PRESETS.knight.label, set: PRESETS.knight.set, blurb: 'Broad shoulders and heavy steps. Swings a sword.', bg: '#2A2236', colors: { skin: '#D9A77C', shirt: '#8B6FE8', pants: '#3A3A4A', hair: '#2A1A10' }, animations: anims, bytes: 0 },
  { id: 'runner', name: PRESETS.runner.label, set: PRESETS.runner.set, blurb: 'Light and fast. Made for runners and platformers.', bg: '#1F3A2C', colors: { skin: '#C98A5E', shirt: '#58A77D', pants: '#F2F3F5', hair: '#1E1410' }, animations: anims, bytes: 0 },
  { id: 'robot', name: PRESETS.robot.label, set: PRESETS.robot.set, blurb: 'Metal body, glowing visor, the same moves.', bg: '#33261C', colors: { skin: '#A6ACB8', shirt: '#E05A5A', pants: '#5A6070', hair: '#4C8DFF' }, animations: anims, bytes: 0 },
];

export function libraryCharacter(id: string): LibraryCharacter | undefined {
  return CHARACTERS.find((c) => c.id === id);
}
