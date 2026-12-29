/**
 * The feed's check of a build at publish (src/export/sap-verify.ts): every example passes as built;
 * a build changed after mMiner made it, an engine the feed does not host, too many or too big own
 * pictures and an AI script out of bounds do not; the photo check gets every own picture, the ones
 * inside models included.
 */
import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { strFromU8, strToU8 } from 'fflate';
import sharp from 'sharp';
import { newAsset, newObject, newProject, newScript } from '../src/core/defaults';
import type { Project, SceneObject } from '../src/core/schema';
import { usedAssetIds } from '../src/export/assets';
import { sapReviewManifest } from '../src/export/sap-review';
import { imageSize, modelImages, parseWithFunction, readProject, verifySapBuild, type SapVerifyOptions } from '../src/export/sap-verify';
import { assembleSapFiles, projectForFeed, sapChecks, sharedRuntimeName } from '../src/export/swipeandplay';
import { EXAMPLES } from '../src/examples';
import { SONGS, songPath } from '../src/library/songs';
import type { AudioEngine } from '../src/runtime/audio';
import { Music, type MusicOptions } from '../src/runtime/music';
import { mediaFile, RUNTIME_FILE } from './helpers/paths';

const LIBRARY = new Set((JSON.parse(readFileSync(mediaFile('library/index.json'), 'utf8')) as { files: Array<{ sha256: string }> }).files.map((x) => x.sha256));
const SDK = readFileSync(mediaFile('sdk/sap-sdk.js'), 'utf8');
const RUNTIME_URL = '/assets/mminer-runtime-44e11e55.js';
const OPTS: SapVerifyOptions = { sdk: SDK, library: LIBRARY, runtimes: new Set([RUNTIME_URL, '/assets/mminer-runtime-a3465215.js']) };
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** The bytes a build ships, read from media/ as the export CLI does. */
function shippedBytes(project: Project): Record<string, Uint8Array> {
  const p = projectForFeed(project);
  const used = usedAssetIds(p);
  const out: Record<string, Uint8Array> = {};
  for (const a of p.assets) {
    const url = a.meta.url;
    if (!used.has(a.id) || typeof url !== 'string') continue;
    const file = mediaFile(url);
    if (existsSync(file)) out[a.id] = new Uint8Array(readFileSync(file));
  }
  return out;
}

/** A feed build as the studio makes it (shared engine unless runtime.js is given). */
function build(p: Project, assets: Record<string, Uint8Array>, runtime?: string): Record<string, Uint8Array> {
  return assembleSapFiles(p, { runtime: runtime ?? '', runtimeUrl: runtime === undefined ? RUNTIME_URL : undefined, sdk: SDK, assets });
}

const png = async (w: number, h: number) => new Uint8Array(await sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 80, b: 40 } } }).png().toBuffer());

/** A one-picture glTF binary: a texture and nothing else. */
function glbWith(picture: Uint8Array): Uint8Array {
  const pad = (n: number) => (4 - (n % 4)) % 4;
  const bin = new Uint8Array(picture.byteLength + pad(picture.byteLength));
  bin.set(picture);
  const json = strToU8(JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ byteLength: bin.byteLength }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: picture.byteLength }],
    images: [{ bufferView: 0, mimeType: 'image/png' }],
  }));
  const jsonPadded = new Uint8Array(json.byteLength + pad(json.byteLength)).fill(0x20);
  jsonPadded.set(json);
  const out = new Uint8Array(12 + 8 + jsonPadded.byteLength + 8 + bin.byteLength);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.byteLength, true);
  dv.setUint32(12, jsonPadded.byteLength, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonPadded, 20);
  const at = 20 + jsonPadded.byteLength;
  dv.setUint32(at, bin.byteLength, true); dv.setUint32(at + 4, 0x004e4942, true);
  out.set(bin, at + 8);
  return out;
}

/** A small game as a creator makes it in the studio: a face photo, library art, an own model, an AI script and a TypeScript one. */
async function studioGame(): Promise<{ p: Project; assets: Record<string, Uint8Array> }> {
  const p = newProject('Face Off', '2d');
  const photo = newAsset('My photo', 'image', 'import', 0, { width: 64, height: 48 });
  photo.mime = 'image/png';
  photo.blobKey = 'b1';
  const coin = newAsset('Coin', 'image', 'library', 0, { url: './library/runner-coin.webp' });
  const model = newAsset('My statue', 'model', 'import', 0, { format: 'glb' });
  model.mime = 'model/gltf-binary';
  model.blobKey = 'b2';
  p.assets.push(photo, coin, model);
  const scene = p.scenes[0];
  const base = scene.objects[0];
  const obj = (id: string, name: string, extra: Partial<SceneObject>) => ({ ...base, id, name, tags: [], ...extra }) as SceneObject;
  scene.objects.push(
    obj('h1', 'Hero', { character: { preset: 'kid', face: photo.id } as unknown as SceneObject['character'] }),
    obj('c1', 'Coin', { sprite: { asset: coin.id, width: 1, height: 1 } as SceneObject['sprite'] }),
    obj('m1', 'Statue', { render: { ...(base.render ?? {}), asset: model.id } as SceneObject['render'] }),
  );
  p.scripts.push(newScript('Cheer', 'ai', 'behaviour("Cheer", { start() { this.game.popText("Well done", this.entity); } });'));
  const ts = newScript('Hello', 'developer', 'const greeting: string = "Hello there";\nbehaviour("Hello", { start() { console.log(greeting); } });');
  ts.lang = 'ts';
  ts.compiled = 'const greeting = "Hello there";\nbehaviour("Hello", { start() { console.log(greeting, "Only in the compiled code"); } });';
  p.scripts.push(ts);
  const assets: Record<string, Uint8Array> = {
    [photo.id]: await png(64, 48),
    [coin.id]: new Uint8Array(readFileSync(mediaFile('library/runner-coin.webp'))),
    [model.id]: glbWith(await png(32, 32)),
  };
  return { p, assets };
}

const codes = (r: { problems: Array<{ code: string }> }) => r.problems.map((x) => x.code);

describe('the feed\'s check of a build', () => {
  it('passes every example as built, and makes the same manifest the studio sends', async () => {
    for (const e of EXAMPLES) {
      const ex = e.make();
      const assets = shippedBytes(ex);
      const r = await verifySapBuild(build(ex, assets), OPTS);
      expect(r.problems, e.id).toEqual([]);
      expect(r.ok).toBe(true);
      expect(r.manifest, e.id).toEqual(await sapReviewManifest(ex, { assets, library: LIBRARY }));
      expect(r.ownPictures, e.id).toBe(0);
      expect(r.photos).toEqual([]);
    }
  }, 240_000);

  it('hands the photo check every own picture, the ones inside models too, and counts faces', async () => {
    const { p, assets } = await studioGame();
    const r = await verifySapBuild(build(p, assets), OPTS);
    expect(r.problems).toEqual([]);
    expect(r.ownPictures).toBe(2);
    expect(r.faces).toBe(1);
    expect(r.photos.map((x) => [x.use, x.image ?? null, x.mime, x.width, x.height])).toEqual([
      ['face', null, 'image/png', 64, 48],
      ['model', 0, 'image/png', 32, 32],
    ]);
    expect(r.manifest!.pictures.find((x) => x.name === 'Coin')?.own).toBe(false);
    // Words from the AI script and from the compiled TypeScript (what runs), not "use strict".
    const words = r.manifest!.scriptStrings.map((x) => x.text);
    expect(words).toEqual(expect.arrayContaining(['Well done', 'Hello there', 'Only in the compiled code']));
    expect(words).not.toContain('use strict');
  });

  it('decides own by the library\'s list, never by what the project says', async () => {
    const { p, assets } = await studioGame();
    const fake = newAsset('Totally library', 'image', 'library', 0, { url: './library/runner-cloud.webp' });
    p.assets.push(fake);
    p.scenes[0].objects.push({ ...p.scenes[0].objects[0], id: 'f1', name: 'Fake', sprite: { asset: fake.id, width: 1, height: 1 } } as SceneObject);
    const r = await verifySapBuild(build(p, { ...assets, [fake.id]: await png(20, 20) }), OPTS);
    expect(r.ok).toBe(true);
    expect(r.ownPictures).toBe(3);
    expect(r.photos.some((x) => x.width === 20)).toBe(true);
  });

  it('refuses a build changed after mMiner made it', async () => {
    const { p, assets } = await studioGame();
    const good = build(p, assets);
    const tamper = async (change: (f: Record<string, Uint8Array>) => void) => {
      const f = { ...good };
      change(f);
      return verifySapBuild(f, OPTS);
    };
    const html = (await tamper((f) => { f['index.html'] = strToU8(strFromU8(f['index.html']).replace('</body>', '<script>alert(1)</script></body>')); }));
    expect(html.problems).toEqual([expect.objectContaining({ code: 'rebuild', file: 'index.html' })]);
    const js = await tamper((f) => { f['game.js'] = strToU8(`${strFromU8(f['game.js'])}fetch("https://example.com/");\n`); });
    expect(js.problems).toEqual([expect.objectContaining({ code: 'rebuild', file: 'game.js' })]);
    expect(codes(await tamper((f) => { f['evil.js'] = strToU8('alert(1)'); }))).toEqual(['files']);
    expect(codes(await tamper((f) => { f['assets/zz_extra.png'] = new Uint8Array([1]); }))).toEqual(['rebuild']);
    expect(codes(await tamper((f) => { f['sap-sdk.js'] = strToU8(`${SDK}\n// changed`); }))).toEqual(['rebuild']);
    expect(codes(await tamper((f) => { delete f['game.css']; }))).toEqual(['rebuild']);
    const none = await tamper((f) => { f['game.js'] = strToU8('alert(1)'); });
    expect(codes(none)).toEqual(['game-js']);
    expect(none.manifest).toBeNull();
    expect(codes(await tamper((f) => { f['game.js'] = strToU8(strFromU8(f['game.js']).replace('made with mMiner 0.1.0', 'made with mMiner 0.0.9')); }))).toEqual(['version']);
  });

  it('takes only an engine the feed hosts; runtime.js inside only when its hash is allowed', async () => {
    const { p, assets } = await studioGame();
    const other = await verifySapBuild(assembleSapFiles(p, { runtime: '', runtimeUrl: '/assets/mminer-runtime-deadbeef.js', sdk: SDK, assets }), OPTS);
    expect(codes(other)).toEqual(['runtime']);
    const inline = build(p, assets, 'window.mminer = {};');
    expect(inline['runtime.js']).toBeDefined();
    expect(codes(await verifySapBuild(inline, OPTS))).toEqual(['runtime']);
    expect((await verifySapBuild(inline, { ...OPTS, inlineRuntimes: new Set([sha(inline['runtime.js'])]) })).ok).toBe(true);
  });

  it('holds own pictures to 12 and 1024 px, and AI scripts to their policy', async () => {
    const { p, assets } = await studioGame();
    const big = newAsset('Huge', 'image', 'import', 0, {});
    big.mime = 'image/png';
    big.blobKey = 'b3';
    p.assets.push(big);
    p.scenes[0].objects.push({ ...p.scenes[0].objects[0], id: 'g1', name: 'Huge', sprite: { asset: big.id, width: 1, height: 1 } } as SceneObject);
    p.scripts.push(newScript('Sneak', 'ai', 'behaviour("Sneak", { start() { fetch("https://example.com/"); } });'));
    const r = await verifySapBuild(build(p, { ...assets, [big.id]: await png(2000, 10) }), OPTS);
    expect(codes(r).sort()).toEqual(['ai-script', 'picture-size']);

    const many = await studioGame();
    for (let i = 0; i < 11; i++) {
      const a = newAsset(`Snap ${i}`, 'image', 'import', 0, {});
      a.mime = 'image/png';
      a.blobKey = `s${i}`;
      many.p.assets.push(a);
      many.p.scenes[0].objects.push({ ...many.p.scenes[0].objects[0], id: `s${i}`, name: `Snap ${i}`, sprite: { asset: a.id, width: 1, height: 1 } } as SceneObject);
      many.assets[a.id] = await png(10 + i, 10);
    }
    const m = await verifySapBuild(build(many.p, many.assets), OPTS);
    expect(m.ownPictures).toBe(13);
    expect(codes(m)).toContain('pictures');
  });

  it('never runs a script, only parses it (the studio\'s own checks do run the top level)', async () => {
    const g = globalThis as { __mminerVerifyRan?: number };
    delete g.__mminerVerifyRan;
    const { p, assets } = await studioGame();
    const top = 'globalThis.__mminerVerifyRan = (globalThis.__mminerVerifyRan ?? 0) + 1;\nbehaviour("Ran", { start() {} });';
    p.scripts.push(newScript('Top level', 'developer', top));
    const r = await verifySapBuild(build(p, assets), OPTS);
    expect(r.problems).toEqual([]);
    expect(g.__mminerVerifyRan).toBeUndefined();
    expect(parseWithFunction('globalThis.__mminerVerifyRan = 1;')).toBeNull();
    expect(g.__mminerVerifyRan).toBeUndefined();
    // What the check avoids: without a parser, the feed checks ask scriptInfo(), which runs it in Node.
    sapChecks(p);
    expect(g.__mminerVerifyRan).toBe(1);
    delete g.__mminerVerifyRan;
  });

  it('lets a host without eval bring its own parser, which alone decides', async () => {
    const { p, assets } = await studioGame();
    p.scripts.push(newScript('Broken', 'developer', 'behaviour("Broken", { start() { '));
    const broken = await verifySapBuild(build(p, assets), OPTS);
    expect(broken.problems).toEqual([expect.objectContaining({ code: 'feed-check', text: expect.stringContaining('"Broken"') })]);
    const seen: string[] = [];
    const lenient = await verifySapBuild(build(p, assets), { ...OPTS, parse: (program) => { seen.push(program); return null; } });
    expect(lenient.problems).toEqual([]);
    expect(seen).toHaveLength(p.scripts.length);
    expect(seen.every((x) => x.startsWith('"use strict";\n') && x.endsWith('\n'))).toBe(true);
    const strict = await verifySapBuild(build(p, assets), { ...OPTS, parse: (body) => (body.includes('Hello there') ? 'no greetings' : null) });
    expect(strict.problems).toEqual([expect.objectContaining({ code: 'feed-check', text: expect.stringContaining('"Hello"') })]);
    expect(parseWithFunction('return 1;')).toBeNull();
    expect(parseWithFunction('function f() { return 1; ')).toEqual(expect.any(String));
  });

  it('keeps every script inside its function: a body that would close it is refused', async () => {
    const g = globalThis as { __mminerBreakout?: number };
    delete g.__mminerBreakout;
    const escapes = [
      // In game.js the scripts are values of one object literal: a computed key would run at load.
      '}, [globalThis.__mminerBreakout = 1]: 0, after: function () {',
      '}); globalThis.__mminerBreakout = 1; (function () {',
    ];
    for (const src of escapes) {
      const { p, assets } = await studioGame();
      p.scripts.push(newScript('Escape', 'developer', src));
      const files = build(p, assets);
      const r = await verifySapBuild(files, OPTS);
      expect(r.problems, src).toEqual([expect.objectContaining({ code: 'feed-check', text: expect.stringContaining('"Escape"') })]);
      expect(g.__mminerBreakout).toBeUndefined();
    }
    // What it stops: the first one, shipped, runs its code as game.js loads (outside any script's scope).
    const { p, assets } = await studioGame();
    p.scripts.push(newScript('Escape', 'developer', escapes[0]));
    new Function('window', strFromU8(build(p, assets)['game.js']))({});
    expect(g.__mminerBreakout).toBe(1);
    delete g.__mminerBreakout;
  });

  it('takes a game with music of ours: its build holds the song\'s name and no sound file', async () => {
    const { p, assets } = await studioGame();
    p.settings.music = { song: SONGS[0].id };
    p.scenes[0].rules.push({ id: 'r1', on: true, when: [{ type: 'sceneStart', params: {} }], then: [{ type: 'playMusic', params: { song: SONGS[1].id } }] });
    const files = build(p, assets);
    expect((await verifySapBuild(files, OPTS)).problems).toEqual([]);
    expect(Object.keys(files).filter((path) => /\.(mp3|wav|ogg|m4a|webm)$/.test(path))).toEqual([]);
    expect(strFromU8(files['game.js'])).not.toContain('"songs"');
    // A name we do not have plays nothing: the creator is told, the build is not refused.
    p.settings.music = { song: 'https://example.com/hit.mp3' };
    expect((await verifySapBuild(build(p, assets), OPTS)).problems).toEqual([]);
    expect(sapChecks(p).filter((c) => /song called/.test(c.text))).toEqual([expect.objectContaining({ level: 'warn', text: expect.stringContaining('"https://example.com/hit.mp3"') })]);
  });

  it('refuses a song of somebody else written into the options by hand', async () => {
    const { p, assets } = await studioGame();
    p.settings.music = { song: SONGS[0].id };
    const files = build(p, assets);
    const js = strFromU8(files['game.js']);
    const forged = js.replace('window.__MMINER_OPTIONS__ = {', `window.__MMINER_OPTIONS__ = {"songs":{"${SONGS[0].id}":"data:audio/mpeg;base64,SUQz"},`);
    expect(forged).not.toBe(js);
    const r = await verifySapBuild({ ...files, 'game.js': strToU8(forged) }, OPTS);
    expect(r.problems).toEqual([expect.objectContaining({ code: 'rebuild', file: 'game.js' })]);
  });

  it('plays our song, not a sound of the creator that has its name', async () => {
    const { p, assets } = await studioGame();
    const song = SONGS[0];
    const own = { ...newAsset('Not ours', 'audio', 'import', 4), id: song.id, blobKey: 'b3' };
    own.mime = 'audio/mpeg';
    p.assets.push(own);
    p.settings.music = { song: song.id };
    p.scenes[0].objects.push({ ...newObject('sound', 'Speaker'), sound: { asset: own.id, volume: 1, loop: false, autoplay: true } });
    const files = build(p, { ...assets, [own.id]: strToU8('ID3 ') });
    expect((await verifySapBuild(files, OPTS)).problems).toEqual([]);
    const page: Record<string, unknown> = {};
    new Function('window', strFromU8(files['game.js']))(page);
    const options = page.__MMINER_OPTIONS__ as MusicOptions & { blobs?: Record<string, string> };
    expect(Object.keys(files).filter((path) => path.endsWith('.mp3'))).toHaveLength(1); // the creator's sound is there, for the object that plays it
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { asked.push(url); return new Response('', { status: 404 }); });
    try {
      const sound = { ctx: { state: 'running', currentTime: 0 }, master: {}, muted: false, output() { return this; } } as unknown as AudioEngine;
      // Songs written into the options by hand do not count in a feed either.
      for (const o of [options, { ...options, songs: { [song.id]: 'data:audio/mpeg;base64,SUQz' } }]) {
        const music = new Music(sound, page.__MMINER_PROJECT__ as Project, o);
        music.begin('play');
        for (let i = 0; i < 10; i++) music.tick(1 / 60, false);
        await vi.waitFor(() => expect(asked).toHaveLength(1));
        expect(asked.splice(0)).toEqual([songPath(song)]);
      }
    } finally { vi.unstubAllGlobals(); }
  });

  it('keeps game.js line 1 a comment whatever the game is called', async () => {
    const { p, assets } = await studioGame();
    p.name = 'Evil */ alert(1); /*\nsecond line';
    const files = build(p, assets);
    expect(readProject(strFromU8(files['game.js']))?.project.name).toBe(p.name);
    expect((await verifySapBuild(files, OPTS)).problems).toEqual([]);
  });
});

describe('picture sizes and model pictures', () => {
  it('reads PNG, JPEG, WebP (lossy, lossless, extended) and GIF sizes; anything else is null', async () => {
    const img = sharp({ create: { width: 300, height: 200, channels: 3, background: { r: 1, g: 2, b: 3 } } });
    const alpha = sharp({ create: { width: 300, height: 200, channels: 4, background: { r: 1, g: 2, b: 3, alpha: 0.5 } } });
    const cases: Array<[string, Buffer]> = [
      ['image/png', await img.clone().png().toBuffer()],
      ['image/jpeg', await img.clone().jpeg().toBuffer()],
      ['image/jpeg', await img.clone().jpeg({ progressive: true }).toBuffer()],
      ['image/webp', await img.clone().webp().toBuffer()],
      ['image/webp', await img.clone().webp({ lossless: true }).toBuffer()],
      ['image/webp', await alpha.clone().webp().toBuffer()],
      ['image/gif', await img.clone().gif().toBuffer()],
    ];
    for (const [mime, buf] of cases) expect(imageSize(new Uint8Array(buf)), mime).toEqual({ mime, width: 300, height: 200 });
    expect(imageSize(strToU8('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(imageSize(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
  });

  it('finds the pictures inside a model, and reads the library\'s own models', async () => {
    const pic = await png(8, 8);
    expect(modelImages(glbWith(pic))).toEqual([pic]);
    expect(modelImages(strToU8('not a model'))).toBeNull();
    expect(modelImages(new Uint8Array(readFileSync(mediaFile('library/pack/barrel.glb'))))).not.toBeNull();
    const gltf = strToU8(JSON.stringify({ asset: { version: '2.0' }, images: [{ uri: `data:image/png;base64,${Buffer.from(pic).toString('base64')}` }, { uri: 'outside.png' }] }));
    expect(modelImages(gltf)).toEqual([pic]);
  });

  it('names the shared engine by the sha256 of its bytes, read as text or not', () => {
    if (!existsSync(RUNTIME_FILE)) return;
    const raw = new Uint8Array(readFileSync(RUNTIME_FILE));
    expect(sharedRuntimeName(sha(strToU8(readFileSync(RUNTIME_FILE, 'utf8'))))).toBe(sharedRuntimeName(sha(raw)));
  });
});
