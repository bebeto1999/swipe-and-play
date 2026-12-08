/**
 * A rigged humanoid glTF as a character rig: its own glTF clips (anim component) and every library
 * clip (retargeted channel poses) through one player, with the same crossfades, upper-body layer and
 * Animator auto matching as the procedural characters.
 */
import * as pc from 'playcanvas';
import type { CharacterRig, PlayOptions } from '../characters';
import { rigClipNames } from '../characters';
import { resolveClip, styleClips } from './index';
import { AnimPlayer } from './player';
import { createRetargeter, findHumanoid, type Retargeter } from './retarget';

export interface GltfClip { name: string; track: pc.AnimTrack }

/**
 * A rig for a glTF instance with a humanoid skeleton, or null when the bones are not humanoid.
 * `clips` are the file's own animations, already named (idle, walk, run, dance…).
 */
export function humanoidRig(inst: pc.Entity, clips: GltfClip[]): (CharacterRig & { retarget: Retargeter }) | null {
  const bones = findHumanoid(inst);
  if (!bones) return null;
  // Capture the rest pose before the anim component touches the bones.
  const retarget = createRetargeter(inst, bones);
  const names = clips.map((c) => c.name);
  let anim: pc.AnimComponent | null = null;
  if (clips.length) {
    inst.addComponent('anim', { activate: true });
    anim = inst.anim!;
    for (const c of clips) anim.assignAnimation(c.name, c.track);
  }
  const own = (n: string) => names.find((x) => x === n) ?? names.find((x) => x.startsWith(n));
  const player = new AnimPlayer(resolveClip, styleClips('normal'));
  const ownLoco = !!own('idle') && (!!own('walk') || !!own('run'));
  player.externalLoco = ownLoco;
  player.ownLoco = ownLoco;
  let extNow = '';
  const showOwn = (n: string, fade: number, speed = 1) => {
    if (!anim) return;
    anim.speed = speed;
    if (n !== extNow) { anim.baseLayer?.transition(n, fade); extNow = n; }
  };
  player.onExternal = (n, fade, speed) => showOwn(n, fade, speed);
  if (anim) showOwn(own('idle') ?? names[0], 0);

  let clipList: string[] | null = null;
  const rig: CharacterRig & { retarget: Retargeter } = {
    root: inst, parts: {}, materials: {}, anim: player, retarget,
    get clips() { return (clipList ??= rigClipNames(names)); },
    get current() { return player.current; },
    set current(_v: string) { /* follows the player */ },
    play(name, opts?: PlayOptions) {
      const key = String(name ?? '').trim();
      const lower = key.toLowerCase();
      if (lower === 'idle' || lower === 'walk' || lower === 'run') { player.play(lower, opts); return; }
      const mine = opts?.layer === 'upper' ? undefined : own(lower);
      if (mine && anim) {
        showOwn(mine, opts?.fade ?? player.fadeDefault, opts?.speed ?? 1);
        player.playExternal(mine, opts);
        return;
      }
      player.play(key, opts);
    },
    stopLayer(fade) { player.stopLayer(fade); },
    update(dt, moveSpeed) {
      // The file's own idle / walk / run follow the speed while locomotion shows them.
      if (anim && player.externalLoco && player.inLocomotion) {
        const role = player.locoRole();
        const want = role === 'run' ? own('run') ?? own('walk') : role === 'walk' ? own('walk') ?? own('run') : own('idle');
        if (want) showOwn(want, 0.25, 1);
      }
      retarget.apply(player.update(dt, moveSpeed));
    },
    setFace() { /* no face slot on imported models */ },
    destroy() { /* the entity owns the component */ },
  };
  return rig;
}
