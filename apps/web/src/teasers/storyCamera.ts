import { pickType, type CaptureProblem, type Recording } from '@sap/shared/capture';
import { IMPORT_TYPES_SILENT, IMPORT_TYPES_SOUND } from './importVideo';

/**
 * Stories (docs/stories.md, 2026-12-11): the maker's own camera view, as Instagram's story camera: the live picture in the
 * app, a shutter (a tap: a photo; a hold: a video), and the other lens. Browser APIs only, read when called.
 *
 * - The permission is read first where the browser tells it (`navigator.permissions`), so the app asks only from a tap
 *   ("Turn on the camera") and never opens on a prompt nobody asked for; where it is already given the view opens at once,
 *   and where it was refused the maker goes straight to the phone's own camera and the gallery.
 * - No camera here (none on the device, an insecure page where `mediaDevices` is absent, a browser without it): the same
 *   fallback. The maker never ends on a camera that cannot open.
 * - The microphone is asked with the camera only for 16 and over (a video's own sound is theirs alone); when the pair is
 *   refused the camera is asked alone, so a photo and a silent video still work.
 * - A video is recorded as the camera gives it and then goes through the import (`importVideo.ts`: 720x1280, 15 s), as a
 *   video from the gallery does: what is sent is always the app's own small re-record.
 */

/** Which lens: the back one first (a story shows what the player looks at), the front one after a flip. */
export type CameraFacing = 'environment' | 'user';

/** What the browser says before anything is asked. `prompt`: it would ask (or it does not tell). */
export type CameraPermission = 'granted' | 'prompt' | 'denied' | 'unsupported';

/** The camera's calls as the maker uses them (tests hand in fakes). */
export interface StoryCamera {
  permission(): Promise<CameraPermission>;
  open(facing: CameraFacing, sound: boolean): Promise<MediaStream | CaptureProblem>;
  record(stream: MediaStream, maxMs: number): { stop: () => void; done: Promise<Recording | null> } | CaptureProblem;
}

/** The camera recording before its re-record: generous, it never leaves the phone. */
export const CAMERA_VIDEO_BPS = 4_000_000;
export const CAMERA_AUDIO_BPS = 96_000;

const devices = (): MediaDevices | null => (typeof navigator !== 'undefined' && navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function' ? navigator.mediaDevices : null);

export async function cameraPermission(): Promise<CameraPermission> {
  if (!devices()) return 'unsupported';
  try {
    const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
    return status.state === 'granted' ? 'granted' : status.state === 'denied' ? 'denied' : 'prompt';
  } catch {
    // A browser that does not tell (Firefox, an older Safari): it asks from the tap.
    return 'prompt';
  }
}

const problemOf = (error: unknown): CaptureProblem => {
  const name = (error as { name?: string })?.name;
  return name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'no-device' : 'failed';
};

/** The lens asked for (the other one where the device has only one), with the microphone when `sound`. */
export async function openStoryCamera(facing: CameraFacing, sound: boolean): Promise<MediaStream | CaptureProblem> {
  const media = devices();
  if (!media) return 'unsupported';
  const video: MediaTrackConstraints = { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } };
  if (sound) {
    try {
      return await media.getUserMedia({ video, audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      // The microphone refused or missing: the camera alone (a photo, a silent video).
    }
  }
  try {
    return await media.getUserMedia({ video, audio: false });
  } catch (error) {
    return problemOf(error);
  }
}

/** Records the camera until stop() or `maxMs`. `done`: the recording, or null when nothing came. */
export function recordStoryCamera(stream: MediaStream, maxMs: number): { stop: () => void; done: Promise<Recording | null> } | CaptureProblem {
  if (typeof MediaRecorder === 'undefined') return 'unsupported';
  const sound = stream.getAudioTracks().length > 0;
  const mime = pickType((type) => MediaRecorder.isTypeSupported(type), sound ? IMPORT_TYPES_SOUND : IMPORT_TYPES_SILENT);
  if (!mime) return 'unsupported';
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: CAMERA_VIDEO_BPS, ...(sound ? { audioBitsPerSecond: CAMERA_AUDIO_BPS } : {}) });
  } catch {
    return 'unsupported';
  }
  const chunks: Blob[] = [];
  let started = 0;
  let ended = 0;
  let limit: ReturnType<typeof setTimeout> | undefined;
  const done = new Promise<Recording | null>((resolve) => {
    recorder.ondataavailable = (event) => {
      if (event.data?.size) chunks.push(event.data);
    };
    recorder.onstop = () => {
      clearTimeout(limit);
      const blob = new Blob(chunks, { type: recorder.mimeType || mime });
      const ms = Math.round((ended || performance.now()) - started);
      resolve(blob.size ? { blob, mime: blob.type || mime, ms: Math.min(ms, maxMs) } : null);
    };
    recorder.onerror = () => {
      clearTimeout(limit);
      resolve(null);
    };
  });
  const stop = () => {
    if (recorder.state !== 'inactive') {
      ended = performance.now();
      recorder.stop();
    }
  };
  limit = setTimeout(stop, maxMs);
  started = performance.now();
  recorder.start(500);
  return { stop, done };
}

/** The app's camera. */
export const appStoryCamera: StoryCamera = { permission: cameraPermission, open: openStoryCamera, record: recordStoryCamera };
