/**
 * Remix (the owner, 2026-12-16): a player puts themselves in a game from the feed: their face on the hero (or on
 * anything they tap), up to three sounds in their own voice, their words and a look. The remix is a COPY of the
 * original's project (a published build carries its whole project in game.js) with the player's additions, published
 * like any game. Written fresh for the new design: nothing here comes from the engine-era remix.
 *
 *   remixCopy      the original's project as the player's new game: a new id, the name "<Title> with @you", every face
 *                  photo and every earlier remix's additions taken out (only YOUR face and voice go in a remix), and
 *                  `remix.of` the game it was made from (the review works out the original to credit).
 *   setFace        the face picture on an object: a 3D character's own face plate, otherwise a round sticker attached to
 *                  the object (a child sprite, so it moves, turns and is copied with it; a piece the game spawns carries
 *                  the face on every copy). In 3D the sticker floats above the object and turns to the camera.
 *   setVoice       a recorded sound for a slot: jump replaces the game's own jump sound (a sound object named "jump",
 *                  which the engine's find() takes before its synth); start and end are sound objects the feed plays
 *                  itself when a run starts and ends (nothing in the game triggers them).
 *   remixAdds      what of the player the remix carries (a remix needs at least a face, a sound or a line).
 *
 * The helpers change the project they are given (the studio calls them inside update()).
 */
import type { Asset, Project, Scene, SceneObject, Vec3 } from '../core/schema';
import { findScene, sceneMode } from '../core/schema';
import { clone } from '../core/defaults';
import { uid } from '../core/ids';
import { usedAssetIds } from '../export/assets';
import { assetPath } from '../export/swipeandplay';

export type VoiceSlot = 'jump' | 'start' | 'end';
export const VOICE_SLOTS: readonly VoiceSlot[] = ['jump', 'start', 'end'];

/** Every object a remix adds carries this tag; FACE_TAG and VOICE_TAG say which. */
export const REMIX_TAG = 'remix';
export const FACE_TAG = 'remix-face';
export const VOICE_TAG = 'remix-voice';
/** The sound objects' names: "jump" is the name the engine's jump sound looks up. */
export const VOICE_OBJECT_NAME: Record<VoiceSlot, string> = { jump: 'jump', start: 'remix start', end: 'remix end' };

/** Object kinds a face can go on (things a player sees). */
const FACE_KINDS = new Set<SceneObject['kind']>(['sprite', 'character', 'primitive', 'model', 'group', 'text']);
export const canWearFace = (o: SceneObject): boolean => FACE_KINDS.has(o.kind) && !o.tags.includes(REMIX_TAG);

/** The scene a run starts in, in a feed (the feed settings' play scene, else the start scene). */
export function playScene(p: Project): Scene | undefined {
  const named = p.settings.feed?.play?.scene;
  return (named ? findScene(p, named) : undefined) ?? findScene(p, p.start) ?? p.scenes[0];
}

/**
 * The game's hero in its play scene, if it has one a face can go on: the object tagged "player", else one named
 * player or hero, else a character. Most puzzle and card games have none: there the player taps what wears the face.
 */
export function heroOf(p: Project): { scene: Scene; object: SceneObject } | null {
  const scene = playScene(p);
  if (!scene) return null;
  const fits = scene.objects.filter(canWearFace);
  const object = fits.find((o) => o.tags.includes('player'))
    ?? fits.find((o) => /^(player|hero)$/i.test(o.name.trim()))
    ?? fits.find((o) => o.kind === 'character');
  return object ? { scene, object } : null;
}

/** Where an object is, by id: its scene and itself. */
export function objectById(p: Project, id: string): { scene: Scene; object: SceneObject } | null {
  for (const scene of p.scenes) {
    const object = scene.objects.find((o) => o.id === id);
    if (object) return { scene, object };
  }
  return null;
}

/** The imported assets of a published build: their bytes are in the build (assets/<id>.<ext>), not on this device. */
export function buildFiles(p: Project): Array<{ asset: Asset; path: string }> {
  const used = usedAssetIds(p);
  return p.assets.filter((a) => used.has(a.id) && (a.blobKey || a.source === 'import')).map((asset) => ({ asset, path: assetPath(asset) }));
}

const isFacePhoto = (a: Asset | undefined): boolean => !!a && a.meta.face === true;

/**
 * The original's project as the player's new remix. `of` is the game it is made from (its feed id), `title` its new
 * name. Taken out: every earlier remix's additions (objects tagged "remix", the faces and sounds they used), every face
 * photo on a character, and the assets nothing uses any more. Assets keep their ids, so every object still finds its
 * art; the studio puts the imported ones' bytes on this device (buildFiles) before it opens the copy.
 */
export function remixCopy(original: Project, opts: { of: string; title: string; now?: number }): Project {
  const p = clone(original);
  const now = opts.now ?? Date.now();
  p.id = uid('p');
  p.name = opts.title;
  p.createdAt = now;
  p.updatedAt = now;
  const earlier = p.remix;
  delete p.remix;
  const dropped = new Set<string>([earlier?.face, ...Object.values(earlier?.sounds ?? {})].filter((x): x is string => !!x));
  for (const s of p.scenes) {
    const gone = new Set(s.objects.filter((o) => o.tags.includes(REMIX_TAG)).map((o) => o.id));
    // A child of something taken out goes too.
    let grew = true;
    while (grew) {
      grew = false;
      for (const o of s.objects) if (!gone.has(o.id) && o.parent && gone.has(o.parent)) { gone.add(o.id); grew = true; }
    }
    s.objects = s.objects.filter((o) => !gone.has(o.id));
    for (const o of s.objects) {
      // Only the remixer's own face goes in a remix: a face photo the original's maker (or an earlier remixer) put on
      // a character comes off.
      if (o.character?.face && (dropped.has(o.character.face) || isFacePhoto(p.assets.find((a) => a.id === o.character!.face)))) {
        dropped.add(o.character.face);
        delete o.character.face;
      }
    }
  }
  const used = usedAssetIds(p);
  p.assets = p.assets.filter((a) => used.has(a.id) || !(dropped.has(a.id) || isFacePhoto(a)));
  p.remix = { of: opts.of };
  return p;
}

/** The size and place of a face sticker on an object, in its own units. */
function stickerFit(p: Project, scene: Scene, o: SceneObject): { size: number; at: Vec3; turn: boolean } {
  const flat = sceneMode(p, scene) === '2d';
  if (o.kind === 'sprite' && o.sprite) {
    const w = Math.abs(o.sprite.width) || 1, h = Math.abs(o.sprite.height) || 1;
    const size = round(Math.min(w, h) * 0.62);
    return flat ? { size, at: [0, round(h * 0.16), 0.05], turn: false } : { size, at: [0, round(h * 0.5 + size * 0.6), 0], turn: true };
  }
  if (o.kind === 'text') return { size: 0.6, at: flat ? [0, 0.6, 0.05] : [0, 0.8, 0], turn: !flat };
  if (o.kind === 'character') {
    const h = o.character?.height ?? 1.8;
    return { size: round(h * 0.3), at: [0, round(h + 0.25), 0], turn: true };
  }
  // A primitive, a model or a group: drawn at about one unit.
  return flat ? { size: 0.72, at: [0, 0.06, 0.6], turn: false } : { size: 0.8, at: [0, 1.05, 0], turn: true };
}
const round = (n: number) => Math.round(n * 1000) / 1000;

/** The face sticker on this project, if any (it is the only object tagged remix-face). */
export function faceSticker(p: Project): { scene: Scene; object: SceneObject } | null {
  for (const scene of p.scenes) {
    const object = scene.objects.find((o) => o.tags.includes(FACE_TAG));
    if (object) return { scene, object };
  }
  return null;
}

/** Takes the face objects off (the sticker, and a character's face plate showing the remix's face). */
function takeFaceOff(p: Project): void {
  const was = p.remix?.face;
  for (const s of p.scenes) {
    s.objects = s.objects.filter((o) => !o.tags.includes(FACE_TAG));
    for (const o of s.objects) if (was && o.character?.face === was) delete o.character.face;
  }
}

/** Takes the face off and forgets its picture. */
export function clearFace(p: Project): void {
  const was = p.remix?.face;
  takeFaceOff(p);
  if (p.remix) { delete p.remix.face; delete p.remix.faceOn; }
  if (was && !usedAssetIds(p).has(was)) p.assets = p.assets.filter((a) => a.id !== was);
}

/**
 * Puts the face picture (asset `assetId`, already in p.assets) on the object `targetId`, moving it there when it was
 * on something else. A 3D character made from a preset wears it on its own face plate; anything else gets a round
 * sticker. Returns false when the object is not there or cannot wear a face (a light, a sound...).
 */
export function setFace(p: Project, targetId: string, assetId: string): boolean {
  const found = objectById(p, targetId);
  if (!found || !canWearFace(found.object) || !p.remix || !p.assets.some((a) => a.id === assetId)) return false;
  const old = p.remix.face;
  takeFaceOff(p);
  const { scene, object } = found;
  if (object.kind === 'character' && object.character && !object.character.asset) {
    object.character.face = assetId;
  } else {
    const fit = stickerFit(p, scene, object);
    const sticker: SceneObject = {
      id: uid('o'),
      name: 'My face',
      kind: 'sprite',
      parent: object.id,
      position: fit.at,
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      visible: true,
      tags: [REMIX_TAG, FACE_TAG],
      ignoreTaps: true,
      sprite: { asset: assetId, width: fit.size, height: fit.size },
      behaviours: fit.turn ? [{ id: uid('b'), kind: 'builtin', ref: 'billboard', name: 'Face the camera', on: true, settings: {} }] : [],
    };
    // Right after the object it wears, so it is drawn and copied with it.
    scene.objects.splice(scene.objects.indexOf(object) + 1, 0, sticker);
  }
  p.remix.face = assetId;
  p.remix.faceOn = object.id;
  if (old && old !== assetId && !usedAssetIds(p).has(old)) p.assets = p.assets.filter((a) => a.id !== old);
  return true;
}

/** Makes the face sticker bigger or smaller (`grow` times, kept between 0.3 and 3 of where it started) or moves it up and down. */
export function fitFace(p: Project, change: { grow?: number; up?: number }): void {
  const found = faceSticker(p);
  if (!found?.object.sprite) return;
  const sp = found.object.sprite;
  if (change.grow) {
    const next = round(Math.min(3, Math.max(0.1, sp.width * change.grow)));
    sp.width = next; sp.height = next;
  }
  if (change.up) found.object.position = [found.object.position[0], round(found.object.position[1] + change.up * sp.height), found.object.position[2]];
}

/** The slots this game can use: start and end always; jump when something in the game makes the jump sound. */
export function voiceSlotsFor(p: Project): VoiceSlot[] {
  return playsJump(p) ? ['jump', 'start', 'end'] : ['start', 'end'];
}

/** Behaviours that make the engine's jump sound (runtime/builtins*.ts: game.sound('jump')). */
const JUMPERS = new Set(['tapJump', 'autoJump', 'flapFly', 'laneSwipe', 'firstPerson']);
export function playsJump(p: Project): boolean {
  for (const s of p.scenes) {
    for (const o of s.objects) {
      // A bounce pad's sound is 'jump' unless it was changed.
      if (o.behaviours.some((b) => b.on !== false && b.kind === 'builtin' && (JUMPERS.has(b.ref) || (b.ref === 'bouncePad' && (b.settings.sound ?? 'jump') === 'jump')))) return true;
      if (o.kind === 'sound' && !o.tags.includes(REMIX_TAG) && o.name.trim().toLowerCase() === 'jump') return true;
    }
    if (s.rules.some((r) => r.then.some((a) => a.type === 'playSound' && /^jump$/i.test(String(a.params.target ?? a.params.preset ?? ''))))) return true;
  }
  return p.scripts.some((s) => /sound\(\s*['"]jump['"]/.test(s.source));
}

/**
 * The recorded sound `assetId` (already in p.assets) for a slot, or null to take it off. Jump: a sound object named
 * "jump" first in every scene (the engine finds it before its own synth). Start and end: one sound object in the play
 * scene, so the build carries the file; the feed plays it.
 */
export function setVoice(p: Project, slot: VoiceSlot, assetId: string | null): void {
  if (!p.remix) return;
  const was = p.remix.sounds?.[slot];
  for (const s of p.scenes) s.objects = s.objects.filter((o) => !(o.tags.includes(VOICE_TAG) && o.tags.includes(`voice-${slot}`)));
  const sounds = { ...(p.remix.sounds ?? {}) };
  if (assetId) {
    const scenes = slot === 'jump' ? p.scenes : [playScene(p)].filter((s): s is Scene => !!s);
    for (const s of scenes) {
      // Jump goes first, so the engine finds it before any other "jump"; start and end go last (nothing looks them up).
      s.objects[slot === 'jump' ? 'unshift' : 'push']({
        id: uid('o'), name: VOICE_OBJECT_NAME[slot], kind: 'sound', parent: null, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        visible: true, tags: [REMIX_TAG, VOICE_TAG, `voice-${slot}`], ignoreTaps: true,
        sound: { asset: assetId, volume: 1, loop: false, autoplay: false }, behaviours: [],
      });
    }
    sounds[slot] = assetId;
  } else delete sounds[slot];
  p.remix.sounds = sounds;
  if (!Object.keys(sounds).length) delete p.remix.sounds;
  if (was && was !== assetId && !usedAssetIds(p).has(was)) p.assets = p.assets.filter((a) => a.id !== was);
}

/** The end-of-run line ('' takes it off). */
export function setLine(p: Project, line: string, max = 60): void {
  if (!p.remix) return;
  const t = line.replace(/\s+/g, ' ').trim().slice(0, max);
  if (t) p.remix.line = t; else delete p.remix.line;
}

/** The look ('none' or '' takes it off). */
export function setLook(p: Project, look: string): void {
  if (!p.remix) return;
  if (look && look !== 'none') p.remix.look = look; else delete p.remix.look;
}

/** What of the player the remix carries. */
export function remixAdds(p: Project): { face: boolean; voices: number; line: boolean; look: boolean } {
  const r = p.remix;
  return {
    face: !!r?.face && p.assets.some((a) => a.id === r.face),
    voices: Object.values(r?.sounds ?? {}).filter((id) => !!id && p.assets.some((a) => a.id === id)).length,
    line: !!r?.line,
    look: !!r?.look,
  };
}

/** A remix is ready to publish once it has something of the player: a face, a sound or a line. */
export function remixHasYou(p: Project): boolean {
  const a = remixAdds(p);
  return a.face || a.voices > 0 || a.line;
}

/** The face picture is a drawn face (a fox, a robot...), not a photo. */
export function faceIsDrawn(p: Project): boolean {
  const a = p.assets.find((x) => x.id === p.remix?.face);
  return !!a && a.meta.drawn === true;
}
