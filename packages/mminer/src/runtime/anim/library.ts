/**
 * The animation library: 500 named clips the AI and the studio can pick from (data only; the rig,
 * crossfades and playback live in the engine). Clip format and channel conventions: ./clip.ts.
 * Key poses for the core clips were checked against Eadweard Muybridge's public-domain motion
 * studies (see ./REFERENCES.md). Preview: scripts/anim-preview.html on the dev server.
 *
 * Ids never reuse the engine's built-in clip names (idle, walk, run, swing, smash, dive, cheer,
 * jump, hit, wave, sit, rise, fall, land, ...), so every library clip can be played by its id.
 */
import type { AnimCategory, AnimClip } from './clip';
import { IDLE_CLIPS } from './library-idle';
import { RUN_CLIPS, WALK_CLIPS } from './library-locomotion';
import { JUMP_CLIPS } from './library-jump';
import { MOVE_CLIPS } from './library-moves';
import { EMOTE_CLIPS } from './library-emotes';
import { DANCE_CLIPS } from './library-dance';
import { SPORT_CLIPS } from './library-sports';
import { FIGHT_CLIPS } from './library-fight';
import { EVERYDAY_CLIPS, MUSIC_CLIPS, WORK_CLIPS } from './library-life';
import { MAGIC_CLIPS, POSE_CLIPS, REACTION_CLIPS, SIT_CLIPS, SWIM_FLY_CLIPS, VEHICLE_CLIPS } from './library-more';

export const ANIM_LIBRARY: AnimClip[] = [
  ...IDLE_CLIPS, ...WALK_CLIPS, ...RUN_CLIPS, ...JUMP_CLIPS, ...MOVE_CLIPS, ...EMOTE_CLIPS, ...DANCE_CLIPS,
  ...SPORT_CLIPS, ...FIGHT_CLIPS, ...WORK_CLIPS, ...EVERYDAY_CLIPS, ...MUSIC_CLIPS, ...MAGIC_CLIPS,
  ...SIT_CLIPS, ...REACTION_CLIPS, ...SWIM_FLY_CLIPS, ...VEHICLE_CLIPS, ...POSE_CLIPS,
];

const BY_ID = new Map(ANIM_LIBRARY.map((c) => [c.id, c]));

/** The clip with this id, or undefined. */
export function animById(id: string): AnimClip | undefined {
  return BY_ID.get(id);
}

/** Display order of the categories. */
export const ANIM_CATEGORY_ORDER: AnimCategory[] = ['Idle', 'Walk', 'Run', 'Jump & fall', 'Moves', 'Emotes', 'Dance', 'Sports', 'Fight',
  'Work & tools', 'Everyday', 'Music', 'Magic', 'Sit & lie', 'Reactions', 'Swim & fly', 'Vehicles', 'Poses'];

/** Category to clip ids, in library order. */
export const ANIM_CATEGORIES: Record<AnimCategory, string[]> = (() => {
  const out = Object.fromEntries(ANIM_CATEGORY_ORDER.map((c) => [c, [] as string[]])) as Record<AnimCategory, string[]>;
  for (const c of ANIM_LIBRARY) out[c.category].push(c.id);
  return out;
})();

/**
 * Library clips for the engine's basic needs. The first group is what the Animator picks by itself
 * (idle / walk / run by speed; the jump phases in the air); the second maps the old built-in clip
 * names to their library replacements.
 */
export const ANIM_DEFAULTS = {
  idle: 'idle-breathe',
  walk: 'walk-normal',
  run: 'run-normal',
  jog: 'jog',
  sprint: 'run-sprint',
  jump: 'jump-basic',
  jumpStart: 'jump-start',
  rise: 'jump-rise',
  apex: 'jump-apex',
  fall: 'fall-loop',
  land: 'land-soft',
  crouch: 'crouch-idle',
  crouchWalk: 'crouch-walk',
  climb: 'climb',
  swim: 'swim-crawl',
  fly: 'fly-hero',
  // Old built-in names.
  swing: 'tennis-forehand',
  smash: 'tennis-smash',
  dive: 'dive-reach',
  cheer: 'cheer-jump',
  hit: 'hit-front',
  wave: 'wave-hello',
  sit: 'sit-idle',
} as const satisfies Record<string, string>;
