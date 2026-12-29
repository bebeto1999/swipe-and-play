import { t as tr, tn } from '@sap/shared/i18n';
import { useEffect, useId, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { commentLength } from '@sap/shared';
import { openCamera as openFrontCamera, recordStream, stopStream, type CaptureProblem, type Recording } from '@sap/shared/capture';
import {
  TEASER_CAPTION_MAX,
  TEASER_CORNERS,
  TEASER_IMPORT,
  TEASER_MUSIC,
  TEASER_OUTPUT,
  TEASER_REACTION,
  TEASER_STICKER_NAMES,
  TEASER_STICKERS,
  TEASERS_PER_DAY,
  normalizeTeaserCaption,
  teaserCaptionProblem,
  teaserMusicUrl,
  teaserStickerNeedsGame,
  type StoryStatusAnswer,
  type TeaserCorner,
  type TeaserSticker,
} from '@sap/shared/teasers';
import type { CatalogEntry } from '../catalog/catalog';
import { freeForSound } from '../media/freeForSound';
import type { TakenClip } from '../game/clip';
import { CameraIcon, ClipIcon, CloseIcon, FaceIcon, FlipIcon, GalleryIcon, MusicIcon, MutedIcon, PlayIcon, SoundIcon, StickerIcon, TagIcon, TextIcon } from '../feed/icons';
import { searchGames } from '../home/homeOrder';
import { useSheetViewport } from '../shell/keyboard';
import { SLOW_SEND_LINE, useSlowSend, whileSending } from '../shell/sending';
import { useHoldBack } from '../shell/sheetBack';
import { TeaserStickerArt } from './TeaserStickerArt';
import { closeImport, importVideo, prepareImport, type ImportAnswer, type ImportProblem, type ImportSession } from './importVideo';
import { appStoryCamera, type CameraFacing, type StoryCamera } from './storyCamera';
import { makeStoryPhoto, takeStoryPhoto, type StoryPhotoAnswer, type StoryPhotoProblem } from './storyPhoto';
import { teaserClipOk, useNewestRun, type TeaserAccount } from './teaserState';
import { STORY_TRIES_TEXT, storyLimitReached, storyLimitText, storyPostProblemText, type TeaserPostAnswer, type TeasersSource } from './teaserSource';

/**
 * Stories (docs/stories.md, the owner's feedback of 2026-12-11: "like an Instagram story, but anyone can publish anything"):
 * the maker, full screen, in place of "New teaser" (which was about one of the creator's own games). No game is needed.
 *
 * Two steps, one screen each:
 * - **Capture.** The app's own camera when it can be used (`storyCamera.ts`): the shutter takes a photo on a tap and
 *   records a video while it is held (3 to 15 s), the other lens is a tap away. Beside it, **Gallery** (the phone's picker,
 *   a photo or a video) and **My last run** (the last run kept in this session, of any game). Where the camera cannot be
 *   used (refused, missing, an insecure page) the stage offers the phone's own camera (two capture inputs) and the gallery
 *   stays: the maker never ends on a dead camera. The permission is asked from a tap ("Turn on the camera"), never by
 *   itself.
 * - **Preview.** What was chosen, whole (a photo is never cropped), with the tools: **Text** (a caption of 80 characters,
 *   16 and over, drawn as text), **Sticker** (six, or none; "Beat my score" needs a tagged game), **Music** (a run or a
 *   video only), **Tag a game** (optional: the account's handy games first, then a search over the catalog; a run's game is
 *   the run's and is not chosen), **Face** (16 and over, with the yes kept on this device, on a run or a video, as before).
 *   Then **Share story**: the screen's one coral action, always on screen (the stage gives way, never the button), and
 *   above the keyboard while the caption is typed (`shell/keyboard.ts`).
 *
 * What is sent (`POST /api/teasers`, docs/stories.md 2.3): a photo the app made small (`storyPhoto.ts`: upright, 1920 at
 * most, a JPEG under 1.5 MB) as `source` `photo`; a video through the import (`importVideo.ts`: 720x1280, its first 15 s)
 * as `source` `import`, its own sound only from 16; a run as before, its game the run's. Each refusal says its own line
 * (`storyPostProblemText`); a caption that did not pass (422) keeps the story so it can be sent again with other words.
 * While it is sent the maker can be closed: the upload goes on, and one that fails then says so in the app's note line.
 *
 * Under 16: no caption, no face, no own sound (the microphone is never asked), and the screen says it plainly: no people
 * in the picture. Five stories a day: the maker says which limit is reached (`today >= limit`, `opens >= opensLimit`).
 * Drawn in a portal; every event stops at the sheet (nothing reaches a card under it).
 */
export const STORY_MAKER_COPY = {
  title: tr('New story'),
  close: tr('Close'),
  change: tr('Change'),
  changeLabel: tr('Choose something else'),
  // The capture step.
  shutter: tr('Take a photo. Hold to record a video.'),
  hint: tr('Tap for a photo. Hold for a video, up to 15 seconds.'),
  hintShooting: tr('Recording. Let go when you are done.'),
  hintOff: tr('Pick a photo or a video for your story.'),
  flip: tr('Flip the camera'),
  gallery: tr('Gallery'),
  lastRun: tr('My last run'),
  cameraAsk: tr('Take a photo or a video for your story.'),
  cameraOn: tr('Turn on the camera'),
  cameraOpening: tr('Opening the camera…'),
  cameraOff: (problem: CaptureProblem) =>
    problem === 'denied'
      ? tr('The camera is not allowed here. Allow it in your browser’s settings, or use your phone’s camera.')
      : problem === 'no-device'
        ? tr('No camera was found here. Use your phone’s camera, or pick from the gallery.')
        : problem === 'unsupported'
          ? tr('This browser can’t show the camera here. Use your phone’s camera, or pick from the gallery.')
          : tr('The camera did not start. Try again, or use your phone’s camera.'),
  cameraRetry: tr('Try the camera again'),
  takePhoto: tr('Take a photo'),
  takeVideo: tr('Record a video'),
  recording: (ms: number) => `0:${String(Math.min(99, Math.floor(ms / 1000))).padStart(2, '0')}`,
  tooShort: tr('Hold the button for at least 3 seconds to record a video.'),
  recordFailed: tr('The camera did not record. Try again.'),
  photoing: tr('Getting your photo ready…'),
  importing: tr('Getting your video ready…'),
  importTapLine: tr('One more tap to get your video ready.'),
  importTap: tr('Get my video ready'),
  importProblem: (problem: Exclude<ImportProblem, 'needs-tap'>) =>
    problem === 'short'
      ? tr('This video is shorter than 3 seconds. Pick a longer one.')
      : problem === 'too-big'
        ? tr('This video came out too big to send. Pick a shorter one.')
        : problem === 'unsupported'
          ? tr('This browser can’t get a video ready. Share a photo instead.')
          : tr('This video could not be read on this phone. Try another one.'),
  photoProblem: (problem: StoryPhotoProblem) =>
    problem === 'shape'
      ? tr('This picture is too narrow for a story. Try another one.')
      : problem === 'too-big'
        ? tr('This picture came out too big to send. Try another one.')
        : problem === 'unsupported'
          ? tr('This browser can’t get a picture ready. Share a video instead.')
          : tr('This picture could not be read on this phone. Try another one.'),
  // The preview step.
  photoLabel: tr('Your photo'),
  videoLabel: tr('Your video'),
  runLabel: (title: string) => tr`Your run on ${title}`,
  tools: tr('Add to your story'),
  text: tr('Text'),
  caption: tr('Caption'),
  captionPlaceholder: tr('Say something…'),
  captionCount: (n: number) => `${n}/${TEASER_CAPTION_MAX}`,
  captionClear: tr('Remove the caption'),
  sticker: tr('Sticker'),
  noSticker: tr('No sticker'),
  stickerNeedsGame: tr('“Beat my score” needs a tagged game.'),
  music: tr('Music'),
  noMusic: tr('No music'),
  tag: tr('Tag a game'),
  tagLine: tr('Optional. A tagged game adds a Play button to your story.'),
  tagged: (title: string) => tr`Tagged: ${title}. Viewers get a Play button.`,
  tagRun: (title: string) => tr`Your run is on ${title}: viewers get its Play button.`,
  tagNone: tr('No game'),
  tagSearch: tr('Search a game'),
  tagNoResults: (query: string) => tr`No games for “${query}”.`,
  tagLoading: tr('Getting the games…'),
  play: (title: string) => tr`Play ${title}`,
  face: tr('Face'),
  faceLine: tr('Your face and voice while it plays.'),
  record: tr('Record my face'),
  teen: tr('Under 16: no people in the picture, please.'),
  teenSound: tr('A video’s own sound is taken out.'),
  rules: (limit: number) => tr`Checked before anyone sees it. Gone after 24 hours. ${limit} a day.`,
  left: (n: number) => tn(n, '1 more story today.', '{n} more stories today.'),
  share: tr('Share story'),
  sharing: tr('Sharing…'),
  notShared: (why: string) => tr`Your story was not shared. ${why}`,
  checking: tr('Checking your story…'),
  checkingLine: tr('You’ll see in Activity when it’s live.'),
  done: tr('Done'),
  loading: tr('One moment…'),
  none: tr('Stories need an account with a name.'),
  unread: tr('Stories could not be read right now. Try again.'),
  again: tr('Try again'),
  consentTitle: tr('Your face and voice'),
  consent: tr('Your face and voice will be checked before anyone sees them, and shown with your story for 24 hours. You can delete it any time.'),
  consentYes: tr('I understand'),
  consentNo: tr('Not now'),
  opening: tr('Opening the camera…'),
  faceRecording: tr('Recording'),
  retake: tr('Retake'),
  remove: tr('Remove face'),
  corner: tr('Bubble corner'),
  corners: { 'top-left': tr('Top left'), 'top-right': tr('Top right'), 'bottom-left': tr('Bottom left'), 'bottom-right': tr('Bottom right') } as Record<TeaserCorner, string>,
  sound: tr('Sound'),
  length: (ms: number) => `0:${String(Math.max(1, Math.round(ms / 1000))).padStart(2, '0')}`,
  camera: (problem: CaptureProblem) =>
    problem === 'denied'
      ? tr('The camera is not allowed. Allow it in your browser’s settings, then try again.')
      : problem === 'no-device'
        ? tr('No camera was found on this device.')
        : problem === 'unsupported'
          ? tr('This browser can’t record your face.')
          : tr('The camera did not start. Try again.'),
} as const;

/** The device keeps the face and voice consent for stories (when it was given), so it is asked once (the key of before). */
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

/** Where a run's story starts in its clip (s): the worker keeps its last 30 s (`TEASER_OUTPUT.playMs`). */
export const teaserStartS = (clipMs: number): number => Math.max(0, clipMs - TEASER_OUTPUT.playMs) / 1000;

/** A press on the shutter longer than this records a video; shorter, it is a photo. */
export const SHUTTER_HOLD_MS = 350;
/** The games a search lists at most (chips under the field). */
export const TAG_RESULTS = 6;

/** A caption as the field keeps it: never over the limit (the last characters typed past it are dropped). */
export function fitCaption(text: string): string {
  let out = text;
  while (out && teaserCaptionProblem(out)) out = [...out].slice(0, -1).join('');
  return out;
}

/** A file the picker gave is a video (by its type, or by its name where the phone gives no type). */
export const isVideoFile = (file: Pick<File, 'type' | 'name'>): boolean => file.type.startsWith('video/') || (!file.type && /\.(mp4|m4v|mov|webm|3gp|mkv)$/i.test(file.name));

type Tool = 'text' | 'sticker' | 'music' | 'tag' | 'face';
type Step = 'capture' | 'preview';
type View = 'loading' | 'none' | 'limit' | 'ready' | 'photoing' | 'importing' | 'consent' | 'opening' | 'countdown' | 'recording' | 'posting' | 'checking';
type Cam = 'idle' | 'ask' | 'opening' | 'live' | 'off';

/** What the story is made of. */
type Media = { kind: 'photo'; blob: Blob; width: number; height: number } | { kind: 'video'; clip: TakenClip } | { kind: 'run'; clip: TakenClip; game: string; title: string };

interface Face {
  blob: Blob;
  ms: number;
  url: string;
}

interface GameTag {
  id: string;
  title: string;
}

export interface StoryMakerProps {
  source: TeasersSource;
  account: TeaserAccount;
  /** A result card's run: its game, that game's title and the clip (the maker opens on the preview). */
  game?: string;
  title?: string;
  clip?: TakenClip;
  /** Tests: the status as read (else `source.status()`). */
  status?: StoryStatusAnswer | null;
  /** The catalog the app holds, for Tag a game's search (read when the tool first opens). */
  games?: () => Promise<readonly CatalogEntry[]>;
  onClose: () => void;
  onPosted: (id: string) => void;
  /** The story was not shared, and the maker was closed while it was still sending: the line for the app to say. */
  onFailed?: (line: string) => void;
  /** Tests: the story camera (the view, the shutter's video). */
  camera?: StoryCamera;
  /** Tests: the photo from the live view, and from a chosen picture (`storyPhoto.ts`). */
  takePhoto?: (video: HTMLVideoElement) => Promise<StoryPhotoAnswer>;
  makePhoto?: (file: Blob) => Promise<StoryPhotoAnswer>;
  /** Tests: the face bubble's camera and recorder, and the consent's storage. */
  openCamera?: () => Promise<MediaStream | CaptureProblem>;
  record?: typeof recordStream;
  storage?: Storage | null;
  /** Tests: a video's session (made in the tap) and its re-record (`importVideo.ts`). */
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

/**
 * The stories on their way, by the file they send (2026-12-28). The maker can be closed meanwhile and the result still offers
 * the same run: sent again unchanged, it waits for the answer of the first, so it is not there twice (and counted twice).
 */
const onTheWay = new Map<Blob, { like: readonly unknown[]; answer: Promise<TeaserPostAnswer> }>();

export function StoryMaker({
  source,
  account,
  game: startGame,
  title: startTitle,
  clip: startClip,
  status: statusProp,
  games: readGames,
  onClose,
  onPosted,
  onFailed,
  camera = appStoryCamera,
  takePhoto = takeStoryPhoto,
  makePhoto = makeStoryPhoto,
  openCamera = openFrontCamera,
  record = recordStream,
  storage,
  prepareImport: prepare = prepareImport,
  importClip = importVideo,
}: StoryMakerProps) {
  const titleId = useId();
  const rulesId = useId();
  const captionId = useId();
  const searchId = useId();
  const panelId = useId();
  const startRun: Media | null = startGame && teaserClipOk(startClip) ? { kind: 'run', clip: startClip, game: startGame, title: startTitle ?? startGame } : null;
  const [status, setStatus] = useState<StoryStatusAnswer | null | undefined>(statusProp === undefined ? undefined : statusProp);
  // A status that was handed in decides the first screen at once (the camera is never opened behind "none" or a limit).
  const [view, setView] = useState<View>(statusProp === undefined ? 'loading' : !statusProp || !statusProp.can ? 'none' : storyLimitReached(statusProp) ? 'limit' : 'ready');
  const [step, setStep] = useState<Step>(startRun ? 'preview' : 'capture');
  const [media, setMedia] = useState<Media | null>(startRun);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool | null>(null);
  const [caption, setCaption] = useState('');
  const [sticker, setSticker] = useState<TeaserSticker | null>(null);
  const [music, setMusic] = useState<string | null>(null);
  const [tag, setTag] = useState<GameTag | null>(null);
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState<readonly CatalogEntry[] | null | undefined>(undefined);
  const [count, setCount] = useState<number>(TEASER_REACTION.countdownS);
  const [face, setFace] = useState<Face | null>(null);
  const [corner, setCorner] = useState<TeaserCorner>('bottom-left');
  const [sound, setSound] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** A daily limit the upload answered with: nothing more goes today. */
  const [blocked, setBlocked] = useState<'limit' | 'tries' | null>(null);
  // The capture step's camera: its state, why it is off, its lens, and a video being recorded (the shutter held).
  const [cam, setCam] = useState<Cam>('idle');
  const [camProblem, setCamProblem] = useState<CaptureProblem>('unsupported');
  const [facing, setFacing] = useState<CameraFacing>('environment');
  const [camTry, setCamTry] = useState(0);
  const [shotMs, setShotMs] = useState<number | null>(null);
  // A video the browser wants one more tap for (Safari), kept until that tap.
  const [waiting, setWaiting] = useState<Blob | null>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const captionInput = useRef<HTMLInputElement>(null);
  const importHost = useRef<HTMLDivElement>(null);
  const importing = useRef<ImportSession | null>(null);
  const camVideo = useRef<HTMLVideoElement>(null);
  const camStream = useRef<MediaStream | null>(null);
  /** The camera was opened once from a tap (or was already allowed): it opens by itself from then on. */
  const camAllowed = useRef(false);
  const shot = useRef<{ stop: () => void } | null>(null);
  const hold = useRef<{ timer: ReturnType<typeof setTimeout> | null } | null>(null);
  const clipVideo = useRef<HTMLVideoElement>(null);
  const faceVideo = useRef<HTMLVideoElement>(null);
  const track = useRef<HTMLAudioElement>(null);
  const faceCamera = useRef<MediaStream | null>(null);
  const recorder = useRef<{ stop: () => void } | null>(null);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const first = useRef<HTMLButtonElement>(null);
  const doneButton = useRef<HTMLButtonElement>(null);
  const live = useRef(true);
  /** The story whose answer was lost: it may be in all the same, and is looked for before it is sent again. */
  const unsure = useRef<Media | null>(null);
  /** The stories already there, by the last read of them. */
  const known = useRef<Set<string> | null>(null);
  const [tries, setTries] = useState(0);
  const close = useRef(onClose);
  close.current = onClose;
  const { style: viewportStyle, keyboard } = useSheetViewport();

  // Whether the account may post, the handy tags and the day's counts (the server checks all of it again on the upload).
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
  }, [source, statusProp, tries]);
  const readAgain = () => {
    setStatus(undefined);
    setView('loading');
    setTries((n) => n + 1);
  };
  const reached = blocked ?? storyLimitReached(status);
  useEffect(() => {
    if (status === undefined) return;
    if (!status || !status.can) return setView('none');
    if (storyLimitReached(status)) return setView((was) => (was === 'checking' ? was : 'limit'));
    setView((was) => (was === 'loading' || was === 'none' || was === 'limit' ? 'ready' : was));
  }, [status]);

  const kept = useNewestRun();
  const lastRun = kept && teaserClipOk(kept.clip) ? kept : null;
  const adult = account.adult && status?.adult !== false;
  const shooting = shotMs !== null;
  const busy = view === 'photoing' || view === 'importing' || view === 'opening' || view === 'countdown' || view === 'recording' || view === 'posting' || shooting;
  // An upload goes on without the maker: only what the camera or this screen is busy with keeps it open.
  const locked = busy && view !== 'posting';
  useHoldBack(locked);
  const slow = useSlowSend(view === 'posting');
  const clip = media && media.kind !== 'photo' ? media.clip : null;
  const isRun = media?.kind === 'run';
  const game: GameTag | null = media?.kind === 'run' ? { id: media.game, title: media.title } : tag;
  const startS = clip && isRun ? teaserStartS(clip.ms) : 0;
  const shown = normalizeTeaserCaption(caption);
  const left = status ? Math.max(0, status.limit - status.today) : null;

  useEffect(() => {
    live.current = true;
    first.current?.focus({ preventScroll: true });
    const pending = timers.current;
    return () => {
      live.current = false;
      for (const timer of pending) clearTimeout(timer);
      if (hold.current?.timer) clearTimeout(hold.current.timer);
      shot.current?.stop();
      recorder.current?.stop();
      stopStream(faceCamera.current);
      stopStream(camStream.current);
      closeImport(importing.current);
    };
  }, []);
  // The chosen picture or clip as an address (made and revoked by one effect: React's double run in development).
  useEffect(() => {
    const blob = media ? (media.kind === 'photo' ? media.blob : media.clip.blob) : null;
    if (!blob) {
      setMediaUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    setMediaUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [media]);
  useEffect(() => () => (face ? URL.revokeObjectURL(face.url) : undefined), [face]);
  // A sticker about a score goes with the game it was on.
  const tagged = game !== null;
  useEffect(() => {
    if (!tagged && teaserStickerNeedsGame(sticker)) setSticker(null);
  }, [tagged, sticker]);
  useEffect(() => {
    if (view === 'checking') doneButton.current?.focus({ preventScroll: true });
  }, [view]);

  // Keys stop at the sheet; Escape closes it, but not while it records or prepares.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key !== 'Escape' || locked) return;
      event.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [locked]);

  // ---------- the capture step's camera ----------

  const wantCamera = step === 'capture' && (view === 'ready' || view === 'photoing') && waiting === null;
  useEffect(() => {
    if (!wantCamera) return;
    let on = true;
    const start = async () => {
      setCam('opening');
      // The microphone only from 16: under 16 a video's own sound is never recorded.
      const stream = await camera.open(facing, adult);
      if (!on) return stopStream(typeof stream === 'string' ? null : stream);
      if (typeof stream === 'string') {
        setCamProblem(stream);
        setCam('off');
        return;
      }
      camAllowed.current = true;
      camStream.current = stream;
      setCam('live');
    };
    void (async () => {
      if (camAllowed.current) return start();
      const allowed = await camera.permission().catch(() => 'prompt' as const);
      if (!on) return;
      if (allowed === 'granted') return start();
      if (allowed === 'prompt') return setCam('ask');
      setCamProblem(allowed === 'denied' ? 'denied' : 'unsupported');
      setCam('off');
    })();
    return () => {
      on = false;
      stopStream(camStream.current);
      camStream.current = null;
      setCam('idle');
    };
    // The camera object and the band are the screen's own; `camTry`: "Turn on the camera" and "Try again" ask anew.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantCamera, facing, camTry]);
  const cameraRef = (node: HTMLVideoElement | null) => {
    camVideo.current = node;
    if (!node || !camStream.current || node.srcObject === camStream.current) return;
    node.srcObject = camStream.current;
    node.muted = true;
    play(node);
  };
  const turnOnCamera = () => {
    setProblem(null);
    camAllowed.current = true;
    setCamTry((n) => n + 1);
  };

  const showPhoto = (answer: StoryPhotoAnswer) => {
    if (!live.current) return;
    setView('ready');
    if (!answer.ok) return setProblem(STORY_MAKER_COPY.photoProblem(answer.problem));
    setMedia({ kind: 'photo', blob: answer.photo.blob, width: answer.photo.width, height: answer.photo.height });
    setStep('preview');
  };
  /** The shutter's tap: the live view's frame. */
  const snap = async () => {
    const video = camVideo.current;
    if (cam !== 'live' || !video || busy) return;
    setProblem(null);
    setView('photoing');
    showPhoto(await takePhoto(video).catch((): StoryPhotoAnswer => ({ ok: false, problem: 'unreadable' })));
  };
  /** The shutter held: the camera recorded until it is let go (or 15 s), then re-recorded small like a gallery video. */
  const startShot = () => {
    const stream = camStream.current;
    if (cam !== 'live' || !stream || shot.current) return;
    setProblem(null);
    const took = camera.record(stream, TEASER_IMPORT.maxMs);
    if (typeof took === 'string') return setProblem(STORY_MAKER_COPY.recordFailed);
    shot.current = took;
    const began = performance.now();
    setShotMs(0);
    const ticker = setInterval(() => setShotMs(performance.now() - began), 200);
    void took.done.then((made: Recording | null) => {
      clearInterval(ticker);
      shot.current = null;
      hold.current = null;
      if (!live.current) return;
      setShotMs(null);
      if (!made) return setProblem(STORY_MAKER_COPY.recordFailed);
      if (made.ms < TEASER_IMPORT.minMs) return setProblem(STORY_MAKER_COPY.tooShort);
      void runImport(made.blob, prepare(adult));
    });
  };
  const onShutterDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (cam !== 'live' || busy || hold.current) return;
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // No capture: the release on the button still ends it.
    }
    const press: { timer: ReturnType<typeof setTimeout> | null } = { timer: null };
    press.timer = setTimeout(() => {
      press.timer = null;
      startShot();
    }, SHUTTER_HOLD_MS);
    hold.current = press;
  };
  const onShutterUp = (snapIt: boolean) => {
    const press = hold.current;
    hold.current = null;
    if (!press) return;
    if (press.timer) {
      // Let go before the hold: a photo (a cancelled press is nothing).
      clearTimeout(press.timer);
      if (snapIt) void snap();
      return;
    }
    shot.current?.stop();
  };

  // ---------- the gallery, the phone's own camera, a video's re-record ----------

  // A video's session is made IN the tap (Safari plays a video with sound only from a tap), then the phone's picker opens.
  const openPicker = (input: HTMLInputElement | null, video = true) => {
    setProblem(null);
    setWaiting(null);
    closeImport(importing.current);
    importing.current = video ? prepare(adult) : null;
    if (!input) return;
    input.value = '';
    input.click();
  };
  const runImport = async (file: Blob, session: ImportSession) => {
    importing.current = null;
    setWaiting(null);
    setProblem(null);
    setStep('capture');
    setView('importing');
    const answer = await importClip(session, file, importHost.current);
    if (!live.current) return;
    setView('ready');
    if (answer.ok) {
      // Its own sound only from 16 (under 16 none was recorded, and none is claimed).
      setMedia({ kind: 'video', clip: { ...answer.clip, sound: adult && answer.clip.sound } });
      setStep('preview');
      return;
    }
    if (answer.problem === 'needs-tap') return setWaiting(file);
    setProblem(STORY_MAKER_COPY.importProblem(answer.problem));
  };
  const onPicked = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    const session = importing.current;
    if (!file) {
      closeImport(session);
      importing.current = null;
      return;
    }
    if (isVideoFile(file)) return void runImport(file, session ?? prepare(adult));
    closeImport(session);
    importing.current = null;
    setProblem(null);
    setView('photoing');
    void makePhoto(file)
      .catch((): StoryPhotoAnswer => ({ ok: false, problem: 'unreadable' }))
      .then(showPhoto);
  };
  // One more tap (Safari said no without one): the session made again in it, on the file itself.
  const tapToImport = () => {
    if (waiting) void runImport(waiting, prepare(adult, waiting));
  };
  const pickLastRun = () => {
    if (!lastRun) return;
    setProblem(null);
    setMedia({ kind: 'run', clip: lastRun.clip, game: lastRun.game, title: lastRun.title });
    setStep('preview');
  };
  /** Back to the capture step: what was chosen goes, and a face recorded over it. */
  const change = () => {
    removeFace();
    setProblem(null);
    setTool(null);
    setMedia(null);
    setStep('capture');
  };

  // ---------- the preview: the clip on a loop, the face bubble ----------

  // The clip from the story's start (a run: its last 30 s), again and again; the face and the track from their start each time.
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
    freeForSound(clipVideo.current);
    setView('opening');
    const stream = await openCamera();
    if (!live.current) return stopStream(typeof stream === 'string' ? null : stream);
    if (typeof stream === 'string') {
      setProblem(STORY_MAKER_COPY.camera(stream));
      return setView('ready');
    }
    faceCamera.current = stream;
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
      faceCamera.current = null;
      setProblem(STORY_MAKER_COPY.camera(took));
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
      faceCamera.current = null;
      if (!live.current) return;
      if (video) video.muted = !sound;
      if (!made) {
        setProblem(STORY_MAKER_COPY.camera('failed'));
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

  function removeFace() {
    if (face) URL.revokeObjectURL(face.url);
    setFace(null);
  }

  // ---------- the tools ----------

  const openTool = (id: Tool) => {
    setTool((was) => (was === id ? null : id));
    // Tag a game: the catalog the app holds, read once.
    if (id === 'tag' && catalog === undefined && readGames) {
      setCatalog(null);
      readGames()
        .then((list) => {
          if (live.current) setCatalog(list);
        })
        .catch(() => {
          if (live.current) setCatalog([]);
        });
    }
  };
  useEffect(() => {
    if (tool === 'text') captionInput.current?.focus({ preventScroll: true });
  }, [tool]);
  const shortlist = status?.games ?? [];
  const found = query.trim() && catalog ? searchGames(catalog, query, TAG_RESULTS).map((entry) => ({ id: entry.id, title: entry.title })) : [];
  const pickTag = (next: GameTag | null) => {
    setProblem(null);
    setTag(next);
  };

  // ---------- sharing ----------

  /** A story like this one that was not there at the last read: its id, null (none), or undefined when it cannot be read. */
  const lookForIt = async (sent: Media): Promise<string | null | undefined> => {
    const read = await source.status().catch(() => null);
    if (!read) return undefined;
    const before = known.current ?? new Set(status?.recent.map((row) => row.id));
    known.current = new Set([...before, ...read.recent.map((row) => row.id)]);
    return read.recent.find((row) => !before.has(row.id) && row.kind === (sent.kind === 'photo' ? 'photo' : 'video') && row.game === (game?.id ?? null))?.id ?? null;
  };
  /** Sends it, once: when an answer is lost on the way the story may be in all the same, so it is looked for first. */
  const send = async (sent: Media): Promise<TeaserPostAnswer> => {
    if (unsure.current) {
      const id = await lookForIt(sent);
      if (id === undefined) return { ok: false, error: 'unavailable' };
      const same = unsure.current === sent;
      unsure.current = null;
      if (id && same) return { ok: true, id, status: 'queued' };
    }
    const answer = await upload(sent);
    if (answer.ok || answer.error !== 'unavailable') return answer;
    const id = await lookForIt(sent);
    if (id) return { ok: true, id, status: 'queued' };
    unsure.current = sent;
    return answer;
  };
  const upload = (media: Media): Promise<TeaserPostAnswer> => {
    const words = adult && shown ? { caption: shown } : {};
    const file = media.kind === 'photo' ? media.blob : media.clip.blob;
    const like = [game?.id ?? null, sticker, music, words.caption, face?.blob, corner];
    const same = onTheWay.get(file);
    if (same && same.like.every((value, i) => value === like[i])) return same.answer;
    const answer = source.post(
      media.kind === 'photo'
        ? { game: game?.id ?? null, sticker, music: null, photo: media.blob, source: 'photo', ...words }
        : {
            game: game?.id ?? null,
            sticker,
            music,
            clip: media.clip.blob,
            clipMs: media.clip.ms,
            // A face only from 16 and over: under 16 there is no control that makes one, and none is sent.
            ...(adult && face ? { face: { blob: face.blob, ms: face.ms, corner, mirror: true } } : {}),
            // A video from the camera or the gallery: its own sound only from 16.
            ...(media.kind === 'video' ? { source: 'import' as const, sound: adult && media.clip.sound } : {}),
            ...words,
          },
    );
    const sent = { like, answer };
    onTheWay.set(file, sent);
    const over = () => void (onTheWay.get(file) === sent && onTheWay.delete(file));
    answer.then(over, over);
    return answer;
  };
  const share = async () => {
    if (!media || reached) return;
    setProblem(null);
    setView('posting');
    const answer = await whileSending(send(media));
    const line = answer.ok ? '' : storyPostProblemText(answer.error, { kind: media.kind === 'photo' ? 'photo' : 'video', why: answer.why, limit: status?.limit });
    // The maker may be gone by now: the app still hears how it went.
    if (answer.ok) onPosted(answer.id);
    else if (!live.current) onFailed?.(STORY_MAKER_COPY.notShared(line));
    if (!live.current) return;
    if (!answer.ok) {
      setProblem(line);
      if (answer.error === 'limit' || answer.error === 'tries') setBlocked(answer.error);
      // A caption that did not pass: nothing was stored, the story stays, the words are right there to change.
      if (answer.error === 'caption' || answer.error === 'caption-long') setTool('text');
      return setView('ready');
    }
    setView('checking');
  };

  const recordingFace = view === 'countdown' || view === 'recording';
  const faceCameraRef = (node: HTMLVideoElement | null) => {
    if (!node || !faceCamera.current || node.srcObject === faceCamera.current) return;
    node.srcObject = faceCamera.current;
    node.muted = true;
    play(node);
  };
  const toolButton = (id: Tool, label: string, icon: ReactNode, set: boolean) => (
    <button type="button" className="story-make__tool" aria-expanded={tool === id} aria-controls={tool === id ? panelId : undefined} data-set={set ? 'true' : undefined} disabled={busy} onClick={() => openTool(id)} data-testid={`story-tool-${id}`}>
      {icon}
      <span>{label}</span>
    </button>
  );
  const limitLine = reached === 'limit' ? storyLimitText(status?.limit) : reached === 'tries' ? STORY_TRIES_TEXT : null;
  const idle = view === 'ready' && !shooting;

  const sheet = (
    <div
      className="sheet story-sheet"
      data-testid="story-maker"
      data-view={view}
      data-step={step}
      data-band={adult ? 'adult' : 'teen'}
      data-keyboard={keyboard ? 'open' : undefined}
      style={viewportStyle}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={stop}
      onPointerUp={stop}
      onPointerMove={stop}
      onTouchStart={stop}
      onTouchMove={stop}
      onTouchEnd={stop}
      onWheel={stop}
    >
      <section className="story-make" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={step === 'preview' && view !== 'checking' ? rulesId : undefined}>
        <div className="story-make__head">
          <button ref={first} type="button" className="story-make__icon" aria-label={STORY_MAKER_COPY.close} disabled={locked} onClick={() => close.current()} data-testid="story-close">
            <CloseIcon width={24} height={24} strokeWidth={2.4} />
          </button>
          <h2 className="story-make__title" id={titleId}>
            {STORY_MAKER_COPY.title}
          </h2>
          {step === 'capture' && cam === 'live' ? (
            <button type="button" className="story-make__icon" aria-label={STORY_MAKER_COPY.flip} disabled={busy} onClick={() => setFacing((was) => (was === 'user' ? 'environment' : 'user'))} data-testid="story-flip">
              <FlipIcon width={22} height={22} />
            </button>
          ) : step === 'preview' && (view === 'ready' || view === 'posting') ? (
            <button type="button" className="story-make__change" aria-label={STORY_MAKER_COPY.changeLabel} disabled={busy} onClick={change} data-testid="story-change">
              {STORY_MAKER_COPY.change}
            </button>
          ) : (
            <span aria-hidden="true" />
          )}
        </div>

        {view === 'loading' ? (
          <p className="story-make__note" role="status">
            {STORY_MAKER_COPY.loading}
          </p>
        ) : view === 'none' ? (
          <div className="story-make__note" role="status" data-testid="story-none">
            <p className="story-make__note-line">{status === null ? STORY_MAKER_COPY.unread : STORY_MAKER_COPY.none}</p>
            {status === null ? (
              <button type="button" className="btn btn--ghost story-make__wide" onClick={readAgain} data-testid="story-again">
                {STORY_MAKER_COPY.again}
              </button>
            ) : null}
          </div>
        ) : view === 'limit' ? (
          <div className="story-make__note" role="status" data-testid="story-limit" data-limit={reached ?? undefined}>
            <p className="story-make__note-line">{limitLine}</p>
            <button type="button" className="btn btn--ghost story-make__wide" onClick={() => close.current()}>
              {STORY_MAKER_COPY.close}
            </button>
          </div>
        ) : step === 'capture' ? (
          <>
            <div className="story-make__stage story-make__stage--capture" data-testid="story-stage" data-camera={cam} data-recording={shooting ? 'true' : undefined}>
              {cam === 'live' || cam === 'opening' ? <video ref={cameraRef} className="story-make__camera" data-facing={facing} muted playsInline autoPlay aria-hidden="true" data-testid="story-camera" /> : null}
              {/* A video plays here while it is re-recorded (importVideo.ts puts it in). */}
              <div ref={importHost} className="story-make__import-host" data-on={view === 'importing' || undefined} aria-hidden="true" />
              {adult ? null : (
                <p className="story-make__teen-pill" data-testid="story-teen-line">
                  {STORY_MAKER_COPY.teen} {STORY_MAKER_COPY.teenSound}
                </p>
              )}
              {shooting ? (
                <span className="moment__rec story-make__rec" role="status" data-testid="story-recording">
                  {STORY_MAKER_COPY.recording(shotMs ?? 0)}
                </span>
              ) : null}
              {view === 'importing' ? (
                <p className="story-make__busy" role="status" data-testid="story-importing">
                  {STORY_MAKER_COPY.importing}
                </p>
              ) : view === 'photoing' ? (
                <p className="story-make__busy" role="status" data-testid="story-photoing">
                  {STORY_MAKER_COPY.photoing}
                </p>
              ) : waiting ? (
                <div className="story-make__panel" data-testid="story-import-wait">
                  <p className="story-make__panel-line">{STORY_MAKER_COPY.importTapLine}</p>
                  <button type="button" className="btn btn--primary" onClick={tapToImport} data-testid="story-import-tap">
                    {STORY_MAKER_COPY.importTap}
                  </button>
                </div>
              ) : cam === 'ask' ? (
                <div className="story-make__panel" data-testid="story-camera-ask">
                  <CameraIcon width={32} height={32} />
                  <p className="story-make__panel-line">{STORY_MAKER_COPY.cameraAsk}</p>
                  <button type="button" className="btn btn--primary" onClick={turnOnCamera} data-testid="story-camera-on">
                    {STORY_MAKER_COPY.cameraOn}
                  </button>
                </div>
              ) : cam === 'off' ? (
                <div className="story-make__panel" data-testid="story-camera-off" data-problem={camProblem}>
                  <p className="story-make__panel-line">{STORY_MAKER_COPY.cameraOff(camProblem)}</p>
                  <div className="story-make__panel-row">
                    <button type="button" className="btn btn--ghost" onClick={() => openPicker(photoInput.current, false)} data-testid="story-take-photo">
                      {STORY_MAKER_COPY.takePhoto}
                    </button>
                    <button type="button" className="btn btn--ghost" onClick={() => openPicker(videoInput.current)} data-testid="story-take-video">
                      {STORY_MAKER_COPY.takeVideo}
                    </button>
                  </div>
                  {camProblem === 'failed' ? (
                    <button type="button" className="story-make__link" onClick={turnOnCamera} data-testid="story-camera-retry">
                      {STORY_MAKER_COPY.cameraRetry}
                    </button>
                  ) : null}
                </div>
              ) : cam === 'opening' ? (
                <p className="story-make__busy" role="status">
                  {STORY_MAKER_COPY.cameraOpening}
                </p>
              ) : null}

              {/* The ways in, on the stage's foot: the gallery, the shutter (the app's camera), the last run. */}
              <div className="story-make__ways">
                <button type="button" className="story-make__way" disabled={!idle} onClick={() => openPicker(galleryInput.current)} data-testid="story-gallery">
                  <GalleryIcon width={22} height={22} />
                  <span>{STORY_MAKER_COPY.gallery}</span>
                </button>
                {cam === 'live' ? (
                  <button
                    type="button"
                    className="story-make__shutter"
                    aria-label={STORY_MAKER_COPY.shutter}
                    disabled={view !== 'ready'}
                    data-recording={shooting ? 'true' : undefined}
                    data-testid="story-shutter"
                    onPointerDown={onShutterDown}
                    onPointerUp={() => onShutterUp(true)}
                    onPointerCancel={() => onShutterUp(false)}
                    onLostPointerCapture={() => onShutterUp(false)}
                    onContextMenu={(event) => event.preventDefault()}
                    // The keyboard's and a screen reader's press (a pointer's is the pair above): a photo.
                    onClick={(event) => (event.detail === 0 ? void snap() : undefined)}
                  >
                    <span className="story-make__shutter-dot" />
                  </button>
                ) : (
                  <span className="story-make__shutter-gap" aria-hidden="true" />
                )}
                {lastRun ? (
                  <button type="button" className="story-make__way" disabled={!idle} onClick={pickLastRun} data-testid="story-last-run">
                    <ClipIcon width={22} height={22} />
                    <span>{STORY_MAKER_COPY.lastRun}</span>
                  </button>
                ) : (
                  <span className="story-make__way story-make__way--none" aria-hidden="true" />
                )}
              </div>
            </div>
            {/* The phone's pickers: the gallery (a photo or a video), and its own camera where the app's cannot be used. */}
            <input ref={galleryInput} type="file" accept="image/*,video/*" className="visually-hidden" tabIndex={-1} aria-hidden="true" onChange={onPicked} data-testid="story-gallery-input" />
            <input ref={photoInput} type="file" accept="image/*" capture="environment" className="visually-hidden" tabIndex={-1} aria-hidden="true" onChange={onPicked} data-testid="story-photo-input" />
            <input ref={videoInput} type="file" accept="video/*" capture="environment" className="visually-hidden" tabIndex={-1} aria-hidden="true" onChange={onPicked} data-testid="story-video-input" />
            <div className="story-make__foot story-make__foot--capture">
              {problem ? (
                <p className="moment__problem" role="alert" data-testid="story-problem">
                  {problem}
                </p>
              ) : (
                <p className="story-make__hint">{shooting ? STORY_MAKER_COPY.hintShooting : cam === 'live' ? STORY_MAKER_COPY.hint : STORY_MAKER_COPY.hintOff}</p>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="story-make__stage story-make__stage--preview" data-testid="story-stage" data-kind={media?.kind}>
              {/* A photo fills the stage, whole; a clip keeps its 9:16 box (the bubble's corners are the video's). */}
              <div className="story-make__frame" data-kind={media?.kind}>
                {media?.kind === 'photo' ? (
                  <img className="story-make__photo" src={mediaUrl ?? undefined} alt={STORY_MAKER_COPY.photoLabel} draggable={false} data-testid="story-photo" />
                ) : clip ? (
                  <>
                    <video
                      ref={clipVideo}
                      className="story-make__clip"
                      src={mediaUrl ?? undefined}
                      muted={(view !== 'recording' && !sound) || (media?.kind === 'video' && !clip.sound)}
                      playsInline
                      autoPlay
                      preload="auto"
                      aria-label={media?.kind === 'run' ? STORY_MAKER_COPY.runLabel(media.title) : STORY_MAKER_COPY.videoLabel}
                      data-testid="story-clip"
                      onLoadedMetadata={restart}
                      onEnded={onClipEnded}
                    />
                    {music ? <audio ref={track} src={teaserMusicUrl(music) ?? undefined} muted={!sound} loop preload="auto" data-testid="story-track" /> : null}
                    {recordingFace ? <video ref={faceCameraRef} className="moment__bubble moment__bubble--mirror" data-corner={corner} muted playsInline autoPlay aria-hidden="true" data-testid="story-face-camera" /> : null}
                    {!recordingFace && face && adult ? <video ref={faceVideo} className="moment__bubble moment__bubble--mirror" data-corner={corner} src={face.url} muted={!sound} playsInline autoPlay aria-hidden="true" data-testid="story-face" /> : null}
                    {view === 'countdown' ? (
                      <span className="moment__count" role="status" aria-live="assertive" data-testid="story-count">
                        {count}
                      </span>
                    ) : null}
                    {view === 'recording' ? (
                      <span className="moment__rec" role="status" data-testid="story-face-recording">
                        {STORY_MAKER_COPY.faceRecording}
                      </span>
                    ) : null}
                    <span className="story-make__length" aria-hidden="true">
                      {STORY_MAKER_COPY.length(Math.min(clip.ms, TEASER_OUTPUT.playMs))}
                    </span>
                    {view === 'ready' || view === 'checking' ? (
                      <button type="button" className="moment__sound story-make__sound" aria-pressed={sound} aria-label={STORY_MAKER_COPY.sound} onClick={() => setSound((was) => !was)} data-testid="story-sound">
                        {sound ? <SoundIcon width={20} height={20} /> : <MutedIcon width={20} height={20} />}
                      </button>
                    ) : null}
                  </>
                ) : null}
                {/* Drawn over the story as the viewer draws them: the sticker, the caption (plain text), the game's Play. */}
                <span className="story-make__sticker">
                  <TeaserStickerArt sticker={sticker} size="sm" />
                </span>
                <div className="story-make__over">
                  {adult && shown ? (
                    <p className="story-caption story-caption--sm" data-testid="story-caption">
                      {shown}
                    </p>
                  ) : null}
                  {game ? (
                    <span className="story-make__play" data-testid="story-play-tag">
                      <PlayIcon width={12} height={12} />
                      <span className="story-make__play-words">{STORY_MAKER_COPY.play(game.title)}</span>
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {view === 'checking' ? (
              <div className="moment__done story-make__done" role="status" data-testid="story-checking">
                <p className="moment__checking">{STORY_MAKER_COPY.checking}</p>
                <p className="sheet__lead">{STORY_MAKER_COPY.checkingLine}</p>
                <button ref={doneButton} type="button" className="btn btn--primary story-make__wide" onClick={() => close.current()}>
                  {STORY_MAKER_COPY.done}
                </button>
              </div>
            ) : view === 'consent' ? (
              <div className="moment__consent" role="group" aria-label={STORY_MAKER_COPY.consentTitle} data-testid="story-consent">
                <p className="sheet__lead">{STORY_MAKER_COPY.consent}</p>
                <div className="moment__row">
                  <button type="button" className="btn btn--primary" onClick={() => consent(true)} data-testid="story-consent-yes">
                    {STORY_MAKER_COPY.consentYes}
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={() => consent(false)}>
                    {STORY_MAKER_COPY.consentNo}
                  </button>
                </div>
              </div>
            ) : (
              <div className="story-make__dock">
                <div className="story-make__tools" role="group" aria-label={STORY_MAKER_COPY.tools}>
                  {/* 16 and over only: under 16 there is no caption field and no face control at all. */}
                  {adult ? toolButton('text', STORY_MAKER_COPY.text, <TextIcon width={20} height={20} />, shown !== '') : null}
                  {toolButton('sticker', STORY_MAKER_COPY.sticker, <StickerIcon width={20} height={20} />, sticker !== null)}
                  {clip ? toolButton('music', STORY_MAKER_COPY.music, <MusicIcon width={20} height={20} />, music !== null) : null}
                  {toolButton('tag', STORY_MAKER_COPY.tag, <TagIcon width={20} height={20} />, game !== null)}
                  {adult && clip ? toolButton('face', STORY_MAKER_COPY.face, <FaceIcon width={20} height={20} />, face !== null) : null}
                </div>

                {tool ? (
                  <div className="story-make__options" id={panelId} role="group" aria-label={tool === 'text' ? STORY_MAKER_COPY.caption : tool === 'sticker' ? STORY_MAKER_COPY.sticker : tool === 'music' ? STORY_MAKER_COPY.music : tool === 'tag' ? STORY_MAKER_COPY.tag : STORY_MAKER_COPY.face} data-tool={tool} data-testid="story-options">
                    {tool === 'text' && adult ? (
                      // A form, so the keyboard's Done puts it away (keys stop at the sheet: a key handler here would not hear it).
                      <form
                        className="story-make__field"
                        onSubmit={(event) => {
                          event.preventDefault();
                          captionInput.current?.blur();
                        }}
                      >
                        <label className="visually-hidden" htmlFor={captionId}>
                          {STORY_MAKER_COPY.caption}
                        </label>
                        <input
                          ref={captionInput}
                          id={captionId}
                          className="story-make__input"
                          type="text"
                          value={caption}
                          placeholder={STORY_MAKER_COPY.captionPlaceholder}
                          autoComplete="off"
                          enterKeyHint="done"
                          disabled={busy}
                          aria-describedby={`${captionId}-count`}
                          onChange={(event) => {
                            setProblem(null);
                            setCaption(fitCaption(event.target.value));
                          }}
                          data-testid="story-caption-input"
                        />
                        <span className="story-make__count" id={`${captionId}-count`} data-full={commentLength(shown) >= TEASER_CAPTION_MAX ? 'true' : undefined} data-testid="story-caption-count">
                          {STORY_MAKER_COPY.captionCount(commentLength(shown))}
                        </span>
                        {caption ? (
                          <button type="button" className="story-make__clear" aria-label={STORY_MAKER_COPY.captionClear} disabled={busy} onClick={() => setCaption('')}>
                            <CloseIcon width={18} height={18} strokeWidth={2.4} />
                          </button>
                        ) : null}
                      </form>
                    ) : tool === 'sticker' ? (
                      <>
                        <div className="story-make__chips" role="radiogroup" aria-label={STORY_MAKER_COPY.sticker}>
                          <button type="button" className="chip" role="radio" aria-checked={sticker === null} disabled={busy} onClick={() => setSticker(null)} data-testid="story-sticker-none">
                            {STORY_MAKER_COPY.noSticker}
                          </button>
                          {TEASER_STICKERS.map((s) => (
                            <button key={s} type="button" className="chip" role="radio" aria-checked={sticker === s} disabled={busy || (teaserStickerNeedsGame(s) && !game)} onClick={() => setSticker(s)} data-testid="story-sticker-chip" data-sticker={s}>
                              {TEASER_STICKER_NAMES[s]}
                            </button>
                          ))}
                        </div>
                        {game ? null : <p className="story-make__line">{STORY_MAKER_COPY.stickerNeedsGame}</p>}
                      </>
                    ) : tool === 'music' && clip ? (
                      <div className="story-make__chips" role="radiogroup" aria-label={STORY_MAKER_COPY.music}>
                        <button type="button" className="chip" role="radio" aria-checked={music === null} disabled={busy} onClick={() => setMusic(null)} data-testid="story-music-none">
                          {STORY_MAKER_COPY.noMusic}
                        </button>
                        {TEASER_MUSIC.map((t) => (
                          <button key={t.id} type="button" className="chip" role="radio" aria-checked={music === t.id} disabled={busy} onClick={() => setMusic(t.id)} data-testid="story-music" data-music={t.id}>
                            {t.name}
                          </button>
                        ))}
                      </div>
                    ) : tool === 'tag' ? (
                      media?.kind === 'run' ? (
                        <p className="story-make__line" data-testid="story-tag-line">
                          {STORY_MAKER_COPY.tagRun(media.title)}
                        </p>
                      ) : (
                        <div className="story-make__tag">
                          <p className="story-make__line" data-testid="story-tag-line">
                            {tag ? STORY_MAKER_COPY.tagged(tag.title) : STORY_MAKER_COPY.tagLine}
                          </p>
                          <form
                            className="story-make__field"
                            role="search"
                            onSubmit={(event) => {
                              event.preventDefault();
                              (event.currentTarget.elements.namedItem('game') as HTMLInputElement | null)?.blur();
                            }}
                          >
                            <label className="visually-hidden" htmlFor={searchId}>
                              {STORY_MAKER_COPY.tagSearch}
                            </label>
                            <input id={searchId} name={tr('game')} className="story-make__input" type="search" value={query} placeholder={STORY_MAKER_COPY.tagSearch} autoComplete="off" enterKeyHint="search" disabled={busy} onChange={(event) => setQuery(event.target.value)} data-testid="story-tag-search" />
                          </form>
                          <div className="story-make__chips" role="radiogroup" aria-label={STORY_MAKER_COPY.tag}>
                            <button type="button" className="chip" role="radio" aria-checked={tag === null} disabled={busy} onClick={() => pickTag(null)} data-testid="story-tag-none">
                              {STORY_MAKER_COPY.tagNone}
                            </button>
                            {/* The picked game, the search's finds, then the account's handy games (each game once). */}
                            {[...(tag ? [tag] : []), ...found, ...(query.trim() ? [] : shortlist)]
                              .filter((g, i, all) => all.findIndex((other) => other.id === g.id) === i)
                              .map((g) => (
                                <button key={g.id} type="button" className="chip" role="radio" aria-checked={tag?.id === g.id} disabled={busy} onClick={() => pickTag(g)} data-testid="story-tag-game" data-game={g.id}>
                                  {g.title}
                                </button>
                              ))}
                          </div>
                          {query.trim() && catalog === null ? <p className="story-make__line">{STORY_MAKER_COPY.tagLoading}</p> : null}
                          {query.trim() && catalog && found.length === 0 ? (
                            <p className="story-make__line" data-testid="story-tag-empty">
                              {STORY_MAKER_COPY.tagNoResults(query.trim())}
                            </p>
                          ) : null}
                        </div>
                      )
                    ) : tool === 'face' && adult && clip ? (
                      face ? (
                        <div className="moment__face" data-testid="story-face-controls">
                          <fieldset className="moment__corners" disabled={busy}>
                            <legend className="moment__legend">{STORY_MAKER_COPY.corner}</legend>
                            {TEASER_CORNERS.map((at) => (
                              <label key={at} className="moment__corner" data-on={at === corner || undefined}>
                                <input type="radio" name={`${titleId}-corner`} value={at} checked={at === corner} onChange={() => setCorner(at)} />
                                <span>{STORY_MAKER_COPY.corners[at]}</span>
                              </label>
                            ))}
                          </fieldset>
                          <div className="moment__row">
                            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void recordFace()} data-testid="story-retake">
                              {STORY_MAKER_COPY.retake}
                            </button>
                            <button type="button" className="btn btn--ghost" disabled={busy} onClick={removeFace}>
                              {STORY_MAKER_COPY.remove}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button type="button" className="btn btn--ghost moment__react" disabled={busy} aria-describedby={`${titleId}-face`} onClick={() => void recordFace()} data-testid="story-record-face">
                          <span>{view === 'opening' ? STORY_MAKER_COPY.opening : STORY_MAKER_COPY.record}</span>
                          <span className="moment__line" id={`${titleId}-face`}>
                            {STORY_MAKER_COPY.faceLine}
                          </span>
                        </button>
                      )
                    ) : null}
                  </div>
                ) : null}

                <div className="story-make__foot">
                  <p className="story-make__rules" id={rulesId}>
                    {adult ? null : (
                      <strong className="story-make__teen" data-testid="story-teen-line">
                        {STORY_MAKER_COPY.teen}
                        {media?.kind === 'video' ? ` ${STORY_MAKER_COPY.teenSound}` : null}
                      </strong>
                    )}
                    <span className="story-make__rules-line">
                      {STORY_MAKER_COPY.rules(status?.limit ?? TEASERS_PER_DAY)}
                      {/* What is left today, once one was shared ("5 a day" says the rest). */}
                      {left !== null && status && left > 0 && left < status.limit ? ` ${STORY_MAKER_COPY.left(left)}` : null}
                    </span>
                  </p>
                  {problem ? (
                    <p className="moment__problem" role="alert" data-testid="story-problem">
                      {problem}
                    </p>
                  ) : limitLine ? (
                    <p className="moment__problem" role="alert" data-testid="story-problem">
                      {limitLine}
                    </p>
                  ) : slow ? (
                    <p className="story-make__line" role="status" data-testid="story-slow">
                      {SLOW_SEND_LINE}
                    </p>
                  ) : null}
                  <button type="button" className="btn btn--primary story-make__share" disabled={busy || !media || reached !== null} onClick={() => void share()} data-testid="story-share">
                    {view === 'posting' ? STORY_MAKER_COPY.sharing : STORY_MAKER_COPY.share}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
  return typeof document === 'undefined' ? sheet : createPortal(sheet, document.body);
}
