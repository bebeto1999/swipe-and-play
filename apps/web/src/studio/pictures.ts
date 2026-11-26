import { ART_SLOTS, SIZE_UNITS, WORLD, artKind, creatorPictureRefs, packFrame, slotKindOf, type ArtSlotKind, type Card, type Deck, type Look, type PackManifestData, type Thing } from '@sap/deck';
import { freeId } from './deckrow';
import { withThing } from './tray';

/**
 * The Hero tray (v2.0 step 16, `crdraw0`; the design canvas's screen 4, "Your hero: draw it, pick it"): where a thing's
 * picture comes from, as data. A thing's Look (or one of its modes' looks) wears one of:
 * - a DRAWING made with v1.2's pixel tool (`create/DrawSheet.tsx`: 32 or 64 px, the library's colours only), kept in this
 *   device's photo store under the game's id: `photo:<id>` while it is on the device, its checked key
 *   `photos/<user>/<sha256>.png` once the picture check approved it (v1.2's rules: an account of 13 and over has it
 *   checked; a guest's stays here; the server tells a drawing from a photo by its bytes);
 * - a slot of the deck's pack (`pack:<slot>`: the hero, the enemies, the props, the tiles, the UI bits).
 * Any drawing of the game drops into any thing or mode (the game's drawings are one shelf), and a drawn thing takes stickers
 * like any other: its picture is only its Look. The sticker maker (stacking library parts) waits until packs have parts:
 * none has any yet. Pure: the editor holds every result to the player's check (`tryEdit`).
 */
export const PICTURE_COPY = {
  title: (name: string) => `${name}’s picture`,
  modeTitle: (name: string, mode: string) => `${name}’s picture in its ${mode} mode`,
  // (Not "at any age": under 13 a drawing stays on this device; from 13 it is published once the picture check passes it.)
  line: 'Draw it, or pick one from the pack. Under 13, drawings stay on this device; from 13, they’re checked before they’re shared.',
  drawings: 'Your drawings',
  drawingsLine: 'Drawn for this game. Any of them fits any thing.',
  noDrawings: 'No drawings in this game yet.',
  draw: 'Draw it',
  edit: 'Edit this drawing',
  pack: 'From the pack',
  noPack: 'This game wears no pack.',
  drawing: (n: number) => `Your drawing ${n}`,
  wearing: 'Wearing it now',
  checked: 'Drawings are checked before a game with one can be shared. A guest’s stay on this device.',
  device: 'Your drawings stay on this device. Sign in on your profile to share games with them.',
  photoLater: 'Photos of your own come to Studio later; in Create they need a 16+ account.',
  done: 'Done',
  close: 'Close',
  newThing: 'Draw a thing',
  newThingName: 'Drawing',
  newLabel: 'a new thing',
  notKept: 'This device couldn’t keep the drawing. Try again.',
  notChecked: 'A drawing in this game can’t be checked right now, so it stays on this device. Publish again when you’re online.',
} as const;

/** What a picture goes on: a thing's own Look, or the Look one of its modes swaps in. */
export interface PictureTarget {
  readonly thing: string;
  readonly mode?: string;
}

/** The look the target wears now (a mode without its own look wears the thing's). */
export function lookOf(deck: Deck, target: PictureTarget): Look | null {
  const thing = deck.things.find((t) => t.id === target.thing);
  if (!thing) return null;
  if (!target.mode) return thing.look;
  const mode = thing.modes?.find((m) => m.id === target.mode);
  return mode ? (mode.look ?? thing.look) : null;
}

/** The picture the target wears now. */
export const pictureOf = (deck: Deck, target: PictureTarget): string | null => lookOf(deck, target)?.art ?? null;

/** Two looks the same (key order aside, undefined dropped). */
const sameLook = (a: Look, b: Look) => {
  const sorted = (o: Look) => JSON.stringify(Object.entries(o).filter(([, v]) => v !== undefined).sort(([x], [y]) => (x < y ? -1 : 1)));
  return sorted({ ...a, size: a.size ?? 'medium' }) === sorted({ ...b, size: b.size ?? 'medium' });
};

/**
 * The deck with the target wearing picture `art` (a copy): a thing's own Look keeps its size and switches; a mode's look is
 * the mode's (or the thing's) with the new picture, and taken off when it ends up the same as the thing's own.
 */
export function withPicture(deck: Deck, target: PictureTarget, art: string): Deck {
  return withThing(deck, target.thing, (t) => {
    if (!target.mode) {
      t.look = { ...t.look, art };
      return;
    }
    const mode = t.modes?.find((m) => m.id === target.mode);
    if (!mode) return;
    const next: Look = { ...(mode.look ?? t.look), art };
    if (sameLook(next, t.look)) delete mode.look;
    else mode.look = next;
  });
}

/** The creator's own pictures the deck names (on the device `photo:` and checked `photos/` keys), each once. */
export const ownPictureRefs = (deck: Deck): string[] => creatorPictureRefs(deck);
/** The pictures still on this device only (the picture check has not seen them). */
export const localPictureRefs = (deck: Deck): string[] => ownPictureRefs(deck).filter((ref) => artKind(ref) === 'local');

/** Every look the deck wears (things, their modes, a Dress card's rows), for a rewrite. */
function eachLook(deck: Deck, visit: (look: Look) => void): void {
  for (const thing of deck.things) {
    visit(thing.look);
    for (const mode of thing.modes ?? []) if (mode.look) visit(mode.look);
  }
  for (const card of deck.cards) {
    if (card.kind !== 'dress') continue;
    for (const option of card.options) visit(option.look);
    for (const row of card.more ?? []) for (const option of row.options) visit(option.look);
  }
}

/** The deck with each picture named in `keys` (a `photo:` path) renamed to its checked key, wherever a look wears it (a copy). */
export function withPictureKeys(deck: Deck, keys: Readonly<Record<string, string>>): Deck {
  const next = structuredClone(deck);
  eachLook(next, (look) => {
    const l = look as { art: string; segment?: string; lit?: string };
    if (keys[l.art]) l.art = keys[l.art] as string;
    if (l.segment && keys[l.segment]) l.segment = keys[l.segment];
    if (l.lit && keys[l.lit]) l.lit = keys[l.lit];
  });
  return next;
}

/**
 * "Draw a thing": a NEW thing wearing the drawing, placed on card `cardId` in the middle of its first screen (a still thing
 * of medium size: it takes stickers like any other from its tray). Its id and name are free ones (`drawing`, `drawing-2`;
 * "Drawing", "Drawing 2").
 */
export function withDrawnThing(deck: Deck, cardId: string, art: string): { deck: Deck; thing: string } {
  const next = structuredClone(deck);
  const id = freeId('drawing', new Set(next.things.map((t) => t.id)));
  const names = new Set(next.things.map((t) => t.name));
  let name: string = PICTURE_COPY.newThingName;
  for (let i = 2; names.has(name); i += 1) name = `${PICTURE_COPY.newThingName} ${i}`;
  const thing: Thing = { id, name, look: { art }, body: { is: 'still' } };
  next.things.push(thing);
  const card: Card | undefined = next.cards.find((c) => c.id === cardId) ?? next.cards[0];
  const size = SIZE_UNITS.medium;
  if (card) card.put.push({ of: id, x: Math.round((WORLD.w - size) / 2), y: Math.round(WORLD.h * 0.38) });
  return { deck: next, thing: id };
}

// ---------------------------------------------------------------------------------------------
// The pack's pictures as tiles (no canvas: the atlas cropped by CSS)
// ---------------------------------------------------------------------------------------------
/** The slot kinds a thing may wear from its pack (the fx frames and the scenery layers are the runtime's own). */
export const THING_SLOT_KINDS: readonly ArtSlotKind[] = ['hero', 'enemy', 'prop', 'tile', 'ui'];

export interface PackTile {
  readonly slot: string;
  readonly label: string;
  /** The atlas's URL and the frame's rectangle in it, with the atlas's own size (the tile crops it by CSS). */
  readonly url: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly atlasW: number;
  readonly atlasH: number;
}

/** A slot's name in plain words: "Hero", "Enemy 2", "Prop: coin". */
export function slotLabel(slot: string): string {
  const kind = slotKindOf(slot);
  if (!kind) return slot;
  const rest = slot.slice(kind.length + 1);
  const base = ART_SLOTS[kind].label;
  if (!rest) return base;
  return /^\d+$/.test(rest) ? `${base} ${rest}` : `${base}: ${rest}`;
}

/** The pack's thing pictures as tiles, in the manifest's order (`dir`: the pack's folder, `/packs/<id>/`). */
export function packTiles(manifest: PackManifestData, dir: string): PackTile[] {
  return manifest.slots.flatMap((slot) => {
    const kind = slotKindOf(slot.id);
    if (!kind || !THING_SLOT_KINDS.includes(kind)) return [];
    const frame = packFrame(manifest, slot.id);
    const atlas = frame ? manifest.atlases.find((a) => a.file === frame.atlas) : undefined;
    if (!frame || !atlas) return [];
    return [{ slot: slot.id, label: slotLabel(slot.id), url: `${dir}${frame.atlas}`, x: frame.x, y: frame.y, w: frame.w, h: frame.h, atlasW: atlas.w, atlasH: atlas.h }];
  });
}

/** A tile's CSS crop at `px` square: the atlas scaled so the frame fills the tile. */
export function tileCrop(tile: PackTile, px: number): { backgroundImage: string; backgroundSize: string; backgroundPosition: string } {
  const k = px / Math.max(tile.w, tile.h);
  const r = (n: number) => `${Math.round(n * 100) / 100}px`;
  return { backgroundImage: `url("${tile.url}")`, backgroundSize: `${r(tile.atlasW * k)} ${r(tile.atlasH * k)}`, backgroundPosition: `${r(-tile.x * k)} ${r(-tile.y * k)}` };
}

/** The refs another Studio game on this device names (a picture they share must not go when this game does). */
export const refsKeptBy = (decks: readonly Deck[]): string[] => [...new Set(decks.flatMap(ownPictureRefs))];
