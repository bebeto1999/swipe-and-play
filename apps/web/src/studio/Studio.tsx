import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { BEAT_MS_MAX, CARD_KIND_LABELS, PATH_MS_MAX, SAY_MAX_CHARS, TITLE_MAX_CHARS, cardHeroOf, type Effect, deckReading, deckTemplateKey, readerOf, thingSentence, validateDeckForPlay, type Deck, type Dial, type PathPlay, type Thing } from '@sap/deck';
import { DRAWING_TYPE, drawingDataUrl, encodeDrawing } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { createMemoryStore } from '../events/store';
import { createTracker } from '../events/track';
import { CloseIcon, SlidersIcon } from '../feed/icons';
import { GameHost, type GameHostHandle } from '../game/GameHost';
import { GamePlayer } from '../grid/GamePlayer';
import { ReportContext } from '../moderation/useReports';
import { createPerf } from '../perf/perf';
import { dayLabel } from '../profile/Profile';
import { SubBack } from '../shell/SubBack';
import { createHistoryStore } from '../profile/history';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { UndoIcon } from '../create/paintIcons';
import { appPublishSync, creatorName, type CreationsStore, type CreationsSync } from '../create/creations';
import { BRICK_SEED_PARAM, COPY_SEED_PARAM, DECK_SEED_PARAM, PICTURE_SEED_PARAM, PROGRESS_SEED_PARAM, TIER_SEED_PARAM, EXPORT_SEED_PARAM, SHELF_REPORT_SEED_PARAM, SHELF_SEED_PARAM, RULE_SEED_PARAM, STUDIO_OPEN_PARAM, STUDIO_START_PARAM, STUDIO_REMIX_PARAM, REMIX_SEED_PARAM, TEACH_SEED_PARAM, createUrl, type CreateView } from '../create/route';
import { DrawSheet, seedDrawing } from '../create/DrawSheet';
import type { PhotoCheck } from '../create/photoCheck';
import { DRAW_COPY } from '../create/photoRules';
import { PHOTO_RECORD_VERSION, appPhotos, pictureRef, type PhotoRecord, type PhotoStore } from '../create/photos';
import { PICTURE_COPY, localPictureRefs, refsKeptBy, withDrawnThing, withPicture, withPictureKeys, type PictureTarget } from './pictures';
import { checkDrawings as checkDrawingsOf } from './drawings';
import { PictureSheet, type Drawn } from './PictureSheet';
import { appStudioDrafts, newStudioId, type StudioDraft, type StudioDrafts } from './drafts';
import { canRedo, canUndo, emptyHistory, record, redo as redoStep, undo as undoStep, type PatchHistory } from './patch';
import { STARTERS, deckFromLite, deckFromStarter, starterLine, starterNamed, withNewGameDefaults, type Starter } from './starters';
import { appSettings } from '../settings/prefs';
import { CATALOG_STARTER_PREFIX, catalogDecks, catalogStarter, catalogStartersOn, isCatalogStarter, kindsLine, knobsLine, takeCatalogStart } from './catalogStarters';
import type { CatalogV2Deck } from '@sap/shared/catalog-v2';
import { dialRows, setDialCustom, thingTray, tryEdit, type TrayChoice, type TrayRow } from './tray';
import { AddCardSheet, CardSheet, DeckRow, DialScope, MomentSheet, ModeSheet, ModesSection, RulesSheet } from './DeckSheets';
import { addCardOf, moveCardBy, pickedCardOf, takeOutCard, worldDeck } from './deckrow';
import { tryMoment, withMoment, withoutMoment } from './moments';
import { modesOf, modesSection, removeMode } from './modes';
import { COPY_COPY, copyThingInto } from './copy';
import { makeDeckPoster } from './deckPoster';
import { BrickSheet, BricksSection, ShelfSheet } from './BrickSheets';
import { ExportSheet, GameSection, ProgressSheet, TierSheet } from './GameSheets';
import { appExportSources, makeExport } from './export';
import { TIER_COPY } from './tier';
import { dropBrick, makeBrick } from './brick';
import { appBrickShelf, appBrickSync, flushShelf, type BrickShelf, type BrickSync, type ShelfBrick } from './shelf';
import { STUDIO_PUBLISH_COPY, flushStudio, liveWords, publishDraft, publishLine, publishProblem, refusalOf, type PublishFix, type PublishRefusal } from './publish';
import { FATE_CHOICES, RULE_GRID, RULE_MORE, effectLabel, fateTitle, pairOf, ruleEffects, ruleReads, ruleStart, ruleTitle, ruleValues, sameEffect, withRule, type RuleDraft, type RulePair } from './rule';
import { beatCardOf, groundOf, lessonsFor, lineOf, pathFromDrag, pathIdFor, pathSeconds, stageScale, traceFromDrag, withBeat, withGround, withLine, withPath, worldMapOf, type Lesson, type PartBox } from './teach';
import { REACTION_MS_MAX, emptyRecording, gestureOf, lastDrag, lift, liftAll, movesFromRecording, press, reactionResults, recordingSummary, rhythmFromRecording, slide, summaryWords, tapsOf, withSpawnRhythm, type Becomes, type RecordOptions, type Recording } from './record';
import { REMIX_COPY, makeRemix, remixRequestFor, withNoRemix, type BrickRemixSource } from './remix';
import { takeRemix } from '../create/remixStart';
import { takeStudioOpen } from '../create/rootGames';
import { ChartIcon } from '../create/photoIcons';
import { STATS_ENTRY } from '../create/Stats';
import { RemixCredit } from '../social/RemixCredit';
import { remixDeck } from '@sap/deck';
import '../styles/studio.css';

/**
 * Studio (v2.0 step 14, `e2studi`), a lazy chunk behind Your games' More door: the only app code that carries the
 * whole `@sap/deck` (zod, the converter) beside the game origin's player. "The world is the editor" (the design
 * canvas's screens A to F in the Style 3 look of `design.md` "Studio"):
 * - Studio's home (`&studio=1`): the Studio games on this device, the starter decks (one per card kind, and a mixed
 *   one), and the creator's Lite games, each opened as a deck by step 13's converter (a copy; its notes shown).
 * - The world (`&studio=1&deck=<id>`): the game itself, paused (the runtime at `STUDIO_PACE` on the inline route),
 *   under the pill; a tap on a thing (the runtime's own hit record, `sap:hit`) opens its sticker tray (screen A: six
 *   rows of pills, each swapped for a word that fits, "Reads as"); the rail's Undo, Redo and Feel (screen E, the dials,
 *   "Try it for 5 s"); every edit is one JSON patch step and saved on the device at once; the bar's pink Play it.
 * - Play it (`&test=1`): the game full-screen on the v2 runtime, the feed's own card on throwaway stores.
 * - Pinch two things (screen B, v2.0 step 14b): two fingers on two things in the world (or the tray's Touch "+") open
 *   "When Frog touches Coin…", the one fixed list of effects, the other thing's fate, Try it, Stick it on.
 * - Teach by doing (screen C, v2.0 step 14b): Draw a path, Trace the ground, Tap a beat on the world itself (its bar turns
 *   into Record again · Keep it while it is taught), Say a line.
 * - The deck row, the rule cards' timeline and Modes (v2.0 step 14c, `DeckSheets.tsx`).
 * - Publish (v2.0 step 14d, `publish.ts`): the bar's cream Publish beside the pink Play it, Lite's path for a deck (the
 *   names on the phone, the poster of the first card, Checking, Live, the calm refusal and Fix it); "Name it" under the
 *   world; and "Copy to another game" on a thing's tray (`copy.ts`: the thing into another Studio game on this device).
 */
export const STUDIO_COPY = {
  title: 'Studio',
  line: 'Build a game from things, stickers and cards. Tap any thing in it to change what it is, how it moves and what it does.',
  back: 'Back to your games',
  backToStudio: 'Back to Studio',
  backToWorld: 'Back to the world',
  yours: 'Your Studio games',
  none: 'No Studio games yet. Start from a card below.',
  starters: 'Start from a card',
  /** v2.0 step 20b, behind the catalog gate: the first-party decks as starters. */
  catalog: 'From the catalog',
  catalogLine: 'Our own games, each one yours to change. Lite shows a few of its dials; Studio shows them all.',
  startersLine: 'Each one is a small game that already plays.',
  lite: 'Open one of your games',
  liteLine: 'A game you made in Create opens here as a copy, card by card. The game in Create stays as it is.',
  noLite: 'Games you make in Create show up here too.',
  missing: 'This game is not on this device any more.',
  paused: 'Paused · tap anything to change it',
  trying: 'Trying it for 5 s',
  nothing: 'Nothing to change there. Tap a thing.',
  broken: 'This game can’t play like this. Undo the last change.',
  rail: 'Change the game',
  undo: 'Undo',
  redo: 'Redo',
  feel: 'Feel',
  things: 'Everything you can tap',
  kept: 'Kept on this device as you go.',
  fromLite: 'Opened from your game in Create. What changed:',
  /** v2.0 step 22: a remix's notes (someone's own pictures stayed theirs; a v1 game's converter notes). */
  fromRemix: 'About this remix:',
  play: 'Play it',
  stickers: (name: string) => `${name}’s stickers`,
  stickersLine: 'Tap a pill to swap it.',
  readsAs: 'Reads as:',
  add: 'Add',
  done: 'Done',
  close: 'Close',
  dials: 'The dials',
  dialsLine: 'Feel, not numbers. Every dial changes the game you can see, right now.',
  // v2.0 step 29: the dashed "+" at a row's end and the slider it opens.
  own: 'Your own',
  ownFor: (dial: string) => `Your own ${dial.toLowerCase()}`,
  ownLine: (low: string, high: string) => `Anything from ${low} to ${high}. The game can never go past the ends.`,
  ownDone: 'Done',
  tryIt: 'Try it for 5 s',
  delete: 'Delete this game',
  deleteAsk: 'Delete this Studio game?',
  deleteLine: 'It goes from this device. This can’t be undone.',
  keep: 'Keep it',
  deleteYes: 'Delete it',
  // v2.0 step 14b: pinch two things (screen B).
  pinchMiss: 'Put a finger on each of two things to make a rule.',
  ruleLine: 'Pick what happens. The same list every time, so every game stays safe.',
  more: 'More',
  tryRule: 'Try it',
  stick: 'Stick it on',
  lineLabel: 'The line',
  linePlaceholder: 'Here we go!',
  lineLeft: (n: number) => `${n} left`,
  // v2.0 step 14b: teach by doing (screen C).
  teach: 'Teach it by doing',
  teachTitle: (name: string) => `Teach ${name} by doing`,
  teachLine: 'Show it what to do, and Studio writes it down.',
  lessons: {
    path: { name: 'Draw a path', line: 'Drag it where it should go: it repeats the trip.', start: 'Draw it' },
    ground: { name: 'Trace the ground', line: 'Drag sideways across the world: that line is the floor.', start: 'Trace it' },
    beat: { name: 'Tap a beat', line: 'Tap the world in time: the notes come on your beat.', start: 'Tap it' },
    // v2.0 step 17: Record a reaction (the game plays while the finger records).
    react: { name: 'Record a reaction', line: 'The game plays. Tap, hold or drag as it goes, and Studio writes it down.', start: 'Record it' },
    say: { name: 'Say a line', line: 'Type what it says. Words are checked when you publish.', start: 'Keep it' },
  },
  will: (one: string) => `What ${one} will do`,
  plays: { repeat: 'Repeat it', once: 'Do it once', near: 'Do it when you get close' } as Record<PathPlay, string>,
  // v2.0 step 17: what a recorded reaction becomes.
  becomes: 'What it becomes',
  becomesWords: {
    moves: (one: string) => `How ${one} moves`,
    beat: () => 'The beat',
    spawn: (many: string) => `When ${many} come`,
  } as Record<Becomes, (name: string) => string>,
  teaching: {
    path: (one: string) => `Drag ${one} where it should go`,
    ground: 'Drag sideways across the world: that is the floor',
    beat: 'Tap the world in time',
    react: 'Tap, hold or drag as it plays',
  },
  taughtReact: (summary: string) => `${summary}. Keep it, or record again.`,
  reactFull: (summary: string) => `${summary}: ${REACTION_MS_MAX / 1000} s is the most. Keep it, or record again.`,
  reactStill: 'Nothing moved yet: tap or drag in more than one spot.',
  taughtPath: (seconds: number) => `A path of ${seconds} s. Keep it, or drag again.`,
  taughtGround: 'Keep the floor, or trace again.',
  taughtBeat: (n: number) => `${n} ${n === 1 ? 'tap' : 'taps'}. Keep it, or tap on.`,
  tooShort: 'Too short to keep: drag further.',
  again: 'Record again',
  stop: 'Stop teaching',
  // v2.0 step 14d: the game's name under the world.
  nameIt: 'Name it',
  nameEmpty: 'Give your game a name: its card shows it.',
} as const;

/** The world runs this slowly while it is edited (Lite's `EDIT_PACE`: a creator can tap what moves). */
export const STUDIO_PACE = 0.4;
/** "Try it for 5 s": the world at full pace for this long, then paused again. */
export const TRY_MS = 5000;
/** How long the tapped thing wears its ring. */
const HIGHLIGHT_MS = 2000;

export interface StudioProps {
  view: Extract<CreateView, { kind: 'studio' | 'studio-edit' | 'studio-test' }>;
  /** Moves between screens (Create's history: a push or a replace). */
  go: (view: CreateView, how: 'push' | 'replace') => void;
  /** Back to `to` (Create's: its own entry pops). */
  back: (to: CreateView) => void;
  /** The creator's Lite games (Create's store), to open in Studio. */
  creations: CreationsStore;
  drafts?: StudioDrafts;
  debug?: boolean;
  gamesOrigin?: string;
  paused?: boolean;
  /** Dev and design-lint builds: `&deck=seed-<starter>` makes that starter's game; `&tray=seed`, `&dials=seed`, `&rule=seed`, `&teach=seed` open the sheets. */
  seedAllowed?: boolean;
  random?: () => number;
  /** v2.0 step 14d: Publish's server seam (Lite's: `appPublishSync`); null keeps a published game on this device. */
  publishSync?: CreationsSync | null;
  /** v2.0 step 14d: the poster of a deck about to be published (tests pass their own). */
  poster?: (deck: Deck) => Promise<string | null>;
  /** v2.0 step 15: the creator's bricks on this device (tests pass their own). */
  shelf?: BrickShelf;
  /** v2.0 step 15: the shelf's server seam (null: bricks stay on this device). */
  brickSync?: BrickSync | null;
  /**
   * v2.0 step 16: the picture check for drawings (Create's: an account of 13 and over, `drawAccess`); null or absent keeps
   * a drawing on this device (a guest's, a band not read yet).
   */
  drawCheck?: PhotoCheck | null;
  /** v2.0 step 16: this device's photo store, where the drawings live (the app's by default; tests pass their own). */
  photoStore?: PhotoStore;
}

export function Studio({ view, go, back, creations, drafts: draftsProp, debug, gamesOrigin, paused, seedAllowed = false, random, publishSync, poster = makeDeckPoster, shelf: shelfProp, brickSync: brickSyncProp, drawCheck = null, photoStore: photoStoreProp }: StudioProps) {
  const [drafts] = useState(() => draftsProp ?? appStudioDrafts());
  const [photoStore] = useState(() => photoStoreProp ?? appPhotos());
  const [shelf] = useState(() => shelfProp ?? appBrickShelf());
  // v2.0 step 15: the brick shelf's seed (`&shelf=seed`, dev and lint): a brick of the creator's on this device and, with no
  // server, a stand-in shelf for everyone with someone else's brick on it.
  const [brickSync] = useState<BrickSync | null>(() => {
    const real = brickSyncProp === undefined ? appBrickSync() : brickSyncProp;
    if (!seedAllowed || new URLSearchParams(window.location.search).get(SHELF_SEED_PARAM) !== 'seed') return real;
    const seeded = seedShelf(new URLSearchParams(window.location.search).get(REMIX_SEED_PARAM) === 'brick');
    if (seeded.own && !shelf.get(seeded.own.brick)) shelf.add(seeded.own);
    return real ?? { submit: async () => ({ ok: true, state: 'local' }), shelf: async () => seeded.everyone, report: async () => 'sent' as const };
  });
  const [sync] = useState(() => (publishSync === undefined ? appPublishSync() : publishSync));
  // v2.0 step 14d: the lint's and dev's publish seeds (`&publish=seed`: the world's bar with a refused title and its name).
  useState(() => {
    if (!seedAllowed || view.kind === 'studio' || new URLSearchParams(window.location.search).get('publish') !== 'seed') return null;
    if (drafts.get(view.id)) drafts.mark(view.id, (d) => ({ ...d, submission: { state: 'refused', at: Date.now(), reason: 'title', message: 'Flappy Bird is the name of a game by .GEARS: pick your own name.', name: 'Flappy Bird' } }));
    return null;
  });
  // Dev and lint: a starter's game under `seed-<starter>`, made once.
  useState(() => {
    if (!seedAllowed || view.kind === 'studio') return null;
    const starter = view.id.startsWith('seed-') ? starterNamed(view.id.slice(5)) : undefined;
    if (starter && !drafts.get(view.id)) drafts.create({ id: view.id, deck: deckFromStarter(starter, view.id, 'a guest'), from: { kind: 'starter', id: starter.name } });
    // v2.0 step 14d: Copy to another game's seed has a second game to copy into.
    const other = starterNamed(starter?.name === 'run-hop' ? 'arena-swarm' : 'run-hop');
    const otherId = `seed-${other?.name ?? ''}`;
    if (other && new URLSearchParams(window.location.search).get(COPY_SEED_PARAM) === 'seed' && !drafts.get(otherId)) drafts.create({ id: otherId, deck: deckFromStarter(other, otherId, 'a guest'), from: { kind: 'starter', id: other.name } });
    // v2.0 step 22: `&remixseed=game` on `seed-remix`: a remix of kofi's remix of the catalog's Frog Goes to School.
    if (view.id === REMIX_SEED_ID && new URLSearchParams(window.location.search).get(REMIX_SEED_PARAM) === 'game' && !drafts.get(view.id)) drafts.create(seedRemixDraft(view.id));
    return null;
  });
  const query = new URLSearchParams(window.location.search);
  if (view.kind === 'studio') return <StudioHome drafts={drafts} creations={creations} sync={sync} shelf={shelf} brickSync={brickSync} onBack={() => back({ kind: 'home' })} onOpen={(id, how) => go({ kind: 'studio-edit', id }, how)} onStats={(id) => go({ kind: 'stats', id }, 'push')} random={random} />;
  const draft = drafts.get(view.id);
  // v2.0 step 27: Studio is one ⋯ away from a game on Create's root, so its world goes back there (not to Studio's home).
  if (!draft) return <StudioMissing onBack={() => back({ kind: 'home' })} />;
  if (view.kind === 'studio-test') return <StudioTest draft={draft} onBack={() => back({ kind: 'studio-edit', id: draft.id })} debug={debug} gamesOrigin={gamesOrigin} paused={paused} />;
  return (
    <StudioWorld
      key={draft.id}
      draft={draft}
      drafts={drafts}
      onBack={() => back({ kind: 'home' })}
      onPlay={() => go({ kind: 'studio-test', id: draft.id }, 'push')}
      onDeleted={() => back({ kind: 'home' })}
      onOpenGame={(id) => go({ kind: 'studio-edit', id }, 'push')}
      sync={sync}
      poster={poster}
      shelf={shelf}
      brickSync={brickSync}
      random={random}
      debug={debug}
      gamesOrigin={gamesOrigin}
      paused={paused}
      seedTray={seedAllowed && query.get('tray') === 'seed'}
      seedDials={seedAllowed ? dialsSeedOf(query.get('dials')) : null}
      seedRule={seedAllowed && query.get(RULE_SEED_PARAM) === 'seed'}
      seedTeach={seedAllowed ? teachSeedOf(query.get(TEACH_SEED_PARAM)) : null}
      seedDeck={seedAllowed ? deckSeedOf(query) : null}
      seedCopy={seedAllowed && query.get(COPY_SEED_PARAM) === 'seed'}
      seedBrick={seedAllowed && query.get(BRICK_SEED_PARAM) === 'seed'}
      seedShelf={seedAllowed && query.get(SHELF_SEED_PARAM) === 'seed'}
      seedShelfReport={seedAllowed && query.get(SHELF_REPORT_SEED_PARAM) === 'seed'}
      seedPicture={seedAllowed && query.get(PICTURE_SEED_PARAM) === 'seed'}
      seedProgress={seedAllowed && query.get(PROGRESS_SEED_PARAM) === 'seed'}
      seedTier={seedAllowed && query.get(TIER_SEED_PARAM) === 'seed'}
      seedExport={seedAllowed && query.get(EXPORT_SEED_PARAM) === 'seed'}
      drawCheck={drawCheck}
      photoStore={photoStore}
    />
  );
}

/** v2.0 step 22: the remix seed's game id (dev and lint builds). */
export const REMIX_SEED_ID = 'seed-remix';
/** v2.0 step 29: `&dials=seed` opens the dials; `&dials=custom` opens them with Gravity's slider on a custom value (the lint's page). */
export type DialsSeed = 'seed' | 'custom';
export const dialsSeedOf = (value: string | null): DialsSeed | null => (value === 'seed' || value === 'custom' ? value : null);

/** v2.0 step 22: the remix seed: the mixed starter as kofi's remix of the catalog's Frog Goes to School, remixed again here. */
function seedRemixDraft(id: string): Omit<StudioDraft, 'createdAt' | 'updatedAt'> {
  const mixed = starterNamed('mixed-frog') ?? STARTERS[0];
  const kofis = deckFromStarter(mixed as Starter, 's-kofi000001', 'kofi');
  // kofi drew the frog (a checked drawing of kofi's): it stays kofi's, the pack's hero stands in.
  const parent: Deck = { ...kofis, things: kofis.things.map((t) => (t.id === 'frog' ? { ...t, look: { ...t.look, art: `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'ab'.repeat(32)}.png` } } : t)) };
  const made = remixDeck(parent, { id: 's-kofi000001', creator: 'kofi', title: 'Frog Goes to Space', remix: { of: 'frog-goes-to-school', chain: [{ id: 'frog-goes-to-school', creator: 'Swipe And Play', title: 'Frog Goes to School' }] } }, { id, creator: 'a guest' });
  return { id, deck: made.deck, from: { kind: 'remix', id: 's-kofi000001' }, ...(made.swapped ? { notes: [REMIX_COPY.swapped(made.swapped)] } : {}) };
}

/**
 * v2.0 step 15: the shelf seed's bricks: the creator's own (the run starter's coin) and someone else's on the shelf for
 * everyone (the arena starter's first thing that is not its hero, by "kofi").
 */
function seedShelf(remix = false): { own: ReturnType<typeof brickOf>; everyone: ShelfBrick[] } {
  const own = brickOf('run-hop', 'b-seedcoins01', 'Coin run', (id) => id === 'coin');
  const theirs = brickOf('arena-swarm', 'b-seedswarm01', 'Buzzing bee', (id, hero) => id !== hero);
  const everyone: ShelfBrick[] = theirs ? [{ brick: { ...theirs, creator: 'kofi' }, creator: 'kofi', publishedAt: '2026-11-26T09:00:00.000Z' }] : [];
  // v2.0 step 22 (`&remixseed=brick`): ada's remix of kofi's bee on the shelf too, and nora's coin that says no remix.
  const lucky = brickOf('run-hop', 'b-seednora01', 'Lucky coin', (id) => id === 'coin');
  if (remix && theirs && lucky) {
    everyone.unshift({ brick: { ...theirs, brick: 'b-seedada001', title: 'Bee party', creator: 'ada', remix: { of: 'b-seedswarm01', chain: [{ id: 'b-seedswarm01', creator: 'kofi', title: 'Buzzing bee' }] } }, creator: 'ada', publishedAt: '2026-11-27T09:00:00.000Z' });
    everyone.push({ brick: { ...lucky, creator: 'nora', noRemix: true }, creator: 'nora', publishedAt: '2026-11-25T09:00:00.000Z' });
  }
  return { own, everyone };
}
function brickOf(starter: string, id: string, title: string, take: (id: string, hero: string | undefined) => boolean) {
  const s = starterNamed(starter);
  if (!s) return null;
  const deck = deckFromStarter(s, `seed-${starter}`, 'a guest');
  const card = deck.cards[0];
  if (!card) return null;
  const hero = cardHeroOf(deck, card)?.id;
  const thing = deck.things.find((t) => take(t.id, hero));
  if (!thing) return null;
  const made = makeBrick(deck, card, { things: [thing.id], moments: [] }, { id, title, creator: 'a guest' });
  return made.ok ? made.brick : null;
}

/** v2.0 step 14c: the deck row's lint and dev seeds (`&addcard=seed`, `&cardsheet=seed`, `&rules=seed`, `&moment=seed`, `&modes=seed`). */
type DeckSeed = 'add' | 'card' | 'rules' | 'moment' | 'mode';
function deckSeedOf(query: URLSearchParams): DeckSeed | null {
  for (const [seed, param] of Object.entries(DECK_SEED_PARAM) as Array<[DeckSeed, string]>) if (query.get(param) === 'seed') return seed;
  return null;
}

function StudioMissing({ onBack }: { onBack: () => void }) {
  return (
    <div className="create__screen">
      <SubBack label={STUDIO_COPY.back} onBack={onBack} name="Studio" />
      <section className="grid create">
        <div className="create__body">
          <p className="create__empty diecut" role="alert" data-testid="studio-missing">
            {STUDIO_COPY.missing}
          </p>
        </div>
      </section>
    </div>
  );
}

/**
 * v2.0 step 20b, behind the catalog gate: Studio's home lists the gated catalog's decks as starters (each a copy, as the
 * eight are): its title, its cards' kinds and the dials its Lite template shows.
 */
function CatalogStarters({ href, onStart }: { href: (id: string) => string; onStart: (id: string, event: MouseEvent<HTMLAnchorElement>) => void }) {
  const titleId = useId();
  const [decks, setDecks] = useState<CatalogV2Deck[]>([]);
  useEffect(() => {
    let live = true;
    void catalogDecks().then((list) => live && setDecks(list));
    return () => void (live = false);
  }, []);
  if (!decks.length) return null;
  return (
    <section className="create__section" aria-labelledby={titleId} data-testid="studio-catalog">
      <h3 className="create__section-title" id={titleId}>
        {STUDIO_COPY.catalog}
      </h3>
      <p className="create__hint">{STUDIO_COPY.catalogLine}</p>
      <ol className="create__list" role="list" aria-labelledby={titleId}>
        {decks.map((d) => (
          <li key={d.id} className="create__item">
            <a className="create__row" href={href(d.id)} data-testid="studio-catalog-deck" data-deck={d.id} onClick={(event) => onStart(d.id, event)}>
              <span className="create__row-title">{d.title}</span>
              <span className="create__row-line">{kindsLine(d.kinds)}. {knobsLine(d.lite)}.</span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

const titleOf = (deck: Deck) => deck.title.trim() || 'Untitled game';
/** "Run → Ask, edited today". */
const rowLine = (draft: StudioDraft, now: number) => `${deckReading(draft.deck).row}, edited ${dayLabel(draft.updatedAt, now).toLowerCase()}`;

function StudioHome({ drafts, creations, sync, shelf, brickSync, onBack, onOpen, onStats, random }: { drafts: StudioDrafts; creations: CreationsStore; sync: CreationsSync | null; shelf: BrickShelf; brickSync: BrickSync | null; onBack: () => void; onOpen: (id: string, how: 'push' | 'replace') => void; onStats?: (id: string) => void; random?: () => number }) {
  const titleId = useId();
  // v2.0 step 14d: a Studio game whose Publish waited (offline, a server failure) goes again when Studio opens.
  const [, setFlushed] = useState(0);
  useEffect(() => {
    let live = true;
    void flushStudio(drafts, sync).then(() => live && setFlushed((n) => n + 1));
    // v2.0 step 15: a brick whose trip to the shelf waited goes again too.
    void flushShelf(shelf, brickSync);
    return () => void (live = false);
  }, [drafts, sync, shelf, brickSync]);
  const yoursId = useId();
  const startId = useId();
  const liteId = useId();
  const [problem, setProblem] = useState<{ id: string; message: string } | null>(null);
  // v2.0 step 22: a remix being made from a card's game (`&remix=<id>`), or why it could not be.
  const [remixing, setRemixing] = useState<{ message: string; failed: boolean } | null>(null);
  const games = drafts.list();
  const lite = creations.list();
  const now = Date.now();
  const make = (starter: Starter, how: 'push' | 'replace') => {
    const id = newStudioId(random);
    drafts.create({ id, deck: withNewGameDefaults(deckFromStarter(starter, id, creatorName()), appSettings().get()), from: { kind: 'starter', id: starter.name } });
    onOpen(id, how);
  };
  const start = (name: string, how: 'push' | 'replace' = 'push') => {
    // v2.0 step 20b, behind the catalog gate: a catalog deck (`catalog-<id>`) is fetched, then copied as any starter.
    if (isCatalogStarter(name)) {
      void catalogStarter(name).then((starter) => (starter ? make(starter, how) : undefined));
      return;
    }
    const starter = starterNamed(name);
    if (!starter) return;
    make(starter, how);
  };
  const open = (creationId: string, how: 'push' | 'replace' = 'push') => {
    const creation = creations.get(creationId);
    if (!creation) return;
    const id = newStudioId(random);
    const made = deckFromLite(creation.draft, id, creatorName());
    if (!made.ok) return setProblem({ id: creationId, message: made.message });
    drafts.create({ id, deck: made.deck, from: { kind: 'lite', id: creationId }, notes: made.notes });
    onOpen(id, how);
  };
  const remixGame = async (gameId: string) => {
    setRemixing({ message: REMIX_COPY.making, failed: false });
    const request = takeRemix(gameId) ?? (await remixRequestFor(gameId));
    if (!request) return setRemixing({ message: REMIX_COPY.missing, failed: true });
    const id = newStudioId(random);
    const made = await makeRemix(request, { id, creator: creatorName() });
    if (!made.ok) return setRemixing({ message: made.message, failed: true });
    drafts.create({ id, deck: made.deck, from: { kind: 'remix', id: request.id }, ...(made.notes.length ? { notes: made.notes } : {}) });
    onOpen(id, 'replace');
  };
  // A row is a link (`&start=<starter>`, `&open=<game>`): opened at that address, it makes the game in place, once.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    const query = new URLSearchParams(window.location.search);
    // v2.0 step 20b: Lite's Pick a template hands over a catalog deck (behind the gate) as the address's `start` would.
    const starter = query.get(STUDIO_START_PARAM) ?? takeCatalogStart();
    // v2.0 step 27: a Lite game's ⋯ on Create's root hands it over as the address's `open` would.
    const lite = query.get(STUDIO_OPEN_PARAM) ?? takeStudioOpen();
    // v2.0 step 22: a card's Remix door (`&remix=<game id>`).
    const remixId = query.get(STUDIO_REMIX_PARAM);
    if (remixId) void remixGame(remixId);
    else if (starter) start(starter, 'replace');
    else if (lite) open(lite, 'replace');
  }, []);
  const studioHref = (param: string, value: string) => {
    const url = createUrl({ kind: 'studio' }, window.location.href);
    url.searchParams.set(param, value);
    return url.toString();
  };
  /** A plain left click moves in place; another (a new tab) follows the link. */
  // v2.0 step 20b: the catalog's decks as starters, behind the gate (folded away in production).
  const gated = catalogStartersOn();
  const inPlace = (event: MouseEvent<HTMLAnchorElement>, act: () => void) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    act();
  };
  return (
    <div className="create__screen">
      <SubBack label={STUDIO_COPY.back} onBack={onBack} name="Studio" />
      <section className="grid create studio" aria-labelledby={titleId} data-testid="studio-home">
        <div className="create__body">
          <div className="grid__head">
            <h2 className="grid__title" id={titleId} tabIndex={-1}>
              {STUDIO_COPY.title}
            </h2>
            <p className="grid__line">{STUDIO_COPY.line}</p>
            {/* v2.0 step 21b: every Studio game is at the Studio tier, free during the beta. */}
            <p className="grid__line studio__home-tier" data-testid="studio-home-tier">
              {TIER_COPY.home}
            </p>
            {remixing ? (
              <p className={remixing.failed ? 'create__hint studio__remix-status studio__remix-status--failed' : 'create__hint studio__remix-status'} role={remixing.failed ? 'alert' : 'status'} data-testid="studio-remix-status" data-failed={remixing.failed ? 'true' : 'false'}>
                {remixing.message}
              </p>
            ) : null}
          </div>
          <section className="create__games" aria-labelledby={yoursId}>
            <h3 className="create__section-title" id={yoursId}>
              {STUDIO_COPY.yours}
            </h3>
            {games.length ? (
              <ol className="create__list" role="list" aria-labelledby={yoursId}>
                {games.map((draft) => (
                  <li key={draft.id} className="create__item" data-studio={draft.id} data-state={draft.submission?.state ?? 'draft'}>
                    <a className="create__row" href={createUrl({ kind: 'studio-edit', id: draft.id }, window.location.href).toString()} data-testid="studio-row" onClick={(event) => inPlace(event, () => onOpen(draft.id, 'push'))}>
                      <span className="create__row-title">{titleOf(draft.deck)}</span>
                      <span className="create__row-line">{draft.submission?.state === 'refused' ? (refusalOf(draft.submission, draft.deck)?.message ?? rowLine(draft, now)) : rowLine(draft, now)}</span>
                      {/* v2.0 step 14d: where Publish stands, Lite's lime tag (Draft in muted 600 until it was published). */}
                      <span className={draft.submission ? 'tag create__state' : 'create__state'} data-testid="studio-row-state">
                        {draft.submission ? STUDIO_PUBLISH_COPY.states[draft.submission.state] : draft.deck.remix ? REMIX_COPY.tag : 'Draft'}
                      </span>
                    </a>
                    {/* v2.0 step 22: a published Studio game's numbers and its remixes (Create's stats screen, the server's). */}
                    {onStats && draft.submission?.state === 'live' ? (
                      <a
                        className="btn btn--ghost create__stats"
                        href={createUrl({ kind: 'stats', id: draft.id }, window.location.href).toString()}
                        aria-label={`${STATS_ENTRY} for ${titleOf(draft.deck)}`}
                        data-testid="studio-row-stats"
                        onClick={(event) => inPlace(event, () => onStats(draft.id))}
                      >
                        <ChartIcon width={20} height={20} />
                        <span className="create__stats-label">{STATS_ENTRY}</span>
                      </a>
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="create__empty-line" data-testid="studio-empty">
                {STUDIO_COPY.none}
              </p>
            )}
          </section>
          <section className="create__section" aria-labelledby={startId}>
            <h3 className="create__section-title" id={startId}>
              {STUDIO_COPY.starters}
            </h3>
            <p className="create__hint">{STUDIO_COPY.startersLine}</p>
            <ol className="create__list" role="list" aria-labelledby={startId}>
              {STARTERS.map((starter) => (
                <li key={starter.name} className="create__item">
                  <a className="create__row" href={studioHref(STUDIO_START_PARAM, starter.name)} data-testid="studio-starter" data-starter={starter.name} onClick={(event) => inPlace(event, () => start(starter.name))}>
                    <span className="create__row-title">{starter.kind === 'mixed' ? 'Mixed' : CARD_KIND_LABELS[starter.kind]}</span>
                    <span className="create__row-line">{starterLine(starter)}</span>
                    <span className="create__state">{starter.deck.title}</span>
                  </a>
                </li>
              ))}
            </ol>
          </section>
          {gated ? <CatalogStarters href={(id) => studioHref(STUDIO_START_PARAM, `${CATALOG_STARTER_PREFIX}${id}`)} onStart={(id, event) => inPlace(event, () => start(`${CATALOG_STARTER_PREFIX}${id}`))} /> : null}
          <section className="create__section" aria-labelledby={liteId}>
            <h3 className="create__section-title" id={liteId}>
              {STUDIO_COPY.lite}
            </h3>
            <p className="create__hint">{lite.length ? STUDIO_COPY.liteLine : STUDIO_COPY.noLite}</p>
            {lite.length ? (
              <ol className="create__list" role="list" aria-labelledby={liteId}>
                {lite.map((creation) => {
                  const title = typeof creation.draft.title === 'string' && creation.draft.title.trim() ? creation.draft.title : 'Untitled game';
                  return (
                    <li key={creation.id} className="create__item">
                      <a className="create__row" href={studioHref(STUDIO_OPEN_PARAM, creation.id)} data-testid="studio-lite" data-creation={creation.id} onClick={(event) => inPlace(event, () => open(creation.id))}>
                        <span className="create__row-title">{title}</span>
                        <span className="create__row-line">{problem?.id === creation.id ? problem.message : `Made in Create, edited ${dayLabel(creation.updatedAt, now).toLowerCase()}`}</span>
                        <span className="create__state">Open</span>
                      </a>
                    </li>
                  );
                })}
              </ol>
            ) : null}
          </section>
        </div>
      </section>
    </div>
  );
}

/** v2.0 step 14b's `&teach=seed` (the hero's teach sheet) and since step 17 `&teach=react` (Record a reaction picked). */
const teachSeedOf = (value: string | null): 'seed' | 'react' | null => (value === 'seed' || value === 'react' ? value : null);

type Sheet =
  | { kind: 'tray'; thing: string }
  | { kind: 'dials' }
  | ({ kind: 'rule' } & RulePair)
  | { kind: 'teach'; thing: string; lesson?: Lesson }
  // v2.0 step 14c: the deck row's sheets (screen D's add and card, screen 6's timeline and a rule card) and a thing's mode.
  | { kind: 'add' }
  | { kind: 'card' }
  | { kind: 'rules' }
  | { kind: 'moment'; index: number | null; then?: Effect }
  | { kind: 'mode'; thing: string; mode: string }
  // v2.0 step 14d: Copy to another game (a thing into another Studio game on this device).
  | { kind: 'copy'; thing: string }
  // v2.0 step 15: Brick Maker and the brick shelf.
  | { kind: 'brick' }
  | { kind: 'shelf' }
  // v2.0 step 16: the Hero tray (a thing's picture, or a mode's).
  | { kind: 'picture'; thing: string; mode?: string }
  // v2.0 step 21: the game's own sheets (Progress; since 21b the Studio tier).
  | { kind: 'progress' }
  | { kind: 'tier' }
  | { kind: 'export' }
  | null;

/**
 * v2.0 step 14b: a lesson being shown on the world (Draw a path, Trace the ground, Tap a beat; since step 17 Record a
 * reaction): what the finger did so far, as the one recorder's strokes (`record.ts`).
 */
interface Teaching {
  lesson: Exclude<Lesson, 'say'>;
  thing: string;
  play: PathPlay;
  /** v2.0 step 17: what a recorded reaction becomes (the thing's moves, the beat, when copies of it come). */
  becomes: Becomes;
  /** The finger's strokes (CSS pixels of the frame, ms since the recording's clock started). */
  rec: Recording;
  /** When the recording's clock started (a lesson's start; a reaction's: the world's first frame once it restarted). */
  startedAt: number;
  /** Whether the clock runs (a reaction waits for the world's first frame: until then nothing is recorded). */
  clock: boolean;
  /** What the drag taught, once the finger lifted: a path's seconds, or `short` (too short to keep), or null (not yet). */
  taught: { seconds: number } | 'short' | null;
}
/** The recorder's rules per lesson: a path and the ground keep one drag (a new one replaces it), a beat every press, a reaction every stroke for at most half a minute. */
const recordOptions = (lesson: Exclude<Lesson, 'say'>): RecordOptions =>
  lesson === 'path' || lesson === 'ground' ? { single: true, maxMs: PATH_MS_MAX } : lesson === 'beat' ? { maxMs: BEAT_MS_MAX } : { maxMs: REACTION_MS_MAX };
/** A click this soon after a pinch is the pinch's, never a tap. */
const PINCH_CLICK_MS = 800;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function StudioWorld({ draft, drafts, onBack, onPlay, onDeleted, onOpenGame, sync, poster, shelf, brickSync, random, debug, gamesOrigin, paused, seedTray, seedDials, seedRule, seedTeach, seedDeck, seedCopy, seedBrick, seedShelf, seedShelfReport, seedPicture, seedProgress, seedTier, seedExport, drawCheck, photoStore }: { draft: StudioDraft; drafts: StudioDrafts; onBack: () => void; onPlay: () => void; onDeleted: () => void; onOpenGame: (id: string) => void; sync: CreationsSync | null; poster: (deck: Deck, pictures?: Readonly<Record<string, string>>) => Promise<string | null>; shelf: BrickShelf; brickSync: BrickSync | null; random?: () => number; debug?: boolean; gamesOrigin?: string; paused?: boolean; seedTray?: boolean; seedDials?: DialsSeed | null; seedRule?: boolean; seedTeach?: 'seed' | 'react' | null; seedDeck?: DeckSeed | null; seedCopy?: boolean; seedBrick?: boolean; seedShelf?: boolean; seedShelfReport?: boolean; seedPicture?: boolean; seedProgress?: boolean; seedTier?: boolean; seedExport?: boolean; drawCheck: PhotoCheck | null; photoStore: PhotoStore }) {
  const titleId = useId();
  const nameId = useId();
  const confirmId = useId();
  // (v2.0 step 29, `&dials=custom`: the lint's seed opens the dials with Gravity at a custom 1.6x and its slider open.)
  const [state, setState] = useState<{ deck: Deck; history: PatchHistory }>(() => ({ deck: seedDials === 'custom' ? setDialCustom(draft.deck, 'gravity', 1.6) : draft.deck, history: emptyHistory() }));
  const deck = state.deck;
  const heroOf = (d: Deck) => cardHeroOf(d, d.cards[0] ?? { put: [] })?.id ?? d.things[0]?.id ?? null;
  const [sheet, setSheet] = useState<Sheet>(() => {
    if (seedDials) return { kind: 'dials' };
    const hero = heroOf(draft.deck);
    if (seedDeck === 'add') return { kind: 'add' };
    if (seedDeck === 'card') return { kind: 'card' };
    if (seedDeck === 'rules') return { kind: 'rules' };
    if (seedDeck === 'moment') return { kind: 'moment', index: draft.deck.cards[0]?.moments?.length ? 0 : null };
    const moded = draft.deck.things.find((t) => modesOf(t).length);
    if (seedDeck === 'mode' && moded) return { kind: 'mode', thing: moded.id, mode: modesOf(moded)[0]?.id as string };
    if (seedTeach === 'seed' && hero) return { kind: 'teach', thing: hero };
    // (v2.0 step 17, `&teach=react`: Record a reaction picked on the first thing whose copies can come on the first card.)
    const reacts = draft.deck.things.find((t) => reactionResults(draft.deck, t.id, draft.deck.cards[0]?.id).includes('spawn'));
    if (seedTeach === 'react' && (reacts ?? hero)) return { kind: 'teach', thing: reacts?.id ?? (hero as string), lesson: 'react' };
    if (seedCopy && hero) return { kind: 'copy', thing: hero };
    if (seedBrick) return { kind: 'brick' };
    if (seedShelf) return { kind: 'shelf' };
    if (seedProgress) return { kind: 'progress' };
    if (seedTier) return { kind: 'tier' };
    if (seedExport) return { kind: 'export' };
    if (seedPicture && hero) return { kind: 'picture', thing: hero };
    const other = draft.deck.things.find((t) => t.id !== hero)?.id;
    if (seedRule && hero && other) return { kind: 'rule', ...pairOf(draft.deck, hero, other) };
    return seedTray && hero ? { kind: 'tray', thing: hero } : null;
  });
  const [refused, setRefused] = useState<string | null>(null);
  // v2.0 step 14d: Publish (Lite's states on the Studio draft): checking, the refusal with its Fix it, where it stands.
  const [checking, setChecking] = useState(false);
  const [refusal, setRefusal] = useState<PublishRefusal | null>(() => refusalOf(draft.submission, draft.deck));
  const [standing, setStanding] = useState<StudioDraft>(draft);
  const [liveNote, setLiveNote] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(draft.deck.title);
  const [notice, setNotice] = useState<'nothing' | 'pinch' | null>(null);
  const [trying, setTrying] = useState(false);
  // v2.0 step 14b: a rule tried before it sticks on is played on a copy (the deck itself unchanged until Stick it on).
  const [preview, setPreview] = useState<Deck | null>(null);
  // v2.0 step 14c: the card picked in the deck row; the world plays the deck from it (`worldDeck`: the row rotated to it).
  const [picked, setPicked] = useState<string | null>(() => draft.deck.cards[0]?.id ?? null);
  const pickedCard = pickedCardOf(deck, picked);
  const shown = useMemo(() => worldDeck(preview ?? deck, pickedCard.id), [preview, deck, pickedCard.id]);
  const shownText = useMemo(() => JSON.stringify(shown), [shown]);
  // The world is paused for real: each deck the frame starts draws its first frame (the things where the card puts them),
  // then holds still there, so a finger lands on what it sees; Try it for 5 s lets it run. (A deck the frame already
  // plays, the same JSON, is not started again: only a new one waits for its first frame.)
  const [frozen, setFrozen] = useState(false);
  useEffect(() => setFrozen(false), [shownText]);
  const [highlight, setHighlight] = useState<Array<{ box: { x: number; y: number; w: number; h: number }; label: string }>>([]);
  const [confirming, setConfirming] = useState(false);
  const [teaching, setTeaching] = useState<Teaching | null>(null);
  const teachingRef = useRef<Teaching | null>(null);
  teachingRef.current = teaching;
  const hostRef = useRef<GameHostHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const tapRef = useRef<HTMLDivElement>(null);
  const feelButton = useRef<HTMLButtonElement>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  // v2.0 step 16, the Hero tray: this game's drawings (the device's photo store, under the game's id), the pixel tool open on
  // a thing's picture (or on a new thing), and the pictures the world hands its frame with the deck.
  const [drawings, setDrawings] = useState<Drawn[]>([]);
  const [drawingFor, setDrawingFor] = useState<{ target: PictureTarget | null; edit?: string } | null>(null);
  const keepDrawing = (record: PhotoRecord) => {
    const ref = pictureRef(record);
    setDrawings((was) => [...was.filter((d) => d.ref !== ref && d.ref !== `photo:${record.id}`), { ref, data: record.data }]);
    return ref;
  };
  useEffect(() => {
    let live = true;
    void (async () => {
      // Dev and lint (`&picture=seed`): a drawing of this game the hero wears, to see the tray with one.
      if (seedPicture) {
        const hero = heroOf(draft.deck);
        const bytes = encodeDrawing(seedDrawing());
        const record: PhotoRecord = { v: PHOTO_RECORD_VERSION, id: 'p-seeddraw01', creation: draft.id, slot: hero ?? 'hero', type: DRAWING_TYPE, data: drawingDataUrl(bytes), bytes: bytes.length, width: 32, height: 32, drawing: true };
        if (await photoStore.put(record)) {
          if (hero && draft.deck.things.find((t) => t.id === hero)?.look.art !== 'photo:p-seeddraw01') {
            const next = withPicture(draft.deck, { thing: hero }, 'photo:p-seeddraw01');
            drafts.save(draft.id, next);
            if (live) setState({ deck: next, history: emptyHistory() });
          }
        }
      }
      const rows = await photoStore.ofCreation(draft.id);
      if (live) setDrawings(rows.filter((r) => r.drawing).map((r) => ({ ref: pictureRef(r), data: r.data })));
    })().catch(() => undefined);
    return () => void (live = false);
  }, []);
  const photoData = useMemo(() => Object.fromEntries(drawings.map((d) => [d.ref, d.data])), [drawings]);
  const loadPhotos = useMemo(() => (paths: readonly string[]) => photoStore.dataUrls(paths), [photoStore]);

  useEffect(() => {
    setName((was) => (was.trim() === deck.title ? was : deck.title));
  }, [deck.title]);

  // The deck as the world plays it: the player's own check (a deck that would not play shows the pill's warning).
  const playable = useMemo(() => validateDeckForPlay(deck).ok, [deck]);

  /** One edit: a JSON patch step, saved on the device at once. A deck that would not play is refused in its own words. */
  const edit = (change: (d: Deck) => Deck, key?: string): boolean => {
    const result = tryEdit(deck, change);
    if (!result.ok) {
      setRefused(result.message);
      return false;
    }
    setRefused(null);
    drafts.save(draft.id, result.deck);
    setState((was) => ({ deck: result.deck, history: record(was.history, was.deck, result.deck, key) }));
    return true;
  };
  const undo = () => {
    const step = undoStep(state.history, deck);
    if (!step) return;
    setRefused(null);
    drafts.save(draft.id, step.doc);
    setState({ deck: step.doc, history: step.history });
  };
  const redo = () => {
    const step = redoStep(state.history, deck);
    if (!step) return;
    setRefused(null);
    drafts.save(draft.id, step.doc);
    setState({ deck: step.doc, history: step.history });
  };

  const thingAt = async (x: number, y: number) => {
    const answer = await hostRef.current?.hitTest(x, y);
    const target = answer?.target;
    const thing = target?.kind === 'part' ? deck.things.find((t) => t.id === target.id) : undefined;
    return { answer: answer ?? null, thing };
  };
  // Tap a thing: the runtime says what it drew there (`sap:hit`: a thing is `{kind: 'part', id}`).
  const turn = useRef(0);
  const pinchedAt = useRef(Number.NEGATIVE_INFINITY);
  const onTap = (event: MouseEvent<HTMLDivElement>) => {
    if (teachingRef.current || now() - pinchedAt.current < PINCH_CLICK_MS) return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = (turn.current += 1);
    void thingAt(event.clientX - box.left, event.clientY - box.top).then(({ answer, thing }) => {
      if (at !== turn.current || !mounted.current) return;
      if (!thing) {
        setNotice(answer !== null ? 'nothing' : null);
        setHighlight([]);
        return;
      }
      setNotice(null);
      setHighlight(answer?.box ? [{ box: answer.box, label: thing.name }] : []);
      openThing(thing.id);
    });
  };
  const openThing = (id: string) => {
    setRefused(null);
    setPreview(null);
    setSheet({ kind: 'tray', thing: id });
  };
  const openRule = (pair: RulePair) => {
    setRefused(null);
    setPreview(null);
    setSheet({ kind: 'rule', ...pair });
  };

  // v2.0 step 14b, pinch two things: the second finger down on the world asks the runtime what is under each finger; two
  // different things open their rule. Pointer events only (no touch handler, nothing prevented): the layer's
  // `touch-action: pan-y` keeps a one-finger drag the page's scroll and lets no pinch zoom the page from the world.
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    pinchedAt.current = now();
    const at = (turn.current += 1);
    void Promise.all([thingAt(a.x, a.y), thingAt(b.x, b.y)]).then(([one, two]) => {
      if (at !== turn.current || !mounted.current) return;
      if (!one.thing || !two.thing || one.thing.id === two.thing.id) {
        setNotice('pinch');
        setHighlight([]);
        return;
      }
      setNotice(null);
      setHighlight([one, two].flatMap((h) => (h.answer?.box && h.thing ? [{ box: h.answer.box, label: h.thing.name }] : [])));
      openRule(pairOf(deck, one.thing.id, two.thing.id));
    });
  };

  // v2.0 step 14b, teach by doing: while a lesson is shown, the world's layer takes the finger (a drag is drawn, a tap is
  // a beat; since step 17 every lesson through the one recorder, and a reaction takes taps, holds and drags as the world
  // plays); the frame's own size gives the scale.
  const local = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top, w: box.width, h: box.height };
  };
  const frameSize = () => {
    const box = tapRef.current?.getBoundingClientRect();
    return { w: box?.width || 1, h: box?.height || 1 };
  };
  // The strokes as they come (several moves can land before the next render): the state shows them.
  const recRef = useRef<Recording>(emptyRecording());
  const recorded = (next: Recording, taught?: Teaching['taught']) => {
    if (next === recRef.current && taught === undefined) return;
    recRef.current = next;
    setTeaching((was) => (was ? { ...was, rec: next, ...(taught !== undefined ? { taught } : {}) } : was));
  };
  // A finger's own time is when the browser stamped its event (a busy page handles a lift late: a tap must not turn into a
  // hold), else now; the recording's clock counts from the lesson's start.
  const clockOf = (lesson: Teaching, event?: { timeStamp: number }) => {
    const at = now();
    const stamped = event && event.timeStamp > 0 && Math.abs(event.timeStamp - at) < 10_000 ? event.timeStamp : at;
    return Math.round(stamped - lesson.startedAt);
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const p = local(event);
    const lesson = teachingRef.current;
    if (lesson) {
      if (!lesson.clock) return;
      const next = press(recRef.current, event.pointerId, clockOf(lesson, event), p.x, p.y, recordOptions(lesson.lesson));
      if (next === recRef.current) return;
      if (lesson.lesson !== 'beat') event.currentTarget.setPointerCapture?.(event.pointerId);
      recorded(next, lesson.lesson === 'path' || lesson.lesson === 'ground' ? null : undefined);
      return;
    }
    if (event.pointerType !== 'touch') return;
    fingers.current.set(event.pointerId, { x: p.x, y: p.y });
    const [a, b] = [...fingers.current.values()];
    if (fingers.current.size === 2 && a && b) pinch(a, b);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const lesson = teachingRef.current;
    if (!lesson || lesson.lesson === 'beat') return;
    const p = local(event);
    recorded(slide(recRef.current, event.pointerId, clockOf(lesson, event), p.x, p.y, recordOptions(lesson.lesson)));
  };
  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    fingers.current.delete(event.pointerId);
    const lesson = teachingRef.current;
    if (!lesson) return;
    const p = local(event);
    const next = lift(recRef.current, event.pointerId, clockOf(lesson, event), p.x, p.y, recordOptions(lesson.lesson));
    if (next === recRef.current) return;
    if (lesson.lesson !== 'path' && lesson.lesson !== 'ground') return recorded(next);
    const frame = frameSize();
    const path = pathFromDrag('taught', lastDrag(next), stageScale(frame.w, frame.h));
    recorded(next, path ? { seconds: pathSeconds(path) } : 'short');
  };

  // The parts the frame drew when a ground is traced (they map a finger to the world's units, the camera taken off).
  const partsRef = useRef<PartBox[] | null>(null);
  const wantParts = useRef(false);
  // A restart goes out once the world is no longer held (so the frame draws the card's first frame and says so).
  const [restarts, setRestarts] = useState(0);
  useEffect(() => {
    if (restarts) hostRef.current?.restart();
  }, [restarts]);
  const startLesson = (lesson: Exclude<Lesson, 'say'>, thing: string, play: PathPlay, becomes: Becomes = 'moves') => {
    setSheet(null);
    setRefused(null);
    setPreview(null);
    setHighlight([]);
    partsRef.current = null;
    // The whole world in view (a chip under it may have scrolled it up): the finger teaches on what it sees.
    root.current?.querySelector<HTMLElement>('.grid')?.scrollTo?.({ top: 0 });
    // The world back at its card's start (a try may have run it on): it is what the finger draws over, and a traced
    // ground is mapped from the frame's parts on that first frame (`worldMapOf`).
    wantParts.current = lesson === 'ground';
    setFrozen(false);
    setRestarts((n) => n + 1);
    recRef.current = emptyRecording();
    // (v2.0 step 17: a reaction's clock starts with the world's first frame, when the game starts playing for it.)
    setTeaching({ lesson, thing, play, becomes, rec: recRef.current, startedAt: now(), clock: lesson !== 'react', taught: null });
  };
  const againLesson = () => {
    recRef.current = emptyRecording();
    const react = teachingRef.current?.lesson === 'react';
    // A reaction is recorded again from the card's start: the world plays it again.
    if (react) {
      setFrozen(false);
      setRestarts((n) => n + 1);
    }
    setTeaching((was) => (was ? { ...was, rec: recRef.current, startedAt: now(), clock: !react, taught: null } : was));
  };
  const stopLesson = () => {
    recRef.current = emptyRecording();
    setRefused(null);
    setTeaching(null);
  };
  const keepLesson = () => {
    const lesson = teaching;
    if (!lesson) return;
    const frame = frameSize();
    const scale = stageScale(frame.w, frame.h);
    const thing = deck.things.find((t) => t.id === lesson.thing);
    // (A finger still down lifts where it is.)
    const rec = liftAll(lesson.rec, clockOf(lesson));
    const beatTaps = () => tapsOf(rec, { w: frame.w, lanes: beatCardOf(deck, pickedCard.id)?.lanes ?? 1 });
    const becomes = lesson.lesson === 'react' ? lesson.becomes : null;
    let kept = false;
    if ((lesson.lesson === 'path' || becomes === 'moves') && thing) {
      // A path is the one drag's; a reaction's moves every stroke in order (`movesFromRecording`). A reaction keeps the
      // way the thing already plays a path (else it repeats).
      const path = movesFromRecording(pathIdFor(deck, thing, 'path'), rec, scale);
      const play = becomes ? (thing.moves?.does === 'patrols' ? (thing.moves.play ?? 'repeat') : 'repeat') : lesson.play;
      if (path) kept = edit((d) => withPath(d, thing.id, path, play));
    } else if (lesson.lesson === 'ground') {
      // (v2.0 step 14c: the card the world shows, the one the finger traced over.)
      const map = worldMapOf(deck, pickedCard, partsRef.current, frame);
      const trace = traceFromDrag('taught', lastDrag(rec), map);
      if (trace) kept = edit((d) => withGround(d, lesson.thing, trace, pickedCard.id));
    } else if (lesson.lesson === 'beat' || becomes === 'beat') {
      const next = withBeat(deck, beatTaps(), pickedCard.id);
      if (next) kept = edit(() => next);
    } else if (becomes === 'spawn' && thing) {
      // v2.0 step 17: when copies of the thing come in on the card the world shows (its spawner plays the recording).
      const rhythm = rhythmFromRecording('rhythm', rec);
      if (rhythm) kept = edit((d) => withSpawnRhythm(d, thing.id, rhythm, pickedCard.id));
    }
    if (!kept) return;
    stopLesson();
    // The world shows what it learned: a path or a beat runs for five seconds, then holds still again; a floor shows at
    // the card's start, where it was drawn.
    if (lesson.lesson !== 'ground') setTrying(true);
  };
  const frameScale = () => {
    const frame = frameSize();
    return stageScale(frame.w, frame.h);
  };
  // v2.0 step 17: a reaction's moves need the finger to have gone somewhere (taps on one spot move nothing).
  const reactionStill = !!teaching && teaching.lesson === 'react' && teaching.becomes === 'moves' && teaching.rec.strokes.length > 0 && movesFromRecording('taught', teaching.rec, frameScale()) === null;
  const canKeep =
    !!teaching && (teaching.lesson === 'beat' || teaching.lesson === 'react' ? teaching.rec.strokes.length > 0 && !reactionStill : teaching.taught !== null && teaching.taught !== 'short');
  // A reaction's world plays (at full pace, from its card's start) while it is recorded, and holds still once it is full.
  const reacting = !!teaching && teaching.lesson === 'react' && teaching.clock && !teaching.rec.full;
  useEffect(() => {
    if (!teaching || teaching.lesson !== 'react' || !teaching.clock || teaching.rec.full) return;
    const timer = setTimeout(() => {
      if (!teachingRef.current) return;
      recorded({ ...liftAll(recRef.current, REACTION_MS_MAX), full: true });
    }, Math.max(0, REACTION_MS_MAX - (now() - teaching.startedAt)));
    return () => clearTimeout(timer);
  }, [teaching?.lesson, teaching?.clock, teaching?.startedAt, teaching?.rec.full]);

  useEffect(() => {
    if (!highlight.length) return;
    const timer = setTimeout(() => setHighlight([]), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlight]);

  // "Try it for 5 s": full pace, then paused again.
  useEffect(() => {
    if (!trying) return;
    const timer = setTimeout(() => setTrying(false), TRY_MS);
    return () => clearTimeout(timer);
  }, [trying]);

  // The world takes the screen above the bar (Lite's measure: the scroller's height less the bar's). Never while a lesson
  // is shown: a frame resized while paused would lose its picture under the finger.
  useLayoutEffect(() => {
    const el = root.current;
    const bar = barRef.current;
    const scroller = el?.querySelector<HTMLElement>('.grid');
    if (!el || !bar || !scroller || typeof ResizeObserver === 'undefined') return;
    const fit = () => {
      if (teachingRef.current) return;
      const height = scroller.clientHeight - bar.offsetHeight;
      if (height > 0) el.style.setProperty('--world-h', `${Math.round(height)}px`);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(bar);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  // v2.0 step 14c: the deck row's edits, each one patch step held to the player's check (a refusal is one calm line).
  const [dialScope, setDialScope] = useState<'card' | 'game'>('card');
  const dialCard = deck.cards.length > 1 && dialScope === 'card' ? pickedCard.id : null;
  const editWith = (result: { ok: true; deck: Deck } | { ok: false; message: string }): boolean => {
    if (!result.ok) {
      setRefused(result.message);
      return false;
    }
    return edit(() => result.deck);
  };
  const pickCard = (id: string) => {
    setPicked(id);
    setPreview(null);
    setRefused(null);
    setHighlight([]);
    setNotice(null);
    setSheet((was) => (was?.kind === 'moment' ? { kind: 'rules' } : was?.kind === 'add' ? null : was));
  };
  const addCardKind = (kind: Parameters<typeof addCardOf>[1]) => {
    const result = addCardOf(deck, kind, pickedCard.id);
    if (!editWith(result) || !result.ok) return;
    const made = result.deck.cards[result.deck.cards.findIndex((c) => c.id === pickedCard.id) + 1];
    if (made) setPicked(made.id);
    setSheet(null);
  };
  const takeOut = () => {
    const at = deck.cards.indexOf(pickedCard);
    const neighbour = deck.cards[at + 1] ?? deck.cards[at - 1];
    if (!editWith(takeOutCard(deck, pickedCard.id))) return;
    setPicked(neighbour?.id ?? null);
    setSheet(null);
  };
  const thing = sheet?.kind === 'tray' ? deck.things.find((t) => t.id === sheet.thing) : undefined;
  const taught = sheet?.kind === 'teach' ? deck.things.find((t) => t.id === sheet.thing) : undefined;
  const title = titleOf(deck);
  const teachingOne = teaching ? readerOf(deck).one(teaching.thing) : '';
  const teachingPill = (lesson: Teaching): string => {
    if (lesson.lesson === 'beat') return lesson.rec.strokes.length ? STUDIO_COPY.taughtBeat(lesson.rec.strokes.length) : STUDIO_COPY.teaching.beat;
    if (lesson.lesson === 'react') {
      const words = summaryWords(recordingSummary(lesson.rec, frameScale()));
      if (!words) return lesson.rec.full ? STUDIO_COPY.reactFull('Nothing yet') : STUDIO_COPY.teaching.react;
      if (reactionStill) return STUDIO_COPY.reactStill;
      return lesson.rec.full ? STUDIO_COPY.reactFull(words) : STUDIO_COPY.taughtReact(words);
    }
    if (lesson.taught === 'short') return STUDIO_COPY.tooShort;
    if (lesson.taught) return lesson.lesson === 'path' ? STUDIO_COPY.taughtPath(lesson.taught.seconds) : STUDIO_COPY.taughtGround;
    return lesson.lesson === 'path' ? STUDIO_COPY.teaching.path(teachingOne) : STUDIO_COPY.teaching.ground;
  };
  const pill = !playable ? STUDIO_COPY.broken : teaching ? teachingPill(teaching) : trying ? STUDIO_COPY.trying : notice === 'nothing' ? STUDIO_COPY.nothing : notice === 'pinch' ? STUDIO_COPY.pinchMiss : STUDIO_COPY.paused;
  const reading = deckReading(deck);
  const closeSheet = () => {
    setSheet(null);
    setRefused(null);
    setPreview(null);
  };
  const deleteGame = () => {
    drafts.remove(draft.id);
    // v2.0 step 16: its drawings go too, but for one another Studio game on this device wears (Copy to another game).
    void photoStore.prune(draft.id, refsKeptBy(drafts.list().map((d) => d.deck))).catch(() => undefined);
    onDeleted();
  };

  // v2.0 step 14d: "Name it" (the title the card and the feed show): every letter an edit, a run of them one undo step.
  const rename = (value: string) => {
    setName(value);
    const title = value.trim().slice(0, TITLE_MAX_CHARS);
    if (title && title !== deck.title) edit((d) => ({ ...d, title }), 'title');
  };
  /** Fix it: to the title (Name it) or to the thing's tray. */
  const fixPublish = (fix: PublishFix) => {
    if (!fix) return;
    if (fix.kind === 'title') {
      nameInput.current?.scrollIntoView?.({ block: 'center' });
      nameInput.current?.focus({ preventScroll: true });
      return;
    }
    openThing(fix.id);
  };
  /**
   * v2.0 step 16: the picture check for the drawings still on this device (`studio/drawings.ts`, since step 28 shared with
   * Lite's Publish); each approved one is named by its key from then on and the world's pictures follow.
   */
  const checkDrawings = (refs: readonly string[], check: PhotoCheck) => checkDrawingsOf(refs, check, photoStore, keepDrawing);

  // v2.0 step 16: a drawing from the pixel tool: kept in this device's photo store under the game, then worn by its target
  // (a thing, a mode) or by a NEW thing on the card the world shows (its tray opens: it takes stickers like any other).
  const useDrawing = async (record: PhotoRecord) => {
    const target = drawingFor?.target ?? null;
    setDrawingFor(null);
    const kept = await photoStore.put({ ...record, creation: draft.id });
    if (!mounted.current) return;
    if (!kept) return setRefused(PICTURE_COPY.notKept);
    const ref = keepDrawing(record);
    if (!target) {
      const made = withDrawnThing(deck, pickedCard.id, ref);
      if (edit(() => made.deck)) setSheet({ kind: 'tray', thing: made.thing });
      return;
    }
    edit((d) => withPicture(d, target, ref));
    setSheet({ kind: 'picture', ...target });
  };

  // v2.0 step 14d: Publish. Names and the deck's own check on the phone first (nothing sent), then the poster of the first
  // card and the server's checks: Checking, then Live, the calm refusal with Fix it, Waiting or a guest's On this device.
  const publish = async () => {
    if (checking || !playable) return;
    setLiveNote(null);
    const problem = publishProblem(deck);
    if (problem) {
      setRefusal(problem);
      requestAnimationFrame(() => fixPublish(problem.fix));
      return;
    }
    setRefusal(null);
    setChecking(true);
    // v2.0 step 16: a drawing still on this device only (placed while the check was out of reach, or drawn before signing
    // in) is checked now, for an account of 13 and over (v1.2's rule); a guest's game stays on this device as before.
    let pictures: Record<string, string> = { ...photoData };
    const local = localPictureRefs(deck);
    if (local.length && drawCheck) {
      const keys = await checkDrawings(local, drawCheck);
      if (!mounted.current) return;
      if (keys.state !== 'ok') {
        setChecking(false);
        const thing = keys.ref ? deck.things.find((t) => t.look.art === keys.ref || t.modes?.some((m) => m.look?.art === keys.ref)) : undefined;
        setRefusal({ reason: 'picture', message: keys.state === 'refused' ? DRAW_COPY.refusedPublish : PICTURE_COPY.notChecked, fix: thing ? { kind: 'thing', id: thing.id } : null });
        return;
      }
      if (Object.keys(keys.keys).length) {
        edit((d) => withPictureKeys(d, keys.keys));
        pictures = { ...pictures, ...keys.data };
      }
    }
    const drawn = await poster(drafts.get(draft.id)?.deck ?? deck, pictures).catch(() => null);
    const done = await publishDraft(drafts, draft.id, sync, drawn);
    if (!mounted.current) return;
    setChecking(false);
    if (done) setStanding(done);
    const next = refusalOf(done?.submission, deck);
    if (next) {
      setRefusal(next);
      requestAnimationFrame(() => fixPublish(next.fix));
      return;
    }
    if (done?.submission?.state === 'live') setLiveNote(liveWords(titleOf(deck)));
  };
  const standingLine = refusal || checking ? null : publishLine({ ...standing, deck });

  // v2.0 step 14d: "Copy to another game": the thing into another of this device's Studio games (one edit of that game).
  const [copied, setCopied] = useState<{ thing: string; game: string; title: string; left: string[] } | null>(null);
  const copyTo = (thingId: string, gameId: string) => {
    const target = drafts.get(gameId);
    if (!target) return;
    const result = copyThingInto(deck, thingId, target.deck);
    if (!result.ok) return setRefused(result.message);
    drafts.save(gameId, result.deck);
    setRefused(null);
    setCopied({ thing: thingId, game: gameId, title: titleOf(target.deck), left: result.left });
  };
  // v2.0 step 15: a brick dropped into this game on the card the world shows (one edit; a shelf brick credited).
  const [dropped, setDropped] = useState<{ title: string } | null>(null);
  const cardName = deck.cards.length > 1 ? `card ${deck.cards.indexOf(pickedCard) + 1}` : 'its card';
  // v2.0 step 22 (part 22b): a shelf brick being remixed in this game: dropped in, its things picked when Make a brick opens,
  // its credit on the brick made (kept on the draft until the remix is made, so it survives closing the sheet and editing).
  const [benchRemix, setBenchRemix] = useState<(BrickRemixSource & { things: readonly string[] }) | null>(() => draft.brickRemix ?? null);
  const remixBrickIn = (row: ShelfBrick) => {
    const result = dropBrick(deck, row.brick, pickedCard.id, { id: row.brick.brick, title: row.brick.title, creator: row.creator });
    if (!editWith(result)) return setDropped(null);
    const source = { id: row.brick.brick, title: row.brick.title, creator: row.creator, ...(row.brick.remix ? { remix: row.brick.remix } : {}), things: result.ok ? result.ids : [] };
    drafts.mark(draft.id, (d) => ({ ...d, brickRemix: source }));
    setBenchRemix(source);
    setDropped(null);
    setRefused(null);
    setSheet({ kind: 'brick' });
  };
  const brickRemixMade = () => {
    drafts.mark(draft.id, (d) => {
      const { brickRemix: _made, ...rest } = d;
      return rest;
    });
    setBenchRemix(null);
  };
  const brickStart = useMemo(() => {
    if (benchRemix) {
      const here = benchRemix.things.filter((t) => deck.things.some((x) => x.id === t));
      if (here.length) return { things: [...here], moments: [] };
    }
    if (!seedBrick) return undefined;
    const hero = heroOf(draft.deck);
    const other = draft.deck.things.find((t) => t.id !== hero && t.body.is !== 'still')?.id;
    return { things: [hero, other].filter((t): t is string => !!t), moments: [] };
  }, [benchRemix, deck.things]);
  const dropIn = (brick: Parameters<typeof dropBrick>[1], credit: Parameters<typeof dropBrick>[3]) => {
    const result = dropBrick(deck, brick, pickedCard.id, credit);
    if (!editWith(result)) return setDropped(null);
    setDropped({ title: brick.title });
  };
  // What the finger drew, over the world: a path's or the ground's one drag; a reaction's drags as lines and its taps and
  // holds as rings where they landed (v2.0 step 17). Display only.
  type Mark = { key: number; line: string } | { key: number; dot: { x: number; y: number; r: number } };
  const marks: Mark[] =
    teaching && teaching.lesson !== 'beat'
      ? teaching.rec.strokes.flatMap((stroke, i): Mark[] => {
          const first = stroke.samples[0];
          if (!first) return [];
          const line = stroke.samples.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ');
          if (teaching.lesson !== 'react') return stroke.samples.length > 1 ? [{ key: i, line }] : [];
          const gesture = gestureOf(stroke, frameScale());
          return gesture === 'drag' ? [{ key: i, line }] : [{ key: i, dot: { x: Math.round(first.x), y: Math.round(first.y), r: gesture === 'hold' ? 16 : 10 } }];
        })
      : [];

  return (
    <div ref={root} className="create__screen create__screen--world studio-world" data-testid="studio-world" data-deck={draft.id} data-sheet={sheet?.kind ?? 'none'} data-teaching={teaching?.lesson ?? 'none'} data-recording={teaching?.lesson === 'react' ? (teaching.rec.full ? 'full' : teaching.clock ? 'on' : 'waiting') : undefined}>
      <section className="grid create create--editor" aria-labelledby={titleId}>
        <div className="create__editor">
          <div className="world" data-testid="studio-preview">
            <div className="world__stage">
              <GameHost
                ref={hostRef}
                className="create__host"
                game={shown as unknown as Record<string, unknown>}
                photos={photoData}
                loadPhotos={loadPhotos}
                mode="preview"
                pace={trying || reacting ? 1 : STUDIO_PACE}
                paused={paused || (frozen && !trying && !reacting)}
                onEvent={(name) => {
                  if (name !== 'first-frame') return;
                  setFrozen(true);
                  // v2.0 step 17: a reaction's clock starts as the world starts playing from its card's start.
                  if (teachingRef.current?.lesson === 'react' && !teachingRef.current.clock) setTeaching((was) => (was && was.lesson === 'react' && !was.clock ? { ...was, startedAt: now(), clock: true } : was));
                  if (!wantParts.current) return;
                  wantParts.current = false;
                  void hostRef.current?.listParts().then((parts) => void (partsRef.current = parts));
                }}
                title={`Preview of ${title}`}
                debug={debug}
                gamesOrigin={gamesOrigin}
              />
              <div
                ref={tapRef}
                className="create__tap studio__tap"
                aria-hidden="true"
                data-testid="studio-tap"
                data-teach={teaching?.lesson}
                onClick={onTap}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
              />
              {marks.length ? (
                <svg className="studio__trace" data-lesson={teaching?.lesson} data-marks={marks.length} aria-hidden="true" data-testid="teach-trace">
                  {marks.map((m) =>
                    'line' in m ? (
                      <g key={m.key}>
                        <polyline className="studio__trace-under" points={m.line} />
                        <polyline className="studio__trace-line" points={m.line} />
                      </g>
                    ) : (
                      <g key={m.key}>
                        <circle className="studio__trace-dot studio__trace-under" cx={m.dot.x} cy={m.dot.y} r={m.dot.r} />
                        <circle className="studio__trace-dot studio__trace-line" cx={m.dot.x} cy={m.dot.y} r={m.dot.r} />
                      </g>
                    ),
                  )}
                </svg>
              ) : null}
              {highlight.map((h, i) => (
                <div key={i} className="create__hit" aria-hidden="true" data-testid="studio-hit" style={{ left: `${Math.round(h.box.x)}px`, top: `${Math.round(h.box.y)}px`, width: `${Math.round(h.box.w)}px`, height: `${Math.round(h.box.h)}px` }}>
                  <span className="create__hit-tag">{h.label}</span>
                </div>
              ))}
            </div>
            <div className="world__back">
              <SubBack label={STUDIO_COPY.back} onBack={onBack} name="Studio" />
            </div>
            <p className="world__pill" aria-live="polite" data-testid="studio-pill" data-state={playable ? (teaching ? 'teaching' : trying ? 'trying' : 'paused') : 'stale'}>
              {pill}
            </p>
            {teaching ? null : (
              <div className="world__rail" role="group" aria-label={STUDIO_COPY.rail}>
                <button type="button" className="rail__btn" disabled={!canUndo(state.history)} aria-label={STUDIO_COPY.undo} title={STUDIO_COPY.undo} data-testid="studio-undo" onClick={undo}>
                  <UndoIcon width={22} height={22} />
                  <span className="rail__word" aria-hidden="true">
                    {STUDIO_COPY.undo}
                  </span>
                </button>
                <button type="button" className="rail__btn" disabled={!canRedo(state.history)} aria-label={STUDIO_COPY.redo} title={STUDIO_COPY.redo} data-testid="studio-redo" onClick={redo}>
                  <UndoIcon className="paint__redo" width={22} height={22} />
                  <span className="rail__word" aria-hidden="true">
                    {STUDIO_COPY.redo}
                  </span>
                </button>
                <button ref={feelButton} type="button" className="rail__btn" aria-label={STUDIO_COPY.dials} title={STUDIO_COPY.dials} aria-expanded={sheet?.kind === 'dials'} data-testid="studio-feel" onClick={() => setSheet((was) => (was?.kind === 'dials' ? null : { kind: 'dials' }))}>
                  <SlidersIcon width={22} height={22} />
                  <span className="rail__word" aria-hidden="true">
                    {STUDIO_COPY.feel}
                  </span>
                </button>
              </div>
            )}
          </div>

          <section className="create__quick quick" aria-labelledby={titleId} data-testid="studio-quick">
            <div className="grid__head create__head">
              <h2 className="grid__title create__title" id={titleId}>
                {title}
              </h2>
              <p className="grid__line" data-testid="studio-row-line">
                {reading.row}. {STUDIO_COPY.kept}
              </p>
            </div>
            {/* v2.0 step 22: a remix's chain of credit, and that the copy is the remixer's own. */}
            {deck.remix ? (
              <div className="studio__remix" data-testid="studio-remix">
                <RemixCredit remix={deck.remix} testId="studio-remix-credit" />
                <p className="create__hint">{REMIX_COPY.yours}</p>
              </div>
            ) : null}
            <DeckRow
              deck={deck}
              picked={pickedCard}
              open={sheet?.kind ?? null}
              onPick={pickCard}
              onOpenCard={() => {
                setRefused(null);
                setSheet((was) => (was?.kind === 'card' ? null : { kind: 'card' }));
              }}
              onAdd={() => {
                setRefused(null);
                setSheet((was) => (was?.kind === 'add' ? null : { kind: 'add' }));
              }}
              onRules={() => {
                setRefused(null);
                setPreview(null);
                setSheet((was) => (was?.kind === 'rules' ? null : { kind: 'rules' }));
              }}
            />
            <div className="quick__group">
              <span className="quick__feel-name">{STUDIO_COPY.things}</span>
              <div className="quick__row quick__row--wrap" role="group" aria-label={STUDIO_COPY.things}>
                {deck.things.map((t) => (
                  <button key={t.id} type="button" className="mood quick__chip" aria-expanded={sheet?.kind === 'tray' && sheet.thing === t.id} data-testid="studio-thing" data-thing={t.id} onClick={() => openThing(t.id)}>
                    {t.name}
                  </button>
                ))}
                {/* v2.0 step 16: draw your own thing (the pixel tool; it lands on the card the world shows). */}
                <button
                  type="button"
                  className="mood quick__chip studio__draw-thing"
                  data-testid="studio-draw-thing"
                  onClick={() => {
                    setRefused(null);
                    setDrawingFor({ target: null });
                  }}
                >
                  {PICTURE_COPY.newThing}
                </button>
              </div>
            </div>
            {/* v2.0 step 15: Brick Maker and the brick shelf, and the game's credits for the bricks it took parts from. */}
            <BricksSection
              deck={deck}
              open={sheet?.kind ?? null}
              remixing={benchRemix}
              onMake={() => {
                setRefused(null);
                setSheet((was) => (was?.kind === 'brick' ? null : { kind: 'brick' }));
              }}
              onDrop={() => {
                setRefused(null);
                setDropped(null);
                setSheet((was) => (was?.kind === 'shelf' ? null : { kind: 'shelf' }));
              }}
            />
            {/* v2.0 step 21: the game's own doors (Progress). */}
            <GameSection
              open={sheet?.kind ?? null}
              noRemix={deck.noRemix === true}
              onRemixFlag={(no) => {
                setRefused(null);
                void edit((d) => withNoRemix(d, no));
              }}
              onProgress={() => {
                setRefused(null);
                setSheet((was) => (was?.kind === 'progress' ? null : { kind: 'progress' }));
              }}
              onTier={() => {
                setRefused(null);
                setSheet((was) => (was?.kind === 'tier' ? null : { kind: 'tier' }));
              }}
              onExport={() => {
                setRefused(null);
                setSheet((was) => (was?.kind === 'export' ? null : { kind: 'export' }));
              }}
            />
            {/* v2.0 step 14d: the game's name, the editor's field build (Publish's Fix it lands here for a title). */}
            <div className="create__field create__field--text studio__name" data-testid="field" data-field="title">
              <label className="create__label" htmlFor={nameId}>
                {STUDIO_COPY.nameIt}
              </label>
              <input ref={nameInput} id={nameId} className="create__input" type="text" value={name} maxLength={TITLE_MAX_CHARS} autoComplete="off" aria-invalid={refusal?.reason === 'title' ? true : undefined} data-testid="studio-name" onChange={(event) => rename(event.target.value)} />
              {!name.trim() ? (
                <p className="create__hint" data-testid="studio-name-hint">
                  {STUDIO_COPY.nameEmpty}
                </p>
              ) : null}
            </div>
            {draft.notes?.length ? (
              <div className="studio__notes" data-testid="studio-notes">
                <p className="create__hint">{draft.from?.kind === 'remix' ? STUDIO_COPY.fromRemix : STUDIO_COPY.fromLite}</p>
                <ul className="studio__note-list">
                  {draft.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          <div className="create__danger">
            {confirming ? (
              <div className="profile__confirm diecut" role="group" aria-labelledby={confirmId} data-testid="studio-delete-confirm">
                <h3 className="profile__confirm-title" id={confirmId}>
                  {STUDIO_COPY.deleteAsk}
                </h3>
                <p className="profile__confirm-line">{STUDIO_COPY.deleteLine}</p>
                <div className="profile__confirm-actions">
                  <button type="button" className="btn btn--ghost" autoFocus onClick={() => setConfirming(false)}>
                    {STUDIO_COPY.keep}
                  </button>
                  <button type="button" className="btn btn--ghost" data-testid="studio-delete-yes" onClick={deleteGame}>
                    {STUDIO_COPY.deleteYes}
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="btn btn--ghost create__delete" data-testid="studio-delete" onClick={() => setConfirming(true)}>
                {STUDIO_COPY.delete}
              </button>
            )}
          </div>

          <div ref={barRef} className="world__bar" data-testid="studio-bar">
            {teaching ? (
              // While a lesson is shown the bar is its own: Stop · Record again · Keep it (the screen's one pink: Play it is not on screen).
              <div className="bar__actions studio__teach-bar" role="group" aria-label={STUDIO_COPY.lessons[teaching.lesson].name} data-testid="teach-bar">
                <button type="button" className="btn btn--ghost studio__teach-stop" aria-label={STUDIO_COPY.stop} title={STUDIO_COPY.stop} data-testid="teach-stop" onClick={stopLesson}>
                  <CloseIcon width={20} height={20} />
                </button>
                <button type="button" className="btn btn--ghost" data-testid="teach-again" disabled={!teaching.rec.strokes.length} onClick={againLesson}>
                  {STUDIO_COPY.again}
                </button>
                <button type="button" className="btn btn--primary bar__play" data-testid="teach-keep" disabled={!canKeep} onClick={keepLesson}>
                  {STUDIO_COPY.keep}
                </button>
              </div>
            ) : (
              <div className="bar__actions studio__actions">
                <button type="button" className="btn btn--primary bar__play" data-testid="studio-play" disabled={!playable} onClick={onPlay}>
                  {STUDIO_COPY.play}
                </button>
                {/* v2.0 step 14d: Publish, Lite's cream ghost beside the one pink. */}
                <button
                  type="button"
                  className="btn btn--ghost bar__publish create__publish"
                  data-testid="studio-publish"
                  data-state={checking ? 'checking' : undefined}
                  aria-disabled={playable && !checking ? undefined : 'true'}
                  aria-describedby={checking || refusal || standingLine || liveNote ? `${titleId}-publish-state` : undefined}
                  onClick={() => void publish()}
                >
                  {checking ? STUDIO_PUBLISH_COPY.checking : STUDIO_PUBLISH_COPY.publish}
                </button>
              </div>
            )}
            {!teaching && checking ? (
              <p className="create__publish-state" id={`${titleId}-publish-state`} role="status" data-testid="studio-publish-state" data-state="checking">
                {STUDIO_PUBLISH_COPY.checkingLine}
              </p>
            ) : null}
            {!teaching && !checking && refusal ? (
              <div className="create__refusal" id={`${titleId}-publish-state`} role="alert" data-testid="studio-publish-state" data-state="refused" data-reason={refusal.reason} data-name={refusal.name}>
                <p className="create__refusal-line">{refusal.message}</p>
                {refusal.fix ? (
                  <button type="button" className="btn btn--ghost create__fix" data-testid="studio-publish-fix" onClick={() => fixPublish(refusal.fix)}>
                    {STUDIO_PUBLISH_COPY.fix}
                  </button>
                ) : null}
              </div>
            ) : null}
            {!teaching && !checking && !refusal && (liveNote ?? standingLine) ? (
              <p className="create__publish-state" id={`${titleId}-publish-state`} role="status" data-testid="studio-publish-state" data-state={standing.submission?.state ?? 'live'}>
                {liveNote ?? standingLine}
              </p>
            ) : null}
            {teaching && refused ? (
              <p className="create__hint studio__refused" role="status" data-testid="studio-refused">
                {refused}
              </p>
            ) : null}
          </div>
        </div>
      </section>
      {thing ? (
        <TraySheet
          key={thing.id}
          deck={deck}
          thing={thing}
          refused={refused}
          onPick={(c) => {
            if (c.pair) return openRule({ thing: thing.id, other: c.pair });
            if (edit(c.apply) && c.mode) setSheet({ kind: 'mode', thing: thing.id, mode: c.mode });
          }}
          onMode={(mode) => {
            setRefused(null);
            setSheet({ kind: 'mode', thing: thing.id, mode });
          }}
          onTeach={() => setSheet({ kind: 'teach', thing: thing.id })}
          onPicture={() => {
            setRefused(null);
            setSheet({ kind: 'picture', thing: thing.id });
          }}
          onCopy={() => {
            setRefused(null);
            setCopied(null);
            setSheet({ kind: 'copy', thing: thing.id });
          }}
          onClose={closeSheet}
        />
      ) : null}
      {sheet?.kind === 'copy' ? (
        <CopySheet
          key={sheet.thing}
          thing={deck.things.find((t) => t.id === sheet.thing)}
          games={drafts.list().filter((d) => d.id !== draft.id)}
          refused={refused}
          copied={copied}
          onCopy={(game) => copyTo(sheet.thing, game)}
          onOpen={onOpenGame}
          onClose={() => {
            setRefused(null);
            setCopied(null);
            setSheet({ kind: 'tray', thing: sheet.thing });
          }}
        />
      ) : null}
      {sheet?.kind === 'progress' ? <ProgressSheet deck={deck} refused={refused} onPick={(c) => void edit(c.apply)} onClose={closeSheet} /> : null}
      {sheet?.kind === 'tier' ? <TierSheet deck={deck} onClose={closeSheet} /> : null}
      {sheet?.kind === 'export' ? <ExportSheet deck={deck} make={() => makeExport(deck, appExportSources((refs) => photoStore.dataUrls(refs)))} onClose={closeSheet} /> : null}
      {sheet?.kind === 'brick' ? (
        <BrickSheet
          key={pickedCard.id}
          deck={deck}
          card={pickedCard}
          shelf={shelf}
          sync={brickSync}
          creator={creatorName()}
          start={brickStart}
          random={random}
          remixOf={benchRemix}
          onMade={() => (benchRemix ? brickRemixMade() : undefined)}
          onSeeShelf={() => {
            setRefused(null);
            setDropped(null);
            setSheet({ kind: 'shelf' });
          }}
          onClose={closeSheet}
        />
      ) : null}
      {sheet?.kind === 'shelf' ? (
        <ShelfSheet
          cardName={cardName}
          shelf={shelf}
          sync={brickSync}
          me={creatorName()}
          seedReport={seedShelfReport}
          refused={refused}
          dropped={dropped}
          onDrop={dropIn}
          onRemix={remixBrickIn}
          onClose={() => {
            setDropped(null);
            closeSheet();
          }}
        />
      ) : null}
      {sheet?.kind === 'dials' ? (
        <DialsSheet
          deck={deck}
          card={dialCard}
          scope={deck.cards.length > 1 ? dialScope : null}
          onScope={setDialScope}
          refused={refused}
          onPick={(dial, c) => edit(c.apply, `dial:${dialCard ?? 'game'}:${dial}`)}
          onCustom={(dial, change) => edit(change, `dial:${dialCard ?? 'game'}:${dial}`)}
          openCustom={seedDials === 'custom' ? 'gravity' : null}
          onTry={() => setTrying(true)}
          trying={trying}
          onClose={closeSheet}
          returnFocus={() => feelButton.current}
        />
      ) : null}
      {sheet?.kind === 'add' ? <AddCardSheet deck={deck} refused={refused} onAdd={addCardKind} onClose={closeSheet} /> : null}
      {sheet?.kind === 'card' ? (
        <CardSheet
          deck={deck}
          card={pickedCard}
          refused={refused}
          onMove={(by) => editWith(moveCardBy(deck, pickedCard.id, by))}
          onRules={() => {
            setRefused(null);
            setSheet({ kind: 'rules' });
          }}
          onTakeOut={takeOut}
          onClose={closeSheet}
        />
      ) : null}
      {sheet?.kind === 'rules' ? (
        <RulesSheet
          key={pickedCard.id}
          deck={deck}
          card={pickedCard}
          refused={refused}
          onOpen={(index) => {
            setRefused(null);
            setSheet({ kind: 'moment', index });
          }}
          onAdd={() => {
            setRefused(null);
            setSheet({ kind: 'moment', index: null });
          }}
          onClose={closeSheet}
        />
      ) : null}
      {sheet?.kind === 'moment' ? (
        <MomentSheet
          key={`${pickedCard.id}:${sheet.index ?? 'new'}`}
          deck={deck}
          card={pickedCard}
          index={sheet.index}
          start={sheet.then}
          refused={refused}
          trying={trying}
          onTry={(d) => {
            const made = tryMoment(deck, pickedCard.id, sheet.index, d);
            if (!made.ok) return setRefused(made.message);
            const result = tryEdit(deck, () => made.deck);
            if (!result.ok) return setRefused(result.message);
            setRefused(null);
            setPreview(result.deck);
            setTrying(true);
          }}
          onStick={(d) => {
            if (!editWith(withMoment(deck, pickedCard.id, sheet.index, d))) return;
            setPreview(null);
            setSheet({ kind: 'rules' });
          }}
          onTakeOff={() => {
            if (sheet.index === null || !editWith(withoutMoment(deck, pickedCard.id, sheet.index))) return;
            setPreview(null);
            setSheet({ kind: 'rules' });
          }}
          onClose={() => {
            setRefused(null);
            setPreview(null);
            setSheet({ kind: 'rules' });
          }}
        />
      ) : null}
      {sheet?.kind === 'mode' ? (
        <ModeSheet
          key={`${sheet.thing}:${sheet.mode}`}
          deck={deck}
          thing={sheet.thing}
          mode={sheet.mode}
          refused={refused}
          onPick={(c) => edit(c.apply)}
          onPicture={() => {
            setRefused(null);
            setSheet({ kind: 'picture', thing: sheet.thing, mode: sheet.mode });
          }}
          onSwitch={() => {
            setRefused(null);
            setSheet({ kind: 'moment', index: null, then: { do: 'mode', thing: sheet.thing, mode: sheet.mode } });
          }}
          onTakeOff={() => {
            if (edit((d) => removeMode(d, sheet.thing, sheet.mode))) setSheet({ kind: 'tray', thing: sheet.thing });
          }}
          onClose={() => {
            setRefused(null);
            setSheet({ kind: 'tray', thing: sheet.thing });
          }}
        />
      ) : null}
      {sheet?.kind === 'rule' ? (
        <RuleSheet
          key={`${sheet.thing}:${sheet.other}`}
          deck={deck}
          pair={{ thing: sheet.thing, other: sheet.other }}
          refused={refused}
          trying={trying}
          onTry={(rule) => {
            const result = tryEdit(deck, (d) => withRule(d, sheet, rule));
            if (!result.ok) return setRefused(result.message);
            setRefused(null);
            setPreview(result.deck);
            setTrying(true);
          }}
          onStick={(rule) => {
            if (!edit((d) => withRule(d, sheet, rule))) return;
            setPreview(null);
            setSheet(null);
          }}
          onClose={closeSheet}
        />
      ) : null}
      {sheet?.kind === 'picture' ? (
        <PictureSheet
          key={`${sheet.thing}:${sheet.mode ?? ''}`}
          deck={deck}
          target={sheet.mode ? { thing: sheet.thing, mode: sheet.mode } : { thing: sheet.thing }}
          drawings={drawings}
          checked={!!drawCheck}
          refused={refused}
          onPick={(art) => void edit((d) => withPicture(d, sheet.mode ? { thing: sheet.thing, mode: sheet.mode } : { thing: sheet.thing }, art))}
          onDraw={() => {
            setRefused(null);
            setDrawingFor({ target: sheet.mode ? { thing: sheet.thing, mode: sheet.mode } : { thing: sheet.thing } });
          }}
          onEdit={(ref) => {
            setRefused(null);
            setDrawingFor({ target: sheet.mode ? { thing: sheet.thing, mode: sheet.mode } : { thing: sheet.thing }, edit: ref });
          }}
          onClose={() => {
            setRefused(null);
            setSheet(sheet.mode ? { kind: 'mode', thing: sheet.thing, mode: sheet.mode } : { kind: 'tray', thing: sheet.thing });
          }}
        />
      ) : null}
      {drawingFor ? (
        <DrawSheet
          slot={{ id: drawingFor.target?.thing ?? 'new', label: drawingFor.target ? (deck.things.find((t) => t.id === drawingFor.target?.thing)?.name ?? PICTURE_COPY.newLabel) : PICTURE_COPY.newLabel }}
          creation={draft.id}
          current={drawingFor.edit && photoData[drawingFor.edit] ? { drawing: photoData[drawingFor.edit] as string } : {}}
          check={drawCheck}
          onUse={(record) => void useDrawing(record)}
          onCancel={() => setDrawingFor(null)}
        />
      ) : null}
      {taught ? (
        <TeachSheet
          key={taught.id}
          start={sheet?.kind === 'teach' ? sheet.lesson : undefined}
          deck={deck}
          card={pickedCard.id}
          thing={taught}
          refused={refused}
          onStart={(lesson, play, becomes) => startLesson(lesson, taught.id, play, becomes)}
          onSay={(line) => {
            if (edit((d) => withLine(d, taught.id, line, pickedCard.id))) setSheet(null);
          }}
          onClose={closeSheet}
        />
      ) : null}
    </div>
  );
}

/** Escape closes a sheet (it is not modal: the world above keeps playing each pick). */
const escapeCloses = (onClose: () => void) => (event: KeyboardEvent<HTMLElement>) => {
  if (event.key !== 'Escape') return;
  event.stopPropagation();
  onClose();
};

/**
 * Screen A as a sheet over the world: "<Name>'s stickers", the six rows of pills (a pill opens its choices under its
 * row; the dashed "+" opens what the row can take), "Reads as" in plain words, Done.
 */
function TraySheet({ deck, thing, refused, onPick, onMode, onTeach, onPicture, onCopy, onClose }: { deck: Deck; thing: Thing; refused: string | null; onPick: (choice: TrayChoice) => void; onMode: (mode: string) => void; onTeach: () => void; onPicture: () => void; onCopy: () => void; onClose: () => void }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const [open, setOpen] = useState<string | null>(null);
  const rows: TrayRow[] = useMemo(() => thingTray(deck, thing.id), [deck, thing.id]);
  const modes = useMemo(() => modesSection(deck, thing.id), [deck, thing.id]);
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[data-testid="tray-pill"]')?.focus({ preventScroll: true });
  }, []);
  const choicesOf = (row: TrayRow) => {
    if (!open?.startsWith(`${row.tray}:`)) return null;
    const key = open.slice(row.tray.length + 1);
    if (key === '+') return row.add;
    return row.pills.find((p) => p.key === key)?.choices ?? null;
  };
  return (
    <section ref={panel} className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="tray-sheet" data-thing={thing.id} onKeyDown={escapeCloses(onClose)}>
      <div className="partsheet__head">
        <h3 className="partsheet__title" id={`${id}-title`}>
          {STUDIO_COPY.stickers(thing.name)}
        </h3>
        <button type="button" className="partsheet__close" aria-label={STUDIO_COPY.close} data-testid="tray-close" onClick={onClose}>
          <CloseIcon width={20} height={20} />
        </button>
      </div>
      <p className="create__hint">{STUDIO_COPY.stickersLine}</p>
      <div className="tray">
        {rows.map((row) => {
          const choices = choicesOf(row);
          return (
            <div key={row.tray} className="tray__row" role="group" aria-labelledby={`${id}-${row.tray}`} data-testid="tray-row" data-tray={row.tray}>
              <span className="quick__feel-name" id={`${id}-${row.tray}`}>
                {row.label}
              </span>
              <div className="quick__row quick__row--wrap">
                {row.pills.map((pill) =>
                  // v2.0 step 16: the Look's picture is a door to the Hero tray (draw it, or pick from the pack).
                  pill.door ? (
                    <button key={pill.key} type="button" className="mood tray__pill tray__door" data-testid="tray-picture" data-pill={pill.key} onClick={onPicture}>
                      {pill.label}
                    </button>
                  ) : pill.choices ? (
                    <button key={pill.key} type="button" className="mood tray__pill" aria-expanded={open === `${row.tray}:${pill.key}`} data-testid="tray-pill" data-pill={pill.key} onClick={() => setOpen((was) => (was === `${row.tray}:${pill.key}` ? null : `${row.tray}:${pill.key}`))}>
                      {pill.label}
                    </button>
                  ) : (
                    <span key={pill.key} className="tray__worn" data-testid="tray-worn" data-pill={pill.key}>
                      {pill.label}
                    </span>
                  ),
                )}
                {row.add.length ? (
                  <button type="button" className="mood tray__add" aria-label={`${STUDIO_COPY.add} to ${row.label}`} aria-expanded={open === `${row.tray}:+`} data-testid="tray-add" onClick={() => setOpen((was) => (was === `${row.tray}:+` ? null : `${row.tray}:+`))}>
                    +
                  </button>
                ) : null}
                {!row.pills.length && !row.add.length ? <span className="tray__none">None</span> : null}
              </div>
              {choices ? (
                <div className="quick__row quick__row--wrap tray__choices" role="group" aria-label={`${row.label} choices`} data-testid="tray-choices">
                  {choices.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      className="mood"
                      aria-pressed={c.chosen}
                      data-testid="tray-choice"
                      data-choice={c.key}
                      onClick={() => {
                        onPick(c);
                        setOpen(null);
                      }}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
        {/* v2.0 step 14c: Modes, the thing's other states (each opens its sheet), under the six trays. */}
        <ModesSection modes={modes.modes} add={modes.add} onMode={onMode} onAdd={onPick} />
      </div>
      <p className="studio__reads" data-testid="tray-reads">
        <span className="studio__reads-label">{STUDIO_COPY.readsAs}</span> {thingSentence(thing, deck)}
      </p>
      {refused ? (
        <p className="create__hint studio__refused" role="status" data-testid="studio-refused">
          {refused}
        </p>
      ) : null}
      {/* v2.0 step 14d: the canvas's screen A button, a ghost across the sticker over the pair. */}
      <button type="button" className="btn btn--ghost studio__done" data-testid="tray-copy" onClick={onCopy}>
        {COPY_COPY.button}
      </button>
      <div className="studio__pair">
        <button type="button" className="btn btn--ghost" data-testid="tray-teach" onClick={onTeach}>
          {STUDIO_COPY.teach}
        </button>
        <button type="button" className="btn btn--ghost" data-testid="tray-done" onClick={onClose}>
          {STUDIO_COPY.done}
        </button>
      </div>
    </section>
  );
}

/**
 * v2.0 step 14d, Copy to another game: the tray's sticker with the device's other Studio games as rows (the teach sheet's
 * 56px rows: the title over its line); a pick copies the thing there at once and says where it went, with a way to open it.
 */
function CopySheet({ thing, games, refused, copied, onCopy, onOpen, onClose }: { thing: Thing | undefined; games: StudioDraft[]; refused: string | null; copied: { thing: string; game: string; title: string; left: string[] } | null; onCopy: (game: string) => void; onOpen: (game: string) => void; onClose: () => void }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[data-testid="copy-game"], [data-testid="copy-close"]')?.focus({ preventScroll: true });
  }, []);
  if (!thing) return null;
  const now = Date.now();
  return (
    <section ref={panel} className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="copy-sheet" data-thing={thing.id} onKeyDown={escapeCloses(onClose)}>
      <div className="partsheet__head">
        <h3 className="partsheet__title" id={`${id}-title`}>
          {COPY_COPY.title(thing.name)}
        </h3>
        <button type="button" className="partsheet__close" aria-label={STUDIO_COPY.close} data-testid="copy-close" onClick={onClose}>
          <CloseIcon width={20} height={20} />
        </button>
      </div>
      <p className="create__hint">{games.length ? COPY_COPY.line : COPY_COPY.none}</p>
      {games.length ? (
        <div className="teach__lessons" role="group" aria-labelledby={`${id}-title`}>
          {games.map((game) => (
            <button key={game.id} type="button" className="teach__lesson" aria-pressed={copied?.game === game.id} data-testid="copy-game" data-game={game.id} onClick={() => onCopy(game.id)}>
              <span className="teach__name">{titleOf(game.deck)}</span>
              <span className="teach__line">{rowLine(game, now)}</span>
            </button>
          ))}
        </div>
      ) : null}
      {refused ? (
        <p className="create__hint studio__refused" role="status" data-testid="studio-refused">
          {refused}
        </p>
      ) : null}
      {copied ? (
        <p className="studio__reads" role="status" data-testid="copy-done">
          {COPY_COPY.copied(thing.name, copied.title)} {copied.left.join(' ')}
        </p>
      ) : null}
      {copied ? (
        <div className="studio__pair">
          <button type="button" className="btn btn--ghost" data-testid="copy-open" onClick={() => onOpen(copied.game)}>
            {COPY_COPY.open}
          </button>
          <button type="button" className="btn btn--ghost" data-testid="copy-done-close" onClick={onClose}>
            {STUDIO_COPY.done}
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn--ghost studio__done" data-testid="copy-back" onClick={onClose}>
          {STUDIO_COPY.done}
        </button>
      )}
    </section>
  );
}

/** Screen E as a sheet: the six dials as rows of feel words, the world reacting at once; "Try it for 5 s". */
function DialsSheet({ deck, card, scope, onScope, refused, onPick, onCustom, onTry, trying, onClose, returnFocus, openCustom = null }: { deck: Deck; card: string | null; scope: 'card' | 'game' | null; onScope: (scope: 'card' | 'game') => void; refused: string | null; onPick: (dial: string, choice: TrayChoice) => void; onCustom: (dial: string, change: (d: Deck) => Deck) => void; onTry: () => void; trying: boolean; onClose: () => void; returnFocus: () => HTMLElement | null; openCustom?: Dial | null }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  // v2.0 step 29: which row's slider is open, and the value under the thumb while it moves (the edit lands on release).
  const [custom, setCustom] = useState<Dial | null>(openCustom);
  const [drag, setDrag] = useState<number | null>(null);
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('button[aria-pressed="true"]')?.focus({ preventScroll: true });
  }, []);
  const back = useRef(returnFocus);
  back.current = returnFocus;
  useEffect(() => () => back.current()?.focus({ preventScroll: true }), []);
  return (
    <section ref={panel} className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="dials-sheet" onKeyDown={escapeCloses(onClose)}>
      <div className="partsheet__head">
        <h3 className="partsheet__title" id={`${id}-title`}>
          {STUDIO_COPY.dials}
        </h3>
        <button type="button" className="partsheet__close" aria-label={STUDIO_COPY.close} data-testid="dials-close" onClick={onClose}>
          <CloseIcon width={20} height={20} />
        </button>
      </div>
      <p className="create__hint">{STUDIO_COPY.dialsLine}</p>
      {scope ? <DialScope scope={scope} onScope={onScope} /> : null}
      {dialRows(deck, card).map((row) => {
        const open = custom === row.dial;
        const shown = open && drag !== null ? drag : row.custom.from;
        const own = row.custom.value !== null;
        return (
          <div key={row.dial} className="quick__feel" role="group" aria-labelledby={`${id}-${row.dial}`} data-testid="dial" data-dial={row.dial} data-custom={own ? row.custom.value : undefined}>
            <span className="quick__feel-name" id={`${id}-${row.dial}`}>
              {row.label}
            </span>
            <div className="quick__row quick__row--wrap">
              {row.choices.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className="mood"
                  aria-pressed={c.chosen}
                  data-testid="dial-word"
                  data-word={c.key}
                  onClick={() => {
                    setCustom(null);
                    setDrag(null);
                    onPick(row.dial, c);
                  }}
                >
                  {c.label}
                </button>
              ))}
              {/* v2.0 step 29: the dashed "+" after the last word; the lime "Your own · 1.6x" while a custom is in play. */}
              <button
                type="button"
                className={own ? 'quick__custom dial__own' : 'mood tray__add dial__plus'}
                aria-label={own ? undefined : STUDIO_COPY.ownFor(row.label)}
                aria-pressed={own ? true : undefined}
                aria-expanded={open}
                aria-controls={`${id}-${row.dial}-own`}
                data-testid="dial-custom"
                onClick={() => {
                  setDrag(null);
                  setCustom(open ? null : row.dial);
                }}
              >
                {own ? row.custom.label : '+'}
              </button>
            </div>
            {open ? (
              <div className="dial__slider" id={`${id}-${row.dial}-own`} data-testid="dial-slider">
                <div className="dial__ends" aria-hidden="true">
                  <span>{row.custom.ends[0]}</span>
                  <span className="dial__value" data-testid="dial-value">
                    {row.custom.reads(shown)}
                  </span>
                  <span>{row.custom.ends[1]}</span>
                </div>
                <input
                  type="range"
                  className="create__range dial__range"
                  min={row.custom.range.min}
                  max={row.custom.range.max}
                  step={row.custom.range.step}
                  value={shown}
                  aria-label={STUDIO_COPY.ownFor(row.label)}
                  aria-valuetext={row.custom.reads(shown)}
                  data-testid="dial-range"
                  onInput={(e) => setDrag(Number((e.target as HTMLInputElement).value))}
                  onChange={(e) => {
                    const n = Number((e.target as HTMLInputElement).value);
                    setDrag(null);
                    onCustom(row.dial, (d) => row.custom.set(d, n));
                  }}
                />
                <div className="dial__foot">
                  <p className="create__hint dial__line">{STUDIO_COPY.ownLine(row.custom.ends[0], row.custom.ends[1])}</p>
                  <button type="button" className="btn btn--ghost dial__done" data-testid="dial-custom-done" onClick={() => setCustom(null)}>
                    {STUDIO_COPY.ownDone}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
      {refused ? (
        <p className="create__hint studio__refused" role="status" data-testid="studio-refused">
          {refused}
        </p>
      ) : null}
      <button type="button" className="btn btn--ghost studio__done" disabled={trying} data-testid="dials-try" onClick={onTry}>
        {trying ? STUDIO_COPY.trying : STUDIO_COPY.tryIt}
      </button>
    </section>
  );
}

/**
 * Screen B as a sheet over the world (v2.0 step 14b): "When Frog touches Coin…", the canvas's eight effects as tiles then
 * the rest of the one fixed list behind More, the chosen effect's values (the deck's counts, things, cards, words; a
 * typed line), "And the coin" with its fates, "Reads as", Try it (the world plays the rule for five seconds) and Stick it
 * on (one edit). Not modal: the world above shows each try.
 */
function RuleSheet({ deck, pair, refused, trying, onTry, onStick, onClose }: { deck: Deck; pair: RulePair; refused: string | null; trying: boolean; onTry: (rule: RuleDraft) => void; onStick: (rule: RuleDraft) => void; onClose: () => void }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const [rule, setRule] = useState<RuleDraft>(() => ruleStart(deck, pair));
  const tiles = useMemo(() => ruleEffects(deck, pair), [deck, pair.thing, pair.other]);
  const [more, setMore] = useState(() => (RULE_MORE as readonly string[]).includes(rule.then.do));
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[data-testid="rule-effect"][aria-pressed="true"]')?.focus({ preventScroll: true });
  }, []);
  const values = ruleValues(deck, pair, rule.then);
  const pick = (effect: RuleDraft['then']) => setRule((was) => ({ ...was, then: effect }));
  const line = rule.then.do === 'say' ? rule.then.line : '';
  const whole = rule.then.do !== 'say' || line.trim().length > 0;
  const tile = (kind: (typeof RULE_GRID)[number], grid: boolean) => {
    const t = tiles.find((x) => x.kind === kind);
    if (!t) return null;
    const chosen = rule.then.do === kind;
    return (
      <button
        key={kind}
        type="button"
        className={grid ? 'rule__tile' : 'mood'}
        aria-pressed={chosen}
        disabled={!t.effect}
        data-testid="rule-effect"
        data-effect={kind}
        onClick={() => t.effect && pick(chosen ? rule.then : t.effect)}
      >
        {chosen ? effectLabel(deck, rule.then, kind) : t.label}
      </button>
    );
  };
  return (
    <section ref={panel} className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="rule-sheet" data-thing={pair.thing} data-other={pair.other} onKeyDown={escapeCloses(onClose)}>
      <div className="partsheet__head">
        <h3 className="partsheet__title" id={`${id}-title`}>
          {ruleTitle(deck, pair)}
        </h3>
        <button type="button" className="partsheet__close" aria-label={STUDIO_COPY.close} data-testid="rule-close" onClick={onClose}>
          <CloseIcon width={20} height={20} />
        </button>
      </div>
      <p className="create__hint">{STUDIO_COPY.ruleLine}</p>
      <div className="rule__grid" role="group" aria-label="What happens">
        {RULE_GRID.map((kind) => tile(kind, true))}
      </div>
      <div className="quick__row quick__row--wrap">
        <button type="button" className="mood rule__more" aria-expanded={more} data-testid="rule-more" onClick={() => setMore((was) => !was)}>
          {STUDIO_COPY.more}
        </button>
        {more ? RULE_MORE.map((kind) => tile(kind, false)) : null}
      </div>
      {values === 'line' ? (
        <label className="studio__line" data-testid="rule-line">
          <span className="quick__feel-name">{STUDIO_COPY.lineLabel}</span>
          <input className="create__input" type="text" value={line} maxLength={SAY_MAX_CHARS} placeholder={STUDIO_COPY.linePlaceholder} onChange={(event) => pick({ do: 'say', line: event.target.value })} />
          <span className="studio__count">{STUDIO_COPY.lineLeft(SAY_MAX_CHARS - line.length)}</span>
        </label>
      ) : values?.length ? (
        <div className="quick__row quick__row--wrap tray__choices" role="group" aria-label={`${effectLabel(deck, null, rule.then.do)} choices`} data-testid="rule-values">
          {values.map((v) => (
            <button key={v.key} type="button" className="mood" aria-pressed={sameEffect(v.effect, rule.then)} data-testid="rule-value" data-value={v.key} onClick={() => pick(v.effect)}>
              {v.label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="tray__row rule__fates" role="group" aria-labelledby={`${id}-fate`}>
        <span className="quick__feel-name" id={`${id}-fate`}>
          {fateTitle(deck, pair)}
        </span>
        <div className="quick__row quick__row--wrap">
          {FATE_CHOICES.map((f) => (
            <button key={f.key} type="button" className="mood" aria-pressed={rule.other === f.key} data-testid="rule-fate" data-fate={f.key} onClick={() => setRule((was) => ({ ...was, other: f.key }))}>
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <p className="studio__reads" data-testid="rule-reads">
        <span className="studio__reads-label">{STUDIO_COPY.readsAs}</span> {whole ? ruleReads(deck, pair, rule) : ruleTitle(deck, pair)}
      </p>
      {refused ? (
        <p className="create__hint studio__refused" role="status" data-testid="studio-refused">
          {refused}
        </p>
      ) : null}
      <div className="studio__pair">
        <button type="button" className="btn btn--ghost" disabled={trying || !whole} data-testid="rule-try" onClick={() => onTry(rule)}>
          {trying ? STUDIO_COPY.trying : STUDIO_COPY.tryRule}
        </button>
        <button type="button" className="btn btn--ghost" disabled={!whole} data-testid="rule-stick" onClick={() => onStick(rule)}>
          {STUDIO_COPY.stick}
        </button>
      </div>
    </section>
  );
}

/**
 * Screen C as a sheet (v2.0 step 14b): "Teach Frog by doing", the lessons this thing can take (Draw a path, Trace the
 * ground, Tap a beat, Say a line), the chosen one's words: a path's "What the frog will do" (repeat it, once, when you get
 * close), a line's field. Draw it, Trace it and Tap it hand the world to the finger (the bar turns into Record again ·
 * Keep it); Say a line keeps the line at once. Since v2.0 step 17, Record a reaction with "What it becomes" (how the
 * thing moves, the beat, when its copies come): Record it plays the game while the finger records.
 */
function TeachSheet({ deck, card, thing, start, refused, onStart, onSay, onClose }: { deck: Deck; card: string; thing: Thing; start?: Lesson; refused: string | null; onStart: (lesson: Exclude<Lesson, 'say'>, play: PathPlay, becomes: Becomes) => void; onSay: (line: string) => void; onClose: () => void }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const lessons = useMemo(() => lessonsFor(deck, thing.id, card), [deck, thing.id, card]);
  const results = useMemo(() => reactionResults(deck, thing.id, card), [deck, thing.id, card]);
  const [becomes, setBecomes] = useState<Becomes>(() => results[0] ?? 'moves');
  const [lesson, setLesson] = useState<Lesson>(() => (start && lessons.includes(start) ? start : (lessons[0] ?? 'say')));
  const [play, setPlay] = useState<PathPlay>(() => (thing.moves?.does === 'patrols' ? (thing.moves.play ?? 'repeat') : 'repeat'));
  const [line, setLine] = useState(() => lineOf(deck, thing.id, card));
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[data-testid="teach-lesson"][aria-pressed="true"]')?.focus({ preventScroll: true });
  }, []);
  const one = readerOf(deck).one(thing.id);
  const ground = lesson === 'ground' ? groundOf(deck, thing.id) : undefined;
  return (
    <section ref={panel} className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="teach-sheet" data-thing={thing.id} onKeyDown={escapeCloses(onClose)}>
      <div className="partsheet__head">
        <h3 className="partsheet__title" id={`${id}-title`}>
          {STUDIO_COPY.teachTitle(thing.name)}
        </h3>
        <button type="button" className="partsheet__close" aria-label={STUDIO_COPY.close} data-testid="teach-close" onClick={onClose}>
          <CloseIcon width={20} height={20} />
        </button>
      </div>
      <p className="create__hint">{STUDIO_COPY.teachLine}</p>
      <div className="teach__lessons" role="group" aria-label="Lessons">
        {lessons.map((l) => (
          <button key={l} type="button" className="teach__lesson" aria-pressed={lesson === l} data-testid="teach-lesson" data-lesson={l} onClick={() => setLesson(l)}>
            <span className="teach__name">{STUDIO_COPY.lessons[l].name}</span>
            <span className="teach__line">{l === 'ground' && lesson === 'ground' && ground && ground.id !== thing.id ? `${STUDIO_COPY.lessons.ground.line} It goes on ${readerOf(deck).one(ground.id)}.` : STUDIO_COPY.lessons[l].line}</span>
          </button>
        ))}
      </div>
      {lesson === 'path' ? (
        <div className="tray__row" role="group" aria-labelledby={`${id}-will`}>
          <span className="quick__feel-name" id={`${id}-will`}>
            {STUDIO_COPY.will(one)}
          </span>
          <div className="quick__row quick__row--wrap">
            {(['repeat', 'once', 'near'] as const).map((p) => (
              <button key={p} type="button" className="mood" aria-pressed={play === p} data-testid="teach-play" data-play={p} onClick={() => setPlay(p)}>
                {STUDIO_COPY.plays[p]}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {lesson === 'react' ? (
        <div className="tray__row" role="group" aria-labelledby={`${id}-becomes`}>
          <span className="quick__feel-name" id={`${id}-becomes`}>
            {STUDIO_COPY.becomes}
          </span>
          <div className="quick__row quick__row--wrap">
            {results.map((b) => (
              <button key={b} type="button" className="mood" aria-pressed={becomes === b} data-testid="teach-becomes" data-becomes={b} onClick={() => setBecomes(b)}>
                {STUDIO_COPY.becomesWords[b](b === 'spawn' ? readerOf(deck).many(thing.id) : one)}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {lesson === 'say' ? (
        <label className="studio__line" data-testid="teach-line">
          <span className="quick__feel-name">{STUDIO_COPY.lineLabel}</span>
          <input className="create__input" type="text" value={line} maxLength={SAY_MAX_CHARS} placeholder={STUDIO_COPY.linePlaceholder} onChange={(event) => setLine(event.target.value)} />
          <span className="studio__count">{STUDIO_COPY.lineLeft(SAY_MAX_CHARS - line.length)}</span>
        </label>
      ) : null}
      {refused ? (
        <p className="create__hint studio__refused" role="status" data-testid="studio-refused">
          {refused}
        </p>
      ) : null}
      <button
        type="button"
        className="btn btn--ghost studio__done"
        disabled={lesson === 'say' && !line.trim()}
        data-testid="teach-start"
        onClick={() => (lesson === 'say' ? onSay(line) : onStart(lesson, play, becomes))}
      >
        {STUDIO_COPY.lessons[lesson].start}
      </button>
    </section>
  );
}

/** Play it: the game full-screen on the v2 runtime, the feed's own card standalone, on throwaway stores. */
function StudioTest({ draft, onBack, debug, gamesOrigin, paused }: { draft: StudioDraft; onBack: () => void; debug?: boolean; gamesOrigin?: string; paused?: boolean }) {
  const [kit] = useState(() => ({
    history: createHistoryStore({ storage: null }),
    reactions: createReactionsStore({ storage: null }),
    challenges: createChallengesStore({ storage: null }),
    events: createTracker({ store: createMemoryStore(), sink: null, flusher: { auto: false } }),
    perf: createPerf(),
  }));
  useEffect(() => () => kit.events.stop(), [kit]);
  const deck = draft.deck;
  const entry: CatalogEntry = {
    id: draft.id,
    source: 'engine',
    template: deckTemplateKey(deck),
    title: titleOf(deck),
    creator: deck.creator,
    tags: [...deck.tags],
    length: deck.length,
    url: '',
    game: deck as unknown as Record<string, unknown>,
  };
  return (
    <ReportContext.Provider value={null}>
      <div className="create__test" data-testid="studio-test">
        <GamePlayer entry={entry} backLabel={STUDIO_COPY.backToWorld} onBack={onBack} testId="studio-player" perf={kit.perf} events={kit.events} reactions={kit.reactions} history={kit.history} challenges={kit.challenges} debug={debug} gamesOrigin={gamesOrigin} paused={paused} ads={null} />
      </div>
    </ReportContext.Provider>
  );
}
