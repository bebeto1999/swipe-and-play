import { t, tn } from '@sap/shared/i18n';
import { useContext, useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { openCamera as openFrontCamera, recordStream, stopStream, type CaptureProblem, type Recording } from '@sap/shared/capture';
import { MOMENT_CORNERS, MOMENT_OUTPUT, MOMENT_REACTION, type MomentCorner } from '@sap/shared/moments';
import type { TakenClip } from '../game/clip';
import { freeForSound } from '../media/freeForSound';
import { MutedIcon, SoundIcon } from '../feed/icons';
import { SLOW_SEND_LINE, useSlowSend, whileSending } from '../shell/sending';
import { useHoldBack, useOwnSheetBack } from '../shell/sheetBack';
import { MomentsContext, type MomentAccount } from './offer';
import { postProblemText, type MomentClaim, type MomentsSource } from './momentSource';

/**
 * Part 6, "Share my run" (the owner's design of 2026-12-09): the composer, a sheet over the card after a great run.
 *
 * - The clip (the last 10 s the game's frame kept, `game/clip.ts`) plays on a loop, muted until the sound is tapped.
 * - 16 and over (the device's word; the server reads the band from the database): "Add my reaction". The first time, the
 *   consent (kept on this device); then the front camera opens in its bubble (mirrored, like a selfie), a 3-2-1 countdown,
 *   and the face and voice are recorded WHILE the clip plays once, with its sound (at most 10 s). Retake, or Remove, and
 *   the bubble's corner. Under 16, or a band the device does not know: no reaction controls at all, only the gameplay goes.
 * - The caption is the SERVER's, from what is true (`my_moment_status`: "beat @awa's record on Paint Grab"); there is no
 *   free text in this version.
 * - Post sends the clip (and the face) to `POST /api/moments`; then "Checking your moment…": the worker renders and screens
 *   it, and Activity says when it is live, or why it could not be used. While it sends the sheet can be closed: the upload
 *   goes on, and one that fails then says so in the app's note line.
 *
 * Drawn in a portal on the page (a card moves under a swipe; a fixed sheet inside it would move with it), and every event
 * stops at the sheet, so nothing reaches the card or the feed under it.
 */
export const MOMENT_COPY = {
  offer: t('Share my run'),
  offerLine: t('Post the last 10 seconds to Home.'),
  title: t('Share my run'),
  react: t('Add my reaction'),
  reactLine: t('Your face and voice while it plays.'),
  consentTitle: t('Your face and voice'),
  consent: t('Your face and voice will be checked before anyone sees them, and shown with your moment. You can delete it any time.'),
  consentYes: t('I understand'),
  consentNo: t('Not now'),
  opening: t('Opening the camera…'),
  recording: t('Recording'),
  retake: t('Retake'),
  remove: t('Remove reaction'),
  corner: t('Bubble corner'),
  corners: { 'top-left': t('Top left'), 'top-right': t('Top right'), 'bottom-left': t('Bottom left'), 'bottom-right': t('Bottom right') } as Record<MomentCorner, string>,
  sound: t('Sound'),
  post: t('Post'),
  posting: t('Posting…'),
  notShared: (why: string) => t`Your moment was not shared. ${why}`,
  checking: t('Checking your moment…'),
  checkingLine: t('You’ll see in Activity when it’s live.'),
  done: t('Done'),
  cancel: t('Cancel'),
  close: t('Close'),
  left: (n: number) => tn(n, '1 more moment today.', '{n} more moments today.'),
  camera: (problem: CaptureProblem) =>
    problem === 'denied'
      ? t('The camera is not allowed. Allow it in your browser’s settings, then try again.')
      : problem === 'no-device'
        ? t('No camera was found on this device.')
        : problem === 'unsupported'
          ? t('This browser can’t record your reaction.')
          : t('The camera did not start. Try again.'),
} as const;

/** The device keeps the face and voice consent (when it was given), so it is asked once. */
export const MOMENT_CONSENT_KEY = 'sap:moment-consent';

export function readMomentConsent(storage: Pick<Storage, 'getItem'> | null = safeStorage()): boolean {
  try {
    return Number(storage?.getItem(MOMENT_CONSENT_KEY) ?? 0) > 0;
  } catch {
    return false;
  }
}

export function writeMomentConsent(storage: Pick<Storage, 'setItem'> | null = safeStorage(), at = Date.now()): void {
  try {
    storage?.setItem(MOMENT_CONSENT_KEY, String(at));
  } catch {
    // A private window: asked again next time.
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Where the moment starts in the clip (s): the worker keeps its last 10 s (`MOMENT_OUTPUT.playMs`). */
export const clipStartS = (clipMs: number): number => Math.max(0, clipMs - MOMENT_OUTPUT.playMs) / 1000;

type View = 'ready' | 'consent' | 'opening' | 'countdown' | 'recording' | 'posting' | 'checking';

interface Face {
  blob: Blob;
  ms: number;
  url: string;
}

export interface MomentComposerProps {
  clip: TakenClip;
  game: string;
  title: string;
  score: number;
  claim: MomentClaim;
  account: MomentAccount;
  source: MomentsSource;
  /** Moments the player may still post today (after this one, the server's count). */
  left?: number;
  onClose: () => void;
  onPosted: (id: string) => void;
  /** Tests: the camera and the consent's storage. */
  openCamera?: () => Promise<MediaStream | CaptureProblem>;
  record?: typeof recordStream;
  storage?: Storage | null;
}

const play = (video: HTMLVideoElement | null) => {
  try {
    void video?.play?.()?.catch(() => undefined);
  } catch {
    // jsdom and old browsers.
  }
};

const stop = (event: SyntheticEvent) => event.stopPropagation();

export function MomentComposer({ clip, game, title, score, claim, account, source, left, onClose, onPosted, openCamera = openFrontCamera, record = recordStream, storage }: MomentComposerProps) {
  const titleId = useId();
  const captionId = useId();
  const [view, setView] = useState<View>('ready');
  const [count, setCount] = useState<number>(MOMENT_REACTION.countdownS);
  const [face, setFace] = useState<Face | null>(null);
  const [corner, setCorner] = useState<MomentCorner>('top-right');
  const [sound, setSound] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The clip's object URL is made and revoked by one effect (a URL made once in state would be revoked by React's
  // development double run of effects and never made again: the video would show nothing).
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const clipVideo = useRef<HTMLVideoElement>(null);
  const faceVideo = useRef<HTMLVideoElement>(null);
  const camera = useRef<MediaStream | null>(null);
  const recorder = useRef<{ stop: () => void } | null>(null);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const first = useRef<HTMLButtonElement>(null);
  const live = useRef(true);
  const close = useRef(onClose);
  close.current = onClose;
  const startS = clipStartS(clip.ms);
  const adult = account.adult;
  const recordingNow = view === 'opening' || view === 'countdown' || view === 'recording';
  const busy = recordingNow || view === 'posting';
  const slow = useSlowSend(view === 'posting');
  const failed = useContext(MomentsContext)?.failed;
  useOwnSheetBack(() => close.current());
  useHoldBack(recordingNow);

  useEffect(() => {
    live.current = true;
    first.current?.focus({ preventScroll: true });
    const kept = timers.current;
    return () => {
      live.current = false;
      for (const timer of kept) clearTimeout(timer);
      recorder.current?.stop();
      stopStream(camera.current);
    };
  }, []);
  useEffect(() => {
    const url = URL.createObjectURL(clip.blob);
    setClipUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [clip.blob]);
  useEffect(() => () => (face ? URL.revokeObjectURL(face.url) : undefined), [face]);

  // Keys stop at the sheet (the feed's arrows and Space are not for the card under it); Escape closes it, but not while it records.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key !== 'Escape' || recordingNow) return;
      event.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recordingNow]);

  // The clip from the moment's start (its last 10 s), again and again; the face from its start each time round.
  const restart = () => {
    const video = clipVideo.current;
    if (!video) return;
    try {
      video.currentTime = startS;
    } catch {
      // Not seekable yet: it plays from its start.
    }
    play(video);
    if (faceVideo.current && face) {
      faceVideo.current.currentTime = 0;
      play(faceVideo.current);
    }
  };
  const onClipEnded = () => {
    if (view === 'recording') recorder.current?.stop();
    else restart();
  };

  const later = (ms: number, then: () => void) => {
    timers.current.push(setTimeout(then, ms));
  };

  const react = async () => {
    setProblem(null);
    if (!readMomentConsent(storage === undefined ? safeStorage() : storage)) return setView('consent');
    freeForSound(clipVideo.current);
    setView('opening');
    const stream = await openCamera();
    if (!live.current) return stopStream(typeof stream === 'string' ? null : stream);
    if (typeof stream === 'string') {
      setProblem(MOMENT_COPY.camera(stream));
      return setView('ready');
    }
    camera.current = stream;
    if (face) URL.revokeObjectURL(face.url);
    setFace(null);
    setView('countdown');
    const tick = (n: number) => {
      if (!live.current) return;
      if (n > 0) {
        setCount(n);
        later(1000, () => tick(n - 1));
        return;
      }
      begin(stream);
    };
    tick(MOMENT_REACTION.countdownS);
  };

  const begin = (stream: MediaStream) => {
    const video = clipVideo.current;
    const took = record(stream, 'face', MOMENT_REACTION.maxMs);
    if (typeof took === 'string') {
      stopStream(stream);
      camera.current = null;
      setProblem(MOMENT_COPY.camera(took));
      return setView('ready');
    }
    recorder.current = took;
    setView('recording');
    if (video) {
      video.muted = false;
      try {
        video.currentTime = startS;
      } catch {
        // as above
      }
      // Refused with its sound (an iPhone, when the camera's question was open for long): it moves without.
      void video.play()?.catch(() => {
        video.muted = true;
        play(video);
      });
    }
    void took.done.then((made: Recording | null) => {
      recorder.current = null;
      stopStream(stream);
      camera.current = null;
      if (!live.current) return;
      if (video) video.muted = !sound;
      if (!made) {
        setProblem(MOMENT_COPY.camera('failed'));
        setView('ready');
        return;
      }
      setFace({ blob: made.blob, ms: made.ms, url: URL.createObjectURL(made.blob) });
      setView('ready');
    });
  };

  const consent = (yes: boolean) => {
    if (!yes) return setView('ready');
    writeMomentConsent(storage === undefined ? safeStorage() : storage);
    void react();
  };

  const removeFace = () => {
    if (face) URL.revokeObjectURL(face.url);
    setFace(null);
  };

  const post = async () => {
    setProblem(null);
    setView('posting');
    const answer = await whileSending(
      source.post({
        game,
        score,
        kind: claim.kind,
        clip: clip.blob,
        clipMs: clip.ms,
        // A face only from 16 and over: under 16 there is no control that makes one, and none is sent.
        ...(adult && face ? { face: { blob: face.blob, ms: face.ms, corner, mirror: true } } : {}),
      }),
    );
    // The sheet may be gone by now: the app still hears how it went.
    if (answer.ok) onPosted(answer.id);
    else if (!live.current) failed?.(answer.error === 'posted' ? postProblemText('posted') : MOMENT_COPY.notShared(postProblemText(answer.error)));
    if (!live.current) return;
    if (!answer.ok) {
      setProblem(postProblemText(answer.error));
      return setView('ready');
    }
    setView('checking');
  };

  // The camera's bubble while it records (and counts down), the recorded face after.
  const showCamera = view === 'countdown' || view === 'recording';
  const cameraRef = (node: HTMLVideoElement | null) => {
    if (!node || !camera.current || node.srcObject === camera.current) return;
    node.srcObject = camera.current;
    node.muted = true;
    play(node);
  };

  const sheet = (
    <div
      className="sheet moment-sheet"
      data-testid="moment-composer"
      data-view={view}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget && !recordingNow) close.current();
      }}
      onPointerDown={stop}
      onPointerUp={stop}
      onPointerMove={stop}
      onTouchStart={stop}
      onTouchMove={stop}
      onTouchEnd={stop}
      onWheel={stop}
    >
      <section className="sheet__panel moment" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={captionId}>
        <h2 className="sheet__title" id={titleId}>
          {MOMENT_COPY.title}
        </h2>

        <div className="moment__stage" data-corner={corner}>
          <video
            ref={clipVideo}
            className="moment__clip"
            src={clipUrl ?? undefined}
            muted={view !== 'recording' && !sound}
            playsInline
            autoPlay
            preload="auto"
            aria-label={t`Your run on ${title}`}
            data-testid="moment-clip"
            onLoadedMetadata={restart}
            onEnded={onClipEnded}
          />
          {showCamera ? <video ref={cameraRef} className="moment__bubble moment__bubble--mirror" data-corner={corner} muted playsInline autoPlay aria-hidden="true" data-testid="moment-camera" /> : null}
          {!showCamera && face ? <video ref={faceVideo} className="moment__bubble moment__bubble--mirror" data-corner={corner} src={face.url} muted={!sound} playsInline autoPlay aria-hidden="true" data-testid="moment-face" /> : null}
          {view === 'countdown' ? (
            <span className="moment__count" role="status" aria-live="assertive" data-testid="moment-count">
              {count}
            </span>
          ) : null}
          {view === 'recording' ? (
            <span className="moment__rec" role="status" data-testid="moment-recording">
              {MOMENT_COPY.recording}
            </span>
          ) : null}
          {view === 'ready' || view === 'checking' ? (
            <button type="button" className="moment__sound" aria-pressed={sound} aria-label={MOMENT_COPY.sound} onClick={() => setSound((was) => !was)}>
              {sound ? <SoundIcon width={20} height={20} /> : <MutedIcon width={20} height={20} />}
            </button>
          ) : null}
        </div>

        <p className="moment__caption" id={captionId} data-testid="moment-caption">
          <strong>@{account.handle}</strong> {claim.caption}
        </p>

        {view === 'consent' ? (
          <div className="moment__consent" role="group" aria-label={MOMENT_COPY.consentTitle} data-testid="moment-consent">
            <p className="sheet__lead">{MOMENT_COPY.consent}</p>
            <div className="moment__row">
              <button ref={first} type="button" className="btn btn--primary" onClick={() => consent(true)} data-testid="moment-consent-yes">
                {MOMENT_COPY.consentYes}
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => consent(false)}>
                {MOMENT_COPY.consentNo}
              </button>
            </div>
          </div>
        ) : view === 'checking' ? (
          <div className="moment__done" role="status" data-testid="moment-checking">
            <p className="moment__checking">{MOMENT_COPY.checking}</p>
            <p className="sheet__lead">{MOMENT_COPY.checkingLine}</p>
            <button ref={first} type="button" className="btn btn--primary" onClick={() => close.current()}>
              {MOMENT_COPY.done}
            </button>
          </div>
        ) : (
          <>
            {/* 16 and over only: under 16, or a band the device does not know, nothing about a face is drawn. */}
            {adult ? (
              face ? (
                <div className="moment__face" data-testid="moment-face-controls">
                  <fieldset className="moment__corners" disabled={busy}>
                    <legend className="moment__legend">{MOMENT_COPY.corner}</legend>
                    {MOMENT_CORNERS.map((at) => (
                      <label key={at} className="moment__corner" data-on={at === corner || undefined}>
                        <input type="radio" name={`${titleId}-corner`} value={at} checked={at === corner} onChange={() => setCorner(at)} />
                        <span>{MOMENT_COPY.corners[at]}</span>
                      </label>
                    ))}
                  </fieldset>
                  <div className="moment__row">
                    <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void react()} data-testid="moment-retake">
                      {MOMENT_COPY.retake}
                    </button>
                    <button type="button" className="btn btn--ghost" disabled={busy} onClick={removeFace}>
                      {MOMENT_COPY.remove}
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="btn btn--ghost moment__react" disabled={busy} aria-describedby={`${titleId}-react`} onClick={() => void react()} data-testid="moment-react">
                  <span>{view === 'opening' ? MOMENT_COPY.opening : MOMENT_COPY.react}</span>
                  <span className="moment__line" id={`${titleId}-react`}>
                    {MOMENT_COPY.reactLine}
                  </span>
                </button>
              )
            ) : null}
            {problem ? (
              <p className="moment__problem" role="alert" data-testid="moment-problem">
                {problem}
              </p>
            ) : null}
            {slow ? (
              <p className="moment__left" role="status" data-testid="moment-slow">
                {SLOW_SEND_LINE}
              </p>
            ) : null}
            {typeof left === 'number' && left >= 0 ? <p className="moment__left">{MOMENT_COPY.left(left)}</p> : null}
            <button ref={first} type="button" className="btn btn--primary moment__post" disabled={busy} onClick={() => void post()} data-testid="moment-post">
              {view === 'posting' ? MOMENT_COPY.posting : MOMENT_COPY.post}
            </button>
            {/* Once it is sent it goes on: "Cancel" would promise that a face and a voice stay here (2026-12-28). */}
            <button type="button" className="btn btn--ghost sheet__back" disabled={recordingNow} onClick={() => close.current()}>
              {view === 'posting' ? MOMENT_COPY.close : MOMENT_COPY.cancel}
            </button>
          </>
        )}
      </section>
    </div>
  );
  return typeof document === 'undefined' ? sheet : createPortal(sheet, document.body);
}
