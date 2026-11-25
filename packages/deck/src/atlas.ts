// Its own entry (`@sap/deck/atlas`): zod without its eval probe first, as the index does.
import './jitless';
import { z } from 'zod';
import { checkFrame, cutFrame, isClear, type ArtIssue } from './art/frame';
import type { RgbaImage } from './art/image';
import {
  ART_SLOTS,
  ART_SLOT_ID_PATTERN,
  ART_SLOT_ID_RULE,
  ATLAS_FILE_PATTERN,
  ATLAS_MAX_BYTES,
  ATLAS_SIDES,
  ATLASES_MAX,
  HEX_COLOUR_PATTERN,
  LICENSE_TAGS,
  PALETTE_SIZE,
  SOUND_FILE_PATTERN,
  SOUND_KINDS,
  SOUND_MAX_BYTES,
  SOUNDS_MAX,
  bytesWords,
  overWords,
  slotKindOf,
} from './art/spec';
import { fail, issuesOf, type Issue, type Validation } from './validation';
import { DECK_ID_PATTERN, DECK_ID_RULE, LOCAL_ID_PATTERN, LOCAL_ID_RULE, PACK_MAX_BYTES } from './vocabulary';

/**
 * The atlas manifest (v2.0 step 6, `e2artsp`): how a pack's pictures and sounds are described, what step 7's packs are
 * written in. One JSON beside the pack's files:
 *
 * ```json
 * { "v": 1, "pack": "meadow", "name": "Meadow",
 *   "palette": ["#141413", "#c8f03a", "#8ed3f5", "#f3efe6"],
 *   "atlases": [{ "file": "things-256.webp", "w": 1024, "h": 1024, "bytes": 81234 }],
 *   "slots": [{ "id": "hero", "frames": [{ "pose": "idle", "atlas": "things-256.webp", "x": 0, "y": 0 }],
 *               "license": "generated", "source": "higgsfield: meadow sheet 1, seed 4711" }],
 *   "sounds": [{ "id": "jump", "kind": "sound", "file": "jump.mp3", "bytes": 9120, "license": "cc0",
 *                "source": "https://..." }] }
 * ```
 *
 * A slot's kind is the start of its id (`hero`, `enemy-2`, `prop-coin`: `slotKindOf`), so its frames have the kind's
 * fixed size (`ART_SLOTS`); a frame sits on its atlas's grid of that size; every slot and sound carries a license tag
 * and its source; the pack's files weigh at most `PACK_MAX_BYTES` (1.5 MB). `validateAtlasManifest` checks the JSON;
 * `checkAtlasFiles` the files against it (their bytes, the atlases' pixels, every frame through `checkFrame`).
 */
export const ATLAS_MANIFEST_VERSION = 1 as const;

const License = z.enum(LICENSE_TAGS, { error: (issue) => `${typeof issue.input === 'string' ? `"${issue.input}"` : 'that'} is not a license tag (${LICENSE_TAGS.join(', ')})` });
const Source = z.string().min(1).max(200);
const Credit = z.string().min(1).max(120);
const Bytes = z.number().int().min(1);

export const AtlasFileSchema = z.strictObject({
  file: z.string().regex(ATLAS_FILE_PATTERN, 'an atlas is a .webp file named in lower-case letters, digits and dashes'),
  w: z.number().int().refine((n) => (ATLAS_SIDES as readonly number[]).includes(n), { message: `an atlas side is one of ${ATLAS_SIDES.join(', ')} pixels` }),
  h: z.number().int().refine((n) => (ATLAS_SIDES as readonly number[]).includes(n), { message: `an atlas side is one of ${ATLAS_SIDES.join(', ')} pixels` }),
  bytes: Bytes.max(ATLAS_MAX_BYTES, { message: `an atlas weighs at most ${bytesWords(ATLAS_MAX_BYTES)}` }),
});

export const AtlasFrameSchema = z.strictObject({
  /** The pose's name (`idle`, `jump`...), unique in its slot. */
  pose: z.string().regex(LOCAL_ID_PATTERN, LOCAL_ID_RULE),
  atlas: z.string().regex(ATLAS_FILE_PATTERN),
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  /** v2.0 step 7: the frame's first row with art (a parallax layer: the rows above are see-through and the runtime skips them; checked against the pixels). */
  top: z.number().int().min(0).optional(),
});

export const AtlasSlotSchema = z.strictObject({
  id: z.string().regex(ART_SLOT_ID_PATTERN, ART_SLOT_ID_RULE),
  frames: z.array(AtlasFrameSchema).min(1).max(8),
  license: License,
  source: Source,
  credit: Credit.optional(),
});

export const AtlasSoundSchema = z.strictObject({
  id: z.string().regex(LOCAL_ID_PATTERN, LOCAL_ID_RULE),
  kind: z.enum(SOUND_KINDS),
  file: z.string().regex(SOUND_FILE_PATTERN, 'a sound is an .mp3 or .wav file named in lower-case letters, digits and dashes'),
  bytes: Bytes,
  license: License,
  source: Source,
  credit: Credit.optional(),
});

export const AtlasManifestSchema = z.strictObject({
  v: z.literal(ATLAS_MANIFEST_VERSION, { error: () => `an atlas manifest says v: ${ATLAS_MANIFEST_VERSION}` }),
  pack: z.string().regex(DECK_ID_PATTERN, DECK_ID_RULE),
  name: z.string().min(1).max(40),
  palette: z
    .array(z.string().regex(HEX_COLOUR_PATTERN, 'a palette colour is #rrggbb in lower case'))
    .min(PALETTE_SIZE.min, { message: `a palette has at least ${PALETTE_SIZE.min} colours` })
    .max(PALETTE_SIZE.max, { message: `a palette has at most ${PALETTE_SIZE.max} colours` }),
  atlases: z.array(AtlasFileSchema).min(1).max(ATLASES_MAX, { message: `at most ${ATLASES_MAX} atlases in a pack` }),
  slots: z.array(AtlasSlotSchema).min(1).max(64),
  sounds: z.array(AtlasSoundSchema).max(SOUNDS_MAX, { message: `at most ${SOUNDS_MAX} sounds in a pack` }).optional(),
});

export type AtlasManifest = z.infer<typeof AtlasManifestSchema>;
export type AtlasSlot = z.infer<typeof AtlasSlotSchema>;

const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length;

/** What a pack weighs: its manifest's JSON, its atlases and its sounds (what a phone loads with a game on the pack). */
export function packWeight(manifest: AtlasManifest): number {
  return utf8Bytes(JSON.stringify(manifest)) + manifest.atlases.reduce((sum, a) => sum + a.bytes, 0) + (manifest.sounds ?? []).reduce((sum, s) => sum + s.bytes, 0);
}

/** The slot ids of a pack (what `validateDeck({packSlots})` takes). */
export const packSlotIds = (manifest: AtlasManifest): string[] => manifest.slots.map((slot) => slot.id);

/** Checks an atlas manifest: JSON text or a parsed value. */
export function validateAtlasManifest(input: unknown): Validation<AtlasManifest> {
  let value = input;
  if (typeof input === 'string') {
    try {
      value = JSON.parse(input);
    } catch {
      return fail([{ path: '', message: 'not JSON' }]);
    }
  }
  const parsed = AtlasManifestSchema.safeParse(value);
  if (!parsed.success) return fail(issuesOf(parsed.error));
  const issues = atlasIssues(parsed.data);
  return issues.length ? fail(issues) : { ok: true, deck: parsed.data };
}

/** Every issue of a parsed manifest beyond its shape. */
export function atlasIssues(manifest: AtlasManifest): Issue[] {
  const issues: Issue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });
  const colours = new Set<string>();
  manifest.palette.forEach((c, i) => {
    if (colours.has(c)) add(`palette[${i}]`, `${c} twice`);
    colours.add(c);
  });
  const atlases = new Map(manifest.atlases.map((a) => [a.file, a]));
  manifest.atlases.forEach((a, i) => {
    if (manifest.atlases.findIndex((b) => b.file === a.file) !== i) add(`atlases[${i}].file`, `a second "${a.file}"`);
  });
  const used = new Set<string>();
  const cells = new Set<string>();
  const ids = new Set<string>();
  manifest.slots.forEach((slot, s) => {
    const at = `slots[${s}]`;
    if (ids.has(slot.id)) add(`${at}.id`, `a second "${slot.id}": slot ids are unique`);
    ids.add(slot.id);
    licenseIssues(slot, at, add);
    const kind = slotKindOf(slot.id);
    if (!kind) return;
    const spec = ART_SLOTS[kind];
    if (slot.frames.length < spec.frames.min || slot.frames.length > spec.frames.max)
      add(`${at}.frames`, `a ${spec.label.toLowerCase()} has ${spec.frames.min === spec.frames.max ? spec.frames.min : `${spec.frames.min} to ${spec.frames.max}`} frames, this one has ${slot.frames.length}`);
    const poses = new Set<string>();
    slot.frames.forEach((frame, f) => {
      const fat = `${at}.frames[${f}]`;
      if (poses.has(frame.pose)) add(`${fat}.pose`, `a second "${frame.pose}" in this slot`);
      poses.add(frame.pose);
      const atlas = atlases.get(frame.atlas);
      if (!atlas) return add(`${fat}.atlas`, `no atlas "${frame.atlas}" in the pack`);
      used.add(frame.atlas);
      if (frame.x % spec.w !== 0 || frame.y % spec.h !== 0) add(fat, `a ${spec.label.toLowerCase()} frame sits on the atlas's ${spec.w} by ${spec.h} grid`);
      if (frame.x + spec.w > atlas.w || frame.y + spec.h > atlas.h) add(fat, `the frame runs past the ${atlas.w} by ${atlas.h} atlas`);
      if (frame.top !== undefined && frame.top >= spec.h) add(`${fat}.top`, `the first row with art is inside the ${spec.h}-row frame`);
      // Frames may not overlap: every pixel of a cell belongs to one frame (checked at the grid of the smallest kind, 64).
      for (let y = frame.y; y < frame.y + spec.h; y += 64) {
        for (let x = frame.x; x < frame.x + spec.w; x += 64) {
          const key = `${frame.atlas}:${x}:${y}`;
          if (cells.has(key)) {
            add(fat, `the frame overlaps another at ${x}, ${y} of "${frame.atlas}"`);
            y = Number.POSITIVE_INFINITY;
            break;
          }
          cells.add(key);
        }
      }
    });
  });
  manifest.atlases.forEach((a, i) => {
    if (!used.has(a.file)) add(`atlases[${i}]`, `"${a.file}" holds no frame`);
  });
  const sounds = new Set<string>();
  (manifest.sounds ?? []).forEach((sound, i) => {
    const at = `sounds[${i}]`;
    if (sounds.has(sound.id)) add(`${at}.id`, `a second "${sound.id}"`);
    sounds.add(sound.id);
    if (sound.bytes > SOUND_MAX_BYTES[sound.kind]) {
      const [cap, have] = overWords(SOUND_MAX_BYTES[sound.kind], sound.bytes);
      add(`${at}.bytes`, `a ${sound.kind} weighs at most ${cap}, this one weighs ${have}`);
    }
    licenseIssues(sound, at, add);
  });
  const loops = (manifest.sounds ?? []).filter((s) => s.kind === 'loop').length;
  if (loops > 1) add('sounds', `a pack has one music loop, this one has ${loops}`);
  const weight = packWeight(manifest);
  if (weight > PACK_MAX_BYTES) {
    const [cap, have] = overWords(PACK_MAX_BYTES, weight);
    add('', `a pack (its manifest, atlases and sounds) weighs at most ${cap}, this one weighs ${have}`);
  }
  return issues;
}

/**
 * A license's own rules: CC0 and CC BY name their page (the source starts with an https URL; since v2.0 step 8 the
 * license line the page gives may follow it after a space), CC BY its credit line.
 */
export const LICENSED_SOURCE_PATTERN = /^https:\/\/\S+(\s.*)?$/;
function licenseIssues(asset: { license: string; source: string; credit?: string | undefined }, at: string, add: (path: string, message: string) => void) {
  if ((asset.license === 'cc0' || asset.license === 'cc-by-4.0') && !LICENSED_SOURCE_PATTERN.test(asset.source)) add(`${at}.source`, `a ${asset.license} asset names its page (an https address first)`);
  if (asset.license === 'cc-by-4.0' && !asset.credit) add(`${at}.credit`, 'a CC BY asset carries its credit line');
}

/** One file of a pack as the checker reads it: its size, and an atlas's decoded pixels. */
export interface PackFile {
  bytes: number;
  image?: RgbaImage;
}

export interface FrameReport {
  slot: string;
  pose: string;
  issues: ArtIssue[];
}

/**
 * Checks a pack's files against its (valid) manifest: every file there with the bytes it declares, every atlas decoded
 * at its declared size, every frame through the art spec's rules (`checkFrame`, the pack's palette included), and no
 * art in a cell no frame claims. `files` is keyed by file name; the caller decodes the atlases (node: step 8's pipeline).
 */
export function checkAtlasFiles(manifest: AtlasManifest, files: Readonly<Record<string, PackFile>>): { issues: Issue[]; frames: FrameReport[] } {
  const issues: Issue[] = [];
  const frames: FrameReport[] = [];
  const declared = [...manifest.atlases.map((a) => ({ file: a.file, bytes: a.bytes })), ...(manifest.sounds ?? []).map((s) => ({ file: s.file, bytes: s.bytes }))];
  for (const { file, bytes } of declared) {
    const found = files[file];
    if (!found) issues.push({ path: file, message: 'missing' });
    else if (found.bytes !== bytes) issues.push({ path: file, message: `weighs ${found.bytes} bytes, the manifest says ${bytes}` });
  }
  const claimed = new Map<string, Set<string>>();
  for (const atlas of manifest.atlases) {
    const image = files[atlas.file]?.image;
    if (!image) {
      if (files[atlas.file]) issues.push({ path: atlas.file, message: 'not decoded: its pixels were not checked' });
      continue;
    }
    if (image.width !== atlas.w || image.height !== atlas.h) issues.push({ path: atlas.file, message: `${image.width} by ${image.height} pixels, the manifest says ${atlas.w} by ${atlas.h}` });
    claimed.set(atlas.file, new Set());
  }
  for (const slot of manifest.slots) {
    const kind = slotKindOf(slot.id);
    if (!kind) continue;
    const spec = ART_SLOTS[kind];
    for (const frame of slot.frames) {
      const image = files[frame.atlas]?.image;
      const atlas = manifest.atlases.find((a) => a.file === frame.atlas);
      if (!image || !atlas || image.width !== atlas.w || image.height !== atlas.h) continue;
      for (let y = frame.y; y < frame.y + spec.h; y += 64) for (let x = frame.x; x < frame.x + spec.w; x += 64) claimed.get(frame.atlas)?.add(`${x}:${y}`);
      const check = checkFrame(cutFrame(image, frame.x, frame.y, spec.w, spec.h), kind, { palette: manifest.palette });
      frames.push({ slot: slot.id, pose: frame.pose, issues: check.issues });
      for (const issue of check.issues) issues.push({ path: `${slot.id}.${frame.pose}`, message: issue.message });
      // A declared first row with art: everything above it is see-through (the runtime skips those rows).
      if (frame.top && frame.top < spec.h && !isClear(cutFrame(image, frame.x, frame.y, spec.w, frame.top))) issues.push({ path: `${slot.id}.${frame.pose}`, message: `art above its first row with art (${frame.top})` });
    }
  }
  // Art in a cell no frame claims is weight nobody sees.
  for (const atlas of manifest.atlases) {
    const image = files[atlas.file]?.image;
    const mine = claimed.get(atlas.file);
    if (!image || !mine) continue;
    for (let y = 0; y < atlas.h; y += 64) {
      for (let x = 0; x < atlas.w; x += 64) {
        if (!mine.has(`${x}:${y}`) && !isClear(cutFrame(image, x, y, 64, 64))) {
          issues.push({ path: atlas.file, message: `art at ${x}, ${y} that no frame claims` });
          y = atlas.h;
          break;
        }
      }
    }
  }
  return { issues, frames };
}
