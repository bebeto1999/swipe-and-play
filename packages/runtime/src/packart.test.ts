// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { PackManifestData } from '@sap/deck/art';
import { LAYER_PARALLAX, Renderer, poseOf, type PackArt } from './render';
import { Sounds } from './sounds';
import { deck, fixture, heroOf, run, started } from './test/decks';
import type { Body } from './types';

/**
 * Pack art in the renderer (v2.0 step 7): a `pack:<slot>` ref is drawn from the atlas with the frame's source
 * rectangle, the hero's pose follows its state, a ground strip repeats its tile, the layers scroll behind, the
 * puff and the heart ride the particles and the lives; a slot the pack lacks, or an atlas not loaded, keeps the
 * stand-in. The 2D context is a recording stub, so the proof is the `drawImage` calls.
 */
const PALETTE = ['#141413', '#c8f03a', '#96ba28', '#fffdf8'];
const manifest: PackManifestData = {
  v: 1,
  pack: 'jungle',
  name: 'Jungle',
  palette: PALETTE,
  atlases: [
    { file: 'things-256.webp', w: 1024, h: 512, bytes: 1 },
    { file: 'props-128.webp', w: 512, h: 512, bytes: 1 },
    { file: 'ui-64.webp', w: 128, h: 64, bytes: 1 },
    { file: 'layers-512.webp', w: 1024, h: 2048, bytes: 1 },
  ],
  slots: [
    { id: 'hero', frames: [{ pose: 'idle', atlas: 'things-256.webp', x: 0, y: 0 }, { pose: 'move', atlas: 'things-256.webp', x: 256, y: 0 }, { pose: 'jump', atlas: 'things-256.webp', x: 512, y: 0 }, { pose: 'hurt', atlas: 'things-256.webp', x: 768, y: 0 }], license: 'own', source: 'test' },
    { id: 'tile', frames: [{ pose: 'still', atlas: 'props-128.webp', x: 0, y: 0 }], license: 'own', source: 'test' },
    { id: 'prop-1', frames: [{ pose: 'still', atlas: 'props-128.webp', x: 128, y: 0 }], license: 'own', source: 'test' },
    { id: 'fx', frames: [1, 2, 3, 4].map((n) => ({ pose: `puff-${n}`, atlas: 'props-128.webp', x: (n + 1) * 128 - 256, y: 128 })), license: 'own', source: 'test' },
    { id: 'ui-heart', frames: [{ pose: 'full', atlas: 'ui-64.webp', x: 0, y: 0 }], license: 'own', source: 'test' },
    { id: 'layer-far', frames: [{ pose: 'still', atlas: 'layers-512.webp', x: 0, y: 0, top: 640 }], license: 'own', source: 'test' },
    { id: 'layer-mid', frames: [{ pose: 'still', atlas: 'layers-512.webp', x: 512, y: 0 }], license: 'own', source: 'test' },
    { id: 'layer-near', frames: [{ pose: 'still', atlas: 'layers-512.webp', x: 0, y: 1024 }], license: 'own', source: 'test' },
  ],
  sounds: [
    { id: 'jump', kind: 'sound', file: 'jump.wav', bytes: 10, license: 'own', source: 'test' },
    { id: 'loop', kind: 'loop', file: 'loop.wav', bytes: 10, license: 'own', source: 'test' },
  ],
};
const pack: PackArt = { manifest, base: 'https://feed.test/packs/jungle/' };

type Draw = { img: string; args: number[] };

/** A recording 2D context: every drawImage call with its source image's name and its numbers. */
function recorder(): { g: CanvasRenderingContext2D; draws: Draw[] } {
  const draws: Draw[] = [];
  const store: Record<PropertyKey, unknown> = {
    drawImage: (img: { name?: string }, ...args: number[]) => void draws.push({ img: img.name ?? '?', args }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
  };
  const g = new Proxy(store, { get: (t, k) => (k in t ? t[k] : () => undefined), set: (t, k, v) => ((t[k] = v), true) }) as unknown as CanvasRenderingContext2D;
  return { g, draws };
}

/** A fake image per atlas URL, named by its file, sized as the manifest says. */
const loadImage = (url: string): Promise<HTMLImageElement | null> => {
  const file = url.slice(url.lastIndexOf('/') + 1);
  const atlas = manifest.atlases.find((a) => a.file === file);
  return Promise.resolve(atlas ? ({ name: file, width: atlas.w, height: atlas.h } as unknown as HTMLImageElement) : null);
};

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('poseOf', () => {
  const body = (over: Partial<Body>): Body => ({ ...heroOf(started(deck())), ...over });
  it('reads the hero’s state: hurt while safe, jump in the air, a two-frame walk at speed, else idle', () => {
    expect(poseOf(body({ safe: 0.5, grounded: false }), 0)).toBe('hurt');
    expect(poseOf(body({ safe: 0, grounded: false, gravity: true }), 0)).toBe('jump');
    expect(poseOf(body({ safe: 0, grounded: true, vx: 120 }), 0)).toBe('move');
    expect(poseOf(body({ safe: 0, grounded: true, vx: 120 }), 8)).toBe('idle');
    expect(poseOf(body({ safe: 0, grounded: true, vx: 120 }), 16)).toBe('move');
    expect(poseOf(body({ safe: 0, grounded: true, vx: 0, driven: false }), 0)).toBe('idle');
    // A floating thing is never "in the air".
    expect(poseOf(body({ safe: 0, grounded: false, gravity: false, kind: 'floats', vx: 0 }), 0)).toBe('idle');
  });
});

describe('the renderer with a pack', () => {
  it('asks for every atlas once, reports loading then ready, and draws the hero from its frame’s source rectangle in the pose of its state', async () => {
    const sim = started(fixture('run-hop'));
    const asked: string[] = [];
    const r = new Renderer({ deck: sim.deck, pack, loadImage: (url) => (asked.push(url), loadImage(url)) });
    expect(r.packId).toBe('jungle');
    expect(r.packState).toBe('loading');
    await tick();
    expect(r.packState).toBe('ready');
    expect(asked).toEqual(manifest.atlases.map((a) => `${pack.base}${a.file}`));
    run(sim, 30);
    const { g, draws } = recorder();
    r.draw(g, sim.snapshot(), 0, 360, 640);
    const hero = heroOf(sim);
    const pose = poseOf(hero, sim.tick);
    const expected = manifest.slots[0]!.frames.find((f) => f.pose === pose)!;
    const heroDraw = draws.find((d) => d.img === 'things-256.webp');
    expect(heroDraw?.args.slice(0, 4)).toEqual([expected.x, expected.y, 256, 256]);
    // Drawn to fit the body's box, centred on it (the context is translated to the body).
    expect(heroDraw?.args.slice(4)).toEqual([-hero.w / 2, -hero.h / 2, hero.w, hero.h]);
    // The ground strip repeats its tile at the strip's height instead of stretching one.
    const ground = sim.bodies.find((b) => b.thing === 'ground' && !b.removed)!;
    const tiles = draws.filter((d) => d.img === 'props-128.webp' && d.args[0] === 0 && d.args[1] === 0 && d.args[7] === ground.h);
    expect(tiles.length).toBeGreaterThanOrEqual(Math.ceil(360 / ground.h) - 1);
    expect(tiles[0]?.args.slice(2, 4)).toEqual([128, 128]);
    // The three layers scroll behind, each the world's height, repeated across the stage; the far one is drawn from
    // its first row with art (640 of 1024: the rows above are see-through), the others whole.
    const layers = draws.filter((d) => d.img === 'layers-512.webp');
    expect(layers.length).toBeGreaterThanOrEqual(3 * 2);
    const far = layers.filter((d) => d.args[0] === 0 && d.args[1] === 640);
    expect(far.length).toBeGreaterThanOrEqual(2);
    expect(far[0]?.args).toEqual([0, 640, 512, 384, far[0]?.args[4], 400, 320, 240]);
    const whole = layers.filter((d) => d.args[1] === 0 || d.args[1] === 1024);
    expect(whole.every((d) => d.args[7] === 640 && d.args[6] === 320 && d.args[5] === 0)).toBe(true);
    expect(whole.length).toBeGreaterThanOrEqual(4);
    // The ground strip's tiles outside the camera are not drawn: at most the stage's width in tiles plus one.
    expect(tiles.length).toBeLessThanOrEqual(Math.ceil(360 / ground.h) + 2);
    // The hearts for the lives (three), from the ui atlas.
    expect(draws.filter((d) => d.img === 'ui-64.webp').length).toBe(3);
    expect(Object.values(LAYER_PARALLAX)).toEqual([0.15, 0.35, 0.6]);
  });

  it('hurt and jump poses follow the state; a slot the pack lacks keeps the stand-in; particles use the puff by age', async () => {
    const sim = started(fixture('run-hop'));
    const r = new Renderer({ deck: sim.deck, pack, loadImage });
    await tick();
    const hero = heroOf(sim);
    hero.safe = 0.4;
    const { g, draws } = recorder();
    r.draw(g, sim.snapshot(), 0, 360, 640);
    expect(draws.find((d) => d.img === 'things-256.webp')?.args.slice(0, 2)).toEqual([768, 0]);
    hero.safe = 0;
    hero.grounded = false;
    hero.vy = -200;
    const again = recorder();
    r.draw(again.g, sim.snapshot(), 0, 360, 640);
    expect(again.draws.find((d) => d.img === 'things-256.webp')?.args.slice(0, 2)).toEqual([512, 0]);
    // The coin names prop-1 (in the pack); the block names tile (in it); nothing in run-hop lacks a slot, so take a
    // deck that names prop-2: its body is drawn as a stand-in (no atlas draw for it).
    const other = started(deck({ things: [{ id: 'gem', name: 'Gem', look: { art: 'pack:prop-2' }, body: { is: 'ghost' } }], card: { put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }, { of: 'gem', x: 40, y: 300 }] } }));
    const r2 = new Renderer({ deck: other.deck, pack, loadImage });
    await tick();
    const third = recorder();
    r2.draw(third.g, other.snapshot(), 0, 360, 640);
    const gemDraws = third.draws.filter((d) => d.img === 'props-128.webp' && d.args[0] === 128);
    expect(gemDraws.length).toBe(0);
    expect(r2.all().some((p) => p.target.kind === 'part' && p.target.id === 'gem')).toBe(true);
    // Particles: a puff frame by age.
    const snap = { ...sim.snapshot(), particles: [{ x: 50, y: 50, vx: 0, vy: 0, life: 0.5, colour: 0 }, { x: 60, y: 60, vx: 0, vy: 0, life: 0.05, colour: 1 }] };
    const fourth = recorder();
    r.draw(fourth.g, snap, 0, 360, 640);
    const puffs = fourth.draws.filter((d) => d.img === 'props-128.webp' && d.args[1] === 128);
    expect(puffs.map((d) => d.args[0])).toEqual([0, 384]);
  });

  it('without a pack, or with an atlas that fails to load, everything stays a stand-in', async () => {
    const sim = started(fixture('run-hop'));
    const none = new Renderer({ deck: sim.deck, loadImage });
    expect(none.packState).toBe('none');
    const { g, draws } = recorder();
    none.draw(g, sim.snapshot(), 0, 360, 640);
    expect(draws.length).toBe(0);
    const failing = new Renderer({ deck: sim.deck, pack, loadImage: () => Promise.resolve(null) });
    await tick();
    expect(failing.packState).toBe('failed');
    const second = recorder();
    failing.draw(second.g, sim.snapshot(), 0, 360, 640);
    expect(second.draws.length).toBe(0);
  });
});

describe('the sounds with a pack’s bank', () => {
  function fakeContext() {
    const started: string[] = [];
    const stopped: string[] = [];
    const ctx = {
      state: 'running',
      currentTime: 0,
      destination: {} as AudioNode,
      resume: () => Promise.resolve(),
      suspend: () => Promise.resolve(),
      close: () => Promise.resolve(),
      createOscillator: () => ({ type: 'sine', frequency: { setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined }, connect: () => undefined, start: () => started.push('osc'), stop: () => undefined }) as unknown as OscillatorNode,
      createGain: () => ({ gain: { setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined }, connect: () => undefined }) as unknown as GainNode,
      decodeAudioData: (data: ArrayBuffer) => Promise.resolve({ length: data.byteLength } as AudioBuffer),
      createBufferSource: () => {
        const node = { buffer: null as AudioBuffer | null, loop: false, connect: () => undefined, start: () => started.push(node.loop ? 'loop' : `buffer:${node.buffer?.length ?? 0}`), stop: () => stopped.push(node.loop ? 'loop' : 'buffer'), disconnect: () => undefined };
        return node as unknown as AudioBufferSourceNode;
      },
    };
    return { ctx, started, stopped };
  }

  it('plays a decoded file in place of the blip, keeps the blip for a slot the pack lacks, and loops the music under play', async () => {
    const { ctx, started, stopped } = fakeContext();
    const fetched: string[] = [];
    const sounds = new Sounds({
      createContext: () => ctx,
      bank: { base: pack.base, sounds: manifest.sounds ?? [] },
      fetchBytes: (url) => (fetched.push(url), Promise.resolve(new ArrayBuffer(url.endsWith('loop.wav') ? 40 : 7))),
    });
    expect(sounds.decoded).toBe(0);
    sounds.unlock();
    sounds.music(true);
    await tick();
    await tick();
    expect(fetched).toEqual([`${pack.base}jump.wav`, `${pack.base}loop.wav`]);
    expect(sounds.decoded).toBe(2);
    expect(sounds.loopPlaying).toBe(true);
    expect(sounds.play('jump')).toBe(true);
    expect(sounds.play('pickup')).toBe(true);
    expect(started).toEqual(['loop', 'buffer:7', 'osc']);
    sounds.setMuted(true);
    expect(sounds.loopPlaying).toBe(false);
    expect(stopped).toEqual(['loop']);
    expect(sounds.play('jump')).toBe(false);
    sounds.setMuted(false);
    expect(sounds.loopPlaying).toBe(true);
    sounds.music(false);
    expect(sounds.loopPlaying).toBe(false);
    sounds.destroy();
  });

  it('a context that cannot decode leaves every slot to its blip and plays no loop', () => {
    const { ctx, started } = fakeContext();
    const bare = { ...ctx, decodeAudioData: undefined, createBufferSource: undefined };
    const sounds = new Sounds({ createContext: () => bare, bank: { base: pack.base, sounds: manifest.sounds ?? [] }, fetchBytes: () => Promise.resolve(new ArrayBuffer(4)) });
    sounds.unlock();
    sounds.music(true);
    expect(sounds.loopPlaying).toBe(false);
    expect(sounds.play('jump')).toBe(true);
    expect(started).toEqual(['osc']);
  });
});
