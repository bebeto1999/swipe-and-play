/**
 * The review of a remix (2026-12-16): a house game remixed with a face, recorded sounds and a line passes for a player of
 * 16 and over and carries its remix to the game's row; it is refused with calm reasons when it has nothing of the player,
 * when a sound is in a voice under 16 or says what the feed does not allow, or when a face photo comes from under 16; a
 * speech check that cannot answer is an error (tried again), never a remix published unheard.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sharp from 'sharp';
import { newAsset } from '@sap/mminer/core/defaults';
import type { Project } from '@sap/mminer/core/schema';
import { readProject } from '@sap/mminer/export/sap-verify';
import { assembleSapFiles } from '@sap/mminer/export/swipeandplay';
import { heroOf, remixCopy, setFace, setLine, setLook, setVoice } from '@sap/mminer/remix/remix';
import { encodeWav } from '@sap/shared/wav';
import { REMIX_EMPTY_TEXT, VOICE_WHERE, reviewBuild, type PhotoScreen, type ReviewOptions } from './review';
import { gameFields } from './worker';
import { repoInputs } from './inputs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const BUILDS = join(REPO, 'apps', 'games', 'public', 'builds');
const INPUTS = repoInputs(REPO);
const RUNTIME_URL = [...INPUTS.runtimes].sort().at(-1) ?? '';
const clean: PhotoScreen = { approved: true, person: false };

const options = (band: ReviewOptions['band'], listen: ReviewOptions['listen'] | null = async () => 'hey'): ReviewOptions => ({ ...INPUTS, band, screen: async () => clean, ...(listen ? { listen } : {}) });

/** A house game as the feed serves it: its project and every file it ships, by asset id. */
function house(id: string): { project: Project; bytes: Record<string, Uint8Array> } {
  const js = readFileSync(join(BUILDS, id, 'game.js'), 'utf8');
  const read = readProject(js);
  if (!read) throw new Error(`no project in ${id}`);
  const blobs = (JSON.parse(/window\.__MMINER_OPTIONS__ = (.*);/.exec(js)?.[1] ?? '{}') as { blobs?: Record<string, string> }).blobs ?? {};
  const bytes: Record<string, Uint8Array> = {};
  for (const a of read.project.assets) {
    const path = blobs[a.id];
    if (path && existsSync(join(BUILDS, id, path))) bytes[a.id] = new Uint8Array(readFileSync(join(BUILDS, id, path)));
  }
  return { project: read.project, bytes };
}

const face = async () => new Uint8Array(await sharp({ create: { width: 256, height: 256, channels: 4, background: { r: 230, g: 170, b: 120, alpha: 1 } } }).png().toBuffer());
const wav = (seconds = 1) => encodeWav(Float32Array.from({ length: Math.round(16000 * seconds) }, (_, i) => Math.sin(i / 6) * 0.3));

function addAsset(p: Project, name: string, kind: 'image' | 'audio', mime: string, meta: Record<string, unknown> = {}): string {
  const a = newAsset(name, kind, 'import', 0, meta);
  a.mime = mime;
  a.blobKey = `${p.id}/${a.id}`;
  p.assets.push(a);
  return a.id;
}

/** Follow Me remixed: what `with` says goes in. */
async function remixed(add: { face?: 'photo' | 'drawn'; jump?: Uint8Array; end?: Uint8Array; line?: string } = {}): Promise<Record<string, Uint8Array>> {
  const { project, bytes } = house('followme');
  const p = remixCopy(project, { of: 'followme', title: 'Follow Me with @awa' });
  const extra: Record<string, Uint8Array> = {};
  if (add.face) {
    const id = addAsset(p, 'My face', 'image', 'image/png', add.face === 'photo' ? { face: true } : { drawn: true });
    setFace(p, heroOf(p)!.object.id, id);
    extra[id] = await face();
  }
  if (add.jump) { const id = addAsset(p, 'Jump', 'audio', 'audio/wav'); setVoice(p, 'jump', id); extra[id] = add.jump; }
  if (add.end) { const id = addAsset(p, 'End', 'audio', 'audio/wav'); setVoice(p, 'end', id); extra[id] = add.end; }
  if (add.line) setLine(p, add.line);
  setLook(p, 'night');
  return assembleSapFiles(p, { runtime: '', runtimeUrl: RUNTIME_URL, sdk: INPUTS.sdk, assets: { ...bytes, ...extra } });
}

describe('the review of a remix', () => {
  it('publishes a remix with the player in it, hears every sound once, and carries the remix to the row', async () => {
    const heard: number[] = [];
    const files = await remixed({ face: 'photo', jump: wav(1), end: wav(1.5), line: 'Beat me if you can!' });
    const outcome = await reviewBuild(files, options('adult', async (bytes) => { heard.push(bytes.byteLength); return 'Yes! Woo!'; }));
    expect(outcome.verdict).toBe('published');
    if (outcome.verdict !== 'published') return;
    expect(heard.length).toBe(2);
    expect(outcome.remix).toMatchObject({ of: 'followme', line: 'Beat me if you can!', look: 'night', faceKind: 'photo' });
    expect(Object.keys(outcome.remix!.sounds ?? {})).toEqual(['jump', 'end']);
    const fields = gameFields(outcome.title, outcome.listing, outcome.readiness, outcome.remix ?? null);
    expect(fields.title).toBe('Follow Me with @awa');
    expect(fields.remix).toEqual(outcome.remix);
  });

  it('refuses a remix with nothing of the player in it', async () => {
    const outcome = await reviewBuild(await remixed(), options('adult'));
    expect(outcome).toMatchObject({ verdict: 'refused', reasons: [{ reason: 'remix', text: REMIX_EMPTY_TEXT }] });
  });

  it('takes a drawn face, or only a line, from a player under 16, but never a face photo or a recorded voice', async () => {
    expect((await reviewBuild(await remixed({ face: 'drawn' }), options('teen'))).verdict).toBe('published');
    expect((await reviewBuild(await remixed({ line: 'Too easy' }), options('teen'))).verdict).toBe('published');
    expect(await reviewBuild(await remixed({ face: 'photo' }), options('teen'))).toMatchObject({ verdict: 'refused', reasons: [{ reason: 'face' }] });
    const voice = await reviewBuild(await remixed({ jump: wav(1) }), options('teen'));
    expect(voice).toMatchObject({ verdict: 'refused', reasons: [{ reason: 'voice', text: VOICE_WHERE.jump }] });
  });

  it('refuses a sound that says what the feed does not allow, and one longer than two seconds', async () => {
    const rude = await reviewBuild(await remixed({ end: wav(1) }), options('adult', async () => 'mail me at someone@example.com'));
    expect(rude).toMatchObject({ verdict: 'refused', reasons: [{ reason: 'voice', text: VOICE_WHERE.end }] });
    const long = await reviewBuild(await remixed({ jump: wav(3) }), options('adult'));
    expect(long.verdict).toBe('refused');
    if (long.verdict === 'refused') expect(long.reasons[0]!.reason).toBe('build');
  });

  it('takes the remixer\'s @name at the end of the name only, and screens the rest of it', async () => {
    const { project, bytes } = house('followme');
    const named = async (title: string) => {
      const p = remixCopy(project, { of: 'followme', title });
      setLine(p, 'Hi');
      return reviewBuild(assembleSapFiles(p, { runtime: '', runtimeUrl: RUNTIME_URL, sdk: INPUTS.sdk, assets: bytes }), options('adult'));
    };
    expect((await named('Follow Me with @awa')).verdict).toBe('published');
    expect(await named('Ask @awa for Follow Me')).toMatchObject({ verdict: 'refused', reasons: [{ reason: 'title' }] });
    // A game that is not a remix keeps the rule as it was: no @name in a title.
    const plain = structuredClone(project);
    plain.name = 'Follow Me with @awa';
    expect(await reviewBuild(assembleSapFiles(plain, { runtime: '', runtimeUrl: RUNTIME_URL, sdk: INPUTS.sdk, assets: bytes }), options('adult'))).toMatchObject({ verdict: 'refused', reasons: [{ reason: 'title' }] });
  });

  it('refuses a line with words the feed does not allow', async () => {
    const outcome = await reviewBuild(await remixed({ line: 'find me at www.example.com' }), options('adult'));
    expect(outcome).toMatchObject({ verdict: 'refused', reasons: [{ reason: 'words', text: 'remix line' }] });
  });

  it('ends in error, never publishing it unheard, when the speech check cannot answer or is missing', async () => {
    const files = await remixed({ jump: wav(1) });
    expect((await reviewBuild(files, options('adult', async () => { throw new Error('down'); }))).verdict).toBe('error');
    expect((await reviewBuild(files, options('adult', null))).verdict).toBe('error');
  });
});
