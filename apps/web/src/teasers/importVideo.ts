import { pickType } from '@sap/shared/capture';
import { clipContainerOk } from '@sap/shared/moments';
import { TEASER_IMPORT, TEASER_MEDIA_RULES } from '@sap/shared/teasers';
import { readHead, type TakenClip } from '../game/clip';

/**
 * Part 3 of docs/home-b-and-teasers.md, "Import a video as a teaser": the maker's "From my phone". The creator picks a
 * video from their phone; the app plays it once and re-records it at 720x1280 (9:16, cover-cropped like the run clip; 480x854 until 2026-12-15) with
 * MediaRecorder from a canvas, at most its first 15 s (`TEASER_IMPORT`), so a phone's 40 MB original never goes over
 * mobile data: what is sent is a clip like a run's, within `TEASER_MEDIA_RULES.clip`, whose first bytes are checked as
 * a run's are. Shorter than 3 s: refused with a plain line.
 *
 * Its own sound only from 16 (`sound`): the video element's sound goes through Web Audio into the recording (never to the
 * speakers; the stage shows the video while it records). Under 16 the element stays muted and the recording has no sound
 * track (the worker strips it again by the database's word).
 *
 * The phones: Android Chrome records WebM (VP8 and Opus); iPhone Safari (14.5 and later) records MP4, whose `ftyp` box
 * passes the server's sniff. Safari plays a video with sound only from a tap: `prepareImport` is called IN the tap
 * ("From my phone"), where it makes the audio context and starts the element once; when Safari still says no
 * (`needs-tap`), the maker asks for one more tap ("Get my video ready") and prepares again with the file, in that tap.
 */

/** The recorder's types, the first one the browser takes: WebM first (Chrome), then MP4 (Safari). */
export const IMPORT_TYPES_SOUND = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'];
export const IMPORT_TYPES_SILENT = ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm', 'video/mp4;codecs=avc1.42E01E', 'video/mp4'];

/** Why a video could not be used: shorter than 3 s, not read, over the cap, no recorder here, or one more tap needed. */
export type ImportProblem = 'short' | 'unreadable' | 'too-big' | 'unsupported' | 'needs-tap';
export type ImportAnswer = { ok: true; clip: TakenClip } | { ok: false; problem: ImportProblem };

/** The part of a `w` x `h` picture that covers `W` x `H`, centred (the rest is cropped). */
export function coverRect(w: number, h: number, W: number = TEASER_IMPORT.width, H: number = TEASER_IMPORT.height): { sx: number; sy: number; sw: number; sh: number } {
  if (!(w > 0) || !(h > 0)) return { sx: 0, sy: 0, sw: 0, sh: 0 };
  const scale = Math.max(W / w, H / h);
  const sw = W / scale;
  const sh = H / scale;
  return { sx: (w - sw) / 2, sy: (h - sh) / 2, sw, sh };
}

/**
 * How much of a video is used (ms): its first 15 s at most; null when it is shorter than 3 s. A length the browser does
 * not know (a live-like WebM: Infinity) records up to 15 s and is checked after.
 */
export function importSpanMs(durationS: number): number | null {
  if (Number.isNaN(durationS) || durationS <= 0) return null;
  if (!Number.isFinite(durationS)) return TEASER_IMPORT.maxMs;
  const ms = durationS * 1000;
  if (ms < TEASER_IMPORT.minMs) return null;
  return Math.min(Math.floor(ms), TEASER_IMPORT.maxMs);
}

/** The recorder's type for this browser, or null. */
export function importType(sound: boolean, supported: (type: string) => boolean): string | null {
  return pickType(supported, sound ? IMPORT_TYPES_SOUND : IMPORT_TYPES_SILENT);
}

/** One import: the element that plays the video, and the audio context its sound goes through (16 and over). */
export interface ImportSession {
  sound: boolean;
  video: HTMLVideoElement;
  audio: AudioContext | null;
  url: string | null;
}

type AudioContextClass = typeof AudioContext;
const audioContextClass = (): AudioContextClass | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioContextClass; webkitAudioContext?: AudioContextClass };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
};

/**
 * Made IN the tap. The element starts once (Safari lets a video with sound play later only when it was started from a
 * tap); with the file (the second tap), it starts on the file itself. The audio context is made and resumed here too.
 */
export function prepareImport(sound: boolean, file?: Blob | null, doc: Document = document): ImportSession {
  const video = doc.createElement('video');
  video.className = 'teaser-make__import-video';
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.preload = 'auto';
  video.muted = !sound;
  video.setAttribute('aria-hidden', 'true');
  let audio: AudioContext | null = null;
  if (sound) {
    const Context = audioContextClass();
    try {
      audio = Context ? new Context() : null;
      void audio?.resume?.()?.catch(() => undefined);
    } catch {
      audio = null;
    }
  }
  let url: string | null = null;
  if (file) {
    url = URL.createObjectURL(file);
    video.src = url;
  }
  try {
    const started = video.play();
    void started?.then(() => video.pause()).catch(() => undefined);
  } catch {
    // jsdom and old browsers.
  }
  return { sound, video, audio, url };
}

/** Lets go of a session that will not be used (the picker closed without a video). */
export function closeImport(session: ImportSession | null): void {
  if (!session) return;
  try {
    session.video.pause();
  } catch {
    // never started
  }
  session.video.removeAttribute('src');
  session.video.remove();
  if (session.url) URL.revokeObjectURL(session.url);
  session.url = null;
  void session.audio?.close?.()?.catch(() => undefined);
}

const once = (target: EventTarget, ok: string[], bad: string[], ms: number): Promise<boolean> =>
  new Promise((resolve) => {
    const done = (value: boolean) => {
      clearTimeout(timer);
      for (const name of [...ok, ...bad]) target.removeEventListener(name, handlers[name]!);
      resolve(value);
    };
    const handlers: Record<string, () => void> = {};
    for (const name of ok) handlers[name] = () => done(true);
    for (const name of bad) handlers[name] = () => done(false);
    for (const name of [...ok, ...bad]) target.addEventListener(name, handlers[name]!);
    const timer = setTimeout(() => done(false), ms);
  });

/**
 * Plays the chosen video once in `host` (the maker's stage) and re-records its first 15 s at 720x1280. Answers the clip
 * (`sound`: its own sound is in it) or why not. The session is used once and closed here.
 */
export async function importVideo(session: ImportSession, file: Blob, host: HTMLElement | null): Promise<ImportAnswer> {
  const { video, sound } = session;
  const doc = video.ownerDocument;
  const fail = (problem: ImportProblem): ImportAnswer => {
    closeImport(session);
    return { ok: false, problem };
  };
  if (typeof MediaRecorder === 'undefined') return fail('unsupported');
  const canvas = doc.createElement('canvas');
  if (typeof canvas.captureStream !== 'function') return fail('unsupported');
  const mime = importType(sound, (type) => MediaRecorder.isTypeSupported(type));
  if (!mime) return fail('unsupported');

  if (!session.url) {
    session.url = URL.createObjectURL(file);
    video.src = session.url;
  }
  if (host) host.appendChild(video);
  else {
    video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none';
    doc.body.appendChild(video);
  }
  if (video.readyState < 1 && !(await once(video, ['loadedmetadata'], ['error'], 20_000))) return fail('unreadable');
  const span = importSpanMs(video.duration);
  if (span === null) return fail(Number.isNaN(video.duration) ? 'unreadable' : 'short');
  if (!video.videoWidth || !video.videoHeight) return fail('unreadable');

  const { width: W, height: H, fps } = TEASER_IMPORT;
  canvas.width = W;
  canvas.height = H;
  const paint = canvas.getContext('2d');
  if (!paint) return fail('unsupported');
  paint.fillStyle = '#000';
  paint.fillRect(0, 0, W, H);
  const stream = canvas.captureStream(fps);
  let source: MediaElementAudioSourceNode | null = null;
  let sink: MediaStreamAudioDestinationNode | null = null;
  if (sound && session.audio) {
    try {
      source = session.audio.createMediaElementSource(video);
      sink = session.audio.createMediaStreamDestination();
      source.connect(sink);
      for (const track of sink.stream.getAudioTracks()) stream.addTrack(track);
      void session.audio.resume?.()?.catch(() => undefined);
    } catch {
      return fail('unsupported');
    }
  }
  video.muted = !sound;
  video.volume = 1;

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: TEASER_IMPORT.videoBps, ...(sound ? { audioBitsPerSecond: TEASER_IMPORT.audioBps } : {}) });
  } catch {
    return fail('unsupported');
  }

  // From its start, once.
  try {
    video.pause();
    video.currentTime = 0;
  } catch {
    // not seekable yet: it starts at 0
  }
  try {
    await video.play();
  } catch (error) {
    for (const track of stream.getTracks()) track.stop();
    return fail((error as { name?: string })?.name === 'NotAllowedError' ? 'needs-tap' : 'unreadable');
  }

  const crop = () => coverRect(video.videoWidth, video.videoHeight, W, H);
  const chunks: Blob[] = [];
  let started = 0;
  let ended = 0;
  let stopping = false;
  const finished = new Promise<Blob | null>((resolve) => {
    recorder.ondataavailable = (event) => {
      if (event.data?.size) chunks.push(event.data);
    };
    recorder.onstop = () => resolve(chunks.length ? new Blob(chunks, { type: recorder.mimeType || mime }) : null);
    recorder.onerror = () => resolve(null);
  });
  const stop = () => {
    if (stopping) return;
    stopping = true;
    ended = performance.now();
    try {
      video.pause();
    } catch {
      // as above
    }
    if (recorder.state !== 'inactive') recorder.stop();
  };
  const draw = () => {
    if (stopping) return;
    const r = crop();
    if (r.sw > 0) paint.drawImage(video, r.sx, r.sy, r.sw, r.sh, 0, 0, W, H);
    if (video.currentTime * 1000 >= span || video.ended) return stop();
    next();
  };
  const frameCallback = (video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }).requestVideoFrameCallback;
  // A frame callback when the browser has one (each new frame of the video), else the screen's.
  const next = () => {
    if (frameCallback) frameCallback.call(video, draw);
    else requestAnimationFrame(draw);
  };
  video.addEventListener('ended', stop, { once: true });
  draw();
  recorder.start(500);
  started = performance.now();
  const guard = setTimeout(stop, span + 5_000);
  const blob = await finished;
  clearTimeout(guard);
  for (const track of stream.getTracks()) track.stop();
  source?.disconnect();
  const ms = Math.round((ended || performance.now()) - started);
  closeImport(session);

  if (!blob || blob.size === 0) return { ok: false, problem: 'unreadable' };
  if (blob.size > TEASER_MEDIA_RULES.clip.maxBytes) return { ok: false, problem: 'too-big' };
  if (ms < TEASER_IMPORT.minMs) return { ok: false, problem: 'short' };
  try {
    if (!clipContainerOk(blob.type, await readHead(blob))) return { ok: false, problem: 'unreadable' };
  } catch {
    return { ok: false, problem: 'unreadable' };
  }
  return { ok: true, clip: { blob, ms: Math.min(ms, TEASER_MEDIA_RULES.clip.maxMs), type: blob.type, width: W, height: H, sound } };
}
