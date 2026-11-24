import { describe, expect, it } from 'vitest';
import { validateAtlasManifest, type AtlasManifest } from '../atlas';
import { validateDeck } from '../validate';
import {
  HERO_POSES,
  PACK_LOOP,
  PACK_SLOTS,
  PACK_SOUNDS,
  isPackIndex,
  isPackManifestData,
  packFrame,
  packIndex,
  packIssues,
  packManifestUrl,
  slotChoices,
  uploadChoice,
} from './packs';
import { ART_SLOTS, slotKindOf } from './spec';

// The fixed manifest of a pack and the browse model (v2.0 step 7): what every pack holds, what the editors list.

/** A whole pack on four atlases: every fixed slot, the six sounds and the loop. */
export function wholePack(id = 'jungle', name = 'Jungle'): AtlasManifest {
  const thing = (i: number) => ({ atlas: 'things-256.webp', x: (i % 4) * 256, y: Math.floor(i / 4) * 256 });
  const small = (i: number) => ({ atlas: 'props-128.webp', x: (i % 4) * 128, y: Math.floor(i / 4) * 128 });
  const own = { license: 'own' as const, source: 'the library, jungle look' };
  return {
    v: 1,
    pack: id,
    name,
    palette: ['#0f2a12', '#3fae49', '#2a7d33', '#ffd23f', '#ff6f3c', '#e5383b', '#f4ffe8', '#6b4a2b'],
    atlases: [
      { file: 'things-256.webp', w: 1024, h: 512, bytes: 90_000 },
      { file: 'props-128.webp', w: 512, h: 512, bytes: 30_000 },
      { file: 'ui-64.webp', w: 128, h: 64, bytes: 2_000 },
      { file: 'layers-512.webp', w: 2048, h: 1024, bytes: 60_000 },
    ],
    slots: [
      { id: 'hero', frames: HERO_POSES.map((pose, i) => ({ pose, ...thing(i) })), ...own },
      { id: 'enemy-1', frames: [{ pose: 'idle', ...thing(4) }], ...own },
      { id: 'enemy-2', frames: [{ pose: 'idle', ...thing(5) }], ...own },
      { id: 'enemy-3', frames: [{ pose: 'idle', ...thing(6) }], ...own },
      { id: 'tile', frames: [{ pose: 'still', ...small(0) }], ...own },
      { id: 'tile-2', frames: [{ pose: 'still', ...small(1) }], ...own },
      { id: 'prop-1', frames: [{ pose: 'still', ...small(2) }], ...own },
      { id: 'prop-2', frames: [{ pose: 'still', ...small(3) }], ...own },
      { id: 'prop-3', frames: [{ pose: 'still', ...small(4) }], ...own },
      { id: 'fx', frames: [1, 2, 3, 4].map((n) => ({ pose: `puff-${n}`, ...small(4 + n) })), ...own },
      { id: 'ui-heart', frames: [{ pose: 'full', atlas: 'ui-64.webp', x: 0, y: 0 }], ...own },
      { id: 'ui-star', frames: [{ pose: 'full', atlas: 'ui-64.webp', x: 64, y: 0 }], ...own },
      { id: 'layer-far', frames: [{ pose: 'still', atlas: 'layers-512.webp', x: 0, y: 0 }], ...own },
      { id: 'layer-mid', frames: [{ pose: 'still', atlas: 'layers-512.webp', x: 512, y: 0 }], ...own },
      { id: 'layer-near', frames: [{ pose: 'still', atlas: 'layers-512.webp', x: 1024, y: 0 }], ...own },
    ],
    sounds: [...PACK_SOUNDS.map((sid) => ({ id: sid, kind: 'sound' as const, file: `${sid}.wav`, bytes: 6_000, ...own })), { id: PACK_LOOP, kind: 'loop' as const, file: 'loop.wav', bytes: 64_000, ...own }],
  };
}

describe('the fixed manifest', () => {
  it('names fifteen slots of every kind (a hero with four poses, three enemies, two tiles, three props, fx, two ui bits, three layers), six sounds and a loop', () => {
    expect(PACK_SLOTS.length).toBe(15);
    for (const spec of PACK_SLOTS) expect(slotKindOf(spec.id), spec.id).toBe(spec.kind);
    const kinds = PACK_SLOTS.map((s) => s.kind);
    expect(kinds.filter((k) => k === 'hero').length).toBe(1);
    expect(kinds.filter((k) => k === 'enemy').length).toBe(3);
    expect(kinds.filter((k) => k === 'tile').length).toBe(2);
    expect(kinds.filter((k) => k === 'prop').length).toBe(3);
    expect(kinds.filter((k) => k === 'fx').length).toBe(1);
    expect(kinds.filter((k) => k === 'ui').length).toBe(2);
    expect(kinds.filter((k) => k === 'layer').length).toBe(3);
    expect(PACK_SLOTS[0]?.poses).toEqual(['idle', 'move', 'jump', 'hurt']);
    expect(PACK_SOUNDS.length).toBe(6);
    // Every required frame count fits the slot kind's own range.
    for (const spec of PACK_SLOTS) expect(spec.frames).toBeLessThanOrEqual(ART_SLOTS[spec.kind].frames.max);
  });

  it('a whole pack is a valid atlas manifest with no pack issue', () => {
    const m = wholePack();
    const v = validateAtlasManifest(m);
    expect(v.ok ? [] : v.issues).toEqual([]);
    expect(packIssues(m)).toEqual([]);
    expect(isPackManifestData(JSON.parse(JSON.stringify(m)))).toBe(true);
  });

  it('names what a pack lacks: a slot, a hero pose, fx frames, a sound, the loop', () => {
    const m = wholePack();
    const without = (id: string) => ({ ...m, slots: m.slots.filter((s) => s.id !== id) });
    expect(packIssues(without('enemy-3')).map((i) => i.message)).toEqual(['no "enemy-3" slot (the big one (a boss))']);
    const noJump = { ...m, slots: m.slots.map((s) => (s.id === 'hero' ? { ...s, frames: s.frames.filter((f) => f.pose !== 'jump') } : s)) };
    expect(packIssues(noJump).map((i) => i.message)).toEqual(['no "jump" pose (a hero has idle, move, jump, hurt)']);
    const thinFx = { ...m, slots: m.slots.map((s) => (s.id === 'fx' ? { ...s, frames: s.frames.slice(0, 2) } : s)) };
    expect(packIssues(thinFx).map((i) => i.message)).toEqual(['4 frames at least, this one has 2']);
    const noWin = { ...m, sounds: m.sounds?.filter((s) => s.id !== 'win') };
    expect(packIssues(noWin).map((i) => i.message)).toEqual(['no "win" sound']);
    const noLoop = { ...m, sounds: m.sounds?.filter((s) => s.id !== 'loop') };
    expect(packIssues(noLoop).map((i) => i.message)).toEqual(['no "loop" (the music loop)']);
    expect(packIssues({ ...m, sounds: undefined }).length).toBe(7);
  });

  it('refuses what is not pack data without zod', () => {
    expect(isPackManifestData(null)).toBe(false);
    expect(isPackManifestData({ v: 2 })).toBe(false);
    const m = wholePack();
    expect(isPackManifestData({ ...m, slots: [{ id: 'hero', frames: [] }] })).toBe(false);
    expect(isPackManifestData({ ...m, sounds: [{ id: 'x', kind: 'song', file: 'x.wav' }] })).toBe(false);
  });

  it('finds a frame by slot and pose, falling back to the first frame', () => {
    const m = wholePack();
    expect(packFrame(m, 'hero', 'jump')).toMatchObject({ pose: 'jump', atlas: 'things-256.webp', x: 512, y: 0, w: 256, h: 256, kind: 'hero' });
    expect(packFrame(m, 'hero', 'dance')?.pose).toBe('idle');
    expect(packFrame(m, 'layer-mid')).toMatchObject({ x: 512, w: 512, h: 1024, kind: 'layer' });
    expect(packFrame(m, 'hero-hat')).toBeNull();
  });
});

describe('the browse model', () => {
  const index = packIndex([
    { manifest: wholePack('jungle', 'Jungle'), theme: ['jungle', 'green'] },
    { manifest: wholePack('neon', 'Neon'), theme: ['neon', 'night'] },
  ]);

  it('lists every pack with its theme, palette, slots (frames as source rectangles on served URLs) and sounds', () => {
    expect(isPackIndex(JSON.parse(JSON.stringify(index)))).toBe(true);
    expect(index.packs.map((p) => p.id)).toEqual(['jungle', 'neon']);
    const jungle = index.packs[0]!;
    expect(jungle.theme).toEqual(['jungle', 'green']);
    expect(jungle.palette.length).toBe(8);
    expect(jungle.url).toBe('/packs/jungle/pack.json');
    expect(packManifestUrl('neon')).toBe('/packs/neon/pack.json');
    expect(jungle.slots.length).toBe(15);
    const hero = jungle.slots.find((s) => s.id === 'hero')!;
    expect(hero.kind).toBe('hero');
    expect(hero.license).toBe('own');
    expect(hero.frames[2]).toEqual({ pose: 'jump', url: '/packs/jungle/things-256.webp', x: 512, y: 0, w: 256, h: 256 });
    expect(jungle.sounds.find((s) => s.id === 'loop')).toEqual({ id: 'loop', kind: 'loop', url: '/packs/jungle/loop.wav', bytes: 64_000, license: 'own' });
    expect(jungle.bytes).toBe(182_000 + 6 * 6_000 + 64_000 + new TextEncoder().encode(JSON.stringify(wholePack())).length);
  });

  it('"match my pack" (on by default) keeps the choices to the deck’s pack; off, every pack follows, the deck’s first', () => {
    const mine = slotChoices(index, 'enemy', { pack: 'neon' });
    expect(mine.map((c) => `${c.pack}:${c.slot}`)).toEqual(['neon:enemy-1', 'neon:enemy-2', 'neon:enemy-3']);
    expect(mine[0]?.art).toBe('pack:enemy-1');
    const all = slotChoices(index, 'enemy', { pack: 'neon', matchPack: false });
    expect(all.map((c) => `${c.pack}:${c.slot}`)).toEqual(['neon:enemy-1', 'neon:enemy-2', 'neon:enemy-3', 'jungle:enemy-1', 'jungle:enemy-2', 'jungle:enemy-3']);
    // No pack on the deck: everything.
    expect(slotChoices(index, 'hero').map((c) => c.pack)).toEqual(['jungle', 'neon']);
    expect(slotChoices(index, 'hero')[0]?.frames.map((f) => f.pose)).toEqual(['idle', 'move', 'jump', 'hurt']);
    expect(slotChoices(index, 'layer', { pack: 'jungle' }).length).toBe(3);
  });

  it('an upload checked for a slot lands as a one-frame creator entry of its kind, first in the list, and its key goes in place of pack:<slot>', () => {
    const key = `photos/00000000-0000-4000-8000-000000000000/${'b'.repeat(64)}.png`;
    const upload = { kind: 'hero' as const, key, url: `https://media.example/${key}` };
    const choice = uploadChoice(upload);
    expect(choice).toEqual({ art: key, pack: null, packName: 'My uploads', slot: 'hero', kind: 'hero', license: 'creator', frames: [{ pose: 'idle', url: upload.url, x: 0, y: 0, w: 256, h: 256 }] });
    const choices = slotChoices(index, 'hero', { pack: 'jungle', uploads: [upload] });
    expect(choices.map((c) => c.pack)).toEqual([null, 'jungle']);
    // Another kind's upload does not show under hero.
    expect(slotChoices(index, 'prop', { pack: 'jungle', uploads: [upload] }).map((c) => c.pack)).toEqual(['jungle', 'jungle', 'jungle']);
    // A layer takes no upload; a WebP key is not a slot upload (the check takes a PNG); a key of another shape is nothing.
    expect(uploadChoice({ ...upload, kind: 'layer' })).toBeNull();
    expect(uploadChoice({ ...upload, key: key.replace('.png', '.webp') })).toBeNull();
    expect(uploadChoice({ ...upload, key: 'photo:local' })).toBeNull();
    // The deck accepts the key where a pack slot was: the thing draws the creator's frame, the pack stays the deck's.
    const deck = {
      v: 2, id: 'my-hop', title: 'My Hop', creator: 'me', tags: [], length: 'short', pack: 'jungle',
      things: [{ id: 'hero', name: 'Hero', look: { art: key }, body: { is: 'falls' } }, { id: 'ground', name: 'Ground', look: { art: 'pack:tile', size: 'huge' }, body: { is: 'still' } }],
      cards: [{ id: 'run', kind: 'arena', put: [{ of: 'hero', x: 10, y: 10 }, { of: 'ground', x: 0, y: 600 }] }],
    };
    const v = validateDeck(deck, { packSlots: index.packs[0]!.slots.map((s) => s.id) });
    expect(v.ok ? [] : v.issues).toEqual([]);
  });
});
