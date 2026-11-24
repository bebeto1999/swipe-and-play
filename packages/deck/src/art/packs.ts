import { isScreenedPhotoPath } from '@sap/shared';
import type { AtlasManifest } from '../atlas';
import type { Issue } from '../validation';
import { ART_SLOTS, isUploadSlotKind, slotKindOf, type ArtSlotKind, type LicenseTag, type SoundKind } from './spec';

/**
 * Asset packs (v2.0 step 7, `e2asset`): the FIXED manifest every pack fills, and the browse model the editors read
 * (`packs.json`, served beside the packs like `/library/library.json`). Plain TS, no zod: the web app's Studio chunk,
 * the game origin's player and the node pipeline (`@sap/packs`) all read it through `@sap/deck/art`. The atlas
 * manifest itself (`@sap/deck/atlas`) is the pack's own file; this module says which slots and sounds it must hold.
 *
 * The fixed manifest, as the owner's box lists it: a hero with four poses, three enemies, tiles, props, three parallax
 * layers, FX, six sounds, a loop, UI bits. Every first-party deck uses exactly one pack, so a deck written against one
 * pack plays with any other: the slot ids below are the contract (`pack:hero`, `pack:enemy-2`, `pack:tile`...).
 * A pack may carry MORE slots (the library packs add `hero-2` and `prop-4`); it may not lack one of these.
 */
export const HERO_POSES = ['idle', 'move', 'jump', 'hurt'] as const;
export type HeroPose = (typeof HERO_POSES)[number];
/** The puff's frames, youngest to oldest: the runtime picks one by the particle's age. */
export const FX_FRAMES_MIN = 4;

export interface PackSlotSpec {
  id: string;
  kind: ArtSlotKind;
  /** Poses required BY NAME (the hero's four); other slots need `frames` of any name. */
  poses: readonly string[];
  /** The fewest frames the slot needs. */
  frames: number;
  hint: string;
}

/** The fixed slot list: fifteen slots in every pack. */
export const PACK_SLOTS: readonly PackSlotSpec[] = [
  { id: 'hero', kind: 'hero', poses: HERO_POSES, frames: 4, hint: 'the player’s thing: idle, move, jump, hurt' },
  { id: 'enemy-1', kind: 'enemy', poses: [], frames: 1, hint: 'a small thing that chases (a bee, a puck)' },
  { id: 'enemy-2', kind: 'enemy', poses: [], frames: 1, hint: 'a walking enemy' },
  { id: 'enemy-3', kind: 'enemy', poses: [], frames: 1, hint: 'the big one (a boss)' },
  { id: 'tile', kind: 'tile', poses: [], frames: 1, hint: 'the ground and its blocks; repeats sideways' },
  { id: 'tile-2', kind: 'tile', poses: [], frames: 1, hint: 'a second block: a wall, a crate, a platform' },
  { id: 'prop-1', kind: 'prop', poses: [], frames: 1, hint: 'the pickup (a coin)' },
  { id: 'prop-2', kind: 'prop', poses: [], frames: 1, hint: 'a second pickup or marker' },
  { id: 'prop-3', kind: 'prop', poses: [], frames: 1, hint: 'a goal, a sign, an obstacle' },
  { id: 'fx', kind: 'fx', poses: [], frames: FX_FRAMES_MIN, hint: 'a puff in four frames, young to old' },
  { id: 'ui-heart', kind: 'ui', poses: [], frames: 1, hint: 'a life' },
  { id: 'ui-star', kind: 'ui', poses: [], frames: 1, hint: 'the score' },
  { id: 'layer-far', kind: 'layer', poses: [], frames: 1, hint: 'far scenery, see-through where there is none; the sky stays the runtime’s' },
  { id: 'layer-mid', kind: 'layer', poses: [], frames: 1, hint: 'middle scenery' },
  { id: 'layer-near', kind: 'layer', poses: [], frames: 1, hint: 'near scenery, behind the things' },
];
export const PACK_SLOT_IDS = PACK_SLOTS.map((s) => s.id);
export const packSlotSpec = (id: string): PackSlotSpec | null => PACK_SLOTS.find((s) => s.id === id) ?? null;

/** The six sounds every pack carries, on the runtime's own slot names (`SOUND_SLOTS`); the other slots keep the synth blips. */
export const PACK_SOUNDS = ['jump', 'pickup', 'hurt', 'pop', 'win', 'lose'] as const;
export type PackSound = (typeof PACK_SOUNDS)[number];
/** The music loop's id. */
export const PACK_LOOP = 'loop';

/** The slot id a pack's `pack:<slot>` ref names (`pack:hero` → `hero`), or null. */
export const packSlotOf = (art: string): string | null => (art.startsWith('pack:') ? art.slice(5) : null);

/**
 * The manifest as plain data (the zod type of `@sap/deck/atlas` fits it; the player reads a fetched JSON through
 * `isPackManifestData` without zod). Only what the runtime and the browse model need.
 */
export interface PackFrameData {
  pose: string;
  atlas: string;
  x: number;
  y: number;
  /** The first row with art (a layer): the rows above are see-through, so the runtime draws from here. */
  top?: number | undefined;
}
export interface PackSlotData {
  id: string;
  frames: PackFrameData[];
  license: LicenseTag;
  source: string;
  credit?: string | undefined;
}
export interface PackSoundData {
  id: string;
  kind: SoundKind;
  file: string;
  bytes: number;
  license: LicenseTag;
  source: string;
  credit?: string | undefined;
}
export interface PackManifestData {
  v: 1;
  pack: string;
  name: string;
  palette: string[];
  atlases: Array<{ file: string; w: number; h: number; bytes: number }>;
  slots: PackSlotData[];
  sounds?: PackSoundData[] | undefined;
}
/** The compiler's proof that the zod manifest is pack data (an assignment, nothing at runtime). */
export const asPackManifestData = (manifest: AtlasManifest): PackManifestData => manifest;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** A light structural check (the player's, not the pipeline's: that one runs `validateAtlasManifest`). */
export function isPackManifestData(value: unknown): value is PackManifestData {
  if (!isRecord(value) || value.v !== 1 || typeof value.pack !== 'string' || typeof value.name !== 'string') return false;
  if (!Array.isArray(value.palette) || !value.palette.every((c) => typeof c === 'string')) return false;
  if (!Array.isArray(value.atlases) || !value.atlases.every((a) => isRecord(a) && typeof a.file === 'string' && isInt(a.w) && isInt(a.h) && isInt(a.bytes))) return false;
  if (!Array.isArray(value.slots)) return false;
  for (const slot of value.slots) {
    if (!isRecord(slot) || typeof slot.id !== 'string' || typeof slot.license !== 'string' || !Array.isArray(slot.frames) || slot.frames.length === 0) return false;
    if (!slot.frames.every((f) => isRecord(f) && typeof f.pose === 'string' && typeof f.atlas === 'string' && isInt(f.x) && isInt(f.y) && (f.top === undefined || isInt(f.top)))) return false;
  }
  if (value.sounds !== undefined && (!Array.isArray(value.sounds) || !value.sounds.every((s) => isRecord(s) && typeof s.id === 'string' && (s.kind === 'sound' || s.kind === 'loop') && typeof s.file === 'string'))) return false;
  return true;
}

/** What a VALID atlas manifest still lacks to be a pack: the fixed slots, the hero's poses, the fx frames, the six sounds and the loop. */
export function packIssues(manifest: PackManifestData): Issue[] {
  const issues: Issue[] = [];
  const slots = new Map(manifest.slots.map((s) => [s.id, s]));
  for (const spec of PACK_SLOTS) {
    const slot = slots.get(spec.id);
    if (!slot) {
      issues.push({ path: 'slots', message: `no "${spec.id}" slot (${spec.hint})` });
      continue;
    }
    for (const pose of spec.poses) if (!slot.frames.some((f) => f.pose === pose)) issues.push({ path: `slots.${spec.id}`, message: `no "${pose}" pose (a ${spec.kind} has ${spec.poses.join(', ')})` });
    if (spec.poses.length === 0 && slot.frames.length < spec.frames) issues.push({ path: `slots.${spec.id}`, message: `${spec.frames} frames at least, this one has ${slot.frames.length}` });
  }
  const sounds = new Map((manifest.sounds ?? []).map((s) => [s.id, s]));
  for (const id of PACK_SOUNDS) {
    const sound = sounds.get(id);
    if (!sound) issues.push({ path: 'sounds', message: `no "${id}" sound` });
    else if (sound.kind !== 'sound') issues.push({ path: `sounds.${id}`, message: 'a sound, not a loop' });
  }
  const loop = sounds.get(PACK_LOOP);
  if (!loop) issues.push({ path: 'sounds', message: `no "${PACK_LOOP}" (the music loop)` });
  else if (loop.kind !== 'loop') issues.push({ path: `sounds.${PACK_LOOP}`, message: 'the loop is of kind "loop"' });
  return issues;
}

// ---------------------------------------------------------------------------------------------
// The browse model: `packs.json`
// ---------------------------------------------------------------------------------------------

/** Where the packs are served: `/packs/<id>/pack.json` and its files beside it, `/packs/packs.json` the index (CORS as `/library/*`). */
export const PACKS_PATH = '/packs/';
export const PACK_INDEX_FILE = 'packs.json';
export const PACK_MANIFEST_FILE = 'pack.json';
export const PACK_INDEX_URL = `${PACKS_PATH}${PACK_INDEX_FILE}`;
export const packDir = (id: string): string => `${PACKS_PATH}${id}/`;
export const packManifestUrl = (id: string): string => `${packDir(id)}${PACK_MANIFEST_FILE}`;
export const PACK_INDEX_VERSION = 1 as const;

export interface PackIndexFrame {
  pose: string;
  /** The atlas's URL (absolute path on the feed origin) and the frame's source rectangle in it. */
  url: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface PackIndexSlot {
  id: string;
  kind: ArtSlotKind;
  license: LicenseTag;
  credit?: string;
  frames: PackIndexFrame[];
}
export interface PackIndexSound {
  id: string;
  kind: SoundKind;
  url: string;
  bytes: number;
  license: LicenseTag;
  credit?: string;
}
export interface PackIndexEntry {
  id: string;
  name: string;
  /** The theme in words (the look's tags). */
  theme: string[];
  palette: string[];
  /** The manifest's URL and the pack's weight (manifest, atlases, sounds). */
  url: string;
  bytes: number;
  slots: PackIndexSlot[];
  sounds: PackIndexSound[];
}
export interface PackIndex {
  v: typeof PACK_INDEX_VERSION;
  packs: PackIndexEntry[];
}

const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length;

/** The index of every pack, as plain data (what `npm run packs` writes to `packs.json`). */
export function packIndex(packs: ReadonlyArray<{ manifest: PackManifestData; theme: ReadonlyArray<string> }>): PackIndex {
  return {
    v: PACK_INDEX_VERSION,
    packs: packs.map(({ manifest, theme }) => {
      const dir = packDir(manifest.pack);
      const sizes = new Map(manifest.atlases.map((a) => [a.file, a]));
      return {
        id: manifest.pack,
        name: manifest.name,
        theme: [...theme],
        palette: [...manifest.palette],
        url: packManifestUrl(manifest.pack),
        bytes: utf8Bytes(JSON.stringify(manifest)) + manifest.atlases.reduce((n, a) => n + a.bytes, 0) + (manifest.sounds ?? []).reduce((n, s) => n + s.bytes, 0),
        slots: manifest.slots.flatMap((slot) => {
          const kind = slotKindOf(slot.id);
          if (!kind) return [];
          const spec = ART_SLOTS[kind];
          const frames = slot.frames.filter((f) => sizes.has(f.atlas)).map((f) => ({ pose: f.pose, url: `${dir}${f.atlas}`, x: f.x, y: f.y, w: spec.w, h: spec.h }));
          return [{ id: slot.id, kind, license: slot.license, ...(slot.credit ? { credit: slot.credit } : {}), frames }];
        }),
        sounds: (manifest.sounds ?? []).map((s) => ({ id: s.id, kind: s.kind, url: `${dir}${s.file}`, bytes: s.bytes, license: s.license, ...(s.credit ? { credit: s.credit } : {}) })),
      };
    }),
  };
}

/** A light check of a fetched index. */
export function isPackIndex(value: unknown): value is PackIndex {
  if (!isRecord(value) || value.v !== PACK_INDEX_VERSION || !Array.isArray(value.packs)) return false;
  return value.packs.every((p) => isRecord(p) && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.slots) && Array.isArray(p.palette) && Array.isArray(p.theme));
}

/** One thing a creator may put in a slot: a pack's slot (every frame of it) or their own checked upload. */
export interface SlotChoice {
  /** What goes in `look.art`: `pack:<slot>` for a pack's slot, the checked `photos/...` key for an upload. */
  art: string;
  /** The pack it comes from; null for the creator's own upload. */
  pack: string | null;
  packName: string;
  slot: string;
  kind: ArtSlotKind;
  license: LicenseTag;
  credit?: string;
  frames: PackIndexFrame[];
}

/** A creator's checked upload (`POST /api/photos/check?slot=<kind>` approved it) as one entry of a slot kind. */
export interface SlotUpload {
  kind: ArtSlotKind;
  /** The approved key, `photos/<user>/<sha256>.png`. */
  key: string;
  /** Where the picture is served from (the media bucket's URL of the key). */
  url: string;
}

export interface SlotChoicesOptions {
  /** The deck's pack. */
  pack?: string | null | undefined;
  /** "Match my pack" (on by default): only the deck's pack's slots; off: every pack's, the deck's pack first. */
  matchPack?: boolean;
  /** The creator's own uploads of the kind, listed first. */
  uploads?: ReadonlyArray<SlotUpload>;
}

/**
 * The choices for one slot KIND (the editors' "filter by slot"): the creator's own uploads of the kind, then the slots
 * of that kind in the deck's pack, then (with "match my pack" off) the same kind in every other pack. Without a
 * pack, every pack's. A choice is a slot, with its frames, so a hero choice carries its four poses.
 */
export function slotChoices(index: PackIndex, kind: ArtSlotKind, options: SlotChoicesOptions = {}): SlotChoice[] {
  const matchPack = options.matchPack ?? true;
  const mine = options.pack ?? null;
  const out: SlotChoice[] = [];
  for (const upload of options.uploads ?? []) {
    const choice = uploadChoice(upload);
    if (choice && choice.kind === kind) out.push(choice);
  }
  const ordered = [...index.packs].sort((a, b) => (a.id === mine ? -1 : b.id === mine ? 1 : 0));
  for (const pack of ordered) {
    if (mine && matchPack && pack.id !== mine) continue;
    for (const slot of pack.slots) {
      if (slot.kind !== kind) continue;
      out.push({ art: `pack:${slot.id}`, pack: pack.id, packName: pack.name, slot: slot.id, kind, license: slot.license, ...(slot.credit ? { credit: slot.credit } : {}), frames: slot.frames });
    }
  }
  return out;
}

/**
 * How an upload lands in a slot: the checked key goes in `look.art` IN PLACE of `pack:<slot>` (the runtime draws a
 * screened key as it draws any picture), and the browse model lists it as a one-frame entry of its kind under the
 * `creator` license (the art spec's tag for a creator's own, screened upload). Null when the kind takes no upload
 * (a layer is pack art) or the key is not a screened PNG (the check takes a PNG for a slot).
 */
export function uploadChoice(upload: SlotUpload): SlotChoice | null {
  if (!isUploadSlotKind(upload.kind) || !isScreenedPhotoPath(upload.key) || !upload.key.endsWith('.png')) return null;
  const spec = ART_SLOTS[upload.kind];
  return { art: upload.key, pack: null, packName: 'My uploads', slot: upload.kind, kind: upload.kind, license: 'creator', frames: [{ pose: 'idle', url: upload.url, x: 0, y: 0, w: spec.w, h: spec.h }] };
}

/** The frame of a slot's pose in a manifest (the runtime's lookup), falling back to the slot's first frame; null without the slot. */
export function packFrame(manifest: PackManifestData, slot: string, pose?: string): (PackFrameData & { w: number; h: number; kind: ArtSlotKind }) | null {
  const found = manifest.slots.find((s) => s.id === slot);
  const kind = found ? slotKindOf(found.id) : null;
  if (!found || !kind) return null;
  const frame = (pose && found.frames.find((f) => f.pose === pose)) || found.frames[0];
  if (!frame) return null;
  return { ...frame, w: ART_SLOTS[kind].w, h: ART_SLOTS[kind].h, kind };
}
