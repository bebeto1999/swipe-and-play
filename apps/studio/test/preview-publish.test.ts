/**
 * Sending a made preview with a published game (part 5a): behind a flag that stays off until the server side (part
 * 5b) is live. Off, Publish is what it was: one POST /api/reviews with the build and the rules, nothing read or sent
 * about the preview. On, a second request keyed by the review id, as docs/preview-editor.md says.
 */
import { describe, expect, it, vi } from 'vitest';
import { checkPreviewEdit, PREVIEW_MEDIA_RULES } from '@sap/shared/preview';
import { sendForReview } from '@/studio/publish';
import { buildPreviewUpload, previewUploadOn, sendKeptPreview, sendPreview } from '@/studio/preview/upload';
import { emptyRecord, type MediaRef, type PreviewRecord, type TakeRef } from '@/studio/preview/keep';
import { addFace, newEdit, setVoiceOver } from '@/studio/preview/timeline';

type Call = { url: string; init?: RequestInit };
function fakeFetch(status = 202, body: unknown = { review: { id: 'r-1', status: 'queued', reused: false } }) {
  const calls: Call[] = [];
  const fetch = async (url: string, init?: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }); };
  return { calls, fetch };
}

const ref = (id: string, mime: string, ms: number): MediaRef => ({ id, key: `p/preview/${id}`, mime, ms, bytes: 10, at: 1 });
const takeRef: TakeRef = { ...ref('take-1', 'video/webm;codecs=vp9,opus', 30_000), width: 480, height: 1040, sound: true };
const faceRef = ref('face-1', 'video/webm;codecs=vp8,opus', 4_000);
const voiceRef = ref('voice-1', 'audio/webm;codecs=opus', 5_000);
const blobs = new Map<string, Blob>([
  ['take-1', new Blob([new Uint8Array(3000)], { type: 'video/webm;codecs=vp9,opus' })],
  ['face-1', new Blob([new Uint8Array(900)], { type: 'video/webm;codecs=vp8,opus' })],
  ['voice-1', new Blob([new Uint8Array(200)], { type: 'audio/webm;codecs=opus' })],
]);
const read = async (m: MediaRef) => blobs.get(m.id);

function made(): PreviewRecord {
  const edit = setVoiceOver(addFace(newEdit(takeRef)!, faceRef, 'before')!, voiceRef, 1_000);
  return { ...emptyRecord('p'), takes: [takeRef], faces: [faceRef], voice: voiceRef, edit, consentAt: 1 };
}

describe('the flag', () => {
  it('is off unless the build says VITE_SAP_PREVIEW_UPLOAD=1', () => {
    expect(previewUploadOn({})).toBe(false);
    expect(previewUploadOn({ VITE_SAP_PREVIEW_UPLOAD: '' })).toBe(false);
    expect(previewUploadOn({ VITE_SAP_PREVIEW_UPLOAD: 'no' })).toBe(false);
    expect(previewUploadOn({ VITE_SAP_PREVIEW_UPLOAD: '1' })).toBe(true);
    expect(previewUploadOn({ VITE_SAP_PREVIEW_UPLOAD: 'on' })).toBe(true);
    // This build (the tests'): off.
    expect(previewUploadOn()).toBe(false);
  });
});

describe('Publish with the flag off is unchanged', () => {
  it('sends one request with the build and the rules, and nothing about the preview', async () => {
    const f = fakeFetch();
    let loaded = 0;
    const r = await sendForReview(new Uint8Array([0x50, 0x4b, 3, 4]), 'tok', { fetch: f.fetch });
    expect(r.ok).toBe(true);
    const sent = await sendKeptPreview('p', 'r-1', 'tok', 'adult', { fetch: f.fetch, load: async () => { loaded++; return made(); }, read });
    expect(sent).toBe('none');
    expect(loaded).toBe(0);
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]!.url).toBe('/api/reviews');
    expect([...(f.calls[0]!.init?.body as FormData).keys()].sort()).toEqual(['build', 'rules']);
  });

  it('with the flag on but no preview made, nothing more is sent', async () => {
    const f = fakeFetch();
    expect(await sendKeptPreview('p', 'r-1', 'tok', 'adult', { on: true, fetch: f.fetch, load: async () => emptyRecord('p'), read })).toBe('none');
    expect(f.calls).toHaveLength(0);
  });
});

describe('the upload, once the flag is on', () => {
  it('names the pieces game, face-0 and voice, and passes the contract with their real types and sizes', async () => {
    const built = await buildPreviewUpload(made(), 'adult', read);
    if (!built.ok) throw new Error(JSON.stringify(built.problems));
    expect(built.upload.files.map((f) => [f.name, f.filename, f.blob.size])).toEqual([['game', 'game.webm', 3000], ['face-0', 'face-0.webm', 900], ['voice', 'voice.webm', 200]]);
    expect(built.upload.consent).toBe(true);
    const edit = JSON.parse(built.upload.edit);
    expect(edit.game.media).toBe('game');
    expect(checkPreviewEdit(edit, { band: 'adult', media: { game: { type: 'video/webm', bytes: 3000 }, 'face-0': { type: 'video/webm', bytes: 900 }, voice: { type: 'audio/webm', bytes: 200 } } }).ok).toBe(true);
  });

  it('a teen\'s upload has no face and no voice, whatever the device kept', async () => {
    const built = await buildPreviewUpload(made(), 'teen', read);
    if (!built.ok) throw new Error(JSON.stringify(built.problems));
    expect(built.upload.files.map((f) => f.name)).toEqual(['game']);
    expect(built.upload.consent).toBe(false);
    const edit = JSON.parse(built.upload.edit);
    expect(edit.face).toEqual([]);
    expect(edit.voiceOver).toBeNull();
    expect(checkPreviewEdit(edit, { band: 'teen' }).ok).toBe(true);
  });

  it('refuses a missing recording and one over its cap, before any request', async () => {
    expect(await buildPreviewUpload(made(), 'adult', async (m) => (m.id === 'face-1' ? undefined : blobs.get(m.id)))).toEqual({ ok: false, problems: [{ code: 'media-missing', field: 'face-0' }] });
    const huge = async (m: MediaRef) => (m.id === 'take-1' ? new Blob([new Uint8Array(PREVIEW_MEDIA_RULES.game.maxBytes + 1)], { type: 'video/webm' }) : blobs.get(m.id));
    const r = await buildPreviewUpload(made(), 'adult', huge);
    expect(r.ok ? [] : r.problems.map((p) => p.code)).toEqual(['media-size']);
  });

  it('POSTs it to /api/reviews/<review id>/preview with the bearer, after the review', async () => {
    const f = fakeFetch(202, { preview: { status: 'queued' } });
    const limit = vi.spyOn(AbortSignal, 'timeout');
    expect(await sendKeptPreview('p', 'r-1', 'tok', 'adult', { on: true, fetch: f.fetch, load: async () => made(), read })).toBe('sent');
    expect(f.calls).toHaveLength(1);
    const { url, init } = f.calls[0]!;
    expect(url).toBe('/api/reviews/r-1/preview');
    expect(init?.method).toBe('POST');
    // It ends by itself when it stalls, but 24 MB on a weak line have the time they need.
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(limit.mock.calls).toEqual([[570_000]]);
    limit.mockRestore();
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    const form = init?.body as FormData;
    expect([...form.keys()]).toEqual(['edit', 'game', 'face-0', 'voice', 'consent']);
    expect(form.get('consent')).toBe('yes');
    expect(JSON.parse(form.get('edit') as string).version).toBe(1);
  });

  it('a refused or failed send is "failed", never an error thrown at Publish', async () => {
    const built = await buildPreviewUpload(made(), 'adult', read);
    if (!built.ok) throw new Error('not built');
    expect(await sendPreview('r-1', 'tok', built.upload, { fetch: fakeFetch(403, { error: 'age' }).fetch })).toEqual({ ok: false, problem: 'age' });
    expect(await sendPreview('r-1', 'tok', built.upload, { fetch: async () => { throw new Error('offline'); } })).toEqual({ ok: false, problem: 'network' });
    expect(await sendKeptPreview('p', 'r-1', 'tok', 'adult', { on: true, fetch: fakeFetch(500, {}).fetch, load: async () => made(), read })).toBe('failed');
  });
});
