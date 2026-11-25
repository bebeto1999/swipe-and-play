import { Suspense, lazy, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { INPUT_LABELS, MOOD_LABELS, dataUrlBytesOf, isPhotoPath, ownPicturePathsOf, photoPath, photoPathsOf, type HitBox, type MoodId } from '@sap/shared';
import {
  addGameLevel,
  draftLength,
  editorForm,
  editorParts,
  feelParams,
  fieldIssues,
  gameNameProblems,
  levelRules,
  levelStart,
  moveGameLevel,
  nextLevelSeed,
  paramHint,
  paramValue,
  partOf,
  removeGameLevel,
  snapParam,
  validateCreatorGame,
  withDerivedLength,
  withTitle,
  type EditorField,
  type EditorPart,
  type Game,
  type GameLevel,
  type Issue,
  type Library,
  type TemplateManifest,
} from '@sap/templates';
import { ArrowIcon, SlidersIcon, SoundIcon } from '../feed/icons';
import { ContentField } from './ContentFields';
import { Advanced, advancedWarnings } from './Advanced';
import { SubBack } from '../shell/SubBack';
import { GameHost, type GameHostHandle, type GameHostState, type GameSeek } from '../game/GameHost';
import { canRedo, canUndo, draftHistoryOf, pushDraft, redoDraft, undoDraft, type DraftHistory } from './draftHistory';
import { LevelChips } from './LevelChips';
import { ShuffleIcon, UndoIcon } from './paintIcons';
import { PartSheet } from './PartSheet';
import { FeelSheet, PartsRow } from './QuickEdit';
import { CALLOUT_REFRESH_MS, calloutSize, calloutWords, heroKey, pickCalloutBoxes, placeCallouts, sameBoxes, shuffleLook, stageSizeOf, type CalloutContext, type CalloutWords, type Placed, type Rect, type Size, type ToPlace } from './callouts';
import { mediaCrossOrigin, mediaUrl } from '../media/media';
import { GUEST_CREATOR, creatorName, hasDevicePhotos, type Creation, type CreationsStore } from './creations';
import { lookLabel, slotLooks } from './library';
import { CameraIcon, PencilIcon } from './photoIcons';
import type { PhotoCheck } from './photoCheck';
import { DRAW_COPY, PHOTO_COPY, drawAccess, type PhotoAccess } from './photoRules';
import { appPhotos, pictureRef, type PhotoRecord, type PhotoStore } from './photos';
import { makePoster } from './poster';
import type { PublishedInfo } from './route';
import { PUBLISH_REASON_LINES } from '../supabase/publishApi';
import type { PublishReason } from '@sap/shared';

// Step 36: the photo tool and its cut-out code load only when a creator opens it.
const PhotoSheet = lazy(() => import('./PhotoSheet').then((module) => ({ default: module.PhotoSheet })));
// v1.2 step 6: the pixel tool, the same way (its own chunk).
const DrawSheet = lazy(() => import('./DrawSheet').then((module) => ({ default: module.DrawSheet })));

/**
 * The game editor (step 35): one draft of one template, every control generated from the manifest
 * (`@sap/templates` `editorForm`): the name and moods, a picker over the library's looks for each
 * picture and sound slot (with previews; an optional slot can be left empty), an input per text slot
 * within its limit, a control per param by its type (`PARAM_CONTROLS`: a slider within min, max and
 * step, a switch, chips), the levels as an ordered list to add to, remove from and reorder within the
 * manifest's bounds, the length the levels' pacing gives. Every change is checked by
 * `validateCreatorGame` (the template's schema plus the creator rules); what is wrong is said in plain
 * words next to its field. The live preview is the real engine player in GameHost, handed the draft over
 * the bridge (the inline route) `PREVIEW_DEBOUNCE_MS` after the last change while the draft is valid; the
 * draft autosaves to the device (`CreationsStore.save`) `AUTOSAVE_MS` after the last change and when the
 * editor goes. "Test on this phone" opens the draft full-screen like a feed card; Publish (the screen's
 * one pink action) puts it in this device's feed and sends it for review. v1.2 step 1: Publish draws the
 * poster (`poster.ts`) and asks the server's checks (`Checking…`): live for everyone, or a calm reason next to
 * Publish with one tap to the field to fix (`fixSelector`); the game then stays a draft.
 *
 * A new kind of param (a richer control), a per-level setting or a new template reaches this screen
 * through the manifest: `EditorField` and `PARAM_CONTROLS` are the seams; nothing here names a template.
 *
 * v1.2 step 5 (`credit0`), the preview is the editor: the preview's Edit mode (a tap asks the engine what is there
 * and opens that part's sheet, `PartSheet.tsx`) and Play mode, the Parts row, the feel chips and the level chips
 * (`QuickEdit.tsx`, `LevelChips.tsx`) sit above the form and change the SAME draft, the present of one history
 * (`draftHistory.ts`): Undo and Redo cover every view. The parts come from the manifest (`@sap/templates`
 * `editorParts`), the feel words from its number params (`feel.ts`), the level moves from `levelEdit.ts`.
 *
 * v2.0 step 2 (`credit0`, "Lite in Style 3"): the editor IS the paused game. The preview fills the screen under a
 * pill ("Paused · tap anything to change it"); CALLOUTS sit on the things the engine drew (`sap:parts`, polled every
 * `CALLOUT_REFRESH_MS` in Edit; `callouts.ts` picks one box per part, words it and places it), the hero's in lime; a
 * right rail holds Undo, Shuffle the look (`shuffleLook`) and Feel (the feel words in a sheet, `FeelSheet`); a bottom
 * bar held at the foot of the scroller carries the doors Look · Sound · Rules · Levels (each scrolls to its group of
 * the form, which stays whole underneath), the pink "Play it" (Test on this phone) and the cream Publish. A restyle
 * and a reordering: the flow, `validateCreatorGame`, the publish path and the runtime's play are untouched.
 */
export const PREVIEW_DEBOUNCE_MS = 250;
export const AUTOSAVE_MS = 400;
export const PREVIEW_LIVE = 'The preview plays your game as you change it.';
export const PREVIEW_STALE = 'Fix the marked fields and the preview catches up.';
export const TEST_ON_PHONE = 'Test on this phone';
export const PUBLISH = 'Publish';
export const FIX_FIRST = 'Fix the marked fields first.';
export const NONE_LOOK = 'None';
export const ADD_LEVEL = 'Add a level';
export const DELETE_GAME = 'Delete this game';
export const DELETE_CONFIRM = {
  title: 'Delete this game?',
  line: 'It goes from this device. If it is live, it stays live for everyone.',
  yes: 'Delete it',
  no: 'Keep it',
} as const;
export const EDITOR_LINE = 'Kept on this device as you go.';
/** v1.2 step 1: Publish while the server checks the game, and the line under it. */
export const CHECKING = 'Checking…';
export const PUBLISH_CHECKING_LINE = 'Checking the title, the words and the pictures. It takes a few seconds.';
/** v1.2 step 1: the one tap from a refusal to the field to fix. */
export const FIX_IT = 'Fix it';
/** v1.2 step 4: the preview line while the creator plays from a point, and the band's line when the advanced tools have things to look at. */
export const PLAYING_FROM = (seconds: number) => `Playing from ${Math.round(seconds * 10) / 10} s: tap the preview to play.`;
export const ADVANCED_NOTE = (count: number) => `Advanced: ${count} ${count === 1 ? 'thing' : 'things'} to look at before you publish.`;

/**
 * v1.2 step 5 (`credit0`), the preview is the editor. The preview has two modes, a clear toggle beside it: EDIT
 * (the default) runs the game at `EDIT_PACE` and a tap on it asks the engine what is there (`GameHostHandle.hitTest`,
 * `sap:hit`): the part gets a sticker-style highlight for `HIGHLIGHT_MS` and its choices open in place in a sheet
 * (`PartSheet.tsx`); PLAY hands the preview to the creator's thumb at full pace. Taps either select or play, never
 * both: in Edit a transparent layer over the frame takes them (a vertical swipe on it is still the page's scroll).
 */
export const EDIT_PACE = 0.4;
export const HIGHLIGHT_MS = 2000;
export const PREVIEW_COPY = {
  modes: 'Preview mode',
  edit: 'Edit',
  play: 'Play',
  playing: 'Your turn: play it here. Edit to change it.',
  over: 'Game over.',
  again: 'Play again',
  /** v2.0 step 2: the pill over the paused game (the owner's words from the design canvas). */
  paused: 'Paused · tap anything to change it',
  undo: 'Undo',
  redo: 'Redo',
  nothing: 'Nothing to change there. Tap a thing with a label.',
  /** v2.0 step 2: the rail, the doors and the loud action. */
  rail: 'Quick tools',
  shuffle: 'Shuffle the look',
  shuffleShort: 'Shuffle',
  feel: 'Feel',
  doors: 'Go to',
  playIt: 'Play it',
} as const;

/** v2.0 step 2: the bottom bar's doors, by the groups the form has (Words for a text template, Levels for the rest). */
export const DOOR_LABELS = { look: 'Look', sound: 'Sound', rules: 'Rules', levels: 'Levels', words: 'Words' } as const;
export type Door = keyof typeof DOOR_LABELS;
/** How much of the stage's top the pill and the way back keep clear of callouts (CSS pixels). */
export const CALLOUT_TOP_CLEAR = 72;

/** v1.2 step 1: where a refusal's fix starts (the field it is about), or null when there is no field to point at. */
export function fixSelector(reason: PublishReason | undefined): string | null {
  if (reason === 'title') return '[data-field="title"] input';
  // v1.2 step 2: a text template's words are mostly its content (questions, scenes): the first of them, else a text slot.
  if (reason === 'words') return '[data-section="content"] textarea, [data-section="content"] input[type="text"], [data-section="words"] input';
  if (reason === 'picture') return '[data-section="pictures"] button[aria-pressed="true"], [data-section="pictures"] button';
  if (reason === 'game') return '[aria-invalid="true"], [data-section="about"] input';
  return null;
}

/** "tap and hold", "horizontal drag, tilt and tap": the manifest's inputs in words. */
function listWords(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

/** The input rule as the editor says it: the template's own inputs, never a vertical swipe. */
export const inputRuleLine = (inputs: readonly (keyof typeof INPUT_LABELS)[]): string => `Players ${listWords(inputs.map((i) => INPUT_LABELS[i]))}. Never a vertical swipe: that one is the feed’s.`;

/** The length line under the levels. */
export const lengthLine = (seconds: number, length: string): string => `Your levels run ${seconds} s: a ${length} game.`;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A stored draft as the editor's state: every field the form reads is there with its type (a damaged
 * record still opens; validation names what is wrong). Unknown keys are kept, so they are reported.
 */
export function asDraft(raw: Record<string, unknown>, manifest: TemplateManifest): Game {
  const text = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback);
  return {
    ...raw,
    id: text(raw.id, 'draft'),
    template: manifest.id,
    version: text(raw.version, manifest.version),
    title: text(raw.title, ''),
    creator: text(raw.creator, GUEST_CREATOR),
    source: 'engine',
    tags: Array.isArray(raw.tags) ? raw.tags.filter((tag): tag is MoodId => typeof tag === 'string') : [],
    length: raw.length === 'medium' ? 'medium' : 'short',
    assets: isRecord(raw.assets) ? (raw.assets as Record<string, string>) : {},
    params: isRecord(raw.params) ? (raw.params as Game['params']) : {},
    texts: isRecord(raw.texts) ? (raw.texts as Record<string, string>) : {},
    levels: Array.isArray(raw.levels) ? (raw.levels.filter(isRecord) as GameLevel[]) : [],
  } as Game;
}

/** Plays a library sound once (the picker's preview); a page that cannot play says nothing. */
function defaultPlaySound(url: string): void {
  try {
    const audio = new Audio(url);
    void audio.play()?.catch(() => undefined);
  } catch {
    // no audio here
  }
}

export interface EditorProps {
  creation: Creation;
  manifest: TemplateManifest;
  /** The library's looks (null while it loads: the pickers wait). */
  library: Library | null;
  store: CreationsStore;
  backLabel: string;
  onBack: () => void;
  /** The draft (saved) full-screen in play mode. */
  onTest: () => void;
  /** Published on this device (and sent for review): the app opens the home on it. Step 36: `info.photos`, it carries the creator's own picture (kept on this device). */
  onPublished: (id: string, title: string, info?: PublishedInfo) => void;
  /** Deleted from this device. */
  onDeleted: () => void;
  debug?: boolean;
  gamesOrigin?: string;
  /** A sheet is over the screen: the preview holds still. */
  paused?: boolean;
  /** Plays a sound of the picker (tests pass a spy). */
  playSound?: (url: string) => void;
  /**
   * Step 36: whether this creator may use their own pictures (`photoRules.ts` `photoAccess`): `allowed`
   * (a signed-in account of 16 and over) gets "Use your own picture" on every picture slot; a guest gets
   * one line inviting a sign-in; a teen, or an account whose age the device does not know, the library only.
   */
  photoAccess?: PhotoAccess;
  /** Step 36: the device's photo store (the app's by default; tests pass a memory one). */
  photoStore?: PhotoStore;
  /** Step 36, dev and design-lint builds (`&photo=seed`): opens the photo tool on a drawn picture. */
  seedPhoto?: boolean;
  /** Step 37: the check before a picture can be shared (`photoCheck.ts`); none keeps pictures on this device. */
  photoCheck?: PhotoCheck | null;
  /** v1.2 step 1: draws the poster the game goes live with (`poster.ts` `makePoster`; tests pass a stand-in). */
  poster?: typeof makePoster;
  /** v1.2 step 5, dev and design-lint builds (`&part=seed`): opens the preview's sheet on the first part. */
  seedPart?: boolean;
  /** v1.2 step 6, dev and design-lint builds (`&draw=seed`): opens the pixel tool on the first picture slot with a drawn sample. */
  seedDraw?: boolean;
  /** v1.2 step 6, tests: the pixel tool's picture reader (`DrawSheet` `rasterizePicture` by default). */
  rasterize?: (url: string, size: number) => Promise<Uint8ClampedArray | null>;
  /** v2.0 step 2, dev and design-lint builds (`&feel=seed`): opens the Feel sheet over the paused game. */
  seedFeel?: boolean;
  /** v2.0 step 2: the rail's Shuffle the look draws from it (tests pass a seeded one). */
  random?: () => number;
}

export function Editor({ creation, manifest, library, store, backLabel, onBack, onTest, onPublished, onDeleted, debug, gamesOrigin, paused, playSound = defaultPlaySound, photoAccess = 'guest', photoStore: photoStoreProp, seedPhoto = false, photoCheck = null, poster = makePoster, seedPart = false, seedDraw = false, rasterize, seedFeel = false, random = Math.random }: EditorProps) {
  // v1.2 step 5: the draft is the present of ONE history: the form, the preview's sheet, the feel and level chips,
  // the painter and the cards all change it through `change`, so Undo and Redo cover every view.
  const [history, setHistory] = useState<DraftHistory>(() => draftHistoryOf(withDerivedLength(manifest, asDraft(creation.draft, manifest))));
  const draft = history.present;
  const latest = useRef(draft);
  latest.current = draft;
  const form = useMemo(() => editorForm(manifest), [manifest]);
  const allowed = photoAccess === 'allowed';
  // v1.2 step 6: everyone may draw; an account of 13 and over has each drawing checked (`drawAccess`).
  const drawCheck = drawAccess(photoAccess) === 'check' ? photoCheck : null;

  // Step 36: the creator's own pictures for this draft, from the device's photo store: their data (for the
  // tiles and the preview) and, per slot, the newest one made for it (the tile to pick it again). v1.2 step 6:
  // drawings too (for a creator under 16 the only own pictures), so the store is always read.
  const photoStore = useMemo(() => photoStoreProp ?? appPhotos(), [photoStoreProp]);
  const [photoData, setPhotoData] = useState<Readonly<Record<string, string>>>({});
  const [slotPhotos, setSlotPhotos] = useState<Readonly<Record<string, string>>>({});
  /** v1.2 step 6: the paths (local and checked) of this draft's own pictures that are drawings, and every record by path. */
  const [drawingPaths, setDrawingPaths] = useState<ReadonlySet<string>>(() => new Set());
  const records = useRef(new Map<string, PhotoRecord>());
  const [photosLoaded, setPhotosLoaded] = useState(false);
  const [photoSlot, setPhotoSlot] = useState<string | null>(() => (seedPhoto && allowed ? (manifest.assetSlots.find((s) => s.kind === 'image')?.id ?? null) : null));
  const [drawSlot, setDrawSlot] = useState<string | null>(() => (seedDraw ? (manifest.assetSlots.find((s) => s.kind === 'image')?.id ?? null) : null));
  /** Keeps a record under both its names (the local path and its checked key). */
  const remember = (record: PhotoRecord) => {
    for (const path of [photoPath(record.id), ...(record.key ? [record.key] : [])]) records.current.set(path, record);
  };
  useEffect(() => {
    let live = true;
    photoStore.ofCreation(creation.id).then(
      (found) => {
        if (!live) return;
        const named = new Set(ownPicturePathsOf(latest.current.assets));
        const bySlot: Record<string, string> = {};
        // A creator under 16 sees their drawings only (a photo there would never pass the rules).
        for (const record of found) if ((allowed || record.drawing) && (!bySlot[record.slot] || named.has(pictureRef(record)))) bySlot[record.slot] = pictureRef(record);
        for (const record of found) remember(record);
        // Step 37: a checked picture is named by its key; its copy here plays it under both names.
        setPhotoData(Object.fromEntries(found.flatMap((record) => [[photoPath(record.id), record.data], ...(record.key ? [[record.key, record.data]] : [])])));
        setDrawingPaths(new Set(found.filter((record) => record.drawing).flatMap((record) => [photoPath(record.id), ...(record.key ? [record.key] : [])])));
        setSlotPhotos(bySlot);
        setPhotosLoaded(true);
      },
      () => live && setPhotosLoaded(true),
    );
    return () => {
      live = false;
    };
    // `allowed` is fixed for the editor's life (Create remounts it when the band is read).
  }, [photoStore, creation.id]);
  // v1.2 step 6: the drawings' bytes decide whether each one may stay (`validateCreatorGame`'s `drawings`); until the
  // pictures are read, an own picture is given the benefit of the doubt (nothing plays or publishes before then).
  const drawings = useMemo(() => {
    const out: Record<string, Uint8Array> = {};
    for (const path of drawingPaths) {
      const bytes = dataUrlBytesOf(photoData[path]);
      if (bytes) out[path] = bytes;
    }
    return out;
  }, [drawingPaths, photoData]);
  const checked = useMemo(() => validateCreatorGame(manifest, draft, { photos: allowed || !photosLoaded, drawings }), [manifest, draft, allowed, photosLoaded, drawings]);
  // A picture the draft names but the device no longer has: said next to its field, and nothing plays it.
  // Pictures this draft names that were not checked (local `photo:` paths): they keep the game on this device.
  const named = photoPathsOf(draft.assets);
  const lostPhotos = photosLoaded ? manifest.assetSlots.filter((slot) => isPhotoPath(draft.assets[slot.id]) && !Object.hasOwn(photoData, draft.assets[slot.id] ?? '')) : [];
  const ok = checked.ok && lostPhotos.length === 0 && (photosLoaded || named.length === 0);
  const issues = useMemo(() => {
    const out: Record<string, string[]> = checked.ok ? {} : fieldIssues(manifest, checked.issues, draft);
    for (const slot of lostPhotos) out[`assets.${slot.id}`] = [PHOTO_COPY.missing(slot.label)];
    return out;
    // `lostPhotos` is derived from the draft and the loaded pictures.
  }, [checked, manifest, draft, photoData, photosLoaded]);

  const [preview, setPreview] = useState<Game | null>(() => (checked.ok && named.length === 0 ? checked.value : null));
  // v1.2 step 4: the painter's scrubbing preview (where the run is shown from) and "play from here".
  const [seek, setSeek] = useState<GameSeek | null>(null);
  const [playFrom, setPlayFrom] = useState<number | null>(null);
  // v1.2 step 5: Edit (the default: taps select a part) or Play (taps play the game); step 4's "Play from here" is Play from a second.
  const [previewMode, setPreviewMode] = useState<'edit' | 'play'>('edit');
  const [hostState, setHostState] = useState<GameHostState>('loading');
  const hostRef = useRef<GameHostHandle>(null);
  const watchFrom = (seconds: number | null) => {
    setPlayFrom(null);
    setPreviewMode('edit');
    setSeek(seconds === null ? null : { seconds });
  };
  const playFromHere = (seconds: number | null) => {
    setPlayFrom(seconds);
    setPreviewMode(seconds === null ? 'edit' : 'play');
    setSeek((was) => (seconds === null ? (was ? { seconds: was.seconds } : null) : { seconds }));
  };
  const toEdit = () => {
    setPlayFrom(null);
    setPreviewMode('edit');
  };
  const toPlay = () => {
    setSheet(null);
    setFeelOpen(false);
    setHighlight(null);
    setPreviewMode('play');
  };
  /** Play again after a run in Play: from the same second (a seek goes out again), else from the start. */
  const playAgain = () => {
    if (seek && seek.seconds > 0) setSeek({ seconds: seek.seconds });
    else hostRef.current?.restart();
  };

  // v1.2 step 5: the level shown (the chips, the form's list and the painter agree on it).
  const [levelPick, setLevelPick] = useState(0);
  const levelIndex = Math.min(levelPick, Math.max(0, draft.levels.length - 1));
  const selectLevel = (index: number) => {
    setLevelPick(index);
    watchFrom(index > 0 ? levelStart(manifest, latest.current, index) : null);
  };

  // v1.2 step 5: the part whose sheet is open and the tapped part's highlight. v2.0 step 2: the Feel sheet (the rail's).
  const parts = useMemo(() => editorParts(manifest, draft), [manifest, draft]);
  // : where the sheet was opened from, so the focus goes back there on close (a callout, the Parts chip, or a finger on the game: the callout if shown, else the chip).
  const [sheet, setSheet] = useState<{ part: EditorPart; focus?: { answer?: number; choice?: number }; from: 'callout' | 'chip' | 'tap' } | null>(() => (seedPart ? (editorParts(manifest, draft)[0] ? { part: editorParts(manifest, draft)[0] as EditorPart, from: 'chip' } : null) : null));
  const [highlight, setHighlight] = useState<{ box: HitBox; key: string; label: string } | null>(null);
  const [tapNote, setTapNote] = useState(false);
  const [feelOpen, setFeelOpen] = useState(seedFeel && !seedPart);
  const feelButton = useRef<HTMLButtonElement>(null);
  const toggleFeel = () => {
    setSheet(null);
    setHighlight(null);
    setFeelOpen((was) => !was);
  };
  const tapTurn = useRef(0);
  const onPreviewTap = (event: MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    const turn = (tapTurn.current += 1);
    void hostRef.current?.hitTest(x, y).then((answer) => {
      if (turn !== tapTurn.current || !mounted.current) return;
      const target = answer?.target ?? null;
      const part = target ? partOf(manifest, latest.current, target) : null;
      if (!part || !target) {
        setHighlight(null);
        setTapNote(answer !== null);
        return;
      }
      setTapNote(false);
      setFeelOpen(false);
      setHighlight(answer?.box ? { box: answer.box, key: part.key, label: part.label } : null);
      const focus = target.kind === 'question' && target.answer !== undefined ? { answer: target.answer } : target.kind === 'scene' && target.choice !== undefined ? { choice: target.choice } : undefined;
      setSheet(focus ? { part, focus, from: 'tap' } : { part, from: 'tap' });
    });
  };
  const openPart = (part: EditorPart, from: 'callout' | 'chip' = 'chip') => {
    setHighlight(null);
    setTapNote(false);
    setFeelOpen(false);
    setSheet({ part, from });
  };
  useEffect(() => {
    if (!highlight) return;
    const timer = setTimeout(() => setHighlight(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlight]);
  const editorRoot = useRef<HTMLDivElement>(null);
  // The open sheet's part, as the draft has it now (a question removed meanwhile closes it).
  const sheetPart = sheet ? (partOf(manifest, draft, sheet.part.target) ?? null) : null;

  // v2.0 step 2: the callouts. While the paused game idles in Edit, the frame is asked for every part it drew
  // (`listParts`, `sap:parts`); one box per part is kept (`pickCalloutBoxes`) and the stage's size remembered.
  const stageRef = useRef<HTMLDivElement>(null);
  const [boxes, setBoxes] = useState<ReadonlyMap<string, HitBox>>(() => new Map());
  const [stageSize, setStageSize] = useState<Size>({ w: 360, h: 640 });
  useEffect(() => {
    if (!preview || previewMode !== 'edit' || hostState !== 'playing' || paused || photoSlot !== null) return;
    let live = true;
    const ask = () => {
      void hostRef.current?.listParts().then((found) => {
        if (!live || !found) return;
        const rect = stageRef.current?.getBoundingClientRect();
        const size = stageSizeOf(rect ? { w: rect.width, h: rect.height } : null, found);
        const picked = pickCalloutBoxes(found, size);
        setStageSize((was) => (was.w === size.w && was.h === size.h ? was : size));
        setBoxes((was) => (sameBoxes(was, picked) ? was : picked));
      });
    };
    ask();
    const timer = setInterval(ask, CALLOUT_REFRESH_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [preview, previewMode, hostState, paused, photoSlot]);
  const hero = useMemo(() => heroKey(manifest, new Set(boxes.keys()), sheetPart?.key ?? null), [manifest, boxes, sheetPart?.key]);
  const callouts = useMemo((): Array<Placed & { part: EditorPart; words: CalloutWords }> => {
    const ctx: CalloutContext = {
      manifest,
      draft,
      library,
      hero,
      ownName: (slot) => {
        const chosen = draft.assets[slot];
        if (!chosen) return null;
        if (drawingPaths.has(chosen)) return DRAW_COPY.yours;
        return isPhotoPath(chosen) || Object.hasOwn(photoData, chosen) ? PHOTO_COPY.yours : null;
      },
    };
    const items: Array<ToPlace & { part: EditorPart; words: CalloutWords }> = [];
    for (const part of parts) {
      const box = boxes.get(part.key);
      if (!box) continue;
      const words = calloutWords(part, ctx);
      items.push({ key: part.key, box, size: calloutSize(words), part, words, first: part.key === hero });
    }
    // The rail (bottom right) and the mode chips (bottom left) are the stage's own; the pill and the way back are the top band.
    const reserved: Rect[] = [
      { x: stageSize.w - 68, y: stageSize.h - 184, w: 68, h: 184 },
      { x: 0, y: stageSize.h - 60, w: 190, h: 60 },
    ];
    const placed = placeCallouts(items, stageSize, reserved, CALLOUT_TOP_CLEAR);
    const byKey = new Map(items.map((item) => [item.key, item]));
    return placed.flatMap((entry) => {
      const item = byKey.get(entry.key);
      return item ? [{ ...entry, part: item.part, words: item.words }] : [];
    });
  }, [parts, boxes, manifest, draft, library, hero, stageSize, drawingPaths, photoData]);

  // v2.0 step 2: the rail's Shuffle the look (one undo step; the creator's own pictures stay).
  const canShuffle = manifest.assetSlots.some((slot) => slot.kind === 'image' && slotLooks(library, manifest.id, slot.id).length > 1) || (manifest.parts ?? []).some((part) => manifest.params.some((param) => param.id === part.param && param.type === 'choice' && param.choices.length > 1));
  const shuffle = () => {
    const next = shuffleLook(manifest, latest.current, library, random, (slot) => {
      const chosen = latest.current.assets[slot];
      return chosen !== undefined && (drawingPaths.has(chosen) || isPhotoPath(chosen) || Object.hasOwn(photoData, chosen));
    });
    if (next) change(next);
  };

  // v2.0 step 2: the bottom bar's doors: each scrolls the screen to its group of the form; the one in view is lime.
  const doors = useMemo((): Array<{ id: Door; label: string }> => {
    const list: Array<{ id: Door; label: string }> = [{ id: 'look', label: DOOR_LABELS.look }];
    if (form.sections.some((s) => s.id === 'sounds')) list.push({ id: 'sound', label: DOOR_LABELS.sound });
    if (form.sections.some((s) => s.id === 'play' || s.id === 'rules')) list.push({ id: 'rules', label: DOOR_LABELS.rules });
    if (manifest.content) list.push({ id: 'words', label: DOOR_LABELS.words });
    else if (form.sections.some((s) => s.id === 'levels')) list.push({ id: 'levels', label: DOOR_LABELS.levels });
    return list;
  }, [form, manifest]);
  const [door, setDoor] = useState<Door>('look');
  const scrollerOf = () => editorRoot.current?.querySelector<HTMLElement>('.grid') ?? null;
  const doorTarget = (id: Door): HTMLElement | null => {
    const root = editorRoot.current;
    if (!root) return null;
    if (id === 'look') return root.querySelector<HTMLElement>('.world');
    if (id === 'sound') return root.querySelector<HTMLElement>('[data-section="sounds"]');
    if (id === 'rules') return root.querySelector<HTMLElement>('[data-section="play"]') ?? root.querySelector<HTMLElement>('[data-section="rules"]');
    if (id === 'words') return root.querySelector<HTMLElement>('[data-section="content"]');
    return root.querySelector<HTMLElement>('[data-section="levels"]');
  };
  const goDoor = (id: Door) => {
    setDoor(id);
    if (id === 'look') scrollerOf()?.scrollTo?.({ top: 0 });
    else doorTarget(id)?.scrollIntoView?.({ block: 'start' });
  };
  useEffect(() => {
    const scroller = scrollerOf();
    if (!scroller) return;
    const onScroll = () => {
      if (!scroller.clientHeight) return;
      const top = scroller.getBoundingClientRect().top;
      const limit = scroller.clientHeight * 0.45;
      let best: { id: Door; at: number } = { id: 'look', at: Number.NEGATIVE_INFINITY };
      for (const entry of doors) {
        if (entry.id === 'look') continue;
        const at = (doorTarget(entry.id)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY) - top;
        if (at <= limit && at > best.at) best = { id: entry.id, at };
      }
      setDoor((was) => (was === best.id ? was : best.id));
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
    // `doorTarget` reads the DOM at call time; the doors list is what can change.
  }, [doors]);

  // v2.0 step 2: the paused game takes the screen above the bar: its height is the scroller's less the bar's (measured, so a
  // state line under Publish or a notch never pushes the chips under the bar). Without ResizeObserver (jsdom) the CSS default holds.
  const barRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = editorRoot.current;
    const bar = barRef.current;
    const scroller = scrollerOf();
    if (!root || !bar || !scroller || typeof ResizeObserver === 'undefined') return;
    const fit = () => {
      const height = scroller.clientHeight - bar.offsetHeight;
      if (height > 0) root.style.setProperty('--world-h', `${Math.round(height)}px`);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(bar);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);
  const toLookAt = useMemo(() => advancedWarnings(manifest, draft), [manifest, draft]);
  const [blocked, setBlocked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // v1.2 step 1: Publish asks the server (`checking`); a refusal stays on screen with its calm reason and a way to the field.
  const [checking, setChecking] = useState(false);
  const [refusal, setRefusal] = useState<{ reason?: PublishReason; message: string; name?: string } | null>(() =>
    creation.submission?.state === 'refused' ? { ...(creation.submission.reason ? { reason: creation.submission.reason } : {}), message: creation.submission.message ?? PUBLISH_REASON_LINES.game } : null,
  );
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const titleId = useId();
  const confirmId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);

  // The live preview: the last valid draft, a moment after the last change.
  useEffect(() => {
    if (!checked.ok || !ok) return;
    const value = checked.value;
    const timer = setTimeout(() => setPreview(value), PREVIEW_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [checked, ok]);

  // Autosave a moment after the last change, and whenever the editor or the page goes.
  useEffect(() => {
    const timer = setTimeout(() => store.save(creation.id, draft), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [store, creation.id, draft]);
  useEffect(() => {
    const save = () => store.save(creation.id, latest.current);
    window.addEventListener('pagehide', save);
    return () => {
      window.removeEventListener('pagehide', save);
      save();
      // Step 36: the pictures this draft (or its published copy) no longer names go from the device.
      const kept = [...ownPicturePathsOf(latest.current.assets), ...ownPicturePathsOf(store.get(creation.id)?.published?.assets)];
      void photoStore.prune(creation.id, kept).catch(() => undefined);
    };
  }, [store, creation.id, photoStore]);

  /**
   * Step 36: the photo tool's picture, kept on the device, then placed in its slot. Step 37: a checked
   * picture is placed by its bucket key (the game can then be shared); one the check could not reach by its
   * local `photo:` path (this device only).
   */
  const placePhoto = (record: PhotoRecord) => {
    void photoStore.put(record).then((saved) => {
      if (!saved) return;
      const path = pictureRef(record);
      remember(record);
      setPhotoData((was) => ({ ...was, [photoPath(record.id)]: record.data, [path]: record.data }));
      // v1.2 step 6: a drawing is known as one under both its names.
      if (record.drawing) setDrawingPaths((was) => new Set([...was, photoPath(record.id), path]));
      setSlotPhotos((was) => ({ ...was, [record.slot]: path }));
      change({ ...latest.current, assets: { ...latest.current.assets, [record.slot]: path } });
      setPhotoSlot(null);
      setDrawSlot(null);
    });
  };

  /**
   * v1.2 step 6: what a picture slot shows of the creator's own pictures: the newest one made for it as a tile (a
   * photo for 16 and over, a drawing for anyone), and the photo tool where the 16+ rule allows it.
   */
  const ownFor = (slot: string) => {
    const path = slotPhotos[slot];
    return { path, data: photoData, drawing: path !== undefined && drawingPaths.has(path), ...(allowed ? { onOpen: () => setPhotoSlot(slot) } : {}) };
  };
  /** v1.2 step 6: "Draw your own" (or "Edit your drawing" when the slot holds one) under a picture slot's looks. */
  const drawButton = (slot: string, testId: 'draw-open' | 'sheet-draw-open') => (
    <button type="button" className="btn btn--ghost create__photo" data-testid={testId} data-asset-slot={slot} onClick={() => setDrawSlot(slot)}>
      <PencilIcon width={20} height={20} />
      {drawingPaths.has(draft.assets[slot] ?? '') ? DRAW_COPY.edit : DRAW_COPY.open}
    </button>
  );

  useEffect(() => {
    if (confirming) keep.current?.focus({ preventScroll: true });
  }, [confirming]);

  /** A change from any view: one undo step (`key`: typing in one field within a moment is one step). */
  const change = (next: Game, key?: string) => {
    setBlocked(false);
    setHistory((was) => pushDraft(was, withDerivedLength(manifest, next), key ? { key } : {}));
  };
  const undo = () => {
    setBlocked(false);
    setHistory(undoDraft);
  };
  const redo = () => {
    setBlocked(false);
    setHistory(redoDraft);
  };

  /** The first field that says what is wrong takes the focus. */
  const showFirstIssue = () => {
    setBlocked(true);
    requestAnimationFrame(() => {
      const target = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"] button, [data-invalid="true"] input, [data-invalid="true"] select');
      target?.scrollIntoView?.({ block: 'center' });
      target?.focus({ preventScroll: true });
    });
  };

  const test = () => {
    if (!ok) return showFirstIssue();
    store.save(creation.id, latest.current);
    onTest();
  };

  /** v1.2 step 1: the refusal's field takes the focus (one tap from the reason to the fix). */
  const fix = (reason: PublishReason | undefined) => {
    const selector = fixSelector(reason);
    const target = selector ? formRef.current?.querySelector<HTMLElement>(selector) : null;
    target?.scrollIntoView?.({ block: 'center' });
    target?.focus({ preventScroll: true });
  };

  /**
   * v1.2 step 6: the picture check for drawings still on this device only (placed while the check was out of reach,
   * or drawn as a guest before signing in). Each approved one is named by its key from then on. Answers the paths'
   * keys, `refused` (one of them may not be shared), or null (the check is out of reach: they stay here).
   */
  const checkDrawings = async (paths: readonly string[], check: PhotoCheck): Promise<Record<string, string> | 'refused' | null> => {
    const keys: Record<string, string> = {};
    for (const path of paths) {
      const record = records.current.get(path);
      if (!record) return null;
      const result = await check({ type: record.type, data: record.data });
      if (result.verdict === 'refused') return 'refused';
      if (result.verdict !== 'approved') return null;
      const keyed: PhotoRecord = { ...record, key: result.key };
      if (!(await photoStore.put(keyed))) return null;
      remember(keyed);
      setPhotoData((was) => ({ ...was, [result.key]: record.data }));
      setDrawingPaths((was) => new Set([...was, result.key]));
      setSlotPhotos((was) => Object.fromEntries(Object.entries(was).map(([slot, named]) => [slot, named === path ? result.key : named])));
      keys[path] = result.key;
    }
    return keys;
  };
  const withKeys = (assets: Readonly<Record<string, string>>, keys: Readonly<Record<string, string>>) => Object.fromEntries(Object.entries(assets).map(([slot, path]) => [slot, keys[path] ?? path]));

  const publish = async () => {
    if (checking) return;
    if (!ok || !checked.ok) return showFirstIssue();
    // v2.0 step 9: another game's name is refused here, before anything is sent or published on this device (the
    // publish function checks again). The line names the name; Fix goes to the field it is in.
    const named = gameNameProblems(checked.value)[0];
    if (named) {
      setRefusal({ reason: named.field, message: named.message, name: named.name });
      requestAnimationFrame(() => fix(named.field));
      return;
    }
    let game: Game = { ...checked.value, creator: creatorName() };
    // The pictures the poster may draw (a drawing just checked under its new key too).
    let pictureData: Readonly<Record<string, string>> = photoData;
    store.save(creation.id, latest.current);
    // v1.2 step 6: a game whose only unchecked pictures are drawings. An account of 13 and over has them checked now;
    // a guest's game stays in its own feed and the note asks them to sign in, as for any guest game.
    const local = photoPathsOf(game.assets);
    if (local.length && local.every((path) => drawingPaths.has(path))) {
      if (drawCheck) {
        setRefusal(null);
        setChecking(true);
        const keys = await checkDrawings(local, drawCheck);
        if (!mounted.current) return;
        setChecking(false);
        if (keys === 'refused') {
          setRefusal({ reason: 'picture', message: DRAW_COPY.refusedPublish });
          return;
        }
        if (keys) {
          game = { ...game, assets: withKeys(game.assets, keys) };
          pictureData = { ...photoData, ...Object.fromEntries(Object.entries(keys).map(([path, key]) => [key, photoData[path] ?? ''])) };
          const next = { ...latest.current, assets: withKeys(latest.current.assets, keys) };
          change(next);
          store.save(creation.id, next);
        }
      } else if (photoAccess === 'guest') {
        void store.publish(creation.id, game);
        onPublished(creation.id, game.title, { guest: true });
        return;
      }
    }
    // Step 36: a game with the creator's own picture is published on this device only (`held`).
    if (hasDevicePhotos(game as unknown as Record<string, unknown>)) {
      void store.publish(creation.id, game);
      onPublished(creation.id, game.title, { photos: true });
      return;
    }
    // v1.2 step 1: the poster from the game's own pictures, then the server's checks (`checking`): live, refused or waiting.
    setRefusal(null);
    setChecking(true);
    const drawn = await poster(manifest, game, pictureData).catch(() => null);
    const done = await store.publish(creation.id, game, drawn ? { poster: drawn } : {});
    if (!mounted.current) return;
    setChecking(false);
    const submission = done?.submission;
    if (submission?.state === 'refused') {
      const next = { ...(submission.reason ? { reason: submission.reason } : {}), message: submission.message ?? PUBLISH_REASON_LINES.game };
      setRefusal(next);
      requestAnimationFrame(() => fix(next.reason));
      return;
    }
    const state = submission?.state;
    const info: PublishedInfo | null = state === 'live' ? { live: true } : state === 'waiting' ? { waiting: true } : state === 'local' && submission?.message ? { guest: true } : null;
    if (info) onPublished(creation.id, game.title, info);
    else onPublished(creation.id, game.title);
  };

  const cancelDelete = () => {
    setConfirming(false);
    requestAnimationFrame(() => deleteButton.current?.focus({ preventScroll: true }));
  };
  const onConfirmKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    cancelDelete();
  };
  const deleteGame = () => {
    store.remove(creation.id);
    // Step 36: its pictures go with it.
    void photoStore.prune(creation.id, []).catch(() => undefined);
    onDeleted();
  };

  const title = draft.title.trim() || 'Untitled game';
  const errorOf = (path: string) => issues[path];
  /** The pill over the paused game: what to do now, or what is wrong. */
  const pill = !ok ? PREVIEW_STALE : previewMode === 'play' ? (hostState === 'over' ? PREVIEW_COPY.over : playFrom !== null ? PLAYING_FROM(playFrom) : PREVIEW_COPY.playing) : tapNote ? PREVIEW_COPY.nothing : PREVIEW_COPY.paused;

  return (
    <div ref={editorRoot} className="create__screen create__screen--world" data-testid="create-editor" data-template={manifest.id} data-valid={ok ? 'true' : 'false'} data-photos={photoAccess} data-preview-mode={previewMode} data-door={door}>
      <section className="grid create create--editor" aria-labelledby={titleId}>
        <div className="create__editor">
          {/* v2.0 step 2: the editor IS the paused game. The preview fills the screen; the pill says what to do; the callouts
              sit on the things the engine drew (`sap:parts`); the rail holds Undo, Shuffle the look and Feel; the Edit and
              Play chips wait at the foot. The way back floats at the top left. */}
          <div className="world" data-testid="create-preview" data-mode={previewMode}>
            <div ref={stageRef} className="world__stage">
              {preview ? (
                <GameHost
                  ref={hostRef}
                  key={creation.id}
                  className="create__host"
                  game={preview as unknown as Record<string, unknown>}
                  photos={photoData}
                  mode={previewMode === 'play' ? 'play' : 'preview'}
                  pace={previewMode === 'edit' ? EDIT_PACE : 1}
                  seek={seek}
                  paused={paused || photoSlot !== null}
                  title={`Preview of ${title}`}
                  debug={debug}
                  gamesOrigin={gamesOrigin}
                  onStateChange={setHostState}
                />
              ) : (
                <p className="create__stage-note">{PREVIEW_STALE}</p>
              )}
              {/* v1.2 step 5: in Edit a tap on the preview selects (never plays): this layer takes it; a vertical swipe stays the page's scroll. */}
              {preview && previewMode === 'edit' ? <div className="create__tap" aria-hidden="true" data-testid="preview-tap" onClick={onPreviewTap} /> : null}
              {highlight && previewMode === 'edit' ? (
                <div className="create__hit" aria-hidden="true" data-testid="hit-highlight" data-part={highlight.key} style={{ left: `${Math.round(highlight.box.x)}px`, top: `${Math.round(highlight.box.y)}px`, width: `${Math.round(highlight.box.w)}px`, height: `${Math.round(highlight.box.h)}px` }}>
                  <span className="create__hit-tag">{highlight.label}</span>
                </div>
              ) : null}
              {/* v2.0 step 2: one callout per part the frame drew, standing on it; the lime one is the selected thing (the hero until a sheet opens). */}
              {preview && previewMode === 'edit' ? (
                <div className="world__callouts" data-testid="callouts">
                  {callouts.map((callout) => (
                    <button
                      key={callout.key}
                      type="button"
                      className="callout"
                      data-testid="callout"
                      data-part={callout.key}
                      data-active={callout.key === hero ? 'true' : undefined}
                      data-side={callout.side}
                      data-x={callout.x}
                      data-y={callout.y}
                      style={{ '--x': `${callout.x}px`, '--y': `${callout.y}px`, '--tail': `${callout.tail}px` } as CSSProperties}
                      aria-expanded={sheetPart?.key === callout.key}
                      onClick={() => openPart(callout.part, 'callout')}
                    >
                      <span className="callout__label">{callout.words.label}</span>
                      <span className="callout__hint">{callout.words.hint}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="world__back">
              <SubBack label={backLabel} onBack={onBack} name="Your games" />
            </div>
            <p className="world__pill" aria-live="polite" data-testid="preview-note" data-state={ok ? (previewMode === 'play' ? 'playing' : 'live') : 'stale'}>
              {pill}
            </p>
            {previewMode === 'edit' ? (
              <div className="world__rail" role="group" aria-label={PREVIEW_COPY.rail}>
                <button type="button" className="rail__btn" disabled={!canUndo(history)} aria-label={PREVIEW_COPY.undo} title={PREVIEW_COPY.undo} data-testid="undo" onClick={undo}>
                  <UndoIcon width={22} height={22} />
                  <span className="rail__word" aria-hidden="true">
                    {PREVIEW_COPY.undo}
                  </span>
                </button>
                <button type="button" className="rail__btn" disabled={!canShuffle} aria-label={PREVIEW_COPY.shuffle} title={PREVIEW_COPY.shuffle} data-testid="shuffle-look" onClick={shuffle}>
                  <ShuffleIcon />
                  <span className="rail__word" aria-hidden="true">
                    {PREVIEW_COPY.shuffleShort}
                  </span>
                </button>
                {feelParams(manifest).length ? (
                  <button ref={feelButton} type="button" className="rail__btn" aria-label={PREVIEW_COPY.feel} title={PREVIEW_COPY.feel} aria-expanded={feelOpen} data-testid="feel-open" onClick={toggleFeel}>
                    <SlidersIcon width={22} height={22} />
                    <span className="rail__word" aria-hidden="true">
                      {PREVIEW_COPY.feel}
                    </span>
                  </button>
                ) : null}
              </div>
            ) : null}
            <div className="world__modes create__modes" role="group" aria-label={PREVIEW_COPY.modes}>
              <button type="button" className="mood create__mode" aria-pressed={previewMode === 'edit'} data-testid="preview-edit" onClick={toEdit}>
                {PREVIEW_COPY.edit}
              </button>
              <button type="button" className="mood create__mode" aria-pressed={previewMode === 'play'} data-testid="preview-play" onClick={toPlay}>
                {PREVIEW_COPY.play}
              </button>
              {previewMode === 'play' && hostState === 'over' ? (
                <button type="button" className="btn btn--ghost create__small create__again" data-testid="preview-again" onClick={playAgain}>
                  {PREVIEW_COPY.again}
                </button>
              ) : null}
            </div>
          </div>

          {/* v1.2 step 5, restyled in v2.0 step 2: under the paused game, the draft's name with Redo, then the parts as chips
              (the keyboard's and screen reader's way to the same sheets as the callouts). The feel words moved into the
              rail's Feel sheet, the level chips into the form's Levels group (the bar's Levels door lands there). */}
          <section className="create__quick quick" aria-labelledby={titleId} data-testid="quick-edit">
            <div className="quick__head">
              <div className="grid__head create__head">
                <h2 className="grid__title create__title" id={titleId}>
                  {title}
                </h2>
                <p className="grid__line">
                  {form.name}. {EDITOR_LINE}
                </p>
              </div>
              <button type="button" className="btn btn--ghost create__small" disabled={!canRedo(history)} data-testid="redo" onClick={redo}>
                <UndoIcon className="paint__redo" />
                {PREVIEW_COPY.redo}
              </button>
            </div>
            <PartsRow parts={parts} open={sheetPart?.key ?? null} onOpen={(part) => openPart(part, 'chip')} />
          </section>

          <form ref={formRef} className="create__form" noValidate onSubmit={(event) => event.preventDefault()}>
            {form.sections.map((section) => (
              <section key={section.id} className="create__section" data-section={section.id} aria-labelledby={`${titleId}-${section.id}`}>
                <h3 className="create__section-title" id={`${titleId}-${section.id}`}>
                  {section.title}
                </h3>
                {/* v1.2 step 3: the input rule opens "How it plays" when the template has variants (what the thumb does), else "Rules". */}
                {section.id === (form.sections.some((s) => s.id === 'play') ? 'play' : 'rules') ? <p className="create__hint">{inputRuleLine(form.inputs)}</p> : null}
                {section.id === 'pictures' && photoAccess === 'guest' ? (
                  <p className="create__hint" data-testid="photo-sign-in">
                    {PHOTO_COPY.signIn}
                  </p>
                ) : null}
                {/* v2.0 step 2: the level chips open the Levels group (a tap shows the level, a long press and a sideways drag moves it); the list and the painter follow. */}
                {section.id === 'levels' && !manifest.content ? <LevelChips manifest={manifest} draft={draft} selected={levelIndex} onSelect={selectLevel} onChange={change} /> : null}
                {section.fields.filter((field) => field.kind !== 'paint' && field.kind !== 'rules').map((field, index) => (
                  <Field
                    key={field.path}
                    eager={section.id === 'pictures' && index === 0}
                    field={field}
                    draft={draft}
                    manifest={manifest}
                    library={library}
                    errors={errorOf(field.path)}
                    issues={field.kind === 'content' && !checked.ok ? checked.issues : undefined}
                    onChange={change}
                    playSound={playSound}
                    level={levelIndex}
                    photo={field.kind === 'asset' && field.asset === 'image' ? ownFor(field.id) : undefined}
                    draw={field.kind === 'asset' && field.asset === 'image' ? drawButton(field.id, 'draw-open') : undefined}
                  />
                ))}
                {/* v1.2 step 4: the level painter and the rule cards, behind one entry under the levels. */}
                {section.fields.some((field) => field.kind === 'paint' || field.kind === 'rules') ? (
                  <Advanced
                    manifest={manifest}
                    draft={draft}
                    errors={{ ...(issues.paint ? { paint: issues.paint } : {}), ...(issues.rules ? { rules: issues.rules } : {}) }}
                    onChange={change}
                    onWatch={watchFrom}
                    onPlay={playFromHere}
                    playing={playFrom !== null}
                    level={levelIndex}
                    onLevel={selectLevel}
                    history={{ canUndo: canUndo(history), canRedo: canRedo(history), undo, redo }}
                    defaultOpen={draft.levels.some((level) => level.pieces !== undefined) || (draft.rules?.length ?? 0) > 0}
                  />
                ) : null}
              </section>
            ))}
            {issues.game?.length ? (
              <p className="create__error" role="alert" data-testid="field-error" data-field="game">
                {issues.game.join(' ')}
              </p>
            ) : null}
          </form>

          <div className="create__danger">
            {confirming ? (
              <div className="profile__confirm diecut" role="group" aria-labelledby={confirmId} data-testid="delete-game-confirm" onKeyDown={onConfirmKey}>
                <h3 className="profile__confirm-title" id={confirmId}>
                  {DELETE_CONFIRM.title}
                </h3>
                <p className="profile__confirm-line">{DELETE_CONFIRM.line}</p>
                <div className="profile__confirm-actions">
                  <button ref={keep} type="button" className="btn btn--ghost" onClick={cancelDelete}>
                    {DELETE_CONFIRM.no}
                  </button>
                  <button type="button" className="btn btn--ghost" data-testid="delete-game-yes" onClick={deleteGame}>
                    {DELETE_CONFIRM.yes}
                  </button>
                </div>
              </div>
            ) : (
              <button ref={deleteButton} type="button" className="btn btn--ghost create__delete" data-testid="delete-game" onClick={() => setConfirming(true)}>
                {DELETE_GAME}
              </button>
            )}
          </div>

          {/* v2.0 step 2: the bottom bar, held at the foot of the screen on paper: the doors to the form's groups (the active one
              lime), then the pink "Play it" (Test on this phone, the screen's one loud action) beside the cream Publish, with
              where Publish stands under them. Last in the DOM so it stays at the bottom while the form scrolls beneath. */}
          <div ref={barRef} className="world__bar" data-testid="editor-bar">
            <div className="bar__doors" role="group" aria-label={PREVIEW_COPY.doors}>
              {doors.map((entry) => (
                <button key={entry.id} type="button" className="bar__pill" aria-pressed={door === entry.id} data-testid="door" data-door={entry.id} onClick={() => goDoor(entry.id)}>
                  {entry.label}
                </button>
              ))}
            </div>
            <div className="bar__actions">
              <button type="button" className="btn btn--primary bar__play" data-testid="test-draft" onClick={test}>
                {PREVIEW_COPY.playIt}
              </button>
              <button
                type="button"
                className="btn btn--ghost bar__publish create__publish"
                data-testid="publish"
                data-state={checking ? 'checking' : undefined}
                aria-disabled={ok && !checking ? undefined : 'true'}
                aria-describedby={blocked ? `${titleId}-blocked` : named.length ? `${titleId}-held` : checking || refusal ? `${titleId}-publish-state` : undefined}
                onClick={() => void publish()}
              >
                {checking ? CHECKING : PUBLISH}
              </button>
            </div>
            {named.length ? (
              <p className="create__held" id={`${titleId}-held`} data-testid="photo-held">
                {PHOTO_COPY.held}
              </p>
            ) : null}
            {toLookAt ? (
              <p className="create__held" data-testid="advanced-note">
                {ADVANCED_NOTE(toLookAt)}
              </p>
            ) : null}
            {blocked && !ok ? (
              <p className="create__error" id={`${titleId}-blocked`} role="alert" data-testid="publish-blocked">
                {FIX_FIRST}
              </p>
            ) : null}
            {/* v1.2 step 1: the server checks the game before it is live for everyone; a refusal says why, calmly, with the way to the field. */}
            {checking ? (
              <p className="create__publish-state" id={`${titleId}-publish-state`} role="status" data-testid="publish-state" data-state="checking">
                {PUBLISH_CHECKING_LINE}
              </p>
            ) : null}
            {!checking && refusal ? (
              <div className="create__refusal" id={`${titleId}-publish-state`} role="alert" data-testid="publish-state" data-state="refused" data-reason={refusal.reason} data-name={refusal.name}>
                <p className="create__refusal-line">{refusal.message}</p>
                {fixSelector(refusal.reason) ? (
                  <button type="button" className="btn btn--ghost create__fix" data-testid="publish-fix" onClick={() => fix(refusal.reason)}>
                    {FIX_IT}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </section>
      {sheetPart && previewMode === 'edit' ? (
        <PartSheet
          part={sheetPart}
          manifest={manifest}
          draft={draft}
          library={library}
          onChange={change}
          onClose={() => {
            setSheet(null);
            setHighlight(null);
          }}
          photoAccess={photoAccess}
          photo={sheetPart.kind === 'slot' ? ownFor(sheetPart.id) : undefined}
          focus={sheet?.focus}
          returnFocus={() => {
            const root = editorRoot.current;
            if (!root) return null;
            const callout = root.querySelector<HTMLElement>(`[data-testid="callout"][data-part="${sheetPart.key}"]`);
            const chip = root.querySelector<HTMLElement>(`[data-testid="part"][data-part="${sheetPart.key}"]`);
            return (sheet?.from === 'chip' ? chip : (callout ?? chip)) ?? null;
          }}
          drawTool={(slot) => drawButton(slot.id, 'sheet-draw-open')}
        />
      ) : null}
      {feelOpen && previewMode === 'edit' ? <FeelSheet manifest={manifest} draft={draft} onChange={change} onClose={() => setFeelOpen(false)} returnFocus={() => feelButton.current} /> : null}
      {photoSlot && allowed ? <PhotoTool manifest={manifest} slotId={photoSlot} creation={creation.id} seed={seedPhoto} check={photoCheck} onUse={placePhoto} onCancel={() => setPhotoSlot(null)} /> : null}
      {drawSlot ? (
        <DrawTool
          manifest={manifest}
          slotId={drawSlot}
          creation={creation.id}
          seed={seedDraw}
          check={drawCheck}
          current={drawingPaths.has(draft.assets[drawSlot] ?? '') ? { drawing: photoData[draft.assets[drawSlot] ?? ''] } : { picture: libraryPicture(draft.assets[drawSlot]) }}
          rasterize={rasterize}
          onUse={placePhoto}
          onCancel={() => setDrawSlot(null)}
        />
      ) : null}
    </div>
  );
}

/** v1.2 step 6: a library picture's path (a base the pixel tool can start from), else nothing. */
const libraryPicture = (path: string | undefined): string | undefined => (path && path.startsWith('/library/') && path.endsWith('.svg') ? path : undefined);

/** v1.2 step 6: the pixel tool for one picture slot (its own lazy chunk; nothing shows while it loads). */
function DrawTool({ manifest, slotId, ...props }: { manifest: TemplateManifest; slotId: string; creation: string; seed: boolean; check: PhotoCheck | null; current: { drawing?: string; picture?: string }; rasterize?: (url: string, size: number) => Promise<Uint8ClampedArray | null>; onUse: (record: PhotoRecord) => void; onCancel: () => void }) {
  const slot = manifest.assetSlots.find((s) => s.id === slotId && s.kind === 'image');
  if (!slot) return null;
  const { rasterize, ...rest } = props;
  return (
    <Suspense fallback={null}>
      <DrawSheet slot={{ id: slot.id, label: slot.label }} {...rest} {...(rasterize ? { rasterize } : {})} />
    </Suspense>
  );
}

/** Step 36: the photo tool for one picture slot (its own lazy chunk; nothing shows while it loads). */
function PhotoTool({ manifest, slotId, creation, seed, check, onUse, onCancel }: { manifest: TemplateManifest; slotId: string; creation: string; seed: boolean; check: PhotoCheck | null; onUse: (record: PhotoRecord) => void; onCancel: () => void }) {
  const slot = manifest.assetSlots.find((s) => s.id === slotId && s.kind === 'image');
  if (!slot) return null;
  // A slot without a size in its manifest is framed square.
  const size = slot.size ?? { w: 256, h: 256 };
  return (
    <Suspense fallback={null}>
      <PhotoSheet slot={{ id: slot.id, label: slot.label, size }} creation={creation} seed={seed} check={check} onUse={onUse} onCancel={onCancel} />
    </Suspense>
  );
}

interface FieldProps {
  field: EditorField;
  draft: Game;
  manifest: TemplateManifest;
  library: Library | null;
  errors: string[] | undefined;
  /** v1.2 step 2: every issue of the draft, for a content field's per-item words. */
  issues?: readonly Issue[];
  /** v1.2 step 5: `key` (the field's path) groups typing and sliding into one undo step. */
  onChange: (next: Game, key?: string) => void;
  playSound: (url: string) => void;
  /** v1.2 step 5: the level shown (the level list marks it; the chips and the painter show the same one). */
  level?: number;
  /** The first pictures load at once (the screen's first images); the rest as they near the view. */
  eager?: boolean;
  /**
   * Step 36, a picture slot of a creator allowed to use their own pictures: the newest picture made for
   * the slot (its `photo:` path, a tile before the library's), the pictures' data, and the photo tool.
   */
  photo?: { path?: string; data: Readonly<Record<string, string>>; onOpen?: () => void; drawing?: boolean };
  /** v1.2 step 6: a picture slot's "Draw your own" (every creator). */
  draw?: ReactNode;
}

/** One generated field: its label, its control by kind, and what is wrong with it in plain words. */
function Field({ field, draft, manifest, library, errors: allErrors, issues, onChange, playSound, eager = false, photo, draw, level }: FieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  // v1.2 step 2: a content field says what is wrong next to each question or scene; under the field, the list's own words only.
  const errors = field.kind === 'content' ? listErrors(manifest, issues) : allErrors;
  const invalid = errors?.length ? true : undefined;
  const describedBy = invalid ? errorId : undefined;
  let control: ReactNode;
  let labelled = false;
  /** v1.2 step 3: a param's calm line under its control (the chosen choice's hint, else the param's). */
  let hint: string | null = null;
  const hintId = `${id}-hint`;

  switch (field.kind) {
    case 'title':
      labelled = true;
      control = <input id={id} className="create__input" type="text" value={draft.title} maxLength={field.max} autoComplete="off" aria-invalid={invalid} aria-describedby={describedBy} onChange={(event) => onChange(withTitle(manifest, draft, event.target.value), field.path)} />;
      break;
    case 'text': {
      labelled = true;
      const value = draft.texts[field.id] ?? '';
      control = (
        <input
          id={id}
          className="create__input"
          type="text"
          value={value}
          maxLength={field.max}
          placeholder={field.fallback}
          autoComplete="off"
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => {
            const texts = { ...draft.texts };
            if (event.target.value === '' && !field.required) delete texts[field.id];
            else texts[field.id] = event.target.value;
            onChange({ ...draft, texts }, field.path);
          }}
        />
      );
      break;
    }
    case 'moods': {
      const full = draft.tags.length >= field.max;
      control = (
        <div className="create__chipset" role="group" aria-labelledby={`${id}-label`} aria-describedby={describedBy}>
          {field.options.map((mood) => {
            const on = draft.tags.includes(mood);
            return (
              <button
                key={mood}
                type="button"
                className="mood"
                aria-pressed={on}
                aria-disabled={!on && full ? 'true' : undefined}
                data-mood={mood}
                onClick={() => {
                  if (on) onChange({ ...draft, tags: draft.tags.filter((tag) => tag !== mood) });
                  else if (!full) onChange({ ...draft, tags: [...draft.tags, mood] });
                }}
              >
                {MOOD_LABELS[mood]}
              </button>
            );
          })}
        </div>
      );
      break;
    }
    case 'asset': {
      const looks = slotLooks(library, manifest.id, field.id);
      const chosen = draft.assets[field.id];
      const pick = (url: string | undefined) => {
        const assets = { ...draft.assets };
        if (url === undefined) delete assets[field.id];
        else assets[field.id] = url;
        onChange({ ...draft, assets });
      };
      const own = photo?.path && photo.data[photo.path] ? { path: photo.path, data: photo.data[photo.path] as string } : null;
      control = (
        <>
        <div className={`create__looks create__chips--${field.asset}`} role="group" aria-labelledby={`${id}-label`} aria-describedby={describedBy} data-invalid={invalid ? 'true' : undefined}>
          {field.required ? null : (
            <button type="button" className="create__chip create__chip--none" aria-pressed={chosen === undefined} data-testid="look" data-asset-slot={field.id} data-look="none" onClick={() => pick(undefined)}>
              {NONE_LOOK}
            </button>
          )}
          {own ? (
            // Step 36: the creator's own picture for this slot, first among the looks (v1.2 step 6: or their drawing, kept square).
            <button type="button" className={`create__chip create__chip--image create__chip--photo${photo?.drawing ? ' create__chip--drawing' : ''}`} aria-pressed={chosen === own.path} aria-label={photo?.drawing ? DRAW_COPY.yours : PHOTO_COPY.yours} title={photo?.drawing ? DRAW_COPY.yours : PHOTO_COPY.yours} data-testid="look" data-asset-slot={field.id} data-look={photo?.drawing ? 'drawing' : 'photo'} onClick={() => pick(own.path)}>
              <img src={own.data} alt="" width={40} height={40} decoding="async" draggable={false} />
            </button>
          ) : null}
          {looks.length === 0 ? <span className="create__hint">{library ? 'No looks in the library for this slot.' : 'Finding the library'}</span> : null}
          {looks.map((entry) => {
            const label = lookLabel(library, entry.look);
            const src = mediaUrl(entry.url);
            return field.asset === 'image' ? (
              <button key={entry.look} type="button" className="create__chip create__chip--image" aria-pressed={chosen === entry.url} aria-label={label} title={label} data-testid="look" data-asset-slot={field.id} data-look={entry.look} onClick={() => pick(entry.url)}>
                <img src={src} crossOrigin={mediaCrossOrigin(src)} alt="" width={40} height={40} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} />
              </button>
            ) : (
              <button
                key={entry.look}
                type="button"
                className="create__chip create__chip--sound"
                aria-pressed={chosen === entry.url}
                data-testid="look"
                data-asset-slot={field.id}
                data-look={entry.look}
                onClick={() => {
                  pick(entry.url);
                  playSound(src);
                }}
              >
                <SoundIcon width={18} height={18} />
                {label}
              </button>
            );
          })}
        </div>
        {photo?.onOpen ? (
          <button type="button" className="btn btn--ghost create__photo" data-testid="photo-open" data-asset-slot={field.id} onClick={photo.onOpen}>
            <CameraIcon width={20} height={20} />
            {PHOTO_COPY.use}
          </button>
        ) : null}
        {draw}
        </>
      );
      break;
    }
    case 'param': {
      const param = field.param;
      const value = paramValue(param, draft);
      const set = (next: number | boolean | string, key?: string) => onChange({ ...draft, params: { ...draft.params, [param.id]: next } }, key);
      hint = paramHint(param, value);
      const paramDescribedBy = [hint ? hintId : null, describedBy].filter(Boolean).join(' ') || undefined;
      if (param.type === 'number') {
        labelled = true;
        const number = typeof value === 'number' ? value : param.default;
        control = (
          <div className="create__slider">
            <input id={id} className="create__range" type="range" min={param.min} max={param.max} step={param.step} value={number} aria-invalid={invalid} aria-describedby={paramDescribedBy} aria-valuetext={String(number)} onChange={(event) => set(snapParam(param, Number(event.target.value)), field.path)} />
            <output className="create__value" htmlFor={id} data-testid="param-value">
              {number}
            </output>
          </div>
        );
      } else if (param.type === 'boolean') {
        const on = value === true;
        control = (
          <button type="button" className="switch" role="switch" aria-checked={on} aria-labelledby={`${id}-label`} aria-describedby={paramDescribedBy} onClick={() => set(!on)}>
            <span className="switch__track" aria-hidden="true">
              <span className="switch__knob" />
            </span>
          </button>
        );
      } else {
        control = (
          <div className="create__chipset" role="group" aria-labelledby={`${id}-label`} aria-describedby={paramDescribedBy}>
            {param.choices.map((choice) => (
              <button key={choice.id} type="button" className="mood" aria-pressed={value === choice.id} data-choice={choice.id} onClick={() => set(choice.id)}>
                {choice.label}
              </button>
            ))}
          </div>
        );
      }
      break;
    }
    case 'content':
      control = <ContentField manifest={manifest} draft={draft} issues={issues ?? []} labelId={`${id}-label`} onChange={(next) => onChange(next, 'content')} />;
      break;
    case 'levels':
      control = <LevelsControl field={field} draft={draft} manifest={manifest} labelId={`${id}-label`} describedBy={describedBy} onChange={onChange} selected={level} />;
      break;
  }

  return (
    <div className={`create__field create__field--${field.kind}`} data-testid="field" data-field={field.path} data-invalid={invalid ? 'true' : undefined}>
      {labelled ? (
        <label className="create__label" htmlFor={id} id={`${id}-label`}>
          {field.label}
        </label>
      ) : (
        <span className="create__label" id={`${id}-label`}>
          {field.label}
        </span>
      )}
      {control}
      {hint ? (
        <p className="create__hint create__param-hint" id={hintId} data-testid="param-hint" data-field={field.path}>
          {hint}
        </p>
      ) : null}
      {invalid ? (
        <p className="create__error" id={errorId} data-testid="field-error" data-field={field.path}>
          {errors?.join(' ')}
        </p>
      ) : null}
    </div>
  );
}

/** A content field's list-level words (the count of questions or scenes, the endings), each once. */
function listErrors(manifest: TemplateManifest, issues: readonly Issue[] | undefined): string[] | undefined {
  const lines = (issues ?? []).filter((issue) => issue.path === 'content' || issue.path === 'content.kind' || issue.path === 'content.questions' || issue.path === 'content.scenes' || issue.path === 'length').map((issue) => fieldIssues(manifest, [issue]).content?.[0] ?? issue.message);
  return lines.length ? [...new Set(lines)] : undefined;
}

function LevelsControl({ field, draft, manifest, labelId, describedBy, onChange, selected }: { field: Extract<EditorField, { kind: 'levels' }>; draft: Game; manifest: TemplateManifest; labelId: string; describedBy?: string; onChange: (next: Game) => void; selected?: number }) {
  const [next, setNext] = useState(field.patterns[0]?.id ?? '');
  const selectId = useId();
  const rules = levelRules(manifest, draft.levels);
  const patternOf = (id: string) => field.patterns.find((p) => p.id === id);
  const length = draftLength(manifest, draft);
  // v1.2 step 5: moves on the whole draft (`levelEdit.ts`): a level's painted pieces and the cards naming its number follow it.
  const setGame = (next: Game | null) => {
    if (next) onChange(next);
  };

  return (
    <div className="create__levels-box" aria-describedby={describedBy}>
      <ol className="create__levels" aria-labelledby={labelId} data-testid="levels">
        {draft.levels.map((level, i) => {
          const pattern = patternOf(level.pattern);
          const name = pattern?.label ?? level.pattern;
          return (
            <li key={`${i}:${level.pattern}:${level.seed ?? ''}`} className="create__level" data-testid="level" data-pattern={level.pattern} data-selected={selected === i ? 'true' : undefined} aria-current={selected === i ? 'true' : undefined}>
              <span className="create__level-name">
                {i + 1}. {name}
              </span>
              <span className="create__level-time">{pattern ? `${pattern.seconds} s` : ''}</span>
              <span className="create__level-actions">
                <button type="button" className="btn btn--ghost create__small" aria-label={`Move level ${i + 1} up`} disabled={i === 0} onClick={() => setGame(moveGameLevel(draft, i, i - 1))}>
                  <ArrowIcon width={18} height={18} />
                </button>
                <button type="button" className="btn btn--ghost create__small create__down" aria-label={`Move level ${i + 1} down`} disabled={i === draft.levels.length - 1} onClick={() => setGame(moveGameLevel(draft, i, i + 1))}>
                  <ArrowIcon width={18} height={18} />
                </button>
                <button type="button" className="btn btn--ghost create__small" aria-label={`Remove level ${i + 1}`} disabled={!rules.canRemove} data-testid="remove-level" onClick={() => setGame(removeGameLevel(manifest, draft, i))}>
                  Remove
                </button>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="create__add">
        <label className="visually-hidden" htmlFor={selectId}>
          Level to add
        </label>
        <select id={selectId} className="create__select" value={next} data-testid="level-pattern" onChange={(event) => setNext(event.target.value)}>
          {field.patterns.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}, {p.seconds} s
            </option>
          ))}
        </select>
        <button type="button" className="btn btn--ghost" disabled={!rules.canAdd} data-testid="add-level" onClick={() => setGame(addGameLevel(manifest, draft, next, nextLevelSeed(draft.levels)))}>
          {ADD_LEVEL}
        </button>
      </div>
      <p className="create__hint" data-testid="length-line">
        {lengthLine(length.expected, draft.length)} {`${rules.min} to ${rules.max} levels.`}
      </p>
    </div>
  );
}
