/**
 * Remix (2026-12-16, src/remix/remix.ts): a house game copied as a player's remix, their face put on the hero (or on
 * anything), their voice on the jump, the start and the end, their line and look; the build it makes passes the feed's
 * check byte for byte, says what it is in its listing, and shows the review the face photo and the recorded sounds.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8 } from 'fflate';
import sharp from 'sharp';
import { newAsset } from '../src/core/defaults';
import type { Project } from '../src/core/schema';
import { SONGS } from '../src/library/songs';
import { usedAssetIds } from '../src/export/assets';
import { readProject, verifySapBuild, type SapVerifyOptions } from '../src/export/sap-verify';
import { assembleSapFiles, projectForFeed, sapListing } from '../src/export/swipeandplay';
import {
  buildFiles, clearFace, faceSticker, FACE_TAG, fitFace, heroOf, objectById, playScene, playsJump, REMIX_TAG, remixAdds, remixCopy,
  remixHasYou, setFace, setLine, setLook, setVoice, voiceSlotsFor, VOICE_TAG,
} from '../src/remix/remix';
import { encodeWav } from '@sap/shared/wav';
import { mediaFile, PKG } from './helpers/paths';

const BUILDS = join(PKG, '..', '..', 'apps', 'games', 'public', 'builds');
const LIBRARY = new Set((JSON.parse(readFileSync(mediaFile('library/index.json'), 'utf8')) as { files: Array<{ sha256: string }> }).files.map((x) => x.sha256));
const SDK = readFileSync(mediaFile('sdk/sap-sdk.js'), 'utf8');
const RUNTIME_URL = '/assets/mminer-runtime-3ed224e9.js';
const OPTS: SapVerifyOptions = { sdk: SDK, library: LIBRARY, runtimes: new Set([RUNTIME_URL]) };

/** A house game as the feed serves it: its project and the bytes of every file it ships. */
function house(id: string): { project: Project; bytes: Record<string, Uint8Array> } {
  const read = readProject(readFileSync(join(BUILDS, id, 'game.js'), 'utf8'));
  if (!read) throw new Error(`no project in ${id}`);
  const p = read.project;
  const listing = JSON.parse(readFileSync(join(BUILDS, id, 'swipeandplay.json'), 'utf8')) as { runtime?: string };
  const opts = (/window\.__MMINER_OPTIONS__ = (.*);/.exec(readFileSync(join(BUILDS, id, 'game.js'), 'utf8'))?.[1]) ?? '{}';
  const blobs = (JSON.parse(opts) as { blobs?: Record<string, string> }).blobs ?? {};
  const bytes: Record<string, Uint8Array> = {};
  for (const a of p.assets) {
    const path = blobs[a.id];
    if (path && existsSync(join(BUILDS, id, path))) bytes[a.id] = new Uint8Array(readFileSync(join(BUILDS, id, path)));
    else if (typeof a.meta.url === 'string' && existsSync(mediaFile(a.meta.url))) bytes[a.id] = new Uint8Array(readFileSync(mediaFile(a.meta.url)));
  }
  expect(listing.runtime).toMatch(/^\/assets\/mminer-runtime-/);
  return { project: p, bytes };
}

const facePng = async () => new Uint8Array(await sharp({ create: { width: 256, height: 256, channels: 4, background: { r: 230, g: 170, b: 120, alpha: 1 } } }).png().toBuffer());
const wav = () => encodeWav(Float32Array.from({ length: 22050 }, (_, i) => Math.sin(i / 8) * 0.4));

/** Adds a picture or a sound to the project as the studio does (an imported asset kept on the device). */
function addAsset(p: Project, name: string, kind: 'image' | 'audio', mime: string, meta: Record<string, unknown> = {}): string {
  const a = newAsset(name, kind, 'import', 0, meta);
  a.mime = mime;
  a.blobKey = `${p.id}/${a.id}`;
  p.assets.push(a);
  return a.id;
}

describe('remixCopy', () => {
  it('makes a new game named for the player that remembers what it was made from', () => {
    const { project } = house('skysweep');
    const r = remixCopy(project, { of: 'skysweep', title: 'Sky Sweep with @awa', now: 1 });
    expect(r.id).not.toBe(project.id);
    expect(r.name).toBe('Sky Sweep with @awa');
    expect(r.remix).toEqual({ of: 'skysweep' });
    expect(r.createdAt).toBe(1);
    // The game itself is the same game: every scene, object and asset id kept.
    expect(r.scenes.map((s) => s.objects.length)).toEqual(project.scenes.map((s) => s.objects.length));
    expect(r.assets.map((a) => a.id)).toEqual(project.assets.map((a) => a.id));
    // The original is untouched.
    expect(project.remix).toBeUndefined();
  });

  it('takes out an earlier remix\'s face and voice, and every face photo, so only the new player\'s go in', async () => {
    const { project } = house('skysweep');
    const first = remixCopy(project, { of: 'skysweep', title: 'Sky Sweep with @amara' });
    const hero = heroOf(first)!.object;
    const face = addAsset(first, 'My face', 'image', 'image/png', { face: true, width: 256, height: 256 });
    const voice = addAsset(first, 'Jump', 'audio', 'audio/wav');
    expect(setFace(first, hero.id, face)).toBe(true);
    setVoice(first, 'jump', voice);
    setLine(first, 'Beat me!');
    // A face photo the original's maker put on a character comes off too.
    const ownFace = addAsset(first, 'Maker', 'image', 'image/png', { face: true });
    first.scenes[0]!.objects.push({
      id: 'o_char', name: 'Maker', kind: 'character', parent: null, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], visible: true, tags: [],
      character: { preset: 'runner', colors: { skin: '#fff', shirt: '#f00', pants: '#00f' }, height: 1.8, face: ownFace }, behaviours: [],
    });

    const second = remixCopy(first, { of: 'u-0123456789ab', title: 'Sky Sweep with @tunde' });
    expect(second.remix).toEqual({ of: 'u-0123456789ab' });
    expect(second.scenes.flatMap((s) => s.objects).filter((o) => o.tags.includes(REMIX_TAG))).toEqual([]);
    expect(objectById(second, 'o_char')!.object.character!.face).toBeUndefined();
    const ids = second.assets.map((a) => a.id);
    expect(ids).not.toContain(face);
    expect(ids).not.toContain(voice);
    expect(ids).not.toContain(ownFace);
    expect(remixHasYou(second)).toBe(false);
  });

  it('lists the imported files whose bytes are in the build', () => {
    const { project } = house('skysweep');
    const files = buildFiles(project);
    for (const f of files) expect(f.path).toMatch(/^assets\/[A-Za-z0-9_-]+\.[a-z0-9]+$/);
    expect(files.every((f) => usedAssetIds(project).has(f.asset.id))).toBe(true);
  });
});

describe('the hero and the face', () => {
  it('finds the hero a face goes on, in the scene a run starts in', () => {
    for (const id of ['followme', 'skysweep', 'badminton', 'dropshot']) {
      const { project } = house(id);
      const hero = heroOf(project);
      expect(hero, id).not.toBeNull();
      expect(hero!.scene.id).toBe(playScene(project)!.id);
    }
    // A game with no hero: the player taps what wears the face.
    expect(heroOf(house('mahjongmatch').project)).toBeNull();
  });

  it('puts a round sticker on a 2D hero, attached to it, and moves it when another thing is tapped', () => {
    const p = remixCopy(house('skysweep').project, { of: 'skysweep', title: 'T' });
    const hero = heroOf(p)!.object;
    const face = addAsset(p, 'My face', 'image', 'image/png', { face: true });
    expect(setFace(p, hero.id, face)).toBe(true);
    const sticker = faceSticker(p)!.object;
    expect(sticker.parent).toBe(hero.id);
    expect(sticker.tags).toEqual([REMIX_TAG, FACE_TAG]);
    expect(sticker.ignoreTaps).toBe(true);
    expect(sticker.sprite!.asset).toBe(face);
    expect(sticker.sprite!.width).toBeLessThan(Math.abs(hero.sprite!.width));
    expect(sticker.position[2]).toBeGreaterThan(0);
    expect(sticker.behaviours).toEqual([]);
    expect(p.remix).toMatchObject({ face, faceOn: hero.id });

    const before = { w: sticker.sprite!.width, y: sticker.position[1] };
    fitFace(p, { grow: 1.25, up: 0.1 });
    expect(faceSticker(p)!.object.sprite!.width).toBeCloseTo(before.w * 1.25, 2);
    expect(faceSticker(p)!.object.position[1]).toBeGreaterThan(before.y);

    const other = p.scenes.find((s) => s.id === heroOf(p)!.scene.id)!.objects.find((o) => o.kind === 'sprite' && o.id !== hero.id && !o.tags.includes(REMIX_TAG))!;
    expect(setFace(p, other.id, face)).toBe(true);
    expect(p.scenes.flatMap((s) => s.objects).filter((o) => o.tags.includes(FACE_TAG)).map((o) => o.parent)).toEqual([other.id]);
    expect(p.assets.some((a) => a.id === face)).toBe(true);

    clearFace(p);
    expect(faceSticker(p)).toBeNull();
    expect(p.assets.some((a) => a.id === face)).toBe(false);
    expect(p.remix).toEqual({ of: 'skysweep' });
  });

  it('wears the face on a 3D character\'s own face plate, and floats it over other 3D things facing the camera', () => {
    const p = remixCopy(house('badminton').project, { of: 'badminton', title: 'T' });
    const face = addAsset(p, 'My face', 'image', 'image/png', { face: true });
    const char = p.scenes.flatMap((s) => s.objects).find((o) => o.kind === 'character' && !o.character?.asset)!;
    expect(setFace(p, char.id, face)).toBe(true);
    expect(char.character!.face).toBe(face);
    expect(faceSticker(p)).toBeNull();

    const thing = p.scenes.flatMap((s) => s.objects).find((o) => o.kind === 'primitive')!;
    expect(setFace(p, thing.id, face)).toBe(true);
    expect(char.character!.face).toBeUndefined();
    const sticker = faceSticker(p)!.object;
    expect(sticker.position[1]).toBeGreaterThan(0.5);
    expect(sticker.behaviours.map((b) => b.ref)).toEqual(['billboard']);
  });

  it('refuses what cannot wear a face', () => {
    const p = remixCopy(house('skysweep').project, { of: 'skysweep', title: 'T' });
    const face = addAsset(p, 'My face', 'image', 'image/png', { face: true });
    const camera = p.scenes.flatMap((s) => s.objects).find((o) => o.kind === 'camera' || o.kind === 'light' || o.kind === 'sound');
    if (camera) expect(setFace(p, camera.id, face)).toBe(false);
    expect(setFace(p, 'nothing', face)).toBe(false);
    expect(setFace(p, heroOf(p)!.object.id, 'no-such-asset')).toBe(false);
  });
});

describe('the voice', () => {
  it('offers jump only in a game that jumps', () => {
    expect(playsJump(house('followme').project)).toBe(true);
    expect(voiceSlotsFor(house('followme').project)).toEqual(['jump', 'start', 'end']);
    expect(voiceSlotsFor(house('mahjongmatch').project)).toEqual(['start', 'end']);
  });

  it('puts the jump sound first in every scene, start and end once in the play scene, and takes them off again', () => {
    const p = remixCopy(house('followme').project, { of: 'followme', title: 'T' });
    const jump = addAsset(p, 'Jump', 'audio', 'audio/wav');
    const end = addAsset(p, 'End', 'audio', 'audio/wav');
    setVoice(p, 'jump', jump);
    setVoice(p, 'end', end);
    for (const s of p.scenes) {
      expect(s.objects[0]!.name).toBe('jump');
      expect(s.objects[0]!.sound!.asset).toBe(jump);
      expect(s.objects[0]!.tags).toContain(VOICE_TAG);
    }
    const ends = p.scenes.flatMap((s) => s.objects.filter((o) => o.name === 'remix end').map(() => s.id));
    expect(ends).toEqual([playScene(p)!.id]);
    expect(remixAdds(p)).toEqual({ face: false, voices: 2, line: false, look: false });
    expect(remixHasYou(p)).toBe(true);

    setVoice(p, 'jump', null);
    expect(p.scenes.flatMap((s) => s.objects).some((o) => o.name === 'jump' && o.tags.includes(VOICE_TAG))).toBe(false);
    expect(p.assets.some((a) => a.id === jump)).toBe(false);
    expect(p.remix!.sounds).toEqual({ end });
  });
});

describe('the build', () => {
  it('passes the feed\'s check byte for byte and says what it is', async () => {
    const { project, bytes } = house('followme');
    const p = remixCopy(project, { of: 'followme', title: 'Follow Me with @awa' });
    const face = addAsset(p, 'My face', 'image', 'image/png', { face: true, width: 256, height: 256 });
    const jump = addAsset(p, 'Jump', 'audio', 'audio/wav');
    const start = addAsset(p, 'Start', 'audio', 'audio/wav');
    setFace(p, heroOf(p)!.object.id, face);
    setVoice(p, 'jump', jump);
    setVoice(p, 'start', start);
    setLine(p, '  Beat   me if you can!  ');
    setLook(p, 'sunset');
    const assets = { ...bytes, [face]: await facePng(), [jump]: wav(), [start]: wav() };

    const files = assembleSapFiles(p, { runtime: '', runtimeUrl: RUNTIME_URL, sdk: SDK, assets });
    const listing = JSON.parse(strFromU8(files['swipeandplay.json']!)) as Record<string, unknown>;
    expect(listing.title).toBe('Follow Me with @awa');
    expect(listing.remix).toEqual({
      of: 'followme', line: 'Beat me if you can!', look: 'sunset',
      face: `assets/${face}.png`, faceKind: 'photo',
      sounds: { jump: `assets/${jump}.wav`, start: `assets/${start}.wav` },
    });
    expect(files[`assets/${jump}.wav`]).toBeDefined();
    expect(files[`assets/${start}.wav`]).toBeDefined();

    const verified = await verifySapBuild(files, OPTS);
    expect(verified.problems).toEqual([]);
    expect(verified.ok).toBe(true);
    expect(verified.faces).toBe(1);
    expect(verified.manifest!.pictures.find((x) => x.file === `assets/${face}.png`)!.use).toBe('face');
    expect(verified.manifest!.voices!.map((v) => v.slot)).toEqual(['jump', 'start']);
    expect(verified.manifest!.texts.some((t) => t.where === 'remix line' && t.text === 'Beat me if you can!')).toBe(true);
  });

  it('marks a drawn face as a picture, not a face (everyone may use one)', async () => {
    const { project, bytes } = house('skysweep');
    const p = remixCopy(project, { of: 'skysweep', title: 'Sky Sweep with @kid' });
    const fox = addAsset(p, 'Fox', 'image', 'image/png', { face: false, drawn: true, width: 256, height: 256 });
    setFace(p, heroOf(p)!.object.id, fox);
    const files = assembleSapFiles(p, { runtime: '', runtimeUrl: RUNTIME_URL, sdk: SDK, assets: { ...bytes, [fox]: await facePng() } });
    const verified = await verifySapBuild(files, OPTS);
    expect(verified.ok).toBe(true);
    expect(verified.faces).toBe(0);
    expect((sapListing(projectForFeed(p)).remix)).toEqual({ of: 'skysweep', face: `assets/${fox}.png`, faceKind: 'drawn' });
  });

  it('keeps the music of the game it is made from', async () => {
    const { project, bytes } = house('skysweep');
    project.settings.music = { song: SONGS[0]!.id, volume: 0.6 };
    const p = remixCopy(project, { of: 'skysweep', title: 'Sky Sweep with @awa' });
    expect(p.settings.music).toEqual({ song: SONGS[0]!.id, volume: 0.6 });
    const files = assembleSapFiles(p, { runtime: '', runtimeUrl: RUNTIME_URL, sdk: SDK, assets: bytes });
    expect((await verifySapBuild(files, OPTS)).problems).toEqual([]);
    expect(readProject(strFromU8(files['game.js']!))!.project.settings.music).toEqual({ song: SONGS[0]!.id, volume: 0.6 });
  });

  it('leaves every game that is not a remix exactly as it was (no remix in its listing)', () => {
    const { project } = house('skysweep');
    expect('remix' in sapListing(project)).toBe(false);
  });
});
