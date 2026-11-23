import { describe, expect, it, vi } from 'vitest';
import { POSTER_MAX_BYTES, POSTER_SIZE } from '@sap/shared';
import { MANIFESTS, flick, quiz, runner, starterGame, story, tapTiming } from '@sap/templates';
import { dataUrlBytes, makePoster, posterPlan, posterSources, renderPoster, type PosterCanvas, type PosterContext, type PosterDeps } from './poster';

const starter = (manifest: typeof runner) => starterGame(manifest, { id: `c-${manifest.id.replace('-', '')}`, creator: 'a guest' });

/** A canvas that records what was drawn and encodes to a data URL of `bytes` bytes. */
function fakeCanvas(bytes = 20_000, webp = true) {
  const ops: Array<[string, ...unknown[]]> = [];
  const context: PosterContext = {
    fillStyle: '',
    fillRect: (...args: number[]) => void ops.push(['fillRect', ...args]),
    drawImage: ((...args: unknown[]) => void ops.push(['drawImage', ...args])) as PosterContext['drawImage'],
    createLinearGradient: () => ({ addColorStop: (offset: number, color: string) => void ops.push(['stop', offset, color]) }),
  };
  const encodes: Array<[string, number | undefined]> = [];
  const canvas: PosterCanvas = {
    width: 0,
    height: 0,
    getContext: () => context,
    toDataURL: (type: string, quality?: number) => {
      encodes.push([type, quality]);
      const kind = type === 'image/webp' && webp ? 'webp' : 'png';
      return `data:image/${kind};base64,${'A'.repeat(Math.ceil((bytes * 4) / 3))}`;
    },
  };
  return { canvas, ops, encodes };
}

const deps = (canvas: PosterCanvas | null, load: PosterDeps['load'] = async (src) => ({ image: src, width: 128, height: 64 })): PosterDeps => ({ canvas: () => canvas, load });

describe('the poster a creator game goes live with (v1.2 step 1)', () => {
  it('lays out each template’s scene in the phone-shaped box, with the game’s own pictures and the colours its params pick', () => {
    const run = posterPlan(runner, { ...starter(runner), params: { ...starter(runner).params, theme: 'night' } });
    expect([run.width, run.height]).toEqual([POSTER_SIZE.width, POSTER_SIZE.height]);
    expect([run.top, run.bottom, run.ground?.color]).toEqual(['#0b1020', '#1b2a4a', '#1e2a1a']);
    expect(run.sprites.map((s) => s.slot)).toEqual(expect.arrayContaining(['runner', 'obstacle']));
    const table = posterPlan(flick, { ...starter(flick), params: { ...starter(flick).params, table: 'ice' } });
    expect([table.top, table.bottom]).toEqual(['#7fc4e8', '#3f86b8']);
    expect(table.sprites.map((s) => s.slot)).toContain('puck');
    const beat = posterPlan(tapTiming, starter(tapTiming));
    expect(beat.sprites.map((s) => s.slot)).toContain('hero');
    // Every box inside the poster; a slot the game leaves empty draws nothing.
    for (const manifest of MANIFESTS) {
      const plan = posterPlan(manifest, starter(manifest));
      for (const sprite of plan.sprites) {
        expect(sprite.x).toBeGreaterThanOrEqual(0);
        expect(sprite.y + sprite.h).toBeLessThanOrEqual(POSTER_SIZE.height + 1);
      }
    }
    const bare = posterPlan(runner, { ...starter(runner), assets: { runner: '/library/runner/runner/neon.svg' } });
    expect(bare.sprites.map((s) => s.slot)).toEqual(['runner']);
  });

  it('a template without its own layout gets its first picture on a dark scene', () => {
    const plan = posterPlan({ id: 'puzzle', assetSlots: [{ id: 'host', kind: 'image', label: 'Host' }] }, { params: {}, assets: { host: '/library/quiz/host/neon.svg' } });
    expect(plan.sprites.map((s) => s.slot)).toEqual(['host']);
  });

  it('v1.2 step 2: a quiz shows its backdrop and host; a story its first scene, place and character', () => {
    expect(posterPlan(quiz, starter(quiz)).sprites.map((s) => s.slot)).toEqual(['backdrop', 'host']);
    const tale = starter(story);
    expect(posterPlan(story, tale).sprites.map((s) => s.slot)).toEqual(['outside', 'hero']);
    const night = { ...tale, content: tale.content?.kind === 'story' ? { ...tale.content, scenes: [{ ...tale.content.scenes[0]!, place: 'night', who: undefined }, ...tale.content.scenes.slice(1)] } : tale.content };
    expect(posterPlan(story, night).sprites.map((s) => s.slot)).toEqual(['night']);
  });

  it('loads library pictures from this origin and the creator’s pictures from the device’s copy, never from elsewhere', () => {
    const game = { ...starter(runner), assets: { ...starter(runner).assets, runner: 'photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/' + 'ab'.repeat(32) + '.webp', obstacle: 'https://evil.example/x.svg' } };
    const sources = posterSources(runner, game, { [game.assets.runner as string]: 'data:image/webp;base64,AAAA' });
    expect(sources.runner).toBe('data:image/webp;base64,AAAA');
    expect(sources.obstacle).toBeUndefined();
    expect(Object.values(sources).every((src) => src.startsWith('/library/') || src.startsWith('data:'))).toBe(true);
    expect(posterSources(runner, { assets: { runner: 'photo:p-abcdefghij' } }, {})).toEqual({});
  });

  it('draws the scene and the pictures, and encodes a WebP within the budget', async () => {
    const { canvas, ops, encodes } = fakeCanvas(20_000);
    const plan = posterPlan(runner, starter(runner));
    const url = await renderPoster(plan, posterSources(runner, starter(runner)), deps(canvas));
    expect(url?.startsWith('data:image/webp;base64,')).toBe(true);
    expect([canvas.width, canvas.height]).toEqual([POSTER_SIZE.width, POSTER_SIZE.height]);
    expect(ops.filter((op) => op[0] === 'drawImage').length).toBe(plan.sprites.length);
    expect(encodes[0]).toEqual(['image/webp', 0.86]);
  });

  it('steps the quality down until it fits, and gives up (no poster) when nothing does, a picture fails, or there is no canvas', async () => {
    const big = fakeCanvas(POSTER_MAX_BYTES + 10);
    expect(await renderPoster(posterPlan(runner, starter(runner)), {}, deps(big.canvas))).toBeNull();
    expect(big.encodes.map((e) => e[1])).toEqual([0.86, 0.72, 0.58]);
    const broken = vi.fn(async () => {
      throw new Error('404');
    });
    expect(await renderPoster(posterPlan(runner, starter(runner)), posterSources(runner, starter(runner)), deps(fakeCanvas().canvas, broken))).toBeNull();
    expect(await makePoster(runner, starter(runner), {}, deps(null))).toBeNull();
    // A browser without a WebP encoder: a PNG within the budget.
    const png = fakeCanvas(30_000, false);
    expect((await renderPoster(posterPlan(flick, starter(flick)), {}, deps(png.canvas)))?.startsWith('data:image/png;base64,')).toBe(true);
    expect(dataUrlBytes('data:image/png;base64,AAAA')).toBe(3);
  });
});
