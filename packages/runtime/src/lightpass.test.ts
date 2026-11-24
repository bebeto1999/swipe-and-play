// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIGHT_FRAGMENT, LIGHT_VERTEX, LightPass, MAP_SCALE, deckUsesLight, shapesOf } from './lightpass';
import { RuntimePlayer } from './player';
import { Renderer } from './render';
import { deck, fixture, run, started } from './test/decks';

/**
 * The light pass (v2.0 step 5): both render paths in jsdom. jsdom has no canvas: the 2D path runs on the
 * setup's stub (or a recording one here), the WebGL path on a small fake `WebGLRenderingContext` handed in
 * through `createCanvas` (the pass's feature-detect seam). What is proved: the path is chosen once at boot,
 * the composites are a `multiply` for the darkness and a `lighter` for the halo, both between the world and
 * the HUD, and the pass never changes the simulation.
 */

interface Call {
  name: string;
  op: string;
  args: unknown[];
}

/** A 2D context that records every call with the compositing it ran under, and keeps save/restore honest. */
function recording(canvas?: HTMLCanvasElement) {
  const calls: Call[] = [];
  const state: Record<string, unknown> = { globalCompositeOperation: 'source-over', globalAlpha: 1, fillStyle: '#000', canvas: canvas ?? document.createElement('canvas') };
  const stack: Array<Record<string, unknown>> = [];
  const ctx = new Proxy(state, {
    get: (target, key) => {
      if (key === 'save') return () => stack.push({ ...target });
      if (key === 'restore') return () => Object.assign(target, stack.pop() ?? {});
      if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => ({ addColorStop: () => undefined });
      if (typeof key === 'string' && key in target) return target[key];
      return (...args: unknown[]) => {
        calls.push({ name: String(key), op: String(target.globalCompositeOperation), args });
        return undefined;
      };
    },
    set: (target, key, value) => {
      target[key as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

/** A fake WebGL context on a fake canvas: enough of the API for the pass, with what it was asked recorded. */
function fakeWebGl(options: { compiles?: boolean; renderer?: string } = {}) {
  const sources: string[] = [];
  const uniforms = new Map<string, unknown>();
  const calls: string[] = [];
  const listeners = new Map<string, (event: { preventDefault: () => void }) => void>();
  let lost = false;
  const gl = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    COMPILE_STATUS: 3,
    LINK_STATUS: 4,
    ARRAY_BUFFER: 5,
    STATIC_DRAW: 6,
    FLOAT: 7,
    TRIANGLES: 8,
    RENDERER: 9,
    getParameter: (name: number) => (name === 9 ? (options.renderer ?? 'ANGLE (a phone GPU)') : null),
    createShader: () => ({}),
    shaderSource: (_s: unknown, source: string) => sources.push(source),
    compileShader: () => undefined,
    getShaderParameter: () => options.compiles !== false,
    createProgram: () => ({}),
    attachShader: () => undefined,
    linkProgram: () => undefined,
    getProgramParameter: () => true,
    useProgram: () => undefined,
    createBuffer: () => ({}),
    bindBuffer: () => undefined,
    bufferData: () => undefined,
    getAttribLocation: () => 0,
    enableVertexAttribArray: () => undefined,
    vertexAttribPointer: () => undefined,
    getUniformLocation: (_p: unknown, name: string) => ({ name }),
    uniform1f: (l: { name: string }, v: number) => uniforms.set(l.name, v),
    uniform1i: (l: { name: string }, v: number) => uniforms.set(l.name, v),
    uniform3f: (l: { name: string }, ...v: number[]) => uniforms.set(l.name, v),
    uniform4fv: (l: { name: string }, v: Float32Array) => uniforms.set(l.name, Array.from(v)),
    uniform3fv: (l: { name: string }, v: Float32Array) => uniforms.set(l.name, Array.from(v)),
    viewport: (...v: number[]) => calls.push(`viewport:${v.join(',')}`),
    drawArrays: () => calls.push('drawArrays'),
    isContextLost: () => lost,
    getExtension: (name: string) =>
      name === 'WEBGL_lose_context'
        ? {
            loseContext: () => {
              lost = true;
              calls.push('loseContext');
            },
          }
        : null,
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: (kind: string) => (kind === 'webgl' ? gl : null),
    addEventListener: (type: string, fn: (event: { preventDefault: () => void }) => void) => listeners.set(type, fn),
  } as unknown as HTMLCanvasElement;
  return {
    canvas,
    sources,
    uniforms,
    calls,
    lose: () => {
      lost = true;
      listeners.get('webglcontextlost')?.({ preventDefault: () => undefined });
    },
  };
}

/** `createCanvas` handing out the fake WebGL canvas first, then real (stubbed 2D) canvases. */
const glFirst = (fake: ReturnType<typeof fakeWebGl>) => {
  let first = true;
  return () => {
    if (first) {
      first = false;
      return fake.canvas;
    }
    return document.createElement('canvas');
  };
};

describe('choosing the path once at boot', () => {
  it('a deck without lights or darkness needs no pass; a lit one takes WebGL, else the 2D fallback', () => {
    expect(deckUsesLight(fixture('run-hop'))).toBe(false);
    expect(deckUsesLight(fixture('beat-tap'))).toBe(true);
    expect(deckUsesLight(deck({ dials: { darkness: 'dim' } }))).toBe(true);
    expect(new LightPass({ deck: fixture('run-hop') }).path).toBe('none');
    // jsdom has no WebGL: the fallback.
    expect(new LightPass({ deck: fixture('glow-night') }).path).toBe('2d');
    const fake = fakeWebGl();
    expect(new LightPass({ deck: fixture('glow-night'), createCanvas: glFirst(fake) }).path).toBe('webgl');
    // A forced 2D path (`?light=2d` with debug=1) never asks for WebGL.
    const asked: string[] = [];
    const watching = () => {
      const c = document.createElement('canvas');
      const real = c.getContext.bind(c);
      Object.defineProperty(c, 'getContext', { value: (kind: '2d') => (asked.push(kind), real(kind)) });
      return c;
    };
    expect(new LightPass({ deck: fixture('glow-night'), path: '2d', createCanvas: watching }).path).toBe('2d');
    expect(asked).toEqual(['2d', '2d']);
    // A WebGL drawn by the CPU takes the 2D path, unless WebGL is forced (a proof of the WebGL path in the headless shell).
    expect(new LightPass({ deck: fixture('glow-night'), createCanvas: glFirst(fakeWebGl({ renderer: 'ANGLE (Google, Vulkan (SwiftShader Device (Subzero)))' })) }).path).toBe('2d');
    expect(new LightPass({ deck: fixture('glow-night'), path: 'webgl', createCanvas: glFirst(fakeWebGl({ renderer: 'llvmpipe (LLVM 15.0.7)' })) }).path).toBe('webgl');
    // A shader that does not compile falls back.
    expect(new LightPass({ deck: fixture('glow-night'), createCanvas: glFirst(fakeWebGl({ compiles: false })) }).path).toBe('2d');
  });

  it('the shaders are GLSL strings compiled by WebGL: nothing in the pass evaluates code, starts a worker or writes a style', () => {
    const fake = fakeWebGl();
    void new LightPass({ deck: fixture('glow-night'), createCanvas: glFirst(fake) });
    expect(fake.sources).toEqual([LIGHT_VERTEX, LIGHT_FRAGMENT]);
    expect(LIGHT_FRAGMENT).toContain('uniform vec4 uA[8]');
    expect(LIGHT_FRAGMENT).toContain('uniform vec3 uDisc[8]');
    // The game origin's CSP: script-src 'self' (no eval), worker-src 'none', style-src 'self' (no inline style).
    for (const file of ['lightpass.ts', 'light.ts', 'render.ts']) {
      const text = readFileSync(join(__dirname, file), 'utf8');
      expect(text, file).not.toMatch(/\beval\(|new Function|new Worker|createObjectURL|\.style\.|setAttribute\('style'/);
    }
  });
});

describe('the WebGL path', () => {
  it('one draw a frame: at most eight lights as uniforms, then a multiply for the darkness and a lighter for the halo, under the HUD', () => {
    const fake = fakeWebGl();
    const sim = started(fixture('glow-night'));
    run(sim, 60 * 6);
    const r = new Renderer({ deck: sim.deck, loadImage: () => Promise.resolve(null), createCanvas: glFirst(fake) });
    expect(r.lights.path).toBe('webgl');
    const { ctx, calls } = recording();
    r.draw(ctx, sim.snapshot(), 0.5, 390, 844);
    expect(fake.calls.filter((c) => c === 'drawArrays')).toHaveLength(1);
    // The map is half the CSS pixels: 195 by 422, twice over with a 2-row gap.
    expect(fake.canvas.width).toBe(Math.ceil(390 * MAP_SCALE));
    expect(fake.canvas.height).toBe(Math.ceil(844 * MAP_SCALE) * 2 + 2);
    const lights = sim.snapshot().lights.length;
    expect(lights).toBeGreaterThanOrEqual(3);
    expect(fake.uniforms.get('uCount')).toBe(lights);
    expect(fake.uniforms.get('uAmbient')).toBeCloseTo(0.28);
    // The free tier casts no shadows.
    expect(fake.uniforms.get('uDiscs')).toBe(0);
    const images = calls.filter((c) => c.name === 'drawImage');
    expect(images.map((c) => c.op)).toEqual(['lighter', 'multiply']);
    expect(images[0]?.args[0]).toBe(fake.canvas);
    // The sky, then the halo (light in the air, behind the things), then the things (their ink outlines), then the
    // darkness over them, then the HUD and the overlays (fillText) at plain compositing.
    const haloAt = calls.findIndex((c) => c.op === 'lighter');
    const darkAt = calls.findIndex((c) => c.op === 'multiply');
    const firstWorld = calls.findIndex((c) => c.name === 'fillRect');
    expect(firstWorld).toBeLessThan(haloAt);
    expect(calls.some((c, i) => c.name === 'stroke' && i > haloAt && i < darkAt)).toBe(true);
    expect(calls.some((c, i) => c.name === 'stroke' && i < haloAt)).toBe(false);
    expect(haloAt).toBeLessThan(darkAt);
    const texts = calls.filter((c, i) => c.name === 'fillText' && i > darkAt);
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.every((c) => c.op === 'source-over')).toBe(true);
    expect(calls.filter((c, i) => c.name === 'fillText' && i < darkAt)).toHaveLength(0);
  });

  it('the Studio tier casts soft shadows: the blockers go to the shader', () => {
    const fake = fakeWebGl();
    const studio = { ...fixture('glow-night'), tier: 'studio' as const };
    const sim = started(studio);
    run(sim, 30);
    const r = new Renderer({ deck: studio, loadImage: () => Promise.resolve(null), createCanvas: glFirst(fake) });
    expect(r.lights.shadows).toBe(true);
    r.draw(recording().ctx, sim.snapshot(), 0, 390, 844);
    expect(Number(fake.uniforms.get('uDiscs'))).toBeGreaterThan(0);
    const d = fake.uniforms.get('uD') as number[];
    expect(d.filter((_, i) => i % 4 === 2).some((on) => on === 1)).toBe(true);
  });

  it('a lost context hands over to the 2D path for good, and destroy releases the context', () => {
    const fake = fakeWebGl();
    const sim = started(fixture('glow-night'));
    run(sim, 30);
    const pass = new LightPass({ deck: sim.deck, createCanvas: glFirst(fake) });
    const t = { scale: 390 / 360, ox: 0, oy: (844 - 640 * (390 / 360)) / 2 };
    pass.draw(recording().ctx, sim.snapshot(), 0, 390, 844, t, { x: 0, y: 0 });
    fake.lose();
    expect(pass.path).toBe('2d');
    const { ctx, calls } = recording();
    pass.draw(ctx, sim.snapshot(), 0, 390, 844, t, { x: 0, y: 0 });
    expect(calls.filter((c) => c.name === 'drawImage').map((c) => c.op)).toEqual(['lighter', 'multiply']);
    const other = fakeWebGl();
    new LightPass({ deck: sim.deck, createCanvas: glFirst(other) }).destroy();
    expect(other.calls).toContain('loseContext');
  });
});

describe('the 2D path', () => {
  it('paints the map (the Darkness floor, then each light added; a beam’s cone is five nested fills) and the halo, and composites both under the HUD', () => {
    const map = recording();
    const halo = recording();
    const made = [map, halo];
    let i = 0;
    const createCanvas = () => {
      const c = document.createElement('canvas');
      const rec = made[i++];
      if (rec) Object.defineProperty(c, 'getContext', { value: () => rec.ctx });
      return c;
    };
    const sim = started(fixture('glow-night'));
    run(sim, 60 * 6);
    const r = new Renderer({ deck: sim.deck, loadImage: () => Promise.resolve(null), lightPath: '2d', createCanvas });
    expect(r.lights.path).toBe('2d');
    const main = recording();
    r.draw(main.ctx, sim.snapshot(), 0, 390, 844);
    // The map: one floor fill, then a light each (a beam's cone is five nested fills).
    const lights = sim.snapshot().lights;
    const floor = map.calls.find((c) => c.name === 'fillRect' && c.op === 'source-over');
    expect(floor).toBeDefined();
    expect(map.calls.filter((c) => c.op === 'lighter' && c.name === 'fillRect').length).toBeGreaterThanOrEqual(lights.length);
    expect(map.calls.filter((c) => c.name === 'fill' && c.op === 'lighter')).toHaveLength(5);
    expect(halo.calls.some((c) => c.op === 'lighter')).toBe(true);
    expect(main.calls.filter((c) => c.name === 'drawImage').map((c) => c.op)).toEqual(['lighter', 'multiply']);
  });

  it('the Studio tier’s shadows on the 2D path: a light with blockers is drawn alone in its box, its shadows cut out hard-edged', () => {
    const recs = [recording(), recording(), recording()];
    let i = 0;
    const createCanvas = () => {
      const c = document.createElement('canvas');
      const rec = recs[i++];
      if (rec) Object.defineProperty(c, 'getContext', { value: () => rec.ctx });
      return c;
    };
    const studio = { ...fixture('glow-night'), tier: 'studio' as const };
    const sim = started(studio);
    run(sim, 30);
    const r = new Renderer({ deck: studio, loadImage: () => Promise.resolve(null), lightPath: '2d', createCanvas });
    r.draw(recording().ctx, sim.snapshot(), 0, 390, 844);
    const [map, , scratch] = recs;
    expect(scratch?.calls.some((c) => c.name === 'fill' && c.op === 'destination-out')).toBe(true);
    expect(scratch?.calls.some((c) => c.name === 'clip')).toBe(true);
    expect(map?.calls.some((c) => c.name === 'drawImage' && c.op === 'lighter')).toBe(true);
  });

  it('darkness without a light is one flat multiply; no darkness and no light draws nothing', () => {
    const dark = deck({ dials: { darkness: 'black' } });
    const sim = started(dark);
    const r = new Renderer({ deck: dark, loadImage: () => Promise.resolve(null) });
    const { ctx, calls } = recording();
    r.draw(ctx, sim.snapshot(), 0, 390, 844);
    const multiply = calls.filter((c) => c.op === 'multiply');
    expect(multiply.map((c) => c.name)).toEqual(['fillRect']);
    const plain = deck();
    const none = new Renderer({ deck: plain, loadImage: () => Promise.resolve(null) });
    const rec = recording();
    none.draw(rec.ctx, started(plain).snapshot(), 0, 390, 844);
    expect(rec.calls.some((c) => c.op !== 'source-over')).toBe(false);
  });
});

describe('the pass never moves anything', () => {
  it('drawing every frame leaves the run’s hashes as they were, on both paths', () => {
    const plain = started(fixture('glow-night'));
    const drawn2d = started(fixture('glow-night'));
    const drawnGl = started(fixture('glow-night'));
    const r2d = new Renderer({ deck: drawn2d.deck, loadImage: () => Promise.resolve(null) });
    const rGl = new Renderer({ deck: drawnGl.deck, loadImage: () => Promise.resolve(null), createCanvas: glFirst(fakeWebGl()) });
    for (let tick = 1; tick <= 240; tick += 1) {
      const input = tick === 30 ? { kind: 'hold' as const, phase: 'start' as const, x: 60, y: 560, ms: 0 } : null;
      for (const s of [plain, drawn2d, drawnGl]) if (input) s.input(input);
      plain.step();
      drawn2d.step();
      drawnGl.step();
      r2d.draw(recording().ctx, drawn2d.snapshot(), 0.5, 390, 844);
      rGl.draw(recording().ctx, drawnGl.snapshot(), 0.5, 390, 844);
      expect(drawn2d.hash()).toBe(plain.hash());
      expect(drawnGl.hash()).toBe(plain.hash());
    }
    expect(shapesOf(plain.snapshot(), 1).length).toBe(plain.snapshot().lights.length);
  });

  it('the player reports the path, the cost a frame from its own clock, and whether the tier casts shadows', () => {
    const canvas = document.createElement('canvas');
    Object.defineProperty(canvas, 'clientWidth', { value: 390 });
    Object.defineProperty(canvas, 'clientHeight', { value: 844 });
    let callback: ((t: number) => void) | null = null;
    const player = new RuntimePlayer({
      canvas,
      deck: fixture('glow-night'),
      raf: (cb) => {
        callback = cb;
        return 1;
      },
      caf: () => {
        callback = null;
      },
      devicePixelRatio: 2,
      loadImage: () => Promise.resolve(null),
      audio: { createContext: () => null },
      createCanvas: glFirst(fakeWebGl()),
    });
    player.start('play');
    let now = 0;
    for (let i = 0; i < 10; i += 1) {
      now += 16;
      const cb = callback as ((t: number) => void) | null;
      callback = null;
      cb?.(now);
    }
    const seen = player.inspect();
    expect(seen.lightPath).toBe('webgl');
    expect(seen.shadows).toBe(false);
    expect(Number(seen.lightFrames)).toBeGreaterThan(5);
    expect(Number(seen.lightMs)).toBeGreaterThanOrEqual(0);
    expect(seen.darkness).toBe('dark');
    expect(Number(seen.lights)).toBeGreaterThanOrEqual(2);
    expect(String(seen.litThings)).toContain('kid');
    player.destroy();
  });
});
