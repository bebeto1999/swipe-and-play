import { Suspense, lazy, useEffect, useId, useMemo, useState } from 'react';
import { CATEGORY_LABELS, INPUT_LABELS, isCategory } from '@sap/shared';
import { MANIFESTS, getManifest, starterGame, validateCreatorGame, type Game, type Library, type TemplateManifest } from '@sap/templates';
import type { CatalogEntry } from '../catalog/catalog';
import { createMemoryStore } from '../events/store';
import { createTracker } from '../events/track';
import { PlusIcon } from '../feed/icons';
import { GameHost } from '../game/GameHost';
import { GamePlayer } from '../grid/GamePlayer';
import { loadAppMedia } from '../media/media';
import { ReportContext } from '../moderation/useReports';
import { createPerf } from '../perf/perf';
import { deeperState } from '../shell/history';
import { SubBack } from '../shell/SubBack';
import { createHistoryStore } from '../profile/history';
import { dayLabel } from '../profile/Profile';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import type { Accounts } from '../identity/account';
import type { AgeBand } from '../identity/age';
import { appAccounts } from '../identity/appAccounts';
import { appGuestStore } from '../identity/guest';
import { useAccount } from '../identity/useAccount';
import { appCloud } from '../supabase/cloud';
import { GUEST_CREATOR, appCreations, creatorName, newCreationId, type Creation, type CreationsStore, type SubmissionState } from './creations';
import { serverStates } from '../supabase/gamesSync';
import { PUBLISH_REASON_LINES } from '../supabase/publishApi';
import { Editor } from './Editor';
import { loadLibrary } from './library';
import { appStatsSource } from './appStats';
import { appPhotoCheck, type PhotoCheck } from './photoCheck';
import { ChartIcon, UploadIcon } from './photoIcons';
import { drawAccess, photoAccess, readAccountBand, type PhotoAccess } from './photoRules';
import type { PhotoStore } from './photos';
import { CREATE_SEED_PARAM, DRAW_SEED_PARAM, FEEL_SEED_PARAM, PAINT_SEED_PARAM, PART_SEED_PARAM, PHOTO_SEED_PARAM, PUBLISH_SEED_PARAM, createUrl, createViewOf, createWanted, type CreateView, type PublishedInfo } from './route';
import { STATS_ENTRY, Stats } from './Stats';
import { Submit } from './Submit';
import { SUBMIT_COPY, appSubmissionsApi, submitAccess, type SubmissionsApi, type SubmitAccess } from './submissions';
import type { StatsSource } from './gameStats';
import { useCreations } from './useCreations';
import type { CatalogV2Deck } from '@sap/shared/catalog-v2';
import { CATALOG_STARTER_PREFIX, catalogDecks, catalogStartersOn, kindsLine, knobsLine, requestCatalogStart } from '../studio/catalogStarters';
import '../styles/create.css';

// v2.0 step 14: Studio is its own lazy chunk behind Your games' More door (it carries the whole `@sap/deck` and the converter).
const Studio = lazy(() => import('../studio/Studio').then((module) => ({ default: module.Studio })));

/**
 * The Create screens (step 35, `engmakr`), a lazy chunk (it carries `@sap/templates` and zod, which the
 * feed's bundle never does): since v1.1 step 2 the tab bar's + Create tab (Your games is its root, with no
 * way back but the tabs; the screens over it keep one small way back to it, `shell/SubBack.tsx`).
 * - Your games (`/?create=1`): the head, the pink New game (the screen's one action) and the creator's
 *   games on this device, the last edited first, each with where it stands (a draft, in your feed, in
 *   review...). A row opens the editor.
 * - Pick a template (`&new=1`): the three templates as paper stickers, each with a LIVE preview (the real
 *   engine player in GameHost, handed a starter draft over the bridge), what it makes and what players do.
 * - The editor (`&draft=<id>`, `Editor.tsx`): the form generated from the manifest, the live preview,
 *   Test on this phone and Publish.
 * - A game's stats (`&stats=<id>`, step 39, `Stats.tsx`): from the Stats pill on a published game's row,
 *   the creator's numbers for it from the server (their own games only).
 * - Test on this phone (`&draft=<id>&test=1`): the draft full-screen in play mode, exactly like a feed card
 *   (the grid's player: the feed's own GameCard standalone, Play, the result), on throwaway stores so a
 *   test run never enters the play history, the likes or the events.
 * Moves between them are history entries (the phone's back works): a screen this module pushed carries
 * where it came from (`sapCreateFrom`), so its Back pops the entry; on a page opened at that address it
 * replaces it instead.
 */
export const CREATE_TITLE = 'Make a game';
export const CREATE_LINE = 'Pick a template, swap the pictures and sounds, tune the rules. Your games stay on this device until you publish one.';
export const NEW_GAME = 'New game';
export const YOUR_GAMES = 'Your games';
export const NO_GAMES = 'No games yet. Start one with New game: it plays in a minute.';
export const PICK_TITLE = 'Pick a template';
export const PICK_LINE = 'Each one is a game that already works. Make it yours.';
export const BACK_TO_GAMES = 'Back to your games';
export const BACK_TO_EDITOR = 'Back to the editor';
export const MISSING_GAME = 'This game is not on this device any more.';
/** v2.0 step 14: Your games' More door to Studio. */
export const MORE_COPY = { title: 'More', line: 'Studio: build a game from things, stickers and cards, or open one of your games there card by card.', entry: 'Open Studio' } as const;

/** Where a game stands, in a few words (the row's tag). v1.2 step 1: Checking, Live, Clip ready, Not published. */
export const STATE_WORDS: Readonly<Record<'draft' | SubmissionState, string>> = {
  draft: 'Draft',
  local: 'In your feed',
  sending: 'Sending for review',
  waiting: 'Waiting to check',
  review: 'In review',
  published: 'Published',
  refused: 'Not published',
  // Step 36: a game with the creator's own picture, published on this device only.
  held: 'On this device',
  checking: 'Checking',
  live: 'Live',
  clip: 'Clip ready',
};

/** v1.2 step 1: a refused game is a draft again but says so (its row keeps the reason and a way to fix it). */
export const stateOf = (creation: Creation): 'draft' | SubmissionState => (creation.submission?.state === 'refused' ? 'refused' : creation.published ? (creation.submission?.state ?? 'local') : 'draft');

/** v1.2 step 1: the row's line for the publish states (the reason for a refusal is the stored message). */
export const STATE_LINES: Partial<Record<SubmissionState, string>> = {
  checking: 'Checking the title, the words and the pictures.',
  live: 'Live for everyone. Its clip is recorded soon.',
  clip: 'Live for everyone, with its clip.',
  waiting: 'It’s checked and goes live once you’re back online.',
};

/** v1.2 step 1: the one tap from a refused game to the fix. */
export const FIX_ENTRY = 'Fix';

/** The row's line: the template and when it was last edited (or, refused or held on the device, why; v1.2 step 1: where publishing stands). */
export function rowLine(creation: Creation, manifest: TemplateManifest | undefined, now: number): string {
  const state = creation.submission?.state;
  if ((state === 'refused' || state === 'held') && creation.submission?.message) return creation.submission.message;
  if (state === 'refused' && creation.submission?.reason) return PUBLISH_REASON_LINES[creation.submission.reason];
  if (state === 'local' && creation.submission?.message) return creation.submission.message;
  if (state && STATE_LINES[state]) return STATE_LINES[state] ?? '';
  const name = manifest?.name ?? creation.template;
  return `${name}, edited ${dayLabel(creation.updatedAt, now).toLowerCase()}`;
}

/** Players' inputs in words ("tap and hold"). */
const inputsLine = (manifest: TemplateManifest) => {
  const words = manifest.inputs.map((i) => INPUT_LABELS[i]);
  return `Players ${words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : (words[0] ?? '')}.`;
};

interface FromState {
  sapCreateFrom?: CreateView;
}
const sameView = (a: CreateView | undefined, b: CreateView): boolean => !!a && a.kind === b.kind && ('id' in a ? a.id : '') === ('id' in b ? b.id : '');

export interface CreateProps {
  /** A way back from Your games (its name); with `onBack`. v1.1 step 2: the app passes none (Your games is the + Create tab's root). */
  backLabel?: string;
  onBack?: () => void;
  /** After Publish: the app opens the home on the game (and says so; step 36: `info.photos`, it stays on this device). */
  onPublished: (id: string, title: string, info?: PublishedInfo) => void;
  store?: CreationsStore;
  /** Step 36: the accounts (the app's by default): who may use their own pictures follows the account's age band. */
  accounts?: Accounts;
  /** Step 36, tests: who may use their own pictures, instead of the account's view. */
  photoAccess?: PhotoAccess;
  /** Step 36: the device's photo store (the app's by default). */
  photoStore?: PhotoStore;
  /** Step 37: the picture check (the app's, `appPhotoCheck()`, by default; null keeps pictures on the device). */
  photoCheck?: PhotoCheck | null;
  /** The library's manifest (tests pass one); loaded from `/library/library.json` without it. */
  library?: Library;
  debug?: boolean;
  gamesOrigin?: string;
  /** A sheet is over the app: previews hold still. */
  paused?: boolean;
  /** Dev and design-lint builds: `&seed=<template>` keeps a draft `seed-<template>`. */
  seedAllowed?: boolean;
  /** Step 39: where a game's stats come from (the app's, `appStatsSource()`, by default; null: none here). */
  statsSource?: StatsSource | null;
  /** Step 41: the submissions function (the app's, `appSubmissionsApi()`, by default; null: none here). */
  submissions?: SubmissionsApi | null;
  /** Step 41, tests: who may upload, instead of the account's view. */
  submitAccess?: SubmitAccess;
  now?: () => number;
  playSound?: (url: string) => void;
  /** v2.0 step 2, tests: the editor's Shuffle the look draws from it. */
  random?: () => number;
}

export function Create({ backLabel, onBack, onPublished, store: storeProp, library: libraryProp, debug, gamesOrigin, paused, seedAllowed = false, now = Date.now, playSound, accounts: accountsProp, photoAccess: accessProp, photoStore, photoCheck: checkProp, statsSource: statsProp, submissions: submissionsProp, submitAccess: submitAccessProp, random }: CreateProps) {
  const store = useCreations(storeProp ?? appCreations());
  const [view, setView] = useState<CreateView>(() => createViewOf(window.location.search));
  const [library, setLibrary] = useState<Library | null>(libraryProp ?? null);

  // Step 36: who may use their own pictures: a signed-in account whose profile says 16 and over. The band
  // the device keeps is read again from the server when Create opens (another device may have answered
  // younger; the owner may have corrected it), and kept.
  const accounts = useAccount(useMemo(() => accountsProp ?? appAccounts(), [accountsProp]));
  const account = accounts.view();
  const accountId = account.kind === 'account' ? account.id : null;
  const [serverBand, setServerBand] = useState<AgeBand | null>(null);
  useEffect(() => {
    const cloud = appCloud();
    if (!accountId || !cloud || accessProp) return;
    let live = true;
    void (async () => {
      const user = await cloud.session.ready();
      if (user.id !== accountId) return;
      const band = await readAccountBand(await cloud.client(), accountId);
      if (!live || !band) return;
      appGuestStore().upgrade(accountId, { band });
      setServerBand(band);
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [accountId, accessProp]);
  const access: PhotoAccess = accessProp ?? photoAccess(account.kind === 'account' && serverBand ? { ...account, band: serverBand } : account);
  const seedPhoto = seedAllowed && new URLSearchParams(window.location.search).get(PHOTO_SEED_PARAM) === 'seed';
  // v1.2 step 5, dev and lint builds: `&part=seed` opens the preview's sheet on the first part.
  const seedPart = seedAllowed && new URLSearchParams(window.location.search).get(PART_SEED_PARAM) === 'seed';
  // v1.2 step 6, dev and lint: the pixel tool open on a drawn sample.
  const seedDraw = seedAllowed && new URLSearchParams(window.location.search).get(DRAW_SEED_PARAM) === 'seed';
  // v2.0 step 2, dev and lint: the Feel sheet open over the paused game.
  const seedFeel = seedAllowed && new URLSearchParams(window.location.search).get(FEEL_SEED_PARAM) === 'seed';
  // Step 37: the check before a picture can be shared (none without Supabase: pictures stay on the device).
  const [check] = useState<PhotoCheck | null>(() => (checkProp === undefined ? appPhotoCheck() : checkProp));
  // Step 39: a game's numbers (the server's; the seed's in dev and lint builds without one).
  const [stats] = useState<StatsSource | null>(() => {
    if (statsProp !== undefined) return statsProp;
    const titleOf = (id: string) => {
      const title = store.get(id)?.draft.title;
      return typeof title === 'string' ? title : '';
    };
    return appStatsSource({ seedAllowed, titleOf });
  });

  // Step 41: the submissions function, and who may upload (the same rule as the photo tool's: an account of 16 and over).
  const [submissions] = useState<SubmissionsApi | null>(() => (submissionsProp === undefined ? appSubmissionsApi({ seedAllowed }) : submissionsProp));
  const uploadAccess: SubmitAccess = submitAccessProp ?? submitAccess(account.kind === 'account' && serverBand ? { ...account, band: serverBand } : account);

  // The lint's seed: a draft to list and edit (dev and lint builds only), once.
  useState(() => {
    if (!seedAllowed) return null;
    const template = new URLSearchParams(window.location.search).get(CREATE_SEED_PARAM);
    const manifest = template ? getManifest(template) : undefined;
    if (manifest && !store.get(`seed-${manifest.id}`)) store.create(starterGame(manifest, { id: `seed-${manifest.id}`, creator: GUEST_CREATOR }) as unknown as Record<string, unknown>, manifest.category);
    // v1.2 step 1: `&publish=seed` shows every publish state (the lint renders them): the seeded draft refused
    // for its title, and one game each Checking, Live and Clip ready.
    if (manifest && new URLSearchParams(window.location.search).get(PUBLISH_SEED_PARAM) === 'seed') seedPublishStates(store, manifest);
    // v1.2 step 4: `&paint=seed` a painted draft with rule cards (the painter opens on it).
    if (manifest?.paint && new URLSearchParams(window.location.search).get(PAINT_SEED_PARAM) === 'seed' && !store.get(PAINTED_SEED_ID)) store.create(paintedSeed(manifest) as unknown as Record<string, unknown>, manifest.category);
    return null;
  });

  // The library's looks (and the media manifest, so the pictures come from where the games load them).
  useEffect(() => {
    void loadAppMedia();
    if (libraryProp) return;
    const controller = new AbortController();
    loadLibrary(fetch, controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setLibrary(loaded);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [libraryProp]);

  // v1.2 step 1: where the server stands on the creator's games (`my_games()`): a live game's clip, a pull, a take-down.
  useEffect(() => {
    const cloud = appCloud();
    if (!accountId || !cloud) return;
    let live = true;
    void (async () => {
      const user = await cloud.session.ready();
      if (user.id !== accountId || user.anonymous) return;
      const rows = await cloud.games.mine();
      if (live) store.reconcile(serverStates(rows));
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [accountId, store]);

  // Back and forward between the Create screens.
  useEffect(() => {
    const onPop = () => {
      if (createWanted(window.location.search)) setView(createViewOf(window.location.search));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const go = (next: CreateView, how: 'push' | 'replace') => {
    const url = createUrl(next, window.location.href);
    // v1.1 step 2: one entry deeper (`shell/history.ts`), so a tab switch knows how far back the tab's root is.
    if (how === 'push') window.history.pushState(deeperState(window.history.state, { sapCreateFrom: view } satisfies FromState), '', url);
    else window.history.replaceState(window.history.state, '', url);
    setView(next);
  };
  /** Back to `to`: our own entry pops; a page opened here goes there in place. */
  const back = (to: CreateView) => {
    const from = (window.history.state as FromState | null)?.sapCreateFrom;
    if (sameView(from, to)) window.history.back();
    else go(to, 'replace');
  };

  // v2.0 step 20b, behind the catalog gate: a catalog deck's Lite template opens the creator's copy of it in Studio's world.
  const pickDeck = (id: string) => {
    requestCatalogStart(`${CATALOG_STARTER_PREFIX}${id}`);
    go({ kind: 'studio' }, 'replace');
  };
  const pick = (manifest: TemplateManifest) => {
    const draft = starterGame(manifest, { id: newCreationId(), creator: creatorName(), library });
    const creation = store.create(draft as unknown as Record<string, unknown>, manifest.category);
    go({ kind: 'edit', id: creation.id }, 'replace');
  };

  const creation = view.kind === 'edit' || view.kind === 'test' ? store.get(view.id) : undefined;
  const manifest = creation ? getManifest(creation.template) : undefined;

  return (
    <div className="create-home" data-testid="create-home" data-view={view.kind}>
      {view.kind === 'home' ? <CreateHome store={store} backLabel={backLabel} onBack={onBack} onNew={() => go({ kind: 'pick' }, 'push')} onOpen={(id) => go({ kind: 'edit', id }, 'push')} onStats={(id) => go({ kind: 'stats', id }, 'push')} onSubmit={() => go({ kind: 'submit' }, 'push')} onStudio={() => go({ kind: 'studio' }, 'push')} now={now} /> : null}
      {view.kind === 'studio' || view.kind === 'studio-edit' || view.kind === 'studio-test' ? (
        <Suspense fallback={<p className="create__empty-line" role="status">Opening Studio</p>}>
          {/* v2.0 step 16: the Hero tray's drawings are checked as Lite's are (an account of 13 and over), kept in the same photo store. */}
          <Studio view={view} go={go} back={back} creations={store} debug={debug} gamesOrigin={gamesOrigin} paused={paused} seedAllowed={seedAllowed} drawCheck={drawAccess(access) === 'check' ? check : null} {...(photoStore ? { photoStore } : {})} {...(random ? { random } : {})} />
        </Suspense>
      ) : null}
      {view.kind === 'submit' ? <Submit access={uploadAccess} api={submissions} onBack={() => back({ kind: 'home' })} now={now} /> : null}
      {view.kind === 'stats' ? <Stats key={view.id} id={view.id} creation={store.get(view.id)} source={stats} onBack={() => back({ kind: 'home' })} onFix={() => go({ kind: 'edit', id: view.id }, 'push')} /> : null}
      {view.kind === 'pick' ? <TemplatePick library={library} onBack={() => back({ kind: 'home' })} onPick={pick} onPickDeck={pickDeck} debug={debug} gamesOrigin={gamesOrigin} paused={paused} /> : null}
      {(view.kind === 'edit' || view.kind === 'test') && (!creation || !manifest) ? <Missing onBack={() => back({ kind: 'home' })} /> : null}
      {view.kind === 'edit' && creation && manifest ? (
        <Editor
          key={creation.id}
          creation={creation}
          manifest={manifest}
          library={library}
          store={store}
          backLabel={BACK_TO_GAMES}
          onBack={() => back({ kind: 'home' })}
          onTest={() => go({ kind: 'test', id: creation.id }, 'push')}
          onPublished={onPublished}
          onDeleted={() => back({ kind: 'home' })}
          debug={debug}
          gamesOrigin={gamesOrigin}
          paused={paused}
          playSound={playSound}
          photoAccess={access}
          photoStore={photoStore}
          seedPhoto={seedPhoto}
          seedPart={seedPart}
          seedDraw={seedDraw}
          seedFeel={seedFeel}
          photoCheck={check}
          {...(random ? { random } : {})}
        />
      ) : null}
      {view.kind === 'test' && creation && manifest ? <TestPlay creation={creation} manifest={manifest} onBack={() => back({ kind: 'edit', id: creation.id })} debug={debug} gamesOrigin={gamesOrigin} paused={paused} /> : null}
    </div>
  );
}

/**
 * v1.2 step 1, dev and lint builds (`&publish=seed`): the seeded draft refused for its title, and three more
 * games of the same template, Checking, Live and Clip ready (stand-in keys: no clip plays in the lint build).
 */
function seedPublishStates(store: CreationsStore, manifest: TemplateManifest): void {
  const at = Date.now();
  const seeded = (id: string, title: string) => {
    if (!store.get(id)) store.create(starterGame(manifest, { id, creator: GUEST_CREATOR }) as unknown as Record<string, unknown>, manifest.category);
    const draft = store.get(id)?.draft;
    if (draft) store.save(id, { ...draft, title, texts: { ...(draft.texts as Record<string, string>), title: title.slice(0, 20) } });
  };
  seeded(`seed-${manifest.id}`, 'Neon Dash');
  store.mark(`seed-${manifest.id}`, { state: 'refused', at, reason: 'title', message: PUBLISH_REASON_LINES.title });
  for (const [id, title, state] of [
    ['seed-checking', 'Moon Sprint', 'checking'],
    ['seed-live', 'Rooftop Run', 'live'],
    ['seed-clip', 'Desert Dash', 'clip'],
  ] as const) {
    seeded(id, title);
    store.mark(id, { state, at }, state === 'clip' ? { poster: `creator/${id}/poster.0123abcd.webp`, clips: [`creator/${id}/preview.0123abcd.mp4`, `creator/${id}/preview.4567cdef.webm`], clip: `creator/${id}/preview.4567cdef.webm`, still: `creator/${id}/still.89abcdef.webp`, seconds: 7 } : undefined);
  }
}

/** The screens over Your games keep one small way back to it (v1.1 step 2: the pill bar went). */
function Bar({ label, onBack }: { label: string; onBack: () => void }) {
  return <SubBack label={label} onBack={onBack} name="Create" />;
}

function Missing({ onBack }: { onBack: () => void }) {
  return (
    <div className="create__screen">
      <Bar label={BACK_TO_GAMES} onBack={onBack} />
      <section className="grid create">
        <div className="create__body">
          <p className="create__empty diecut" role="alert" data-testid="create-missing">
            {MISSING_GAME}
          </p>
        </div>
      </section>
    </div>
  );
}

/** A plain left click (not a new tab or window): the screens move in place. */
const plainClick = (event: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

function CreateHome({ store, backLabel, onBack, onNew, onOpen, onStats, onSubmit, onStudio, now }: { store: CreationsStore; backLabel?: string; onBack?: () => void; onNew: () => void; onOpen: (id: string) => void; onStats: (id: string) => void; onSubmit: () => void; onStudio: () => void; now: () => number }) {
  const titleId = useId();
  const listId = useId();
  const submitId = useId();
  const moreId = useId();
  const games = store.list();
  const today = now();
  return (
    <div className="create__screen">
      {onBack ? <Bar label={backLabel ?? BACK_TO_GAMES} onBack={onBack} /> : null}
      <section className="grid create" aria-labelledby={titleId} data-testid="create">
        <div className="create__body">
          <div className="grid__head">
            <h2 className="grid__title" id={titleId} tabIndex={-1}>
              {CREATE_TITLE}
            </h2>
            <p className="grid__line">{CREATE_LINE}</p>
          </div>
          <button type="button" className="btn btn--primary create__new" data-testid="create-new" onClick={onNew}>
            <PlusIcon width={20} height={20} />
            {NEW_GAME}
          </button>
          <section className="create__games" aria-labelledby={listId}>
            <h3 className="create__section-title" id={listId}>
              {YOUR_GAMES}
            </h3>
            {games.length ? (
              <ol className="create__list" role="list" aria-labelledby={listId}>
                {games.map((creation) => {
                  const state = stateOf(creation);
                  const title = typeof creation.draft.title === 'string' && creation.draft.title.trim() ? creation.draft.title : 'Untitled game';
                  return (
                    <li key={creation.id} className="create__item" data-creation={creation.id} data-state={state}>
                      <a
                        className="create__row"
                        href={createUrl({ kind: 'edit', id: creation.id }, window.location.href).toString()}
                        data-testid="creation-row"
                        onClick={(event) => {
                          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                          event.preventDefault();
                          onOpen(creation.id);
                        }}
                      >
                        <span className="create__row-title">{title}</span>
                        <span className="create__row-line">{rowLine(creation, getManifest(creation.template), today)}</span>
                        <span className={state === 'draft' ? 'create__state' : 'tag create__state'} data-testid="creation-state">
                          {STATE_WORDS[state]}
                        </span>
                      </a>
                      {/* v1.2 step 1: a game the checks did not publish: one tap to the editor, where the reason points at the field. */}
                      {state === 'refused' && creation.submission?.reason !== 'removed' ? (
                        <a
                          className="btn btn--ghost create__fix"
                          href={createUrl({ kind: 'edit', id: creation.id }, window.location.href).toString()}
                          aria-label={`${FIX_ENTRY} ${title}`}
                          data-testid="creation-fix"
                          onClick={(event) => {
                            if (!plainClick(event)) return;
                            event.preventDefault();
                            onOpen(creation.id);
                          }}
                        >
                          {FIX_ENTRY}
                        </a>
                      ) : null}
                      {/* Step 39: a published game's numbers (the server's, for its own creator). */}
                      {state !== 'draft' && state !== 'refused' ? (
                        <a
                          className="btn btn--ghost create__stats"
                          href={createUrl({ kind: 'stats', id: creation.id }, window.location.href).toString()}
                          aria-label={`${STATS_ENTRY} for ${title}`}
                          data-testid="creation-stats"
                          onClick={(event) => {
                            if (!plainClick(event)) return;
                            event.preventDefault();
                            onStats(creation.id);
                          }}
                        >
                          <ChartIcon width={20} height={20} />
                          <span className="create__stats-label">{STATS_ENTRY}</span>
                        </a>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="create__empty-line" data-testid="create-empty">
                {NO_GAMES}
              </p>
            )}
          </section>
          {/* v2.0 step 14: the More door. Studio, the engine from the ground up, waits behind it (the e2scope gate: a beginner meets Lite first). */}
          <section className="create__section create__more" aria-labelledby={moreId}>
            <h3 className="create__section-title" id={moreId}>
              {MORE_COPY.title}
            </h3>
            <p className="create__hint">{MORE_COPY.line}</p>
            <a
              className="btn btn--ghost create__studio"
              href={createUrl({ kind: 'studio' }, window.location.href).toString()}
              data-testid="create-studio"
              onClick={(event) => {
                if (!plainClick(event)) return;
                event.preventDefault();
                onStudio();
              }}
            >
              {MORE_COPY.entry}
            </a>
          </section>
          {/* Step 41: a game made elsewhere (an HTML5 build) is uploaded from Submit a game, which also lists where every submission stands. */}
          <section className="create__section create__elsewhere" aria-labelledby={submitId}>
            <h3 className="create__section-title" id={submitId}>
              {SUBMIT_COPY.entryTitle}
            </h3>
            <p className="create__hint">{SUBMIT_COPY.entryLine}</p>
            <a
              className="btn btn--ghost create__submit"
              href={createUrl({ kind: 'submit' }, window.location.href).toString()}
              data-testid="create-submit"
              onClick={(event) => {
                if (!plainClick(event)) return;
                event.preventDefault();
                onSubmit();
              }}
            >
              <UploadIcon width={20} height={20} />
              {SUBMIT_COPY.entry}
            </a>
          </section>
        </div>
      </section>
    </div>
  );
}

function TemplatePick({ library, onBack, onPick, onPickDeck, debug, gamesOrigin, paused }: { library: Library | null; onBack: () => void; onPick: (manifest: TemplateManifest) => void; onPickDeck: (id: string) => void; debug?: boolean; gamesOrigin?: string; paused?: boolean }) {
  const titleId = useId();
  // One starter per template for its live preview (the library's first looks once it is in).
  const starters = useMemo(() => new Map(MANIFESTS.map((m) => [m.id, starterGame(m, { id: `preview-${m.id}`, creator: GUEST_CREATOR, library }) as unknown as Record<string, unknown>])), [library]);
  return (
    <div className="create__screen">
      <Bar label={BACK_TO_GAMES} onBack={onBack} />
      <section className="grid create" aria-labelledby={titleId} data-testid="template-pick">
        <div className="create__body">
          <div className="grid__head">
            <h2 className="grid__title" id={titleId} tabIndex={-1}>
              {PICK_TITLE}
            </h2>
            <p className="grid__line">{PICK_LINE}</p>
          </div>
          <ol className="create__templates" role="list">
            {MANIFESTS.map((manifest, i) => (
              <li key={manifest.id} className="create__template diecut" data-template={manifest.id} data-index={i}>
                <div className="create__template-screen">
                  <GameHost className="create__host" game={starters.get(manifest.id)} mode="preview" paused={paused} loading="lazy" title={`${manifest.name} preview`} debug={debug} gamesOrigin={gamesOrigin} />
                </div>
                <div className="create__template-text">
                  <h3 className="create__template-name">{manifest.name}</h3>
                  <p className="create__template-line">{manifest.description}</p>
                  <p className="create__template-meta">
                    {isCategory(manifest.category) ? `${CATEGORY_LABELS[manifest.category]}. ` : ''}
                    {inputsLine(manifest)}
                  </p>
                  <button type="button" className="btn btn--ghost create__use" data-testid="pick-template" data-template={manifest.id} onClick={() => onPick(manifest)}>
                    Use {manifest.name}
                  </button>
                </div>
              </li>
            ))}
          </ol>
          {catalogStartersOn() ? <DeckTemplates onPick={onPickDeck} debug={debug} gamesOrigin={gamesOrigin} paused={paused} /> : null}
        </div>
      </section>
    </div>
  );
}

/** v2.0 step 20b, behind the catalog gate (`catalog/gate.ts`): Pick a template's new templates, one a first-party deck. */
export const DECK_TEMPLATES_TITLE = 'New templates';
export const DECK_TEMPLATES_LINE = 'Each one is a game from the catalog. Use it and your copy opens in Studio, where every part can change.';

/**
 * v2.0 step 20b: each deck of the gated catalog as a Lite template: its live preview (the v2 player's demo, from the deck's
 * URL), its title, its cards' kinds and the dials its template shows; Use opens the creator's copy in Studio's world.
 */
function DeckTemplates({ onPick, debug, gamesOrigin, paused }: { onPick: (id: string) => void; debug?: boolean; gamesOrigin?: string; paused?: boolean }) {
  const titleId = useId();
  const [decks, setDecks] = useState<CatalogV2Deck[]>([]);
  useEffect(() => {
    let live = true;
    void catalogDecks().then((list) => live && setDecks(list));
    return () => void (live = false);
  }, []);
  if (!decks.length) return null;
  return (
    <section className="create__deck-templates" aria-labelledby={titleId} data-testid="deck-templates">
      <div className="grid__head">
        <h3 className="create__section-title" id={titleId}>
          {DECK_TEMPLATES_TITLE}
        </h3>
        <p className="grid__line">{DECK_TEMPLATES_LINE}</p>
      </div>
      <ol className="create__templates" role="list" aria-labelledby={titleId}>
        {decks.map((d, i) => (
          <li key={d.id} className="create__template diecut" data-deck={d.id} data-index={i}>
            <div className="create__template-screen">
              <GameHost className="create__host" gameUrl={d.url} mode="preview" paused={paused} loading="lazy" title={`${d.title} preview`} debug={debug} gamesOrigin={gamesOrigin} />
            </div>
            <div className="create__template-text">
              <h4 className="create__template-name">{d.title}</h4>
              <p className="create__template-line">{kindsLine(d.kinds)}.</p>
              <p className="create__template-meta">{knobsLine(d.lite)}.</p>
              <button type="button" className="btn btn--ghost create__use" data-testid="pick-deck" data-deck={d.id} aria-label={`Use ${d.title}`} onClick={() => onPick(d.id)}>
                Use this one
              </button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The draft full-screen in play mode: the feed's own card standalone, on throwaway stores. */
function TestPlay({ creation, manifest, onBack, debug, gamesOrigin, paused }: { creation: Creation; manifest: TemplateManifest; onBack: () => void; debug?: boolean; gamesOrigin?: string; paused?: boolean }) {
  // Step 36: the creator's own pictures play here too (the card's frame reads them from the device).
  const checked = useMemo(() => validateCreatorGame(manifest, creation.draft, { photos: true }), [manifest, creation.draft]);
  // Nothing a test run does is kept: its own play history, likes, challenges, events and load times.
  const [kit] = useState(() => ({
    history: createHistoryStore({ storage: null }),
    reactions: createReactionsStore({ storage: null }),
    challenges: createChallengesStore({ storage: null }),
    events: createTracker({ store: createMemoryStore(), sink: null, flusher: { auto: false } }),
    perf: createPerf(),
  }));
  useEffect(() => () => kit.events.stop(), [kit]);
  if (!checked.ok) return <Missing onBack={onBack} />;
  const game: Game = checked.value;
  const entry: CatalogEntry = {
    id: creation.id,
    source: 'engine',
    template: manifest.id,
    category: manifest.category,
    title: game.title,
    creator: game.creator,
    tags: [...game.tags],
    length: game.length,
    url: '',
    game: game as unknown as Record<string, unknown>,
  };
  return (
    // No report sheet for a draft (its Report stays the placeholder): it is the creator's own game.
    <ReportContext.Provider value={null}>
    <div className="create__test" data-testid="create-test">
      <GamePlayer entry={entry} backLabel={BACK_TO_EDITOR} onBack={onBack} testId="test-player" perf={kit.perf} events={kit.events} reactions={kit.reactions} history={kit.history} challenges={kit.challenges} debug={debug} gamesOrigin={gamesOrigin} paused={paused} ads={null} />
    </div>
    </ReportContext.Provider>
  );
}

/** v1.2 step 4, dev and lint builds: the painted seed draft's id. */
export const PAINTED_SEED_ID = 'seed-painted';

/**
 * v1.2 step 4, dev and lint builds (`&paint=seed`): a starter draft of a painting template with its first level
 * painted (a few things on its timeline, one placed too close to the one before: a calm warning) and two rule
 * cards, so the lint renders the painter open with every state it has.
 */
export function paintedSeed(manifest: TemplateManifest): Game {
  const game = starterGame(manifest, { id: PAINTED_SEED_ID, creator: GUEST_CREATOR, title: 'Moonlit Run' });
  const lane = manifest.paint?.lanes ? { lane: 0 } : {};
  const kinds = manifest.paint?.kinds.map((k) => k.id) ?? [];
  const kind = (i: number) => kinds[i % Math.max(1, kinds.length)] ?? 'crate';
  const first = game.levels[0];
  if (first) first.pieces = [2, 4, 4.5, 7, 9].map((at, i) => ({ at, kind: kind(i === 2 ? 0 : i), ...lane }));
  game.rules = [
    { when: 'time', value: 10, effect: 'sky', to: 'night' },
    { when: 'time', value: 15, effect: 'boss' },
  ];
  return game;
}
