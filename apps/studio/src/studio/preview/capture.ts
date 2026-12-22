/**
 * The front camera and the microphone for the preview editor (16 and over only; access.ts): face clips of up to
 * 10 s (camera and microphone) and the voice-over (microphone only), recorded on this device with MediaRecorder.
 * Nothing leaves the device here: the recordings go to keep.ts.
 */
import { t } from '@sap/shared/i18n';
import { PREVIEW_LIMITS } from '@sap/shared/preview';

// Part 6 (2026-12-10): the camera and recorder calls moved to `@sap/shared/capture`, so the web's "Share my run" composer
// records a reaction with the same code; this module keeps the editor's names.
export { AUDIO_BPS, FACE_TYPES, FACE_VIDEO_BPS, VOICE_TYPES, openCamera, openMicrophone, pickType, recordStream, stopStream } from '@sap/shared/capture';
export type { CaptureProblem, Recording } from '@sap/shared/capture';
import type { CaptureProblem } from '@sap/shared/capture';

export const FACE_MAX_MS = PREVIEW_LIMITS.faceClipMaxMs;

/** What the creator reads when the camera or the microphone does not open. */
export function captureWords(p: CaptureProblem, what: 'camera' | 'microphone'): string {
  switch (p) {
    case 'denied': return t`The ${what} is not allowed. Allow it in the browser's settings, then try again.`;
    case 'no-device': return t`No ${what} was found on this device.`;
    case 'unsupported': return t('This browser can\'t record here. Open the studio over https or on your phone.');
    default: return t`The ${what} did not start. Try again.`;
  }
}
