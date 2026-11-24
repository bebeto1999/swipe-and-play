import { PHOTO_MAX_BYTES } from '@sap/shared';
import { GAME_MAX_BYTES, PACK_MAX_BYTES } from '../vocabulary';

/**
 * The art spec as numbers (v2.0 step 6, `e2artsp`; the words are `docs/engine-v2/art-spec.md`). Plain TS, no zod:
 * the server's upload check, the node pack pipeline (steps 7 and 8) and Studio read it through `@sap/deck/art`.
 *
 * A pack's pictures come in SLOTS of seven kinds, each with ONE fixed frame size in pixels, square and a power of two
 * for the things (every thing in the runtime is square: `SIZE_UNITS`), 1 by 2 for a parallax layer. A frame's art is
 * scaled to the thing's size word at play time, so one size per kind keeps every atlas cell the same and the draw calls
 * flat under the 60-things cap. Frames live in WebP atlases (lossless) described by a manifest (`atlas.ts`).
 */

/** The kinds of picture slot a pack fills (step 7's fixed manifest names the slots: `hero`, `enemy-1`, `prop-3`...). */
export const ART_SLOT_KINDS = ['hero', 'enemy', 'prop', 'tile', 'fx', 'ui', 'layer'] as const;
export type ArtSlotKind = (typeof ART_SLOT_KINDS)[number];
export const isArtSlotKind = (value: unknown): value is ArtSlotKind => typeof value === 'string' && (ART_SLOT_KINDS as readonly string[]).includes(value);

export interface ArtSlotSpec {
  label: string;
  /** What goes in it, in a few words. */
  hint: string;
  /** The frame's size in pixels (every frame of the kind, uploaded or in an atlas). */
  w: number;
  h: number;
  /** How many frames (poses) one slot of the kind may have. */
  frames: { min: number; max: number };
  /** The most bytes one frame may weigh as its own file (an upload; an atlas is weighed whole). */
  maxBytes: number;
  /** `clear`: the frame's outermost pixel ring is see-through (a sprite); `any`: the art may run to the edge (a tile, a layer). */
  edge: 'clear' | 'any';
  /** Whether the shading rules apply (a parallax layer may carry a sky gradient: the art spec says why). */
  shading: boolean;
}

/** The slot table: one fixed size per kind. */
export const ART_SLOTS: Readonly<Record<ArtSlotKind, ArtSlotSpec>> = {
  hero: { label: 'Hero', hint: 'the player’s thing, up to four poses (idle, move, jump, hurt)', w: 256, h: 256, frames: { min: 1, max: 4 }, maxBytes: 48 * 1024, edge: 'clear', shading: true },
  enemy: { label: 'Enemy', hint: 'a thing that chases, patrols or hurts, up to four poses', w: 256, h: 256, frames: { min: 1, max: 4 }, maxBytes: 48 * 1024, edge: 'clear', shading: true },
  prop: { label: 'Prop', hint: 'a coin, a pickup, an obstacle, a sign', w: 128, h: 128, frames: { min: 1, max: 4 }, maxBytes: 24 * 1024, edge: 'clear', shading: true },
  tile: { label: 'Tile', hint: 'a block, a platform, the ground; may run to its edges so tiles join', w: 128, h: 128, frames: { min: 1, max: 4 }, maxBytes: 24 * 1024, edge: 'any', shading: true },
  fx: { label: 'Effect', hint: 'a spark, a puff, a splash: flat shapes, never a glow', w: 128, h: 128, frames: { min: 1, max: 8 }, maxBytes: 24 * 1024, edge: 'clear', shading: true },
  ui: { label: 'UI bit', hint: 'a heart, a star, a key: the counts’ icons', w: 64, h: 64, frames: { min: 1, max: 2 }, maxBytes: 12 * 1024, edge: 'clear', shading: true },
  layer: { label: 'Parallax layer', hint: 'scenery behind the cards (far, middle, near); repeats sideways', w: 512, h: 1024, frames: { min: 1, max: 1 }, maxBytes: 192 * 1024, edge: 'any', shading: false },
};

/**
 * The kinds a creator may upload one frame of (`POST /api/photos/check?slot=<kind>`): every kind but `layer`, which is
 * pack art (512 by 1024 is too dear to read on the server; packs are checked in node).
 */
export const UPLOAD_SLOT_KINDS = ART_SLOT_KINDS.filter((kind) => kind !== 'layer');
export const isUploadSlotKind = (value: unknown): value is ArtSlotKind => isArtSlotKind(value) && value !== 'layer';

/** A slot's id: its kind, alone or with a dash and a short name or number (`hero`, `enemy-2`, `prop-coin`, `layer-far`). */
export const ART_SLOT_ID_PATTERN = /^(hero|enemy|prop|tile|fx|ui|layer)(-[a-z0-9]{1,12})?$/;
export const ART_SLOT_ID_RULE = 'a slot id is its kind (hero, enemy, prop, tile, fx, ui, layer), alone or with a dash and up to 12 letters or digits';

/** The kind a slot id names, or null when it is not a slot id. */
export function slotKindOf(id: string): ArtSlotKind | null {
  const match = ART_SLOT_ID_PATTERN.exec(id);
  return match && isArtSlotKind(match[1]) ? match[1] : null;
}

/** Atlases: one lossless WebP per cell size, each side a power of two from 64 to 2048. */
export const ATLAS_SIDES = [64, 128, 256, 512, 1024, 2048] as const;
export const ATLAS_MAX_SIDE_PX = 2048;
/** The most bytes one atlas file may weigh. */
export const ATLAS_MAX_BYTES = 1024 * 1024;
/** The most atlases a pack may have. */
export const ATLASES_MAX = 8;
/** An atlas file's name: lower-case letters, digits and dashes, `.webp`. */
export const ATLAS_FILE_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}\.webp$/;

/** A pack's palette: its flat colours, `#rrggbb` lower case. Every flat patch of every frame is one of them. */
export const PALETTE_SIZE = { min: 4, max: 32 } as const;
/** The share of a frame's flat patches that may sit off the palette (stray pixels of a keyed edge). */
export const PALETTE_SLACK = 0.02;
export const HEX_COLOUR_PATTERN = /^#[0-9a-f]{6}$/;

/** Sounds: short effects and one music loop (`mp3` everywhere, `wav` for the library's own). */
export const SOUND_KINDS = ['sound', 'loop'] as const;
export type SoundKind = (typeof SOUND_KINDS)[number];
export const SOUND_FILE_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}\.(mp3|wav)$/;
export const SOUND_MAX_BYTES: Readonly<Record<SoundKind, number>> = { sound: 48 * 1024, loop: 400 * 1024 };
export const SOUNDS_MAX = 16;

/**
 * The license tag every asset carries. `own`: made by the project (the library's code); `generated`: made with an
 * image or sound model under the owner's plan (`source` names the model and the sheet); `cc0`: public domain
 * (`source` is its page); `cc-by-4.0`: free with credit (`source` and `credit` both); `creator`: a creator's upload,
 * theirs, screened before anyone sees it.
 */
export const LICENSE_TAGS = ['own', 'generated', 'cc0', 'cc-by-4.0', 'creator'] as const;
export type LicenseTag = (typeof LICENSE_TAGS)[number];
export const LICENSE_WORDS: Readonly<Record<LicenseTag, string>> = {
  own: 'made by Swipe And Play',
  generated: 'generated under the owner’s plan',
  cc0: 'public domain (CC0)',
  'cc-by-4.0': 'CC BY 4.0, with credit',
  creator: 'a creator’s own upload',
};

/** The byte caps of the art spec in one place (the deck's caps table holds the pack and the game). */
export const ART_CAPS = {
  pack: PACK_MAX_BYTES,
  game: GAME_MAX_BYTES,
  atlas: ATLAS_MAX_BYTES,
  /** An uploaded frame never weighs more than the picture check takes. */
  upload: PHOTO_MAX_BYTES,
} as const;

/** Whether a number is a whole power of two. */
export const isPowerOfTwo = (n: number): boolean => Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;

/** Bytes in words: "1.5 MB", "48 KB", "312 bytes". */
export function bytesWords(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} bytes`;
}

/** A cap and what is over it in words, exact bytes where the rounded words would read the same ("48 KB" and "48 KB"). */
export function overWords(cap: number, have: number): [string, string] {
  const [a, b] = [bytesWords(cap), bytesWords(have)];
  return a === b ? [`${a} (${cap} bytes)`, `${have} bytes`] : [a, b];
}
