import { IMAGE_LOOKS, imageFor, nest, slotSize, svgBody, svgFile, type ImageLookId, type Size } from '@sap/assets';
import { ART_SLOTS, HERO_POSES, type ArtSlotKind, slotKindOf } from '@sap/deck/art';
import { heartFrame, layerFrame, puffFrame, starFrame } from './draw';

/**
 * How a library look becomes a pack's frames (v2.0 step 7): each slot of the fixed manifest takes one of the look's
 * library drawings (the SVG the player draws today), rendered standalone at the slot's fixed size with the art
 * spec's margin (a sprite fills 84 to 88 percent of its frame, so its outline keeps a clear pixel all round even
 * where the library drawing touched its own box), or a crop of one (the tiles), or one of this package's own
 * drawings (the FX, the UI bits, the layers). The hero's four poses are transforms of the one library runner (a
 * lean, a stretch, a tilt) until step 8's sheets draw real poses; the boss is the look's quiz host mirrored, its
 * translucent spotlight disc dropped by the alpha hardening. Pure: the same look gives the same SVG text.
 */
export interface FrameSource {
  slot: string;
  pose: string;
  kind: ArtSlotKind;
  /** The standalone SVG at the slot's size. */
  svg: string;
  /** Where it came from, for the manifest's `source`. */
  source: string;
}

/** A library drawing's body and box, or a throw: every look draws every slot (the library build guarantees it). */
function drawing(template: string, slot: string, look: ImageLookId): { body: string; own: Size } {
  const file = imageFor(template, slot, look);
  const own = slotSize(template, slot);
  if (!file || !own) throw new Error(`the library has no ${template}/${slot} in the ${look} look`);
  return { body: svgBody(file), own };
}

/** A sprite centred in a square frame, filling `fill` of it, under an optional transform about the frame's centre. */
function sprite(template: string, slot: string, look: ImageLookId, kind: ArtSlotKind, fill: number, transform = ''): string {
  const frame = ART_SLOTS[kind].w;
  const { body, own } = drawing(template, slot, look);
  const side = frame * fill;
  const at = (frame - side) / 2;
  const inner = nest(body, own, at, at, side, side);
  return svgFile({ w: frame, h: frame }, transform ? `<g transform="${transform}">${inner}</g>` : inner);
}

/** A square window of a library drawing, stretched to a tile (the drawing runs to the tile's edges). */
function crop(template: string, slot: string, look: ImageLookId, box: { x: number; y: number; w: number; h: number }): string {
  const frame = ART_SLOTS.tile.w;
  const { body } = drawing(template, slot, look);
  return svgFile({ w: frame, h: frame }, `<svg x="0" y="0" width="${frame}" height="${frame}" viewBox="${box.x} ${box.y} ${box.w} ${box.h}" preserveAspectRatio="none">${body}</svg>`);
}

const centre = ART_SLOTS.hero.w / 2;
/** The hero's poses as transforms of the one drawing: a lean forward, a stretch up, a tilt back. */
export const HERO_POSE_TRANSFORMS: Readonly<Record<(typeof HERO_POSES)[number], string>> = {
  idle: '',
  move: `rotate(-8 ${centre} ${centre})`,
  jump: `translate(${centre} ${centre - 6}) scale(0.92 1.1) translate(${-centre} ${-centre})`,
  hurt: `translate(${centre} ${centre}) rotate(12) scale(0.95 0.95) translate(${-centre} ${-centre})`,
};

/** Every frame of a look's pack, in the fixed manifest's order (then the extra `hero-2`). */
export function frameSources(look: ImageLookId): FrameSource[] {
  const lib = (slot: string, pose: string, template: string, libSlot: string, fill: number, transform = ''): FrameSource => {
    const kind = slotKindOf(slot);
    if (!kind) throw new Error(`"${slot}" is not a slot id`);
    return { slot, pose, kind, svg: sprite(template, libSlot, look, kind, fill, transform), source: `library ${template}/${libSlot} (${IMAGE_LOOKS[look].label} look)` };
  };
  const own = (slot: string, pose: string, svg: string): FrameSource => {
    const kind = slotKindOf(slot);
    if (!kind) throw new Error(`"${slot}" is not a slot id`);
    return { slot, pose, kind, svg, source: `drawn by @sap/packs (${IMAGE_LOOKS[look].label} look)` };
  };
  const p = IMAGE_LOOKS[look].palette;
  const mirror = `translate(${ART_SLOTS.enemy.w} 0) scale(-1 1)`;
  return [
    ...HERO_POSES.map((pose) => lib('hero', pose, 'runner', 'runner', 0.86, HERO_POSE_TRANSFORMS[pose])),
    lib('enemy-1', 'idle', 'flick', 'puck', 0.84),
    lib('enemy-2', 'idle', 'tap-timing', 'target', 0.84),
    lib('enemy-3', 'idle', 'quiz', 'host', 0.92, mirror),
    { slot: 'tile', pose: 'still', kind: 'tile', svg: crop('runner', 'ground', look, { x: 0, y: 0, w: 160, h: 160 }), source: `library runner/ground (${IMAGE_LOOKS[look].label} look), a 160 px window` },
    { slot: 'tile-2', pose: 'still', kind: 'tile', svg: crop('flick', 'wall', look, { x: 0, y: 32, w: 64, h: 64 }), source: `library flick/wall (${IMAGE_LOOKS[look].label} look), a 64 px window` },
    lib('prop-1', 'still', 'runner', 'coin', 0.84),
    lib('prop-2', 'still', 'runner', 'obstacle', 0.86),
    lib('prop-3', 'still', 'flick', 'goal', 0.86),
    ...[0, 1, 2, 3].map((k) => own('fx', `puff-${k + 1}`, puffFrame(p, k))),
    own('ui-heart', 'full', heartFrame(p)),
    own('ui-star', 'full', starFrame(p)),
    own('layer-far', 'still', layerFrame(look, 'far')),
    own('layer-mid', 'still', layerFrame(look, 'mid')),
    own('layer-near', 'still', layerFrame(look, 'near')),
    // Beyond the fixed manifest: the look's other character, for a Dress card's second look (`pack:hero-2`).
    lib('hero-2', 'idle', 'tap-timing', 'hero', 0.86),
  ];
}
