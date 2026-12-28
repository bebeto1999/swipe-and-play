/**
 * Sending a made preview with a published game (the contract: docs/preview-editor.md, `@sap/shared/preview`).
 *
 * Behind a flag that stays OFF until part 5b (the server) is live: `VITE_SAP_PREVIEW_UPLOAD=1` in the studio's build.
 * Off, Publish sends exactly what it sent before (one POST /api/reviews with `build` and `rules`), and the editor still
 * works: the edit and its recordings stay on the device.
 *
 * On, once POST /api/reviews answered with a review: POST /api/reviews/<review id>/preview, multipart, with `edit` (the
 * edit list, media renamed `game`, `face-<n>`, `voice`), one file per named piece and `consent=yes` when it has a face
 * or a voice. A preview that does not go never stops the game: the card keeps the game's own preview.
 */
import { t } from '@sap/shared/i18n';
import { checkPreviewEdit, mimeBase, previewUploadPath, PREVIEW_UPLOAD_MAX_BYTES, type PreviewBand, type PreviewMediaInfo, type PreviewProblem } from '@sap/shared/preview';
import { within } from '../publish';
import type { PreviewRecord, MediaRef } from './keep';
import { loadPreview, mediaBlob } from './keep';
import { uploadEdit, withoutFaceAndVoice } from './timeline';
import { bandInCut, browserCutter, cutPlan, type Cutter } from './cut';

export interface FlagEnv { VITE_SAP_PREVIEW_UPLOAD?: string }

/** Whether Publish sends the preview: only a build made with VITE_SAP_PREVIEW_UPLOAD on (part 5b live). */
export function previewUploadOn(env: FlagEnv = import.meta.env as FlagEnv): boolean {
  return /^(1|true|yes|on)$/i.test(env.VITE_SAP_PREVIEW_UPLOAD?.trim() ?? '');
}

export interface PreviewUpload {
  /** The edit list as sent (JSON text). */
  edit: string;
  files: Array<{ name: string; blob: Blob; filename: string }>;
  consent: boolean;
}

const EXT: Record<string, string> = { 'video/webm': 'webm', 'video/mp4': 'mp4', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' };

/**
 * What one preview sends, or why it cannot: the kept edit (under 16 without face or voice, whatever it holds), its
 * pieces read back from the device, checked against the contract as the server will check them. Part 5b: the game take
 * goes cut down to the band and half a second on each side (`cut.ts`, in real time), the band moved to match; when the
 * cut cannot be made here, the whole take goes as before.
 */
export async function buildPreviewUpload(
  record: PreviewRecord, band: PreviewBand, read: (ref: MediaRef) => Promise<Blob | undefined> = mediaBlob, cut: Cutter = browserCutter,
): Promise<{ ok: true; upload: PreviewUpload } | { ok: false; problems: PreviewProblem[] }> {
  if (!record.edit) return { ok: false, problems: [{ code: 'shape' }] };
  const local = band === 'adult' ? record.edit : withoutFaceAndVoice(record.edit);
  const { edit, names } = uploadEdit(local);
  const refs = new Map<string, MediaRef>([...record.takes, ...record.faces, ...(record.voice ? [record.voice] : [])].map((m) => [m.id, m]));
  const files: PreviewUpload['files'] = [];
  const media: Record<string, PreviewMediaInfo> = {};
  for (const [id, name] of names) {
    const ref = refs.get(id);
    const blob = ref ? await read(ref) : undefined;
    if (!ref || !blob) return { ok: false, problems: [{ code: 'media-missing', field: name }] };
    let piece = blob;
    let ms = ref.ms;
    if (name === 'game') {
      const plan = cutPlan(edit.game, ref.ms);
      const made = plan ? await cut(blob, plan).catch(() => null) : null;
      const moved = made ? bandInCut(edit.game, made) : null;
      if (made && moved && made.blob.size < blob.size) {
        piece = made.blob;
        ms = Math.round(made.endMs - made.startMs);
        edit.game = moved;
      }
    }
    const type = piece.type || ref.mime;
    media[name] = { type, bytes: piece.size, ms };
    files.push({ name, blob: piece.type ? piece : new Blob([piece], { type }), filename: `${name}.${EXT[mimeBase(type)] ?? 'bin'}` });
  }
  const checked = checkPreviewEdit(edit, { band, media });
  if (!checked.ok) return checked;
  const text = JSON.stringify(edit);
  if (files.reduce((n, f) => n + f.blob.size, text.length) > PREVIEW_UPLOAD_MAX_BYTES) return { ok: false, problems: [{ code: 'media-size' }] };
  return { ok: true, upload: { edit: text, files, consent: edit.face.length > 0 || edit.voiceOver !== null } };
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * How long a preview may take to go: just under the ten minutes the server gives one, as a story's (`TEASER_POST_TIMEOUT_MS`).
 * A take is up to 24 MB and up to four face clips come with it, which three minutes would cut every time on a weak line;
 * nothing on the screen waits for it.
 */
export const PREVIEW_SEND_LIMIT_MS = 570_000;

export type PreviewSendResult = { ok: true; status: string } | { ok: false; problem: string };

/** Sends a preview for a review the server already took (part 5b answers 202 `{preview: {status}}`). */
export async function sendPreview(reviewId: string, token: string, upload: PreviewUpload, opts: { fetch?: Fetch } = {}): Promise<PreviewSendResult> {
  const form = new FormData();
  form.append('edit', upload.edit);
  for (const f of upload.files) form.append(f.name, f.blob, f.filename);
  if (upload.consent) form.append('consent', 'yes');
  let res: Response;
  try {
    res = await (opts.fetch ?? ((input, init) => fetch(input, init)))(previewUploadPath(reviewId), { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form, ...within(PREVIEW_SEND_LIMIT_MS) });
  } catch {
    return { ok: false, problem: 'network' };
  }
  let body: { preview?: { status?: unknown }; error?: unknown } = {};
  try { body = await res.json() as typeof body; } catch { /* judged by the status */ }
  if (res.status === 202 || res.status === 200) return { ok: true, status: typeof body.preview?.status === 'string' ? body.preview.status : 'queued' };
  return { ok: false, problem: typeof body.error === 'string' ? body.error : String(res.status) };
}

/** What the creator reads when the preview did not go with the game. */
export const PREVIEW_NOT_SENT = t('Your preview did not send. Your game is fine: its card plays the usual preview. Publish again to try.');

/**
 * After Publish's review was taken: sends the project's kept preview, when there is one and the flag is on.
 * 'none' when there is nothing to send (or the flag is off: nothing is read, nothing is sent).
 */
export async function sendKeptPreview(
  projectId: string, reviewId: string, token: string, band: PreviewBand,
  opts: { fetch?: Fetch; on?: boolean; load?: (id: string) => Promise<PreviewRecord>; read?: (ref: MediaRef) => Promise<Blob | undefined> } = {},
): Promise<'none' | 'sent' | 'failed'> {
  if (!(opts.on ?? previewUploadOn())) return 'none';
  const record = await (opts.load ?? loadPreview)(projectId);
  if (!record.edit) return 'none';
  const built = await buildPreviewUpload(record, band, opts.read);
  if (!built.ok) return 'failed';
  const sent = await sendPreview(reviewId, token, built.upload, { fetch: opts.fetch });
  return sent.ok ? 'sent' : 'failed';
}
