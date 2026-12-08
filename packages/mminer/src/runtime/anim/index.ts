/**
 * Character animation: clip format (clip.ts), the engine's own clips (core.ts), the animation library
 * (library.ts, registered here), lookups and styles (registry.ts), the player (player.ts) and the
 * joint maths (rigmath.ts). Rigs import from here so the library is always registered.
 */
import { ANIM_LIBRARY } from './library';
import { findClip, registerLibrary, searchClips } from './registry';
import type { AnimClip } from './clip';

registerLibrary(ANIM_LIBRARY);

export { findClip, searchClips, allClips, allClipIds, clipCategories, styleClips, libraryClips, LOCO_STYLES, type ClipInfo, type StyleClips } from './registry';
export type { AnimClip, AnimCategory, Channel, Pose } from './clip';

/**
 * A clip for a name a script or rule gave: the exact id or plain name, else the first clip whose
 * words match ("dance" → the first dance), else null.
 */
export function resolveClip(name: string): AnimClip | null {
  const exact = findClip(name);
  if (exact) return exact;
  const words = String(name ?? '').toLowerCase().replace(/[-_]+/g, ' ').trim();
  if (!words) return null;
  const hit = searchClips(words)[0];
  return hit ? findClip(hit.id) : null;
}
