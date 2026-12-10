import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactNode, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { openCamera as openFrontCamera, recordStream, stopStream, type CaptureProblem, type Recording } from '@sap/shared/capture';
import {
  TEASER_CORNERS,
  TEASER_MUSIC,
  TEASER_OUTPUT,
  TEASER_REACTION,
  TEASER_STICKER_NAMES,
  TEASER_STICKERS,
  teaserMusicUrl,
  type TeaserCorner,
  type TeaserSticker,
  type TeaserStatusAnswer,
} from '@sap/shared/teasers';
import type { TakenClip } from '../game/clip';
import { ClipIcon, CloseIcon, FaceIcon, MusicIcon, MutedIcon, SoundIcon, StickerIcon } from '../feed/icons';
import { TeaserStickerArt } from './TeaserStickerArt';
import { closeImport, importVideo, prepareImport, type ImportAnswer, type ImportProblem, type ImportSession } from './importVideo';
import { teaserClipOk, useLastRun, type TeaserAccount } from './teaserState';
import { teaserPostProblemText, type TeasersSource } from './teaserSource';

/**
 * Part 2 of docs/home-b-and-teasers.md, "Teasers": the maker, a full-screen sheet (the board `StoryMake.dc.html`; the
 * moment composer, `moments/MomentComposer.tsx`, is its pattern).
 *
 * - The head: Close, "New teaser" and the picker of the creator's own published games (`my_teaser_status().games`).
 * - The stage (9:16): the clip on a loop (its last 15 s, what the worker keeps), muted until the sound is tapped; the
 *   chosen sticker drawn over it (never burned in); the face bubble; the length.
 * - The tools: "My last run" (a run of that game kept in this session, `teaserState.ts` `keepRun`), or "Play to record"
 *   (the game in the Feed; after the run, its result offers "Use for my teaser"); "Face, voice" from 16 and over (the
 *   consent once on this device, the front camera, a 3-2-1 countdown, the face and voice recorded WHILE the clip plays
 *   once, at most 15 s; Retake, Remove, the corner), "Face from 16" greyed under 16; Music (our 6 tracks, or none: heard
 *   with the clip when the sound is on); Sticker (New game, Beat my score, Update, Coming soon, or none).
 * - "Checked before anyone sees it. Gone after 24 hours. 3 a day.", then Share teaser (the sheet's one coral action):
 *   `POST /api/teasers`, then "Checking your teaser…": Activity says when it is live, or why it could not be used.
 * No free text anywhere. Drawn in a portal; every event stops at the sheet (nothing reaches a card under it).
 *
 * Part 3: a third way to fill the clip, "From my phone" (beside "My last run" and "Play to record"): the phone's picker
 * for a video, re-recorded here at 480x854, its first 15 s (`importVideo.ts`; shorter than 3 s: a plain line). Its own
 * sound is kept from 16 (heard with the sound on); under 16 it is taken out. The teaser stays about the picked game.
 */
export const TEASER_MAKER_COPY = {
  title: 'New teaser',
  close: 'Close',
  game: 'Game',
  run: 'My last run',
  playToRecord: 'Play to record',
  noRun: (title: string) => `Play ${title}, then come back with your run.`,
  runLine: (title: string, s: number) => `Your run on ${title}, ${s} s.`,
  fromPhone: 'From my phone',
  importing: 'Getting your video ready…',
  importLine: (s: number, sound: boolean) => (sound ? `Your video, ${s} s, with its sound.` : `Your video, ${s} s. Under 16 its own sound is taken out.`),
  removeVideo: 'Remove video',
  importTapLine: 'One more tap to get your video ready.',
  importTap: 'Get my video ready',
  importProblem: (problem: Exclude<ImportProblem, 'needs-tap'>) =>
    problem === 'short'
      ? 'This video is shorter than 3 seconds. Pick a longer one.'
      : problem === 'too-big'
        ? 'This video came out too big to send. Pick a shorter one.'
        : problem === 'unsupported'
          ? 'This browser can’t get a video ready. Play to record instead.'
          : 'This video could not be read on this phone. Try another one.',
  face: 'Face, voice',
  faceTeen: 'Face from 16',
  faceLine: 'Your face and voice while your run plays.',
  record: 'Record my face',
  music: 'Music',
  noMusic: 'No music',
  sticker: 'Sticker',
  noSticker: 'No sticker',
  teen: 'Under 16: your game or video, and our music only.',
  rules: 'Checked before anyone sees it. Gone after 24 hours. 3 a day.',
  left: (n: number) => (n === 1 ? '1 more teaser today.' : n === 0 ? 'No more teasers today.' : `${n} more teasers today.`),
  share: 'Share teaser',
  sharing: 'Sharing…',
  checking: 'Checking your teaser…',
  checkingLine: 'You’ll see in Activity when it’s live.',
  done: 'Done',
  loading: 'Getting your games…',
  none: 'Teasers are for creators with a published game. Publish one from Create, then come back.',
  unread: 'Your games could not be read right now. Try again.',
  consentTitle: 'Your face and voice',
  consent: 'Your face and voice will be checked before anyone sees them, and shown with your teaser for 24 hours. You can delete it any time.',
  consentYes: 'I understand',
  consentNo: 'Not now',
  opening: 'Opening the camera…',
  recording: 'Recording',
  retake: 'Retake',
  remove: 'Remove face',
  corner: 'Bubble corner',
  corners: { 'top-left': 'Top left', 'top-right': 'Top right', 'bottom-left': 'Bottom left', 'bottom-right': 'Bottom right' } as Record<TeaserCorner, string>,
  sound: 'Sound',
  length: (ms: number) => `0:${String(Math.max(1, Math.round(ms / 1000))).padStart(2, '0')}`,
  camera: (problem: CaptureProblem) =>
    problem === 'denied'
      ? 'The camera is not allowed. Allow it in your browser’s settings, then try again.'
      : problem === 'no-device'
        ? 'No camera was found on this device.'
        : problem === 'unsupported'
          ? 'This browser can’t record your face.'
          : 'The camera did not start. Try again.',
} as const;

/** The device keeps the face and voice consent for teasers (when it was given), so it is asked once. */
export const TEASER_CONSENT_KEY = 'sap:teaser-consent';

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readTeaserConsent(storage: Pick<Storage, 'getItem'> | null = safeStorage()): boolean {
  try {
    return Number(storage?.getItem(TEASER_CONSENT_KEY) ?? 0) > 0;
  } catch {
    return false;
  }
}

export function writeTeaserConsent(storage: Pick<Storage, 'setItem'> | null = safeStorage(), at = Date.now()): void {
  try {
    storage?.setItem(TEASER_CONSENT_KEY, String(at));
  } catch {
    // A private window: asked again next time.
  }
}

/** Where the teaser starts in the clip (s): the worker keeps its last 15 s (`TEASER_OUTPUT.playMs`). */
export const teaserStartS = (clipMs: number): number => Math.max(0, clipMs - TEASER_OUTPUT.playMs) / 1000;

type Tool = 'run' | 'face' | 'music' | 'sticker';
type View = 'loading' | 'none' | 'ready' | 'consent' | 'opening' | 'countdown' | 'recording' | 'importing' | 'posting' | 'checking';

interface Face {
  blob: Blob;
  ms: number;
  url: string;
}

export interface TeaserMakerProps {
  source: TeasersSource;
  account: TeaserAccount;
  /** The game to start on (a result card's), and that run. */
  game?: string;
  clip?: TakenClip;
  /** Tests: the status as read (else `source.status()`). */
  status?: TeaserStatusAnswer | null;
  onClose: () => void;
  /** "Play to record": the game in the Feed (the maker closes). */
  onPlayToRecord: (game: string) => void;
  onPosted: (id: string) => void;
  /** Tests: the camera and the consent's storage. */
  openCamera?: () => Promise<MediaStream | CaptureProblem>;
  record?: typeof recordStream;
  storage?: Storage | null;
  /** Tests: "From my phone"'s session (made in the tap) and its re-record (`importVideo.ts`). */
  prepareImport?: (sound: boolean, file?: Blob | null) => ImportSession;
  importClip?: (session: ImportSession, file: Blob, host: HTMLElement | null) => Promise<ImportAnswer>;
}

const play = (media: HTMLMediaElement | null) => {
  try {
    void media?.play?.()?.catch(() => undefined);
  } catch {
    // jsdom and old browsers.
  }
};

const stop = (event: SyntheticEvent) => event.stopPropagation();

export function TeaserMaker({
  source,
  account,
  game: startGame,
  clip: startClip,
  status: statusProp,
  onClose,
  onPlayToRecord,
  onPosted,
  openCamera = openFrontCamera,
  record = recordStream,
  storage,
  prepareImport: prepare = prepareImport,
  importClip = importVideo,
}: TeaserMakerProps) {
  const titleId = useId();
  const rulesId = useId();
  const [status, setStatus] = useState<TeaserStatusAnswer | null | undefined>(statusProp === undefined ? undefined : statusProp);
  const [game, setGame] = useState<string | null>(startGame ?? null);
  const [tool, setTool] = useState<Tool>('sticker');
  const [sticker, setSticker] = useState<TeaserSticker | null>('new-game');
  const [music, setMusic] = useState<string | null>(null);
  const [view, setView] = useState<View>(statusProp === undefined ? 'loading' : 'ready');
  const [count, setCount] = useState<number>(TEASER_REACTION.countdownS);
  const [face, setFace] = useState<Face | null>(null);
  const [corner, setCorner] = useState<TeaserCorner>('bottom-left');
  const [sound, setSound] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  // Part 3: a video from the phone, re-recorded (it takes the run's place until removed), and one waiting for a tap.
  const [imported, setImported] = useState<TakenClip | null>(null);
  const [waiting, setWaiting] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const importHost = useRef<HTMLDivElement>(null);
  const importing = useRef<ImportSession | null>(null);
  const clipVideo = useRef<HTMLVideoElement>(null);
  const faceVideo = useRef<HTMLVideoElement>(null);
  const track = useRef<HTMLAudioElement>(null);
  const camera = useRef<MediaStream | null>(null);
  const recorder = useRef<{ stop: () => void } | null>(null);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const first = useRef<HTMLButtonElement>(null);
  const live = useRef(true);
  const close = useRef(onClose);
  close.current = onClose;

  // The creator's games and the day's count (the server checks all of it again on the upload).
  useEffect(() => {
    if (statusProp !== undefined) return;
    let on = true;
    source
      .status()
      .then((read) => {
        if (on) setStatus(read);
      })
      .catch(() => {
        if (on) setStatus(null);
      });
    return () => {
      on = false;
    };
  }, [source, statusProp]);
  const games = status?.games ?? [];
  useEffect(() => {
    if (status === undefined) return;
    if (!status || !status.can) {
      setView('none');
      return;
    }
    setView((was) => (was === 'loading' || was === 'none' ? 'ready' : was));
    setGame((was) => (was && status.games.some((g) => g.id === was) ? was : (status.games[0]?.id ?? null)));
  }, [status]);

  const kept = useLastRun(game);
  // The result card's run for its own game first, else this session's last run of the picked game.
  const run = startClip && startGame === game && teaserClipOk(startClip) ? startClip : teaserClipOk(kept) ? kept : null;
  // Part 3: a video from the phone takes the run's place (its first 15 s: the worker keeps them).
  const clip = imported ?? run;
  const title = games.find((g) => g.id === game)?.title ?? '';
  const adult = account.adult && status?.adult !== false;
  const left = status ? Math.max(0, status.limit - status.today) : null;
  const busy = view === 'opening' || view === 'countdown' || view === 'recording' || view === 'importing' || view === 'posting';
  const startS = clip && !imported ? teaserStartS(clip.ms) : 0;

  useEffect(() => {
    live.current = true;
    first.current?.focus({ preventScroll: true });
    const pending = timers.current;
    return () => {
      live.current = false;
      for (const timer of pending) clearTimeout(timer);
      recorder.current?.stop();
      stopStream(camera.current);
      closeImport(importing.current);
    };
  }, []);
  useEffect(() => {
    if (!clip) {
      setClipUrl(null);
      return;
    }
    const url = URL.createObjectURL(clip.blob);
    setClipUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [clip]);
  useEffect(() => () => (face ? URL.revokeObjectURL(face.url) : undefined), [face]);

  // Keys stop at the sheet; Escape closes it when idle.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key !== 'Escape' || busy) return;
      event.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy]);

  // The clip from the teaser's start (its last 15 s), again and again; the face and the track from their start each time.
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
    if (track.current && music) {
      try {
        track.current.currentTime = 0;
      } catch {
        // as above
      }
      play(track.current);
    }
  };
  const onClipEnded = () => {
    if (view === 'recording') recorder.current?.stop();
    else restart();
  };
  useEffect(() => {
    if (music) restart();
    // A new track starts with the clip.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [music]);

  const later = (ms: number, then: () => void) => {
    timers.current.push(setTimeout(then, ms));
  };

  const recordFace = async () => {
    setProblem(null);
    if (!readTeaserConsent(storage === undefined ? safeStorage() : storage)) return setView('consent');
    setView('opening');
    const stream = await openCamera();
    if (!live.current) return stopStream(typeof stream === 'string' ? null : stream);
    if (typeof stream === 'string') {
      setProblem(TEASER_MAKER_COPY.camera(stream));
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
    tick(TEASER_REACTION.countdownS);
  };

  const begin = (stream: MediaStream) => {
    const video = clipVideo.current;
    const took = record(stream, 'face', TEASER_REACTION.maxMs);
    if (typeof took === 'string') {
      stopStream(stream);
      camera.current = null;
      setProblem(TEASER_MAKER_COPY.camera(took));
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
      play(video);
    }
    void took.done.then((made: Recording | null) => {
      recorder.current = null;
      stopStream(stream);
      camera.current = null;
      if (!live.current) return;
      if (video) video.muted = !sound;
      if (!made) {
        setProblem(TEASER_MAKER_COPY.camera('failed'));
        setView('ready');
        return;
      }
      setFace({ blob: made.blob, ms: made.ms, url: URL.createObjectURL(made.blob) });
      setView('ready');
    });
  };

  const consent = (yes: boolean) => {
    if (!yes) return setView('ready');
    writeTeaserConsent(storage === undefined ? safeStorage() : storage);
    void recordFace();
  };

  const removeFace = () => {
    if (face) URL.revokeObjectURL(face.url);
    setFace(null);
  };

  const pickGame = (id: string) => {
    if (id === game) return;
    removeFace();
    setProblem(null);
    setGame(id);
  };

  // Part 3, "From my phone": the session is made IN the tap (Safari plays a video with sound only from a tap), then the
  // phone's picker opens.
  const pickVideo = () => {
    setProblem(null);
    setWaiting(null);
    closeImport(importing.current);
    importing.current = prepare(adult);
    const input = fileInput.current;
    if (!input) return;
    input.value = '';
    input.click();
  };
  const runImport = async (file: File, session: ImportSession) => {
    importing.current = null;
    setWaiting(null);
    setProblem(null);
    setTool('run');
    setView('importing');
    const answer = await importClip(session, file, importHost.current);
    if (!live.current) return;
    setView('ready');
    if (answer.ok) {
      // A face was recorded while another clip played: it goes with it.
      removeFace();
      setImported({ ...answer.clip, sound: adult && answer.clip.sound });
      return;
    }
    if (answer.problem === 'needs-tap') return setWaiting(file);
    setProblem(TEASER_MAKER_COPY.importProblem(answer.problem));
  };
  const onPicked = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    const session = importing.current;
    if (!file) {
      closeImport(session);
      importing.current = null;
      return;
    }
    void runImport(file, session ?? prepare(adult));
  };
  // One more tap (Safari said no without one): the session made again in it, on the file itself.
  const tapToImport = () => {
    if (waiting) void runImport(waiting, prepare(adult, waiting));
  };
  const removeVideo = () => {
    setImported(null);
    setProblem(null);
  };

  const share = async () => {
    if (!clip || !game) return;
    setProblem(null);
    setView('posting');
    const answer = await source.post({
      game,
      sticker,
      music,
      clip: clip.blob,
      clipMs: clip.ms,
      // A face only from 16 and over: under 16 there is no control that makes one, and none is sent.
      ...(adult && face ? { face: { blob: face.blob, ms: face.ms, corner, mirror: true } } : {}),
      // Part 3: a video from the phone; its own sound only from 16 (under 16 none was recorded, and none is claimed).
      ...(imported ? { source: 'import' as const, sound: adult && imported.sound } : {}),
    });
    if (!live.current) return;
    if (!answer.ok) {
      setProblem(teaserPostProblemText(answer.error, imported ? 'import' : 'run'));
      return setView('ready');
    }
    setView('checking');
    onPosted(answer.id);
  };

  const showCamera = view === 'countdown' || view === 'recording';
  const cameraRef = (node: HTMLVideoElement | null) => {
    if (!node || !camera.current || node.srcObject === camera.current) return;
    node.srcObject = camera.current;
    node.muted = true;
    play(node);
  };
  const toolButton = (id: Tool, label: string, icon: ReactNode, testId: string) => (
    <button type="button" className="teaser-make__tool" role="tab" aria-selected={tool === id} aria-controls={`${titleId}-${id}`} disabled={busy} onClick={() => setTool(id)} data-testid={testId}>
      {icon}
      <span>{label}</span>
    </button>
  );
  const usable = view === 'ready' || busy || view === 'consent';

  const sheet = (
    <div
      className="sheet teaser-sheet"
      data-testid="teaser-maker"
      data-view={view}
      data-band={adult ? 'adult' : 'teen'}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={stop}
      onPointerUp={stop}
      onPointerMove={stop}
      onTouchStart={stop}
      onTouchMove={stop}
      onTouchEnd={stop}
      onWheel={stop}
    >
      <section className="teaser-make" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={rulesId}>
        <div className="teaser-make__head">
          <button ref={view === 'none' || view === 'loading' ? first : undefined} type="button" className="teaser-make__close" aria-label={TEASER_MAKER_COPY.close} disabled={busy} onClick={() => close.current()} data-testid="teaser-maker-close">
            <CloseIcon width={24} height={24} strokeWidth={2.4} />
          </button>
          <h2 className="teaser-make__title" id={titleId}>
            {TEASER_MAKER_COPY.title}
          </h2>
          {games.length > 1 ? (
            <label className="teaser-make__game">
              <span className="visually-hidden">{TEASER_MAKER_COPY.game}</span>
              <select value={game ?? ''} disabled={busy || view === 'checking'} onChange={(event) => pickGame(event.target.value)} data-testid="teaser-game">
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </label>
          ) : title ? (
            <span className="teaser-make__game teaser-make__game--one" data-testid="teaser-game">
              {title}
            </span>
          ) : null}
        </div>

        {view === 'loading' ? (
          <p className="teaser-make__note" role="status">
            {TEASER_MAKER_COPY.loading}
          </p>
        ) : view === 'none' ? (
          <p className="teaser-make__note" role="status" data-testid="teaser-none">
            {status === null ? TEASER_MAKER_COPY.unread : TEASER_MAKER_COPY.none}
          </p>
        ) : (
          <>
            <div className="teaser-make__stage" data-testid="teaser-stage" data-source={imported ? 'import' : 'run'}>
              {/* Part 3: the video from the phone plays here while it is re-recorded (importVideo.ts puts it in). */}
              <div ref={importHost} className="teaser-make__import-host" data-on={view === 'importing' || undefined} aria-hidden="true" />
              {view === 'importing' ? (
                <p className="teaser-make__importing" role="status" data-testid="teaser-importing">
                  {TEASER_MAKER_COPY.importing}
                </p>
              ) : waiting && view === 'ready' ? (
                <div className="teaser-make__importing teaser-make__importing--tap" data-testid="teaser-import-wait">
                  <p className="teaser-make__empty-line">{TEASER_MAKER_COPY.importTapLine}</p>
                  <button type="button" className="btn btn--primary" onClick={tapToImport} data-testid="teaser-import-tap">
                    {TEASER_MAKER_COPY.importTap}
                  </button>
                </div>
              ) : null}
              {view === 'importing' ? null : clip ? (
                <>
                  <video
                    ref={clipVideo}
                    className="teaser-make__clip"
                    src={clipUrl ?? undefined}
                    muted={(view !== 'recording' && !sound) || Boolean(imported && !imported.sound)}
                    playsInline
                    autoPlay
                    preload="auto"
                    aria-label={imported ? 'Your video' : `Your run on ${title}`}
                    data-testid="teaser-clip"
                    onLoadedMetadata={restart}
                    onEnded={onClipEnded}
                  />
                  {music ? <audio ref={track} src={teaserMusicUrl(music) ?? undefined} muted={!sound} preload="auto" data-testid="teaser-track" /> : null}
                  <span className="teaser-make__sticker">
                    <TeaserStickerArt sticker={sticker} size="sm" />
                  </span>
                  {showCamera ? <video ref={cameraRef} className="moment__bubble moment__bubble--mirror" data-corner={corner} muted playsInline autoPlay aria-hidden="true" data-testid="teaser-camera" /> : null}
                  {!showCamera && face && adult ? <video ref={faceVideo} className="moment__bubble moment__bubble--mirror" data-corner={corner} src={face.url} muted={!sound} playsInline autoPlay aria-hidden="true" data-testid="teaser-face" /> : null}
                  {view === 'countdown' ? (
                    <span className="moment__count" role="status" aria-live="assertive" data-testid="teaser-count">
                      {count}
                    </span>
                  ) : null}
                  {view === 'recording' ? (
                    <span className="moment__rec" role="status" data-testid="teaser-recording">
                      {TEASER_MAKER_COPY.recording}
                    </span>
                  ) : null}
                  <span className="teaser-make__length" aria-hidden="true">
                    {TEASER_MAKER_COPY.length(Math.min(clip.ms, TEASER_OUTPUT.playMs))}
                  </span>
                  {view === 'ready' || view === 'checking' ? (
                    <button type="button" className="moment__sound teaser-make__sound" aria-pressed={sound} aria-label={TEASER_MAKER_COPY.sound} onClick={() => setSound((was) => !was)}>
                      {sound ? <SoundIcon width={20} height={20} /> : <MutedIcon width={20} height={20} />}
                    </button>
                  ) : null}
                </>
              ) : (
                <div className="teaser-make__empty" data-testid="teaser-no-run">
                  <p className="teaser-make__empty-line">{TEASER_MAKER_COPY.noRun(title)}</p>
                  {game ? (
                    <div className="teaser-make__ways">
                      <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => onPlayToRecord(game)} data-testid="teaser-play-to-record">
                        {TEASER_MAKER_COPY.playToRecord}
                      </button>
                      <button type="button" className="btn btn--ghost" disabled={busy} onClick={pickVideo} data-testid="teaser-import-empty">
                        {TEASER_MAKER_COPY.fromPhone}
                      </button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
            {/* The phone's picker for a video (opened by "From my phone"). */}
            <input ref={fileInput} type="file" accept="video/*" className="visually-hidden" tabIndex={-1} aria-hidden="true" onChange={onPicked} data-testid="teaser-import-input" />

            {view === 'checking' ? (
              <div className="moment__done" role="status" data-testid="teaser-checking">
                <p className="moment__checking">{TEASER_MAKER_COPY.checking}</p>
                <p className="sheet__lead">{TEASER_MAKER_COPY.checkingLine}</p>
                <button ref={first} type="button" className="btn btn--primary teaser-make__share" onClick={() => close.current()}>
                  {TEASER_MAKER_COPY.done}
                </button>
              </div>
            ) : view === 'consent' ? (
              <div className="moment__consent" role="group" aria-label={TEASER_MAKER_COPY.consentTitle} data-testid="teaser-consent">
                <p className="sheet__lead">{TEASER_MAKER_COPY.consent}</p>
                <div className="moment__row">
                  <button ref={first} type="button" className="btn btn--primary" onClick={() => consent(true)} data-testid="teaser-consent-yes">
                    {TEASER_MAKER_COPY.consentYes}
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={() => consent(false)}>
                    {TEASER_MAKER_COPY.consentNo}
                  </button>
                </div>
              </div>
            ) : usable ? (
              <>
                <div className="teaser-make__tools" role="tablist" aria-label={TEASER_MAKER_COPY.title}>
                  {toolButton('run', TEASER_MAKER_COPY.run, <ClipIcon width={20} height={20} />, 'teaser-tool-run')}
                  {adult ? (
                    toolButton('face', TEASER_MAKER_COPY.face, <FaceIcon width={20} height={20} />, 'teaser-tool-face')
                  ) : (
                    <button type="button" className="teaser-make__tool teaser-make__tool--off" role="tab" aria-selected={false} aria-disabled="true" disabled data-testid="teaser-face-teen">
                      <span>{TEASER_MAKER_COPY.faceTeen}</span>
                    </button>
                  )}
                  {toolButton('music', TEASER_MAKER_COPY.music, <MusicIcon width={20} height={20} />, 'teaser-tool-music')}
                  {toolButton('sticker', TEASER_MAKER_COPY.sticker, <StickerIcon width={20} height={20} />, 'teaser-tool-sticker')}
                </div>

                <div className="teaser-make__options" role="tabpanel" id={`${titleId}-${tool}`} data-tool={tool}>
                  {tool === 'run' ? (
                    <div className="teaser-make__run">
                      <p className="teaser-make__line" data-testid="teaser-run-line">
                        {imported
                          ? TEASER_MAKER_COPY.importLine(Math.round(Math.min(imported.ms, TEASER_OUTPUT.playMs) / 1000), imported.sound)
                          : clip
                            ? TEASER_MAKER_COPY.runLine(title, Math.round(Math.min(clip.ms, TEASER_OUTPUT.playMs) / 1000))
                            : TEASER_MAKER_COPY.noRun(title)}
                      </p>
                      <div className="teaser-make__chips">
                        {game ? (
                          <button type="button" className="chip" disabled={busy} onClick={() => onPlayToRecord(game)} data-testid="teaser-record-again">
                            {TEASER_MAKER_COPY.playToRecord}
                          </button>
                        ) : null}
                        <button type="button" className="chip" disabled={busy || !game} onClick={pickVideo} data-testid="teaser-import">
                          {TEASER_MAKER_COPY.fromPhone}
                        </button>
                        {imported ? (
                          <button type="button" className="chip" disabled={busy} onClick={removeVideo} data-testid="teaser-import-remove">
                            {TEASER_MAKER_COPY.removeVideo}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : tool === 'face' && adult ? (
                    face ? (
                      <div className="moment__face" data-testid="teaser-face-controls">
                        <fieldset className="moment__corners" disabled={busy}>
                          <legend className="moment__legend">{TEASER_MAKER_COPY.corner}</legend>
                          {TEASER_CORNERS.map((at) => (
                            <label key={at} className="moment__corner" data-on={at === corner || undefined}>
                              <input type="radio" name={`${titleId}-corner`} value={at} checked={at === corner} onChange={() => setCorner(at)} />
                              <span>{TEASER_MAKER_COPY.corners[at]}</span>
                            </label>
                          ))}
                        </fieldset>
                        <div className="moment__row">
                          <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void recordFace()} data-testid="teaser-retake">
                            {TEASER_MAKER_COPY.retake}
                          </button>
                          <button type="button" className="btn btn--ghost" disabled={busy} onClick={removeFace}>
                            {TEASER_MAKER_COPY.remove}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button type="button" className="btn btn--ghost moment__react" disabled={busy || !clip} aria-describedby={`${titleId}-face`} onClick={() => void recordFace()} data-testid="teaser-record-face">
                        <span>{view === 'opening' ? TEASER_MAKER_COPY.opening : TEASER_MAKER_COPY.record}</span>
                        <span className="moment__line" id={`${titleId}-face`}>
                          {TEASER_MAKER_COPY.faceLine}
                        </span>
                      </button>
                    )
                  ) : tool === 'music' ? (
                    <div className="teaser-make__chips" role="radiogroup" aria-label={TEASER_MAKER_COPY.music}>
                      <button type="button" className="chip" role="radio" aria-checked={music === null} disabled={busy} onClick={() => setMusic(null)} data-testid="teaser-music-none">
                        {TEASER_MAKER_COPY.noMusic}
                      </button>
                      {TEASER_MUSIC.map((t) => (
                        <button key={t.id} type="button" className="chip" role="radio" aria-checked={music === t.id} disabled={busy} onClick={() => setMusic(t.id)} data-testid="teaser-music" data-music={t.id}>
                          {t.name}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="teaser-make__chips" role="radiogroup" aria-label={TEASER_MAKER_COPY.sticker}>
                      {TEASER_STICKERS.map((s) => (
                        <button key={s} type="button" className="chip" role="radio" aria-checked={sticker === s} disabled={busy} onClick={() => setSticker(s)} data-testid="teaser-sticker-chip" data-sticker={s}>
                          {TEASER_STICKER_NAMES[s]}
                        </button>
                      ))}
                      <button type="button" className="chip" role="radio" aria-checked={sticker === null} disabled={busy} onClick={() => setSticker(null)} data-testid="teaser-sticker-none">
                        {TEASER_MAKER_COPY.noSticker}
                      </button>
                    </div>
                  )}
                </div>

                <div className="teaser-make__foot">
                  <p className="teaser-make__rules" id={rulesId}>
                    {adult ? null : (
                      <strong className="teaser-make__teen" data-testid="teaser-teen-line">
                        {TEASER_MAKER_COPY.teen}
                      </strong>
                    )}
                    {TEASER_MAKER_COPY.rules}
                    {/* What is left today, once one was shared ("3 a day" says the rest). */}
                    {left !== null && status && left < status.limit ? ` ${TEASER_MAKER_COPY.left(left)}` : null}
                  </p>
                  {problem ? (
                    <p className="moment__problem" role="alert" data-testid="teaser-problem">
                      {problem}
                    </p>
                  ) : null}
                  <button ref={first} type="button" className="btn btn--primary teaser-make__share" disabled={busy || !clip || !game || left === 0} onClick={() => void share()} data-testid="teaser-share">
                    {view === 'posting' ? TEASER_MAKER_COPY.sharing : TEASER_MAKER_COPY.share}
                  </button>
                </div>
              </>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
  return typeof document === 'undefined' ? sheet : createPortal(sheet, document.body);
}
