import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { CARD_KIND_LABELS, TITLE_MAX_CHARS, artKind, deckTemplateKey, packDir, packSlotOf, type CardKind, type Deck } from '@sap/deck';
import type { CatalogEntry } from '../catalog/catalog';
import { createMemoryStore } from '../events/store';
import { createTracker } from '../events/track';
import { MoreIcon } from '../feed/icons';
import { GameHost } from '../game/GameHost';
import { GamePlayer } from '../grid/GamePlayer';
import { ReportContext } from '../moderation/useReports';
import { createPerf } from '../perf/perf';
import { SubBack } from '../shell/SubBack';
import { createHistoryStore } from '../profile/history';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { appPublishSync, creatorName, type CreationsSync } from '../create/creations';
import { DrawSheet } from '../create/DrawSheet';
import type { PhotoCheck } from '../create/photoCheck';
import { DRAW_COPY } from '../create/photoRules';
import { appPhotos, pictureRef, type PhotoRecord, type PhotoStore } from '../create/photos';
import { LITE_NEW_ID, LITE_QUESTIONS, createUrl, type CreateView, type LiteQuestion, type LiteStep } from '../create/route';
import { takeLiteStart } from '../create/rootGames';
import { catalogStarter, isCatalogStarter } from '../studio/catalogStarters';
import { kindLine } from '../studio/deckrow';
import { makeDeckPoster } from '../studio/deckPoster';
import { appStudioDrafts, newStudioId, type StudioDraft, type StudioDrafts } from '../studio/drafts';
import { checkDrawings } from '../studio/drawings';
import { PICTURE_COPY, localPictureRefs, packTiles, pictureOf, tileCrop, withPicture, withPictureKeys, type PackTile } from '../studio/pictures';
import { fetchPackManifest, type Drawn } from '../studio/PictureSheet';
import { STUDIO_PUBLISH_COPY, liveWords, publishDraft, publishLine, publishProblem, refusalOf, type PublishFix, type PublishRefusal } from '../studio/publish';
import { REMIX_COPY, withNoRemix } from '../studio/remix';
import { deckFromStarter, starterNamed, withNewGameDefaults, type Starter } from '../studio/starters';
import { appSettings } from '../settings/prefs';
import { dialRows, tryEdit } from '../studio/tray';
import { LITE_COPY, LITE_KINDS, LITE_KNOBS, heroOf, kindLock, kindOf, liteLooks, liteMark, nameProblem, shuffledLook, swapKind, withPack, type LiteLook } from './liteDeck';
// Studio's look (the tiles, the lesson rows, the tray rows) and Lite's own build on top.
import '../styles/studio.css';
import '../styles/lite.css';

/**
 * v2.0 step 28 (`o875u25`, the Engine UI/UX canvas's L1 to L5): Lite as three questions, a lazy chunk beside Studio's (it
 * carries `@sap/deck` as Studio does; the model is `liteDeck.ts`). A path, not a form: the game plays behind a sheet that asks
 * one question per screen ("Step 1 of 3" with dots, Back on the left, ⋯ on the right: the same game in Studio), one pink per
 * screen:
 * - `&lite=<id>&q=hero`: who's your hero (a pack picture or a drawing on the hero thing: step 16's Hero tray rules; a guest's
 *   drawing stays on the device, an account of 13 and over has it checked);
 * - `&q=play`: how does it play (the kind of game as tiles: the deck becomes that kind's starter with the hero, the look and the
 *   name carried over; locked with a line on a game built past the three questions) and the kind's one or two biggest dials;
 * - `&q=look`: make it look yours (the sky, the pack as a swatch row with Shuffle the look, the name with the names check);
 * - `&q=try`: Play it once, the feed's own card full-screen on the v2 runtime (StudioTest's build);
 * - `&q=publish`: the card as it will show, the checks, the remix switch, Publish to the feed (an account; a guest reads how:
 *   the owner's rule) through Studio's deck branch (`studio/publish.ts`: every check runs again), Keep going in Studio.
 * A Lite game is a Studio draft (`studio/drafts.ts`) marked `lite`; Studio opens the same id, and Lite opens it again after.
 */
export interface LiteProps {
  view: Extract<CreateView, { kind: 'lite' }>;
  go: (view: CreateView, how: 'push' | 'replace') => void;
  back: (to: CreateView) => void;
  drafts?: StudioDrafts;
  debug?: boolean;
  gamesOrigin?: string;
  paused?: boolean;
  /** Dev and design-lint builds: `&lite=seed-<starter>` makes that starter's Lite game. */
  seedAllowed?: boolean;
  random?: () => number;
  /** Publish's server seam (Lite's and Studio's: `appPublishSync`); null keeps a published game on this device. */
  publishSync?: CreationsSync | null;
  poster?: (deck: Deck, pictures?: Readonly<Record<string, string>>) => Promise<string | null>;
  /** The picture check for drawings (an account of 13 and over); null keeps a drawing on this device. */
  drawCheck?: PhotoCheck | null;
  photoStore?: PhotoStore;
  /** A signed-in account: only an account publishes (the owner's standing rule); a guest makes and plays. */
  signedIn: boolean;
}

export function Lite({ view, go, back, drafts: draftsProp, debug, gamesOrigin, paused, seedAllowed = false, random, publishSync, poster = makeDeckPoster, drawCheck = null, photoStore: photoStoreProp, signedIn }: LiteProps) {
  const [drafts] = useState(() => draftsProp ?? appStudioDrafts());
  const [photoStore] = useState(() => photoStoreProp ?? appPhotos());
  const [sync] = useState(() => (publishSync === undefined ? appPublishSync() : publishSync));
  // Dev and lint: a starter's Lite game under `seed-<starter>`, made once.
  useState(() => {
    if (!seedAllowed || !view.id.startsWith('seed-')) return null;
    const starter = starterNamed(view.id.slice(5));
    if (starter && !drafts.get(view.id)) drafts.create({ id: view.id, deck: deckFromStarter(starter, view.id, 'a guest'), from: { kind: 'starter', id: starter.name }, lite: liteMark(starter.name) });
    return null;
  });
  // A new game (`&lite=new`): the root handed a starter over; its draft is made here and the address replaced with its id.
  const making = useRef(false);
  useEffect(() => {
    if (view.id !== LITE_NEW_ID || making.current) return;
    making.current = true;
    const name = takeLiteStart();
    let live = true;
    const make = (starter: Starter) => {
      const id = newStudioId(random);
      drafts.create({ id, deck: withNewGameDefaults(deckFromStarter(starter, id, creatorName()), appSettings().get()), from: { kind: 'starter', id: starter.name }, lite: liteMark(starter.name) });
      go({ kind: 'lite', id, step: 'hero' }, 'replace');
    };
    if (!name) back({ kind: 'home' });
    else if (isCatalogStarter(name)) void catalogStarter(name).then((starter) => (live ? (starter ? make(starter) : back({ kind: 'home' })) : undefined));
    else {
      const starter = starterNamed(name);
      if (starter) make(starter);
      else back({ kind: 'home' });
    }
    return () => void (live = false);
  }, [view.id]);
  if (view.id === LITE_NEW_ID) {
    return (
      <p className="create__empty-line" role="status" data-testid="lite-making">
        {LITE_COPY.making}
      </p>
    );
  }
  const draft = drafts.get(view.id);
  if (!draft) return <LiteMissing onBack={() => back({ kind: 'home' })} />;
  const goStep = (step: LiteStep, how: 'push' | 'replace') => go({ kind: 'lite', id: draft.id, step }, how);
  const toStudio = () => go({ kind: 'studio-edit', id: draft.id }, 'push');
  if (view.step === 'try') return <LiteTry draft={draft} onBack={() => goStep('publish', 'replace')} debug={debug} gamesOrigin={gamesOrigin} paused={paused} />;
  if (view.step === 'publish') {
    return (
      <LitePublish
        key={draft.id}
        draft={draft}
        drafts={drafts}
        sync={sync}
        poster={poster}
        photoStore={photoStore}
        drawCheck={drawCheck}
        signedIn={signedIn}
        debug={debug}
        gamesOrigin={gamesOrigin}
        paused={paused}
        onBack={() => back({ kind: 'lite', id: draft.id, step: 'look' })}
        onPlay={() => goStep('try', 'push')}
        onStudio={toStudio}
        onFix={(step) => goStep(step, 'push')}
      />
    );
  }
  const at = LITE_QUESTIONS.indexOf(view.step);
  const previous = LITE_QUESTIONS[at - 1];
  const next = LITE_QUESTIONS[at + 1];
  return (
    <LiteQuestions
      key={`${draft.id}:${view.step}`}
      draft={draft}
      drafts={drafts}
      step={view.step}
      photoStore={photoStore}
      drawCheck={drawCheck}
      random={random}
      debug={debug}
      gamesOrigin={gamesOrigin}
      paused={paused}
      onBack={() => (previous ? back({ kind: 'lite', id: draft.id, step: previous }) : back({ kind: 'home' }))}
      onNext={() => (next ? goStep(next, 'push') : goStep('try', 'push'))}
      onStudio={toStudio}
    />
  );
}

function LiteMissing({ onBack }: { onBack: () => void }) {
  return (
    <div className="create__screen">
      <SubBack label={LITE_COPY.back} onBack={onBack} name="Lite" />
      <section className="grid create">
        <div className="create__body">
          <p className="create__empty diecut" role="alert" data-testid="lite-missing">
            {LITE_COPY.missing}
          </p>
        </div>
      </section>
    </div>
  );
}

/** A plain left click moves in place; another (a new tab) follows the link. */
const inPlace = (event: MouseEvent, act: () => void) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  act();
};

const titleOf = (deck: Deck) => deck.title.trim() || 'Untitled game';
const TILE_PX = 48;

// ---------------------------------------------------------------------------------------------
// The three questions: the game playing behind the sheet.
// ---------------------------------------------------------------------------------------------

function LiteQuestions({ draft, drafts, step, photoStore, drawCheck, random, debug, gamesOrigin, paused, onBack, onNext, onStudio }: { draft: StudioDraft; drafts: StudioDrafts; step: LiteQuestion; photoStore: PhotoStore; drawCheck: PhotoCheck | null; random?: () => number; debug?: boolean; gamesOrigin?: string; paused?: boolean; onBack: () => void; onNext: () => void; onStudio: () => void }) {
  const titleId = useId();
  const moreId = useId();
  const [deck, setDeck] = useState<Deck>(draft.deck);
  const [refused, setRefused] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);
  /** One pick: held to the player's own check (Studio's `tryEdit`), saved on the device at once; a refused one says why. */
  const apply = (change: (d: Deck) => Deck): boolean => {
    const result = tryEdit(deck, change);
    if (!result.ok) {
      setRefused(result.message);
      return false;
    }
    setRefused(null);
    drafts.save(draft.id, result.deck);
    setDeck(result.deck);
    return true;
  };

  // The game's drawings (this device's photo store, under the game's id): the hero wears one, the world's frame gets them.
  const [drawings, setDrawings] = useState<Drawn[]>([]);
  const keepDrawing = (record: PhotoRecord) => {
    const ref = pictureRef(record);
    setDrawings((was) => [...was.filter((d) => d.ref !== ref && d.ref !== `photo:${record.id}`), { ref, data: record.data }]);
    return ref;
  };
  useEffect(() => {
    let live = true;
    void photoStore
      .ofCreation(draft.id)
      .then((rows) => live && setDrawings(rows.filter((r) => r.drawing).map((r) => ({ ref: pictureRef(r), data: r.data }))))
      .catch(() => undefined);
    return () => void (live = false);
  }, [draft.id, photoStore]);
  const photoData = useMemo(() => Object.fromEntries(drawings.map((d) => [d.ref, d.data])), [drawings]);
  const loadPhotos = useMemo(() => (paths: readonly string[]) => photoStore.dataUrls(paths), [photoStore]);

  const hero = heroOf(deck);
  const n = LITE_QUESTIONS.indexOf(step) + 1;
  const title = titleOf(deck);
  const studioHref = createUrl({ kind: 'studio-edit', id: draft.id }, window.location.href).toString();
  const copy = LITE_COPY[step];

  // Question 1: the pixel tool over the screen, on the hero's picture (or a new drawing of it).
  const [drawing, setDrawing] = useState<{ edit?: string } | null>(null);
  const useDrawing = async (record: PhotoRecord) => {
    setDrawing(null);
    const kept = await photoStore.put({ ...record, creation: draft.id });
    if (!mounted.current) return;
    if (!kept) return setRefused(PICTURE_COPY.notKept);
    const ref = keepDrawing(record);
    if (hero) apply((d) => withPicture(d, { thing: hero.id }, ref));
  };

  return (
    <div className="create__screen create__screen--world lite" data-testid="lite" data-step={step} data-deck={draft.id}>
      <div className="lite__top">
        <div className="lite__band">
          <SubBack label={step === 'hero' ? LITE_COPY.back : LITE_COPY.backStep} onBack={onBack} name="Lite" />
          <p className="lite__pill" data-testid="lite-step" data-n={n}>
            <span>{LITE_COPY.step(n)}</span>
            <span className="lite__dots" aria-hidden="true">
              {LITE_QUESTIONS.map((q, i) => (
                <span key={q} className={i < n ? 'lite__dot lite__dot--on' : 'lite__dot'} />
              ))}
            </span>
          </p>
          <button type="button" className="lite__more" aria-label={LITE_COPY.more} title={LITE_COPY.more} aria-expanded={more} aria-controls={moreId} data-testid="lite-more" onClick={() => setMore((was) => !was)}>
            <MoreIcon width={22} height={22} aria-hidden="true" />
          </button>
        </div>
        {more ? (
          <div className="lite__more-band" id={moreId} data-testid="lite-more-band">
            <p className="lite__more-line">{LITE_COPY.moreLine}</p>
            <a className="btn btn--ghost lite__more-btn" href={studioHref} data-testid="lite-studio" onClick={(event) => inPlace(event, onStudio)}>
              {LITE_COPY.openStudio}
            </a>
          </div>
        ) : null}
      </div>
      <div className="lite__world" data-testid="lite-preview">
        <GameHost className="create__host" game={deck as unknown as Record<string, unknown>} photos={photoData} loadPhotos={loadPhotos} mode="preview" paused={paused} title={`Preview of ${title}`} debug={debug} gamesOrigin={gamesOrigin} />
      </div>
      {/* The part sheet's build: LEVEL and not modal (the world above shows each pick), as Studio's trays. */}
      <section className="partsheet diecut lite__sheet" role="dialog" aria-modal="false" aria-labelledby={titleId} data-testid="lite-sheet">
        <h2 className="lite__title" id={titleId} tabIndex={-1}>
          {copy.title}
        </h2>
        <p className="create__hint">{copy.line}</p>
        {step === 'hero' ? (
          <HeroQuestion deck={deck} heroId={hero?.id ?? null} drawings={drawings} checked={!!drawCheck} onPick={(art) => hero && apply((d) => withPicture(d, { thing: hero.id }, art))} onDraw={() => setDrawing({})} onEdit={(ref) => setDrawing({ edit: ref })} />
        ) : step === 'play' ? (
          <PlayQuestion deck={deck} onKind={(starter) => apply((d) => swapKind(d, starter, creatorName()))} onDial={(change) => apply(change)} />
        ) : (
          <LookQuestion deck={deck} random={random} onDial={(change) => apply(change)} onPack={(id) => apply((d) => withPack(d, id))} onTitle={(value) => apply((d) => ({ ...d, title: value }))} />
        )}
        {refused ? (
          <p className="create__hint studio__refused" role="status" data-testid="lite-refused">
            {refused}
          </p>
        ) : null}
        <button type="button" className="btn btn--primary lite__next" data-testid="lite-next" onClick={onNext}>
          {step === 'look' ? LITE_COPY.look.play : LITE_COPY.next}
        </button>
      </section>
      {drawing && hero ? (
        <DrawSheet
          slot={{ id: hero.id, label: hero.name }}
          creation={draft.id}
          current={drawing.edit && photoData[drawing.edit] ? { drawing: photoData[drawing.edit] as string } : {}}
          check={drawCheck}
          onUse={(record) => void useDrawing(record)}
          onCancel={() => setDrawing(null)}
        />
      ) : null}
    </div>
  );
}

/** Question 1: the hero's picture, the game's drawings (and Draw it) then the pack's pictures, as the Hero tray's tiles. */
function HeroQuestion({ deck, heroId, drawings, checked, onPick, onDraw, onEdit }: { deck: Deck; heroId: string | null; drawings: readonly Drawn[]; checked: boolean; onPick: (art: string) => void; onDraw: () => void; onEdit: (ref: string) => void }) {
  const id = useId();
  const worn = heroId ? pictureOf(deck, { thing: heroId }) : null;
  const [tiles, setTiles] = useState<PackTile[] | null>(null);
  useEffect(() => {
    const pack = deck.pack;
    if (!pack) return setTiles([]);
    let live = true;
    fetchPackManifest(pack).then(
      (manifest) => live && setTiles(manifest ? packTiles(manifest, packDir(pack)) : []),
      () => live && setTiles([]),
    );
    return () => void (live = false);
  }, [deck.pack]);
  const wornDrawing = worn && (artKind(worn) === 'local' || artKind(worn) === 'screened') && drawings.some((d) => d.ref === worn) ? worn : null;
  const wornSlot = worn ? packSlotOf(worn) : null;
  return (
    <>
      <div className="tray__row" role="group" aria-labelledby={`${id}-drawings`} data-testid="lite-drawings">
        <span className="quick__feel-name" id={`${id}-drawings`}>
          {LITE_COPY.hero.drawings}
        </span>
        <div className="picture__tiles">
          {drawings.map((d, i) => (
            <button key={d.ref} type="button" className="picture__tile" aria-pressed={d.ref === worn} aria-label={PICTURE_COPY.drawing(i + 1)} title={PICTURE_COPY.drawing(i + 1)} data-testid="lite-drawing" data-ref={d.ref} onClick={() => onPick(d.ref)}>
              <img className="picture__img" src={d.data} alt="" width={TILE_PX} height={TILE_PX} />
            </button>
          ))}
          <button type="button" className="picture__tile picture__tile--add" data-testid="lite-draw" onClick={onDraw}>
            <span aria-hidden="true">+</span>
            <span className="picture__add-word">{LITE_COPY.hero.draw}</span>
          </button>
        </div>
        {wornDrawing ? (
          <button type="button" className="btn btn--ghost picture__edit" data-testid="lite-draw-edit" onClick={() => onEdit(wornDrawing)}>
            {LITE_COPY.hero.edit}
          </button>
        ) : null}
      </div>
      <div className="tray__row" role="group" aria-labelledby={`${id}-pack`} data-testid="lite-pack-row" data-state={tiles === null ? 'loading' : 'ready'}>
        <span className="quick__feel-name" id={`${id}-pack`}>
          {LITE_COPY.hero.pack}
        </span>
        {tiles?.length ? (
          <div className="picture__tiles">
            {tiles.map((tile) => (
              <button key={tile.slot} type="button" className="picture__tile" aria-pressed={tile.slot === wornSlot} aria-label={tile.label} title={tile.label} data-testid="lite-pack-picture" data-slot={tile.slot} onClick={() => onPick(`pack:${tile.slot}`)}>
                <span className="picture__crop" style={tileCrop(tile, TILE_PX) as CSSProperties} aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : tiles ? (
          <p className="create__empty-line">{LITE_COPY.hero.noPack}</p>
        ) : null}
      </div>
      <p className="photo__note">{checked ? PICTURE_COPY.checked : PICTURE_COPY.device}</p>
    </>
  );
}

/** Question 2: the kind of game as tiles (the teach sheet's rows), then the kind's knobs as chips. */
function PlayQuestion({ deck, onKind, onDial }: { deck: Deck; onKind: (starter: Starter) => void; onDial: (change: (d: Deck) => Deck) => void }) {
  const id = useId();
  const kind = kindOf(deck);
  const lock = useMemo(() => kindLock(deck), [deck]);
  const all = dialRows(deck, null);
  const rows = LITE_KNOBS[kind].flatMap((dial) => all.filter((row) => row.dial === dial));
  return (
    <>
      <div className="tray__row" role="group" aria-labelledby={`${id}-kinds`} data-testid="lite-kinds" data-locked={lock.locked ? 'true' : 'false'}>
        <span className="quick__feel-name" id={`${id}-kinds`}>
          {LITE_COPY.play.kinds}
        </span>
        <p className="create__hint" data-testid="lite-kinds-line">
          {lock.locked ? LITE_COPY.play.locked(lock.kinds) : LITE_COPY.play.swapLine}
        </p>
        <div className="teach__lessons lite__kinds">
          {LITE_KINDS.map((k) => (
            <button key={k.kind} type="button" className="teach__lesson" aria-pressed={k.kind === kind} disabled={lock.locked && k.kind !== kind} data-testid="lite-kind" data-kind={k.kind} onClick={() => k.kind !== kind && onKind(k.starter)}>
              <span className="teach__name">{k.label}</span>
              <span className="teach__line">{kindLine(k.kind)}</span>
            </button>
          ))}
        </div>
      </div>
      {rows.map((row) => (
        <div key={row.dial} className="quick__feel" role="group" aria-labelledby={`${id}-${row.dial}`} data-testid="lite-knob" data-dial={row.dial}>
          <span className="quick__feel-name" id={`${id}-${row.dial}`}>
            {row.label}
          </span>
          <div className="quick__row quick__row--wrap">
            {row.choices.map((c) => (
              <button key={c.key} type="button" className="mood" aria-pressed={c.chosen} data-testid="lite-knob-word" data-word={c.key} onClick={() => onDial(c.apply)}>
                {c.label}
              </button>
            ))}
            {/* v2.0 step 29: Lite keeps words; a custom number Studio set shows as the state it is (a word picked ends it). */}
            {row.custom.value !== null ? (
              <span className="quick__custom" data-testid="lite-knob-own">
                {row.custom.label}
              </span>
            ) : null}
          </div>
        </div>
      ))}
    </>
  );
}

/** Question 3: the sky (Time of day), the look (a pack as a swatch tile, Shuffle the look) and the name. */
function LookQuestion({ deck, random, onDial, onPack, onTitle }: { deck: Deck; random?: () => number; onDial: (change: (d: Deck) => Deck) => void; onPack: (id: string) => void; onTitle: (title: string) => void }) {
  const id = useId();
  const sky = dialRows(deck, null).find((row) => row.dial === 'timeOfDay');
  const [looks, setLooks] = useState<LiteLook[]>([]);
  useEffect(() => {
    let live = true;
    void liteLooks().then((list) => live && setLooks(list));
    return () => void (live = false);
  }, []);
  const [name, setName] = useState(deck.title);
  useEffect(() => {
    setName((was) => (was.trim() === deck.title ? was : deck.title));
  }, [deck.title]);
  const problem = nameProblem(deck, name);
  const rename = (value: string) => {
    setName(value);
    const title = value.trim().slice(0, TITLE_MAX_CHARS);
    if (title && title !== deck.title) onTitle(title);
  };
  return (
    <>
      {sky ? (
        <div className="quick__feel" role="group" aria-labelledby={`${id}-sky`} data-testid="lite-sky">
          <span className="quick__feel-name" id={`${id}-sky`}>
            {LITE_COPY.look.sky}
          </span>
          <div className="quick__row quick__row--wrap">
            {sky.choices.map((c) => (
              <button key={c.key} type="button" className="mood" aria-pressed={c.chosen} data-testid="lite-sky-word" data-word={c.key} onClick={() => onDial(c.apply)}>
                {c.label}
              </button>
            ))}
            {sky.custom.value !== null ? (
              <span className="quick__custom" data-testid="lite-sky-own">
                {sky.custom.label}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="tray__row" role="group" aria-labelledby={`${id}-look`} data-testid="lite-looks" data-state={looks.length ? 'ready' : 'loading'}>
        <span className="quick__feel-name" id={`${id}-look`}>
          {LITE_COPY.look.pack}
        </span>
        <div className="quick__row lite__looks">
          {looks.map((look) => (
            <button key={look.id} type="button" className="lite__look" aria-pressed={look.id === deck.pack} aria-label={look.name} title={look.name} data-testid="lite-look" data-pack={look.id} onClick={() => onPack(look.id)}>
              <span className="lite__swatch" aria-hidden="true">
                {look.swatch.map((colour, i) => (
                  <span key={i} className="lite__swatch-band" style={{ background: colour }} />
                ))}
              </span>
              <span className="lite__look-name">{look.name}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn btn--ghost lite__shuffle"
          disabled={looks.length < 2}
          data-testid="lite-shuffle"
          onClick={() => {
            const next = shuffledLook(deck.pack, looks, random);
            if (next) onPack(next.id);
          }}
        >
          {LITE_COPY.look.shuffle}
        </button>
      </div>
      <div className="create__field create__field--text lite__name" data-testid="field" data-field="title">
        <label className="create__label" htmlFor={`${id}-name`}>
          {LITE_COPY.look.name}
        </label>
        <input id={`${id}-name`} className="create__input" type="text" value={name} maxLength={TITLE_MAX_CHARS} autoComplete="off" aria-invalid={problem ? true : undefined} aria-describedby={problem || !name.trim() ? `${id}-name-hint` : undefined} data-testid="lite-name" onChange={(event) => rename(event.target.value)} />
        {problem ? (
          <p className="create__error" id={`${id}-name-hint`} role="alert" data-testid="lite-name-problem">
            {problem}
          </p>
        ) : !name.trim() ? (
          <p className="create__hint" id={`${id}-name-hint`} data-testid="lite-name-hint">
            {LITE_COPY.look.nameEmpty}
          </p>
        ) : null}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Play it once: the feed's own card full-screen on the v2 runtime, on throwaway stores (StudioTest's build).
// ---------------------------------------------------------------------------------------------

function LiteTry({ draft, onBack, debug, gamesOrigin, paused }: { draft: StudioDraft; onBack: () => void; debug?: boolean; gamesOrigin?: string; paused?: boolean }) {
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
      <div className="create__test" data-testid="lite-try">
        <GamePlayer entry={entry} backLabel={LITE_COPY.tryBack} onBack={onBack} testId="lite-player" perf={kit.perf} events={kit.events} reactions={kit.reactions} history={kit.history} challenges={kit.challenges} debug={debug} gamesOrigin={gamesOrigin} paused={paused} ads={null} />
      </div>
    </ReportContext.Provider>
  );
}

// ---------------------------------------------------------------------------------------------
// The publish screen: the card as it will show, the checks, the remix switch, Publish to the feed, Keep going in Studio.
// ---------------------------------------------------------------------------------------------

function LitePublish({ draft, drafts, sync, poster, photoStore, drawCheck, signedIn, debug, gamesOrigin, paused, onBack, onPlay, onStudio, onFix }: { draft: StudioDraft; drafts: StudioDrafts; sync: CreationsSync | null; poster: (deck: Deck, pictures?: Readonly<Record<string, string>>) => Promise<string | null>; photoStore: PhotoStore; drawCheck: PhotoCheck | null; signedIn: boolean; debug?: boolean; gamesOrigin?: string; paused?: boolean; onBack: () => void; onPlay: () => void; onStudio: () => void; onFix: (step: LiteQuestion) => void }) {
  const titleId = useId();
  const id = useId();
  const [deck, setDeck] = useState<Deck>(draft.deck);
  const [checking, setChecking] = useState(false);
  const [refusal, setRefusal] = useState<PublishRefusal | null>(() => refusalOf(draft.submission, draft.deck));
  const [standing, setStanding] = useState<StudioDraft>(draft);
  const [liveNote, setLiveNote] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);
  const [photoData, setPhotoData] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    void photoStore
      .ofCreation(draft.id)
      .then((rows) => live && setPhotoData(Object.fromEntries(rows.filter((r) => r.drawing).map((r) => [pictureRef(r), r.data]))))
      .catch(() => undefined);
    return () => void (live = false);
  }, [draft.id, photoStore]);
  const loadPhotos = useMemo(() => (paths: readonly string[]) => photoStore.dataUrls(paths), [photoStore]);
  const title = titleOf(deck);
  const kinds = useMemo(() => {
    const seen: string[] = [];
    for (const card of deck.cards) if (!seen.includes(card.kind)) seen.push(card.kind);
    return seen.map((k) => CARD_KIND_LABELS[k as CardKind] ?? k).join(' → ');
  }, [deck.cards]);
  const edit = (change: (d: Deck) => Deck) => {
    const result = tryEdit(deck, change);
    if (!result.ok) return;
    drafts.save(draft.id, result.deck);
    setDeck(result.deck);
  };
  /** Fix it: the question that holds the field (the name is question 3's, a thing's picture question 1's). */
  const fixStep = (fix: PublishFix): LiteQuestion | null => (fix?.kind === 'title' ? 'look' : fix?.kind === 'thing' ? 'hero' : null);
  const publish = async () => {
    if (checking || !signedIn) return;
    setLiveNote(null);
    const problem = publishProblem(deck);
    if (problem) return setRefusal(problem);
    setRefusal(null);
    setChecking(true);
    let pictures: Record<string, string> = { ...photoData };
    const local = localPictureRefs(deck);
    if (local.length && drawCheck) {
      const keys = await checkDrawings(local, drawCheck, photoStore, (record) => setPhotoData((was) => ({ ...was, [pictureRef(record)]: record.data })));
      if (!mounted.current) return;
      if (keys.state !== 'ok') {
        setChecking(false);
        const thing = keys.ref ? deck.things.find((t) => t.look.art === keys.ref || t.modes?.some((m) => m.look?.art === keys.ref)) : undefined;
        setRefusal({ reason: 'picture', message: keys.state === 'refused' ? DRAW_COPY.refusedPublish : PICTURE_COPY.notChecked, fix: thing ? { kind: 'thing', id: thing.id } : null });
        return;
      }
      if (Object.keys(keys.keys).length) {
        const keyed = withPictureKeys(deck, keys.keys);
        drafts.save(draft.id, keyed);
        setDeck(keyed);
        pictures = { ...pictures, ...keys.data };
      }
    }
    const drawn = await poster(drafts.get(draft.id)?.deck ?? deck, pictures).catch(() => null);
    const done = await publishDraft(drafts, draft.id, sync, drawn);
    if (!mounted.current) return;
    setChecking(false);
    if (done) setStanding(done);
    const next = refusalOf(done?.submission, deck);
    if (next) return setRefusal(next);
    if (done?.submission?.state === 'live') setLiveNote(liveWords(title));
  };
  const standingLine = refusal || checking ? null : publishLine({ ...standing, deck });
  const fix = refusal ? fixStep(refusal.fix) : null;
  return (
    <div className="create__screen lite lite--publish" data-testid="lite-publish" data-deck={draft.id} data-signed-in={signedIn ? 'true' : 'false'}>
      <SubBack label={LITE_COPY.backStep} onBack={onBack} name="Lite" />
      <section className="grid create" aria-labelledby={titleId}>
        <div className="create__body">
          <div className="grid__head">
            <h2 className="grid__title" id={titleId} tabIndex={-1}>
              {LITE_COPY.publish.title}
            </h2>
            <p className="grid__line">{LITE_COPY.publish.line}</p>
          </div>
          <section className="lite__card-group" aria-labelledby={`${id}-card`}>
            <h3 className="create__section-title" id={`${id}-card`}>
              {LITE_COPY.publish.card}
            </h3>
            <div className="create__template diecut lite__card" data-testid="lite-card">
              <div className="create__template-screen">
                <GameHost className="create__host" game={deck as unknown as Record<string, unknown>} photos={photoData} loadPhotos={loadPhotos} mode="preview" paused={paused} loading="lazy" title={`Preview of ${title}`} debug={debug} gamesOrigin={gamesOrigin} />
              </div>
              <div className="create__template-text">
                <h4 className="create__template-name" data-testid="lite-card-title">
                  {title}
                </h4>
                <p className="create__template-line">{kinds}.</p>
                <p className="create__template-meta">{LITE_COPY.publish.by(deck.creator)}</p>
              </div>
            </div>
          </section>
          <section className="create__section" aria-labelledby={`${id}-checks`}>
            <h3 className="create__section-title" id={`${id}-checks`}>
              {LITE_COPY.publish.checks}
            </h3>
            <p className="create__hint">{LITE_COPY.publish.checksLine}</p>
            {/* v2.0 step 22's "no remix" flag, the same edit Studio's This game makes (open by default). */}
            <div className="quick__feel studio__remix-flag" role="group" aria-labelledby={`${id}-remix`} data-testid="lite-remix-flag" data-no={deck.noRemix ? 'true' : 'false'}>
              <span className="quick__feel-name" id={`${id}-remix`}>
                {LITE_COPY.publish.remix}
              </span>
              <div className="quick__row quick__row--wrap">
                <button type="button" className="mood" aria-pressed={!deck.noRemix} data-testid="lite-remix" data-key="open" onClick={() => edit((d) => withNoRemix(d, false))}>
                  {LITE_COPY.publish.remixOpen}
                </button>
                <button type="button" className="mood" aria-pressed={!!deck.noRemix} data-testid="lite-remix" data-key="no" onClick={() => edit((d) => withNoRemix(d, true))}>
                  {LITE_COPY.publish.remixNo}
                </button>
              </div>
              <p className="create__hint">{deck.noRemix ? REMIX_COPY.flagNoLine : REMIX_COPY.flagOpenLine}</p>
            </div>
          </section>
          <div className="lite__publish-bar" data-testid="lite-publish-bar">
            {signedIn ? (
              <button type="button" className="btn btn--primary lite__publish-btn" data-testid="lite-publish-btn" data-state={checking ? 'checking' : undefined} aria-disabled={checking ? 'true' : undefined} aria-describedby={checking || refusal || standingLine || liveNote ? `${id}-publish-state` : undefined} onClick={() => void publish()}>
                {checking ? STUDIO_PUBLISH_COPY.checking : LITE_COPY.publish.publish}
              </button>
            ) : (
              <p className="create__hint lite__guest" data-testid="lite-guest">
                {LITE_COPY.publish.guest}
              </p>
            )}
            {checking ? (
              <p className="create__publish-state" id={`${id}-publish-state`} role="status" data-testid="lite-publish-state" data-state="checking">
                {STUDIO_PUBLISH_COPY.checkingLine}
              </p>
            ) : null}
            {!checking && refusal ? (
              <div className="create__refusal" id={`${id}-publish-state`} role="alert" data-testid="lite-publish-state" data-state="refused" data-reason={refusal.reason} data-name={refusal.name}>
                <p className="create__refusal-line">{refusal.message}</p>
                {fix ? (
                  <button type="button" className="btn btn--ghost create__fix" data-testid="lite-publish-fix" onClick={() => onFix(fix)}>
                    {STUDIO_PUBLISH_COPY.fix}
                  </button>
                ) : null}
              </div>
            ) : null}
            {!checking && !refusal && (liveNote ?? standingLine) ? (
              <p className="create__publish-state" id={`${id}-publish-state`} role="status" data-testid="lite-publish-state" data-state={standing.submission?.state ?? 'live'}>
                {liveNote ?? standingLine}
              </p>
            ) : null}
            <div className="studio__pair lite__doors">
              <button type="button" className="btn btn--ghost" data-testid="lite-play-again" onClick={onPlay}>
                {LITE_COPY.publish.playAgain}
              </button>
              <a className="btn btn--ghost" href={createUrl({ kind: 'studio-edit', id: draft.id }, window.location.href).toString()} data-testid="lite-studio" onClick={(event) => inPlace(event, onStudio)}>
                {LITE_COPY.publish.studio}
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
