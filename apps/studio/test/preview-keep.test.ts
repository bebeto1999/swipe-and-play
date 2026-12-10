/**
 * The preview editor's local data (part 5a): takes, face clips, the voice-over and the edit are kept beside the
 * project (never in it), come back after a reload, and go with the project.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';

(globalThis as { location?: { hash: string } }).location ??= { hash: '' };

const { newProject } = await import('@sap/mminer/core/defaults');
const { deleteProject, getBlob, getMeta, saveProject, loadProject } = await import('@sap/mminer/storage/db');
const keep = await import('@/studio/preview/keep');
const { newEdit, addFace, setVoiceOver } = await import('@/studio/preview/timeline');

const P = 'p-preview-test';
const blob = (n: number, type = 'video/webm') => new Blob([new Uint8Array(n).fill(7)], { type });
const take = (ms: number) => ({ blob: blob(1000), mime: 'video/webm;codecs=vp9', ms, width: 480, height: 1040, sound: true });

beforeEach(async () => {
  await keep.forgetPreview(P);
  await deleteProject(P).catch(() => undefined);
});

describe('which takes stay', () => {
  it('the newest two, and the one the edit uses even when it is older', () => {
    const t = (id: string) => ({ id });
    expect(keep.takesToKeep([t('a'), t('b'), t('c')], null)).toEqual({ keep: [t('b'), t('c')], drop: [t('a')] });
    expect(keep.takesToKeep([t('a'), t('b'), t('c')], 'a')).toEqual({ keep: [t('a'), t('c')], drop: [t('b')] });
    expect(keep.takesToKeep([t('a'), t('b'), t('c')], 'c')).toEqual({ keep: [t('b'), t('c')], drop: [t('a')] });
    expect(keep.takesToKeep([t('a')], 'gone')).toEqual({ keep: [t('a')], drop: [] });
  });
});

describe('keeping and restoring', () => {
  it('keeps takes in the blob store beside the project and lets the oldest go', async () => {
    const a = await keep.keepTake(P, take(20_000));
    expect(a.take).toMatchObject({ mime: 'video/webm;codecs=vp9', ms: 20_000, bytes: 1000, width: 480, height: 1040, sound: true });
    expect(a.take.key).toBe(`${P}/preview/${a.take.id}`);
    expect(await getBlob(a.take.key)).toBeTruthy();
    const b = await keep.keepTake(P, take(30_000));
    const c = await keep.keepTake(P, take(40_000));
    expect(c.record.takes.map((t) => t.id)).toEqual([b.take.id, c.take.id]);
    expect(await getBlob(a.take.key)).toBeUndefined();
  });

  it('keeps the take the edit uses when newer ones come', async () => {
    const a = await keep.keepTake(P, take(20_000));
    await keep.saveEdit(P, newEdit(a.take));
    await keep.keepTake(P, take(30_000));
    const c = await keep.keepTake(P, take(40_000));
    expect(c.record.takes.map((t) => t.id)).toEqual([a.take.id, c.take.id]);
  });

  it('brings the edit, the clips and the consent back after a reload', async () => {
    const { take: t } = await keep.keepTake(P, take(25_000));
    const { face } = await keep.keepFace(P, { blob: blob(500), mime: 'video/webm', ms: 4_000 });
    const { voice } = await keep.keepVoice(P, { blob: blob(200, 'audio/webm'), mime: 'audio/webm', ms: 6_000 });
    await keep.giveConsent(P, 1234);
    const edit = setVoiceOver(addFace(newEdit(t)!, face, 'before')!, voice, 1_000);
    await keep.saveEdit(P, edit);
    // A reload: nothing in memory, the record read again.
    const r = await keep.loadPreview(P);
    expect(r.edit).toEqual(edit);
    expect(r.consentAt).toBe(1234);
    expect(r.faces.map((f) => f.id)).toEqual([face.id]);
    expect(r.voice?.id).toBe(voice.id);
    expect(keep.mediaMs(r, face.id)).toBe(4_000);
    expect(keep.mediaMs(r, voice.id)).toBe(6_000);
    expect(keep.mediaMs(r, 'nothing')).toBe(0);
    expect((await keep.mediaBlob(r.voice!))?.size).toBe(200);
  });

  it('never puts anything into the project', async () => {
    const p = newProject('Preview game', '2d');
    p.id = P;
    await saveProject(p);
    const before = JSON.stringify(await loadProject(P));
    const { take: t } = await keep.keepTake(P, take(25_000));
    await keep.saveEdit(P, newEdit(t));
    expect(JSON.stringify(await loadProject(P))).toBe(before);
    expect(before).not.toContain('preview/');
  });

  it('a new voice-over replaces the old one, and takes its place out of the edit', async () => {
    const { take: t } = await keep.keepTake(P, take(25_000));
    const first = await keep.keepVoice(P, { blob: blob(100, 'audio/webm'), mime: 'audio/webm', ms: 3_000 });
    await keep.saveEdit(P, setVoiceOver(newEdit(t)!, first.voice, 0));
    const second = await keep.keepVoice(P, { blob: blob(100, 'audio/webm'), mime: 'audio/webm', ms: 3_000 });
    expect(second.record.voice?.id).toBe(second.voice.id);
    expect(second.record.edit?.voiceOver).toBeNull();
    expect(await getBlob(first.voice.key)).toBeUndefined();
  });

  it('deletes the face and the voice any time, from the device and the edit', async () => {
    const { take: t } = await keep.keepTake(P, take(25_000));
    const { face } = await keep.keepFace(P, { blob: blob(500), mime: 'video/webm', ms: 4_000 });
    const { voice } = await keep.keepVoice(P, { blob: blob(200, 'audio/webm'), mime: 'audio/webm', ms: 6_000 });
    await keep.giveConsent(P);
    await keep.saveEdit(P, setVoiceOver(addFace(newEdit(t)!, face, 'before')!, voice, 0));
    const r = await keep.deleteFaceAndVoice(P);
    expect(r).toMatchObject({ faces: [], voice: null, consentAt: null });
    expect(r.edit).toMatchObject({ face: [], voiceOver: null, layout: 'before-after' });
    expect(r.edit?.game.atMs).toBe(0);
    expect(await getBlob(face.key)).toBeUndefined();
    expect(await getBlob(voice.key)).toBeUndefined();
    expect(await getBlob(t.key)).toBeTruthy();
  });

  it('goes with the project: deleting it and forgetting the preview leaves nothing', async () => {
    const { take: t } = await keep.keepTake(P, take(25_000));
    await keep.saveEdit(P, newEdit(t));
    await deleteProject(P);
    expect(await getBlob(t.key)).toBeUndefined();
    await keep.forgetPreview(P);
    expect(await getMeta(keep.previewRecordKey(P), 'none')).toBeNull();
    expect(await keep.loadPreview(P)).toEqual(keep.emptyRecord(P));
  });

  it('lets go of the data of projects that are gone, and keeps the live ones', async () => {
    const GONE = 'p-preview-gone';
    const { take: live } = await keep.keepTake(P, take(25_000));
    const { take: gone } = await keep.keepTake(GONE, take(25_000));
    expect(await getMeta<string[]>(keep.PREVIEW_INDEX_KEY, [])).toEqual(expect.arrayContaining([P, GONE]));
    expect(await keep.sweepPreviews((id) => id === P)).toBe(1);
    expect(await getBlob(gone.key)).toBeUndefined();
    expect((await keep.loadPreview(GONE)).takes).toEqual([]);
    expect(await getBlob(live.key)).toBeTruthy();
    expect(await getMeta<string[]>(keep.PREVIEW_INDEX_KEY, [])).not.toContain(GONE);
    expect(await keep.sweepPreviews((id) => id === P)).toBe(0);
  });

  it('reads a broken or foreign record as an empty one', async () => {
    const { setMeta } = await import('@sap/mminer/storage/db');
    await setMeta(keep.previewRecordKey(P), { v: 9 });
    expect(await keep.loadPreview(P)).toEqual(keep.emptyRecord(P));
    await setMeta(keep.previewRecordKey(P), { v: 1, id: 'someone-else', takes: [] });
    expect(await keep.loadPreview(P)).toEqual(keep.emptyRecord(P));
  });
});
