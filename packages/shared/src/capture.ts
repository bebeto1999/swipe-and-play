/**
 * The front camera and the microphone, recorded on this device with MediaRecorder (16 and over only, checked by the
 * caller). Part 5a's preview editor wrote it (apps/studio `preview/capture.ts`, which now re-exports it); part 6's
 * "Share my run" composer (apps/web `moments/`) records the player's reaction with the same calls. Nothing leaves the
 * device here. Plain TS with no imports: browser APIs only, read when called.
 */
export const FACE_TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'];
export const VOICE_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
/** Picture quality (2026-12-15): 2 Mb/s (it was 1 Mb/s): a face fills the whole 720x1280 frame in a preview's cut layout. */
export const FACE_VIDEO_BPS = 2_000_000;
export const AUDIO_BPS = 64_000;

/** The first type the browser records, or null. */
export function pickType(supported: (t: string) => boolean, types: readonly string[]): string | null {
  for (const t of types) {
    try {
      if (supported(t)) return t;
    } catch {
      // not that one
    }
  }
  return null;
}

export type CaptureProblem = 'unsupported' | 'denied' | 'no-device' | 'failed';

/** The front camera with the microphone (a portrait stream where the phone gives one). */
export async function openCamera(): Promise<MediaStream | CaptureProblem> {
  return open({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 1280 } }, audio: { echoCancellation: true, noiseSuppression: true } });
}

/** The microphone alone. */
export async function openMicrophone(): Promise<MediaStream | CaptureProblem> {
  return open({ audio: { echoCancellation: true, noiseSuppression: true } });
}

async function open(constraints: MediaStreamConstraints): Promise<MediaStream | CaptureProblem> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return 'unsupported';
  try {
    return await navigator.mediaDevices.getUserMedia(constraints);
  } catch (e) {
    const name = (e as { name?: string }).name;
    return name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'no-device' : 'failed';
  }
}

export const stopStream = (s: MediaStream | null | undefined) => {
  for (const t of s?.getTracks() ?? []) t.stop();
};

export interface Recording {
  blob: Blob;
  mime: string;
  ms: number;
}

/** Records a stream until stop() or maxMs. `done` resolves with the recording (null when nothing came). */
export function recordStream(stream: MediaStream, kind: 'face' | 'voice', maxMs: number): { stop: () => void; done: Promise<Recording | null> } | CaptureProblem {
  if (typeof MediaRecorder === 'undefined') return 'unsupported';
  const mime = pickType((t) => MediaRecorder.isTypeSupported(t), kind === 'face' ? FACE_TYPES : VOICE_TYPES);
  if (!mime) return 'unsupported';
  let rec: MediaRecorder;
  try {
    rec = new MediaRecorder(stream, kind === 'face' ? { mimeType: mime, videoBitsPerSecond: FACE_VIDEO_BPS, audioBitsPerSecond: AUDIO_BPS } : { mimeType: mime, audioBitsPerSecond: AUDIO_BPS });
  } catch {
    return 'unsupported';
  }
  const chunks: Blob[] = [];
  let started = 0;
  let ended = 0;
  let limit: ReturnType<typeof setTimeout> | undefined;
  const done = new Promise<Recording | null>((resolve) => {
    rec.ondataavailable = (ev) => {
      if (ev.data?.size) chunks.push(ev.data);
    };
    rec.onstop = () => {
      clearTimeout(limit);
      const blob = new Blob(chunks, { type: rec.mimeType || mime });
      const ms = Math.round((ended || performance.now()) - started);
      resolve(blob.size && ms >= 300 ? { blob, mime: blob.type || mime, ms: Math.min(ms, maxMs) } : null);
    };
    rec.onerror = () => {
      clearTimeout(limit);
      resolve(null);
    };
  });
  const stop = () => {
    if (rec.state !== 'inactive') {
      ended = performance.now();
      rec.stop();
    }
  };
  limit = setTimeout(stop, maxMs);
  started = performance.now();
  rec.start(500);
  return { stop, done };
}
