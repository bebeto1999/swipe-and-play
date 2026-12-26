import { HOUSE_HANDLE, HOUSE_NAME, type CategoryId, type GameLength, type MoodId, type ThirdPartySource } from '@sap/shared';
import type { Palette } from './assets';
import { CLIP_PREVIEW } from './clip';
import { MMINER_DEFINITIONS } from './mminer';

export { CLIP_FILE, CLIP_PREVIEW, CLIP_SECONDS } from './clip';

/**
 * The first-party catalog, hand-written: what the internal form "fills in" for each game. Add a game here and run
 * `npm run catalog`; the tests check that what is on disk matches this file.
 *
 * 2026-12-07 (the owner's decision): the app goes without the old engine until the new one is merged back, so the
 * engine games (the templates' games, their text, variant, level and drawn games) left the catalog with it; what
 * remains are the outside HTML5 builds. The engine games are on the branch `backup/engine-2026-12-07`.
 */

/**
 * A third-party game (step 21): a submitted or licensed HTML5 build on the game origin, not a
 * template. The form writes its entry JSON (validated by `validateEntry`, `entry.ts`), its index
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
  /**
   * Game descriptions (2026-12-09): one line under the title on the card, like an Instagram caption (the house writes
   * one of at most 100 characters; the rule allows 120 on two lines: `@sap/shared` descriptions.ts).
   */
  description?: string;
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
  /**
   * 2026-12-22: the UTC day the game goes live (`YYYY-MM-DD`). A house game with one leads every player's feed and Home for
   * its first 14 days (`apps/web/src/feed/order.ts` `houseNews`), so give every NEW house game its day.
   */
  added?: string;
  /** 2026-12-22: the song under its silent preview, a `PREVIEW_MUSIC` id; none: the app picks one by the kind of game. */
  song?: string;
  /** 2026-12-25: its clip was recorded with the game's own sound: that plays, and no song (none is named). */
  clipSound?: boolean;
}

/** A catalog game's definition. Until the new engine is merged back, only outside builds (2026-12-07). */
export type CatalogDefinition = ExternalDefinition;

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
    description: 'Pop the balloons as they float up, before three of them get away.',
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
    description: 'Drop the blobs, merge matching twins and climb all the way to Mega Meld.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'physics',
    tags: ['chill', 'brainy'],
    length: 'medium',
    build: '/builds/meldrop/',
    palette: { bg: '#2a1458', bg2: '#5b2ca0', primary: '#ffd23f', secondary: '#43e0ff', accent: '#ff4fa3', ink: '#140a2e' },
    preview: CLIP_PREVIEW,
  },
  // The four Unity games (2026-12-25, Unity 6000.7.1f1): sources and how to build them in `unity-games/` (README.md there).
  // Code and data are gzip files the page unpacks (`shell.js`), so a build stays far under the 15 MB of the checker.
  {
    kind: 'external',
    id: 'glowcoil',
    source: 'submitted',
    title: 'Glowcoil',
    description: 'Steer a snake of light round a tiny dark planet, close loops and make it bloom.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'timing',
    tags: ['chill', 'quick-reflex'],
    length: 'medium',
    build: '/builds/glowcoil/',
    palette: { bg: '#0e1440', bg2: '#3a2a86', primary: '#7dffb0', secondary: '#ff7ac8', accent: '#ffd95a', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-25',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'slippyderby',
    source: 'submitted',
    title: 'Slippy Derby',
    description: 'Race nine rivals down a giant water slide, and leap off the edge for a shortcut.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'runner',
    tags: ['quick-reflex', 'silly'],
    length: 'medium',
    build: '/builds/slippyderby/',
    palette: { bg: '#39b7f0', bg2: '#7fe3f5', primary: '#ff6b9a', secondary: '#ffd23a', accent: '#ff8a3d', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-25',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'chophop',
    source: 'submitted',
    title: 'Chop Hop',
    description: 'Tap to flip the knife, slice everything on the counter and land on a big number.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'timing',
    tags: ['quick-reflex', 'silly'],
    length: 'short',
    build: '/builds/chophop/',
    palette: { bg: '#2c8f88', bg2: '#7a3f78', primary: '#ff4d5e', secondary: '#ffb84d', accent: '#ffe14a', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    added: '2026-12-25',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'noodlepup',
    source: 'submitted',
    title: 'Noodle Pup',
    description: 'Swipe to stretch a very long dog until it fills every tile of the garden.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'physics',
    tags: ['brainy', 'chill', 'silly'],
    length: 'medium',
    build: '/builds/noodlepup/',
    palette: { bg: '#ffc36b', bg2: '#ff9e7a', primary: '#b5652f', secondary: '#5cc8b8', accent: '#ff5d73', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-25',
    clipSound: true,
  },
  // Ten more in Unity (2026-12-26). `clipSound`: their previews carry the run's own sound; without the line a song is laid under them.
  {
    kind: 'external',
    id: 'skydip',
    source: 'submitted',
    title: 'Skydip',
    description: 'Hold to spin the penguin, let go to dive clean through globes of water.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'timing',
    tags: ['quick-reflex', 'silly'],
    length: 'medium',
    build: '/builds/skydip/',
    palette: { bg: '#ffb9a0', bg2: '#5f8df0', primary: '#31448c', secondary: '#2f9dff', accent: '#ffd21c', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'octogoal',
    source: 'submitted',
    title: 'Octogoal',
    description: 'Swipe to bend the ball past an octopus goalkeeper with eight busy arms.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'timing',
    tags: ['aim', 'silly'],
    length: 'medium',
    build: '/builds/octogoal/',
    palette: { bg: '#59b9ec', bg2: '#16b3b0', primary: '#ff6f73', secondary: '#f5c98a', accent: '#ffe14a', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'ropetroop',
    source: 'submitted',
    title: 'Rope Troop',
    description: 'Tap to make the whole gang jump the rope, and watch the line grow.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'timing',
    tags: ['rhythm', 'quick-reflex', 'silly'],
    length: 'medium',
    build: '/builds/ropetroop/',
    palette: { bg: '#e8935a', bg2: '#4fb78a', primary: '#ff7fa8', secondary: '#8fddb0', accent: '#ffe14a', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'snowplop',
    source: 'submitted',
    title: 'Snowplop',
    description: 'Drag to roll a snowball down the hill, and stack three into a silly snowman.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'runner',
    tags: ['chill', 'silly'],
    length: 'medium',
    build: '/builds/snowplop/',
    palette: { bg: '#6f6fc4', bg2: '#d58fb8', primary: '#22307e', secondary: '#8fd8ff', accent: '#ffd23a', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'toppletrain',
    source: 'submitted',
    title: 'Topple Train',
    description: 'Hold to speed up, ease off in the bends, and keep the wobbly tower of animals aboard.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'timing',
    tags: ['quick-reflex', 'silly'],
    length: 'medium',
    build: '/builds/toppletrain/',
    palette: { bg: '#2c1a44', bg2: '#1d5a60', primary: '#ff4a45', secondary: '#9a9be0', accent: '#ffcf3a', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'clatterline',
    source: 'submitted',
    title: 'Clatterline',
    description: 'Drag to lay dominoes past books and mugs, and stay ahead of the falling wave.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'physics',
    tags: ['quick-reflex', 'aim'],
    length: 'medium',
    build: '/builds/clatterline/',
    palette: { bg: '#5a2358', bg2: '#8a2f6a', primary: '#ff6f8a', secondary: '#62c8ff', accent: '#ffd23a', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'snugpot',
    source: 'submitted',
    title: 'Snug Pot',
    description: 'Drag to shape spinning clay so that each sleepy animal fits its new home.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'physics',
    tags: ['chill', 'brainy'],
    length: 'medium',
    build: '/builds/snugpot/',
    palette: { bg: '#5a3358', bg2: '#7d4a6e', primary: '#e0793f', secondary: '#7fc6a4', accent: '#ffcf8a', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'whooshfish',
    source: 'submitted',
    title: 'Whooshfish',
    description: 'Hold to puff up, let go to whoosh, and climb the reef before the pink foam does.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'physics',
    tags: ['aim', 'silly'],
    length: 'medium',
    build: '/builds/whooshfish/',
    palette: { bg: '#0c4a78', bg2: '#062a4c', primary: '#ffc928', secondary: '#35d0c8', accent: '#ff7ab8', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'zestyloop',
    source: 'submitted',
    title: 'Zesty Loop',
    description: 'Hold to peel one long curly ribbon, and lift over every bump before it snaps.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'timing',
    tags: ['chill', 'quick-reflex'],
    length: 'medium',
    build: '/builds/zestyloop/',
    palette: { bg: '#2f9ad8', bg2: '#3fae7a', primary: '#ff8a12', secondary: '#58b51c', accent: '#ffe14a', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'ticktrot',
    source: 'submitted',
    title: 'Tick Trot',
    description: 'Steer a wind-up toy, then lift to leap to the next one before the key stops.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'runner',
    tags: ['quick-reflex', 'silly'],
    length: 'medium',
    build: '/builds/ticktrot/',
    palette: { bg: '#c8783a', bg2: '#8a4a2a', primary: '#e83a2a', secondary: '#3fc4a0', accent: '#ffd23a', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'crownswap',
    source: 'submitted',
    title: 'Crown Swap',
    description: 'Swap royal sweets, match three, make striped jellies and sugar bombs, and please the pudding king.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'quiz',
    tags: ['brainy', 'chill'],
    length: 'medium',
    build: '/builds/crownswap/',
    palette: { bg: '#e88aa4', bg2: '#5a1838', primary: '#ffd348', secondary: '#ff3b5c', accent: '#3d9bff', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'quartetto',
    source: 'submitted',
    title: 'Quartetto',
    description: 'Tap, hold and glide old tunes down four lanes while a walrus, frog, cat and bird sing your notes.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'timing',
    tags: ['rhythm', 'quick-reflex'],
    length: 'medium',
    build: '/builds/quartetto/',
    palette: { bg: '#1a0f2e', bg2: '#5a49e0', primary: '#ffd348', secondary: '#ff5cab', accent: '#37d65c', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'bopalong',
    source: 'submitted',
    title: 'Bopalong',
    description: 'Steer a ball that hops to old tunes from drum to drum. Every fork you take changes the band.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'timing',
    tags: ['rhythm', 'quick-reflex'],
    length: 'medium',
    build: '/builds/bopalong/',
    palette: { bg: '#5fb4f4', bg2: '#2f8df0', primary: '#ffd348', secondary: '#ff3f5c', accent: '#3fd063', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'puzzle',
    source: 'submitted',
    title: 'Colour Match',
    description: 'Slide paint into the patches next door until each jelly monster is one colour, before time runs out.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'quiz',
    tags: ['brainy', 'quick-reflex'],
    length: 'medium',
    build: '/builds/puzzle/',
    palette: { bg: '#cfe6ff', bg2: '#2f8dff', primary: '#a452f5', secondary: '#ff4560', accent: '#ffc21f', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'nightswarm',
    source: 'submitted',
    title: 'Night Swarm',
    description: 'Carry the lantern through the garden, gather dew, pick a flower’s gift and hold out until dawn.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'timing',
    tags: ['chill', 'aim'],
    length: 'medium',
    build: '/builds/nightswarm/',
    palette: { bg: '#0d2b3a', bg2: '#48a862', primary: '#ff7ac0', secondary: '#4fd8ff', accent: '#ffd98a', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'tankbrawl',
    source: 'submitted',
    title: 'Tank Brawl',
    description: 'Drag to drive your toy tank, let go to fire. Shells that bounce first pay double or triple.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'timing',
    tags: ['aim', 'quick-reflex'],
    length: 'medium',
    build: '/builds/tankbrawl/',
    palette: { bg: '#e8c39a', bg2: '#5fc48a', primary: '#2f9bff', secondary: '#ff5148', accent: '#ffd93b', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'sneakylevel',
    source: 'submitted',
    title: 'Sneaky Level',
    description: 'A toy theatre full of tricks. The puppet runs by itself: tap to jump, and do not be fooled.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'runner',
    tags: ['quick-reflex', 'silly'],
    length: 'medium',
    build: '/builds/sneakylevel/',
    palette: { bg: '#5a1c3c', bg2: '#e8344e', primary: '#ffd348', secondary: '#1fa7a0', accent: '#eab679', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'gridiron',
    source: 'submitted',
    title: 'Gridiron Drive',
    description: 'Tap a free catcher to throw, then drag to dodge the diving defenders all the way to the end.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'timing',
    tags: ['quick-reflex', 'aim'],
    length: 'medium',
    build: '/builds/gridiron/',
    palette: { bg: '#3f7fe0', bg2: '#5cbd61', primary: '#ff7a2e', secondary: '#6152d1', accent: '#ffd23c', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'hauntedkeep',
    source: 'submitted',
    title: 'Haunted Keep',
    description: 'Drag the light to melt the ghosts, but let the king sleep. Every morning, choose a gift.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'timing',
    tags: ['quick-reflex', 'brainy'],
    length: 'medium',
    build: '/builds/hauntedkeep/',
    palette: { bg: '#1c1f4a', bg2: '#6a5aa8', primary: '#ffb347', secondary: '#7de0d0', accent: '#ff5a4a', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'hillclimber',
    source: 'submitted',
    title: 'Hill Climber',
    description: 'Hold to drive, let go to land. Jump for stars, flip for fuel, and reach the next flag.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'physics',
    tags: ['silly', 'quick-reflex'],
    length: 'medium',
    build: '/builds/hillclimber/',
    palette: { bg: '#8fd3f5', bg2: '#fff2cf', primary: '#ff5a43', secondary: '#63cf5a', accent: '#ffd23c', ink: '#3a2436' },
    preview: CLIP_PREVIEW,
    added: '2026-12-26',
    clipSound: true,
  },
  {
    kind: 'external',
    id: 'stuntbike',
    source: 'submitted',
    title: 'Stunt Bike',
    description: 'Hold for speed, hit the green, then slide to flip. A hen, a motorbike and thirty wild jumps.',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    category: 'physics',
    tags: ['silly', 'aim'],
    length: 'medium',
    build: '/builds/stuntbike/',
    palette: { bg: '#3b2a78', bg2: '#ff9a7a', primary: '#ff7a2e', secondary: '#4fdc7c', accent: '#ffd23c', ink: '#ffffff' },
    preview: CLIP_PREVIEW,
    handleMode: true,
    added: '2026-12-26',
    clipSound: true,
  },
];

/**
 * The whole catalog in hand order (what `npm run catalog` writes): the outside builds, then the mMiner engine's games
 * (the merge, `mminer.ts`, written by the merge's import).
 */
export const CATALOG_DEFINITIONS: ReadonlyArray<CatalogDefinition> = [...EXTERNAL_DEFINITIONS, ...MMINER_DEFINITIONS];
