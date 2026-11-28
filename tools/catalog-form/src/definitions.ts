import type { ImageLookId, SoundLookId } from '@sap/assets';
import { HOUSE_HANDLE, HOUSE_NAME, type CategoryId, type GameLength, type MoodId, type ThirdPartySource } from '@sap/shared';
import type { GameContent, PaintPiece, RuleCard } from '@sap/templates';
import type { Palette } from './assets';
import { DRAWN_DEFINITIONS, type PixelArt } from './drawnGames';
import { LEVEL_DEFINITIONS } from './levelGames';
import { TEXT_DEFINITIONS } from './textGames';
import { VARIANT_DEFINITIONS } from './variantGames';

/**
 * The first-party catalog, hand-written: what the internal form "fills in" for each game. The
 * form (`form.ts`) turns each entry into a validated game JSON whose assets come from the built-in
 * library (step 19, `packages/assets`: `/library/<template>/<slot>/<look>.svg|wav`). Add a game here
 * and run `npm run catalog`; the tests check that what is on disk matches this file.
 */
export interface GameDefinition {
  /** An engine game (the default; step 21 added `ExternalDefinition` beside it). */
  kind?: 'engine';
  id: string;
  /** v1.2 step 2 added the text templates `quiz` and `story` (`textGames.ts`). */
  template: 'tap-timing' | 'runner' | 'flick' | 'quiz' | 'story';
  title: string;
  creator: string;
  /** v1.1 step 3: the creator's handle (`@sap/shared` `HOUSE_HANDLE` for every first-party game: the house account, the team). */
  creatorHandle?: string;
  /**
   * Moods from the vocabulary (step 20, `@sap/shared` `MOODS`): what the game feels like, at most
   * three. The category is not typed here: it is the template's (its manifest's `category`).
   */
  tags: MoodId[];
  /**
   * `short` (the levels run up to 60 s in all) or `medium` (up to 300 s): the run is the sum of each
   * level's pattern seconds over its speed (`@sap/templates` `checkLength`). The form refuses a length
   * more than 10 s off its band and the tests want every game inside its band.
   */
  length: GameLength;
  params: Record<string, number | boolean | string>;
  texts: Record<string, string>;
  /** v1.2 step 4: a level may be painted (`pieces`, `@sap/templates` paint.ts) instead of built from its pattern. */
  levels: Array<{ pattern: string; seed?: number; speed?: number; pieces?: PaintPiece[] }>;
  /** The poster's scene colours (sky, table) and the stand-ins of slots the game leaves empty. */
  palette: Palette;
  /** The library look of every picture (step 19): a themed set from `packages/assets` looks.ts. */
  look: ImageLookId;
  /** The library look of every sound. */
  sound: SoundLookId;
  /** Slots that take another look than `look` / `sound` (a mix: the jungle game with a desert puck). */
  looks?: Record<string, ImageLookId | SoundLookId>;
  /** Leave optional slots empty to exercise the stand-in path; default: every slot gets a library file. */
  skipSlots?: string[];
  /**
   * The card's preview (step 12). Every game gets a poster drawn by the form; a `clip` names a
   * recorded file under `assets/<id>/` (written by `npm run catalog:clips`, not by the form, so
   * the check only asks that it exists) and `seconds` is the length the recorder is asked for.
   * Step 22: every game takes `CLIP_PREVIEW`; the form names the clip's other encoding and its still
   * beside it (`preview.mp4`, `preview.webm`, `preview.webp`), all recorded from real play.
   */
  preview?: { clip?: string; seconds?: number };
  /**
   * Handle mode (step 13): the game keeps vertical swipes and the feed shows an edge handle to
   * leave. Meant for licensed games the checker tags; the one engine game that carries it is a
   * stand-in so the feed's handle mode can be felt and tested end to end.
   */
  handleMode?: boolean;
  /** v1.2 step 2: a text template's questions or scenes (`@sap/templates` content.ts). */
  content?: GameContent;
  /** v1.2 step 4: rule cards (`@sap/templates` cards.ts). */
  rules?: RuleCard[];
  /**
   * v1.2 step 6: picture slots drawn in the editor's pixel tool (`drawnGames.ts` `PixelArt`) instead of a library
   * look: the form writes each as the tool's PNG at `assets/<id>/<slot>.png` (an asset of the catalog, uploaded to the
   * media bucket like the posters) and draws it on the poster.
   */
  drawings?: Readonly<Record<string, PixelArt>>;
}

/**
 * The clip the recorder writes for a game that asks for one: the WebM `clip` every reader of step 12
 * knows; since step 22 the form names its MP4 twin and its still beside it.
 */
export const CLIP_FILE = 'preview.webm';
/** The clip's length: inside the board's 6 to 8 s, the window the recorder picks from a longer take. */
export const CLIP_SECONDS = 7;
/** Every catalog game's preview since step 22: a clip recorded from real play. */
export const CLIP_PREVIEW = { clip: CLIP_FILE, seconds: CLIP_SECONDS } as const;

const ACTION_DEFINITIONS: ReadonlyArray<GameDefinition> = [
  // tap-timing: three beat styles, three tempos, three palettes.
  {
    id: 'neon-metronome',
    template: 'tap-timing',
    title: 'Neon Metronome',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['rhythm', 'chill'],
    length: 'medium',
    params: { bpm: 100, 'hit-window': 130, lives: 3, mirror: false, beat: 'pulse' },
    texts: { title: 'Neon Metronome', cheer: 'Perfect!' },
    levels: [
      { pattern: 'steady', seed: 101 },
      { pattern: 'syncopated', seed: 102 },
      { pattern: 'accelerating', seed: 103 },
    ],
    palette: { bg: '#1b1033', bg2: '#2d1b5e', primary: '#ff4fa3', secondary: '#43e0ff', accent: '#b6f542', ink: '#101418' },
    look: 'neon',
    sound: 'chip',
    preview: CLIP_PREVIEW,
  },
  {
    id: 'ring-of-fire',
    template: 'tap-timing',
    title: 'Ring Of Fire',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['rhythm', 'quick-reflex'],
    length: 'short',
    params: { bpm: 120, 'hit-window': 100, lives: 3, mirror: true, beat: 'ring' },
    texts: { title: 'Ring Of Fire', cheer: 'Blazing!' },
    levels: [
      { pattern: 'steady', seed: 201 },
      { pattern: 'accelerating', seed: 202, speed: 1.2 },
    ],
    palette: { bg: '#2a0a0a', bg2: '#5a1a05', primary: '#ffb347', secondary: '#ff5a5a', accent: '#ffe66d', ink: '#1a0a05' },
    look: 'ember',
    sound: 'buzz',
    skipSlots: ['miss'],
    preview: CLIP_PREVIEW,
  },
  {
    id: 'bouncy-bongo',
    template: 'tap-timing',
    title: 'Bouncy Bongo',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['rhythm', 'silly', 'chill'],
    length: 'medium',
    params: { bpm: 90, 'hit-window': 160, lives: 4, mirror: false, beat: 'bounce' },
    texts: { title: 'Bouncy Bongo', cheer: 'Boing!' },
    levels: [
      { pattern: 'syncopated', seed: 301, speed: 0.9 },
      { pattern: 'syncopated', seed: 302 },
      { pattern: 'steady', seed: 303, speed: 1.2 },
    ],
    palette: { bg: '#0f3d2e', bg2: '#1f6b3a', primary: '#f7c873', secondary: '#ff8c5a', accent: '#b6f542', ink: '#0b2a1f' },
    look: 'jungle',
    sound: 'soft',
    preview: CLIP_PREVIEW,
  },
  {
    id: 'disco-drops',
    template: 'tap-timing',
    title: 'Disco Drops',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['rhythm', 'quick-reflex', 'silly'],
    length: 'short',
    params: { bpm: 140, 'hit-window': 90, lives: 2, mirror: true, beat: 'pulse' },
    texts: { title: 'Disco Drops', cheer: 'Groovy!' },
    levels: [{ pattern: 'accelerating', seed: 401, speed: 1.1 }],
    palette: { bg: '#120a2e', bg2: '#3a0a5e', primary: '#ff4fa3', secondary: '#ffe66d', accent: '#43e0ff', ink: '#0a0518' },
    look: 'candy',
    sound: 'bubble',
    skipSlots: ['backdrop'],
    preview: CLIP_PREVIEW,
  },

  // runner: three times of day, three gravities, three ground shapes.
  {
    id: 'dune-dash',
    template: 'runner',
    title: 'Dune Dash',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['quick-reflex', 'silly'],
    length: 'short',
    params: { speed: 6, gravity: 1, coins: true, theme: 'day' },
    texts: { title: 'Dune Dash', gameover: 'Sand in your shoes!' },
    levels: [
      { pattern: 'flat', seed: 501 },
      { pattern: 'hills', seed: 502, speed: 1.2 },
    ],
    palette: { bg: '#5cc1ff', bg2: '#c98a3e', primary: '#ff8c5a', secondary: '#8a5a2b', accent: '#ffe66d', ink: '#2a1a0a' },
    look: 'desert',
    sound: 'chip',
    preview: CLIP_PREVIEW,
  },
  {
    id: 'midnight-rooftops',
    template: 'runner',
    title: 'Midnight Rooftops',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['quick-reflex'],
    length: 'short',
    params: { speed: 7.5, gravity: 1.2, coins: true, theme: 'night' },
    texts: { title: 'Midnight Rooftops', gameover: 'Long way down.' },
    levels: [
      { pattern: 'gaps', seed: 601 },
      { pattern: 'gaps', seed: 602, speed: 1.3 },
    ],
    palette: { bg: '#0b1020', bg2: '#2a2f4a', primary: '#43e0ff', secondary: '#4a4f6a', accent: '#ffe66d', ink: '#05070f' },
    look: 'night-city',
    sound: 'buzz',
    preview: CLIP_PREVIEW,
  },
  {
    id: 'dusk-dino',
    template: 'runner',
    title: 'Dusk Dino',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['chill', 'silly'],
    length: 'medium',
    params: { speed: 5, gravity: 0.8, coins: false, theme: 'dusk' },
    texts: { title: 'Dusk Dino', gameover: 'Roar... ouch.' },
    levels: [
      { pattern: 'flat', seed: 701, speed: 0.8 },
      { pattern: 'hills', seed: 702 },
      { pattern: 'gaps', seed: 703 },
    ],
    palette: { bg: '#3a2850', bg2: '#5a3a3a', primary: '#b6f542', secondary: '#8a4a6a', accent: '#ff8c5a', ink: '#1a0f20' },
    look: 'jungle',
    sound: 'soft',
    skipSlots: ['coin', 'ground'],
    preview: CLIP_PREVIEW,
  },
  {
    id: 'moon-hop',
    template: 'runner',
    title: 'Moon Hop',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['chill'],
    length: 'medium',
    params: { speed: 4.5, gravity: 0.5, coins: true, theme: 'night' },
    texts: { title: 'Moon Hop', gameover: 'Lost in space' },
    levels: [
      { pattern: 'hills', seed: 801 },
      { pattern: 'hills', seed: 802, speed: 1.3 },
      { pattern: 'flat', seed: 803 },
    ],
    palette: { bg: '#0b1020', bg2: '#8d8d99', primary: '#f4f1ea', secondary: '#5e5e70', accent: '#43e0ff', ink: '#0b0b14' },
    look: 'ice',
    sound: 'bubble',
    preview: CLIP_PREVIEW,
  },

  // flick: three tables, three powers, three wall densities.
  {
    id: 'backyard-hoops',
    template: 'flick',
    title: 'Backyard Hoops',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['aim'],
    length: 'short',
    params: { friction: 0.05, power: 3, walls: 1, 'tilt-assist': false, table: 'felt' },
    texts: { title: 'Backyard Hoops', win: 'Swish!' },
    levels: [
      { pattern: 'open', seed: 901 },
      { pattern: 'corridor', seed: 902 },
      { pattern: 'corridor', seed: 903 },
    ],
    palette: { bg: '#2f8a52', bg2: '#1f5e38', primary: '#ff8c5a', secondary: '#f4f1ea', accent: '#ff4fa3', ink: '#101418' },
    look: 'jungle',
    sound: 'soft',
    looks: { puck: 'desert' },
    preview: CLIP_PREVIEW,
  },
  {
    id: 'ice-puck-panic',
    template: 'flick',
    title: 'Ice Puck Panic',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['aim', 'quick-reflex'],
    length: 'short',
    params: { friction: 0.03, power: 3.5, walls: 3, 'tilt-assist': true, table: 'ice' },
    texts: { title: 'Ice Puck Panic', win: 'Goal!' },
    levels: [
      { pattern: 'corridor', seed: 1001 },
      { pattern: 'corridor', seed: 1002, speed: 1.2 },
      { pattern: 'open', seed: 1003 },
    ],
    palette: { bg: '#7fc4e8', bg2: '#3f86b8', primary: '#101418', secondary: '#1b2a4a', accent: '#ff5a5a', ink: '#f4f1ea' },
    look: 'ice',
    sound: 'buzz',
    skipSlots: ['bounce'],
    preview: CLIP_PREVIEW,
  },
  {
    id: 'sandcastle-siege',
    template: 'flick',
    title: 'Sandcastle Siege',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['aim', 'chill'],
    length: 'medium',
    params: { friction: 0.08, power: 4, walls: 2, 'tilt-assist': false, table: 'sand' },
    texts: { title: 'Sandcastle Siege', win: 'Splash!' },
    levels: [
      { pattern: 'open', seed: 1101, speed: 0.8 },
      { pattern: 'open', seed: 1102 },
      { pattern: 'maze', seed: 1103 },
    ],
    palette: { bg: '#e3b878', bg2: '#b98646', primary: '#ff5a5a', secondary: '#5a3a1a', accent: '#43e0ff', ink: '#2a1a0a' },
    look: 'beach',
    sound: 'bubble',
    skipSlots: ['wall'],
    preview: CLIP_PREVIEW,
  },
  {
    id: 'pinball-alley',
    template: 'flick',
    title: 'Pinball Alley',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['aim', 'brainy'],
    length: 'medium',
    params: { friction: 0.02, power: 2.5, walls: 5, 'tilt-assist': false, table: 'felt' },
    texts: { title: 'Pinball Alley', win: 'Jackpot!' },
    levels: [
      { pattern: 'maze', seed: 1201 },
      { pattern: 'maze', seed: 1202, speed: 1.2 },
      { pattern: 'maze', seed: 1203, speed: 1.4 },
    ],
    palette: { bg: '#101418', bg2: '#2a2f3a', primary: '#c0c4cc', secondary: '#ff4fa3', accent: '#b6f542', ink: '#05070a' },
    look: 'neon',
    sound: 'chip',
    preview: CLIP_PREVIEW,
  },

  // Handle mode (step 13): a stand-in for a licensed game that needs vertical input. It plays like
  // the other flick games (no template offers vertical drag), but the feed runs it in handle mode:
  // swipes over the play area stay with the game and the edge handle leaves. Last in hand order so
  // the proofs that count frames on the first cards are untouched.
  {
    id: 'rope-drop',
    template: 'flick',
    title: 'Rope Drop',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['aim', 'brainy'],
    length: 'short',
    params: { friction: 0.05, power: 3, walls: 4, 'tilt-assist': false, table: 'ice' },
    texts: { title: 'Rope Drop', win: 'Down the hatch!' },
    levels: [
      { pattern: 'corridor', seed: 1301 },
      { pattern: 'open', seed: 1302, speed: 1.1 },
    ],
    palette: { bg: '#1a2a3a', bg2: '#0f1a26', primary: '#ffe66d', secondary: '#43e0ff', accent: '#ff4fa3', ink: '#0a1018' },
    look: 'night-city',
    sound: 'chip',
    handleMode: true,
    preview: CLIP_PREVIEW,
  },
];

/**
 * The engine games in hand order: the action templates' games, then (v1.2 step 2) the text templates'
 * (`textGames.ts`), and `rope-drop`, the handle-mode stand-in, still last.
 */
// v1.2 step 3: the variant games after the text games (`variantGames.ts`); `rope-drop` stays last.
export const DEFINITIONS: ReadonlyArray<GameDefinition> = [...ACTION_DEFINITIONS.slice(0, -1), ...TEXT_DEFINITIONS, ...VARIANT_DEFINITIONS, ...LEVEL_DEFINITIONS, ...DRAWN_DEFINITIONS, ...ACTION_DEFINITIONS.slice(-1)];

/**
 * A third-party game (step 21): a submitted or licensed HTML5 build on the game origin, not a
 * template. The form writes its entry JSON (validated by `@sap/templates` `validateEntry`), its index
 * entry (template `html5`, the build path) and a stand-in poster; it writes no assets or levels (the
 * build brings its own) and checks no pacing (the declared length is the developer's: there are no levels
 * to pace; the checker of step 40 records how long a run without input lasts). Step 40's packager
 * (`npm run sap:package`, `tools/sap-check`) makes one from a developer's checked build (its
 * `definition.json`), with the checker's `handleMode`.
 */
export interface ExternalDefinition {
  kind: 'external';
  id: string;
  source: ThirdPartySource;
  title: string;
  creator: string;
  /** v1.1 step 3: the creator's handle (the house account's for a first-party build; absent for a developer without one). */
  creatorHandle?: string;
  /** What kind of game it is: declared, since a build has no manifest. */
  category: CategoryId;
  tags: MoodId[];
  length: GameLength;
  /** The build's page, a root-relative path on the game origin (`/builds/<id>/`). */
  build: string;
  /** The stand-in poster's colours (`buildPosterFor`; the packager picks one of a few by id); the card shows the recorded clip's still over it. */
  palette: Palette;
  /** A recorded clip under `assets/<id>/` (step 22 records builds too), and its length. */
  preview?: { clip?: string; seconds?: number };
  /** The build needs vertical input: the feed runs it in handle mode. */
  handleMode?: boolean;
}

export type CatalogDefinition = GameDefinition | ExternalDefinition;

export const isExternalDefinition = (def: CatalogDefinition): def is ExternalDefinition => def.kind === 'external';

/**
 * The third-party games. `pop-parade` is the reference build that proves the platform is source-agnostic:
 * `apps/games/public/builds/pop-parade/` (a folder of plain files on the SDK since step 40: `index.html`,
 * its stylesheet, `pop-parade.js` and the SDK's drop-in `sap-sdk.js`), tap only, no vertical input; the
 * checker passes it (`npm run sap:check -- apps/games/public/builds/pop-parade --id pop-parade`).
 */
export const EXTERNAL_DEFINITIONS: ReadonlyArray<ExternalDefinition> = [
  {
    kind: 'external',
    id: 'pop-parade',
    source: 'submitted',
    title: 'Pop Parade',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'timing',
    tags: ['quick-reflex', 'silly'],
    length: 'short',
    build: '/builds/pop-parade/',
    palette: { bg: '#3b1d6e', bg2: '#ff8fb8', primary: '#ffe66d', secondary: '#43e0ff', accent: '#ff4fa3', ink: '#1a0f33' },
    preview: CLIP_PREVIEW,
  },
  // Meldrop (2026-11-28, the owner's own build, credited to the house account at the owner's word): drop blobs, merge
  // twins, climb to Mega Meld; plain files on the SDK (sap-sdk.js 1.0.0), `npm run sap:check -- apps/games/public/builds/meldrop
  // --id meldrop`: 10 PASS, 1 WARN (a merge game does not end within 12 s without input, so sap:over is not seen there).
  {
    kind: 'external',
    id: 'meldrop',
    source: 'submitted',
    title: 'Meldrop',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'physics',
    tags: ['chill', 'brainy'],
    length: 'medium',
    build: '/builds/meldrop/',
    palette: { bg: '#2a1458', bg2: '#5b2ca0', primary: '#ffd23f', secondary: '#43e0ff', accent: '#ff4fa3', ink: '#140a2e' },
    preview: CLIP_PREVIEW,
  },
];

/**
 * The whole catalog in hand order (what `npm run catalog` writes): the engine games with the
 * third-party fixture just before the handle-mode stand-in. Positions 0 to 2 stay engine games (the
 * preload and feed proofs count the engine player's frames there) and `rope-drop` stays last.
 */
// 2026-11-28: a later build (Meldrop) sits after the engine game that follows Pop Parade, so every build is followed by an
// engine game (sources.spec's warm card) and `rope-drop` stays last.
export const CATALOG_DEFINITIONS: ReadonlyArray<CatalogDefinition> = [...DEFINITIONS.slice(0, -2), ...EXTERNAL_DEFINITIONS.slice(0, 1), ...DEFINITIONS.slice(-2, -1), ...EXTERNAL_DEFINITIONS.slice(1), ...DEFINITIONS.slice(-1)];
