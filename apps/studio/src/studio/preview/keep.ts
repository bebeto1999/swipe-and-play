/**
 * The preview editor's local data (part 5a): the play takes, the face clips, the voice-over and the edit, kept on
 * this device beside the project, NEVER inside it, so they can never reach an export, a feed build or the review zip
 * (each of those is made from the project alone), the same way the AI's plan is kept (src/ai/plan-record.ts).
 *
 * Where: the record in IndexedDB's meta store under `preview:<project id>`; each recording in the blob store under
 * `<project id>/preview/<id>`, so deleting the project (My projects, Settings, Don't save on a draft) deletes them with
 * its own files; `forgetPreview` drops the record too. A reload brings everything back. The last TAKES_KEPT takes are
 * kept (and the one the edit uses, when it is older); face clips up to FACE_CLIPS_KEPT, the ones in use first.
 */
import { deleteBlob, getBlob, getMeta, putBlob, setMeta } from '@sap/mminer/storage/db';
import type { PreviewEdit } from '@sap/shared/preview';
import { dropMedia, normalize } from './timeline';

export interface MediaRef {
  id: string;
  /** The blob store's key. */
  key: string;
  mime: string;
  ms: number;
  bytes: number;
  at: number;
}
export interface TakeRef extends MediaRef { width: number; height: number; sound: boolean }

export interface PreviewRecord {
  v: 1;
  id: string;
  /** Newest last. */
  takes: TakeRef[];
  /** Recorded face clips (with the creator's voice), newest last. */
  faces: MediaRef[];
  voice: MediaRef | null;
  /** The finished edit (Done), its media named by the ids above; null until the creator makes one. */
  edit: PreviewEdit | null;
  /** When the creator ticked the face and voice consent. */
  consentAt: number | null;
}

export const TAKES_KEPT = 2;
export const FACE_CLIPS_KEPT = 6;

export const previewRecordKey = (projectId: string) => `preview:${projectId}`;
export const previewMediaKey = (projectId: string, id: string) => `${projectId}/preview/${id}`;

export const emptyRecord = (projectId: string): PreviewRecord => ({ v: 1, id: projectId, takes: [], faces: [], voice: null, edit: null, consentAt: null });

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Which takes stay: the newest TAKES_KEPT, and the one the edit uses even when it is older. */
export function takesToKeep<T extends { id: string }>(takes: T[], inUse: string | null | undefined, kept = TAKES_KEPT): { keep: T[]; drop: T[] } {
  const newestFirst = [...takes].reverse();
  const keepIds = new Set(newestFirst.slice(0, kept).map((t) => t.id));
  if (inUse && takes.some((t) => t.id === inUse)) {
    if (!keepIds.has(inUse)) {
      // The edit's take stays; the oldest of the others goes instead.
      const others = newestFirst.filter((t) => t.id !== inUse).slice(0, Math.max(0, kept - 1));
      keepIds.clear();
      for (const t of others) keepIds.add(t.id);
      keepIds.add(inUse);
    }
  }
  return { keep: takes.filter((t) => keepIds.has(t.id)), drop: takes.filter((t) => !keepIds.has(t.id)) };
}

function readRecord(raw: unknown, projectId: string): PreviewRecord {
  const r = raw as Partial<PreviewRecord> | null;
  if (!r || r.v !== 1 || r.id !== projectId) return emptyRecord(projectId);
  return {
    v: 1, id: projectId,
    takes: Array.isArray(r.takes) ? r.takes : [],
    faces: Array.isArray(r.faces) ? r.faces : [],
    voice: r.voice ?? null,
    edit: r.edit ?? null,
    consentAt: typeof r.consentAt === 'number' ? r.consentAt : null,
  };
}

export async function loadPreview(projectId: string): Promise<PreviewRecord> {
  try { return readRecord(await getMeta<unknown>(previewRecordKey(projectId), null), projectId); } catch { return emptyRecord(projectId); }
}

async function store(r: PreviewRecord): Promise<PreviewRecord> {
  await setMeta(previewRecordKey(r.id), r);
  await listed(r.id, true);
  return r;
}

/** The projects that have preview data, so data left by a draft that was never saved can be found and let go. */
export const PREVIEW_INDEX_KEY = 'preview-projects';
async function listed(projectId: string, on: boolean): Promise<void> {
  const ids = await getMeta<string[]>(PREVIEW_INDEX_KEY, []).catch((): string[] => []);
  const has = Array.isArray(ids) && ids.includes(projectId);
  if (has === on) return;
  const next = (Array.isArray(ids) ? ids : []).filter((id) => id !== projectId);
  if (on) next.push(projectId);
  await setMeta(PREVIEW_INDEX_KEY, next);
}

/**
 * Lets go of the preview data of projects that no longer exist (a draft closed without saving, a reload that dropped
 * an unchanged example). `live` says whether a project id is still a saved game, the draft slot or the open game.
 * Returns how many were let go.
 */
export async function sweepPreviews(live: (projectId: string) => boolean): Promise<number> {
  let n = 0;
  try {
    const ids = await getMeta<string[]>(PREVIEW_INDEX_KEY, []);
    for (const id of Array.isArray(ids) ? ids : []) {
      if (live(id)) continue;
      await forgetPreview(id);
      n++;
    }
  } catch { /* storage closed: next time */ }
  return n;
}

const dropBlobs = async (refs: MediaRef[]) => { for (const m of refs) await deleteBlob(m.key).catch(() => undefined); };

/** Keeps a new take of play (newest), dropping the oldest beyond TAKES_KEPT. */
export async function keepTake(projectId: string, take: { blob: Blob; mime: string; ms: number; width: number; height: number; sound: boolean }): Promise<{ record: PreviewRecord; take: TakeRef }> {
  const r = await loadPreview(projectId);
  const id = newId('take');
  const ref: TakeRef = { id, key: previewMediaKey(projectId, id), mime: take.mime, ms: Math.round(take.ms), bytes: take.blob.size, at: Date.now(), width: take.width, height: take.height, sound: take.sound };
  await putBlob(ref.key, take.blob);
  const { keep, drop } = takesToKeep([...r.takes, ref], r.edit?.game.media);
  await dropBlobs(drop);
  return { record: await store({ ...r, takes: keep }), take: ref };
}

/** Keeps a face clip; the oldest ones the edit does not use go beyond FACE_CLIPS_KEPT. */
export async function keepFace(projectId: string, clip: { blob: Blob; mime: string; ms: number }, inUse: string[] = []): Promise<{ record: PreviewRecord; face: MediaRef }> {
  const r = await loadPreview(projectId);
  const id = newId('face');
  const ref: MediaRef = { id, key: previewMediaKey(projectId, id), mime: clip.mime, ms: Math.round(clip.ms), bytes: clip.blob.size, at: Date.now() };
  await putBlob(ref.key, clip.blob);
  const used = new Set([...inUse, ...(r.edit?.face.map((f) => f.media) ?? []), id]);
  let faces = [...r.faces, ref];
  const drop: MediaRef[] = [];
  while (faces.length > FACE_CLIPS_KEPT) {
    const oldest = faces.find((f) => !used.has(f.id));
    if (!oldest) break;
    drop.push(oldest);
    faces = faces.filter((f) => f !== oldest);
  }
  await dropBlobs(drop);
  return { record: await store({ ...r, faces }), face: ref };
}

/** Keeps the voice-over (one at a time: a new one replaces the old). */
export async function keepVoice(projectId: string, clip: { blob: Blob; mime: string; ms: number }): Promise<{ record: PreviewRecord; voice: MediaRef }> {
  const r = await loadPreview(projectId);
  const id = newId('voice');
  const ref: MediaRef = { id, key: previewMediaKey(projectId, id), mime: clip.mime, ms: Math.round(clip.ms), bytes: clip.blob.size, at: Date.now() };
  await putBlob(ref.key, clip.blob);
  if (r.voice) await dropBlobs([r.voice]);
  const edit = r.edit && r.voice ? dropMedia(r.edit, r.voice.id) : r.edit;
  return { record: await store({ ...r, voice: ref, edit }), voice: ref };
}

/** Deletes one face clip (and its pieces from the kept edit). */
export async function deleteFace(projectId: string, id: string): Promise<PreviewRecord> {
  const r = await loadPreview(projectId);
  const gone = r.faces.filter((f) => f.id === id);
  await dropBlobs(gone);
  return store({ ...r, faces: r.faces.filter((f) => f.id !== id), edit: r.edit ? dropMedia(r.edit, id) : null });
}

/** "You can delete them any time": every face clip and the voice-over, from the device and the kept edit. */
export async function deleteFaceAndVoice(projectId: string): Promise<PreviewRecord> {
  const r = await loadPreview(projectId);
  await dropBlobs([...r.faces, ...(r.voice ? [r.voice] : [])]);
  const edit = r.edit ? normalize({ ...r.edit, face: [], voiceOver: null, layout: 'before-after', bubble: null }) : null;
  return store({ ...r, faces: [], voice: null, edit, consentAt: null });
}

/** Keeps the finished edit (Done), or drops it (Remove: the card goes back to the game's own preview). */
export async function saveEdit(projectId: string, edit: PreviewEdit | null): Promise<PreviewRecord> {
  const r = await loadPreview(projectId);
  return store({ ...r, edit });
}

export async function giveConsent(projectId: string, at = Date.now()): Promise<PreviewRecord> {
  const r = await loadPreview(projectId);
  return store({ ...r, consentAt: at });
}

/** A recording's bytes, or undefined when it is gone. */
export async function mediaBlob(ref: Pick<MediaRef, 'key'>): Promise<Blob | undefined> {
  try { return await getBlob(ref.key); } catch { return undefined; }
}

/** Forgets everything of a project's preview (its game was deleted or its draft dropped). */
export async function forgetPreview(projectId: string): Promise<void> {
  try {
    const r = await loadPreview(projectId);
    await dropBlobs([...r.takes, ...r.faces, ...(r.voice ? [r.voice] : [])]);
    await setMeta(previewRecordKey(projectId), null);
    await listed(projectId, false);
  } catch { /* nothing kept */ }
}

/** A recording's length by id, for the timeline (0 when it is gone). */
export function mediaMs(r: PreviewRecord, id: string): number {
  return r.takes.find((t) => t.id === id)?.ms ?? r.faces.find((f) => f.id === id)?.ms ?? (r.voice?.id === id ? r.voice.ms : 0);
}
