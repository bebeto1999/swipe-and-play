import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { CARD_KIND_LABELS, cardHeroOf, deckReading, deckTemplateKey, thingSentence, validateDeckForPlay, type Deck, type Thing } from '@sap/deck';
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
import { creatorName, type CreationsStore } from '../create/creations';
import { STUDIO_OPEN_PARAM, STUDIO_START_PARAM, createUrl, type CreateView } from '../create/route';
import { appStudioDrafts, newStudioId, type StudioDraft, type StudioDrafts } from './drafts';
import { canRedo, canUndo, emptyHistory, record, redo as redoStep, undo as undoStep, type PatchHistory } from './patch';
import { STARTERS, deckFromLite, deckFromStarter, starterLine, starterNamed } from './starters';
import { dialRows, thingTray, tryEdit, type TrayChoice, type TrayRow } from './tray';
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
 * Later parts (HANDOFF "Next"): pinch two things for a touch rule, teach by doing, the deck row and rule cards, Modes,
 * Publish.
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
  play: 'Play it',
  stickers: (name: string) => `${name}’s stickers`,
  stickersLine: 'Tap a pill to swap it.',
  readsAs: 'Reads as:',
  add: 'Add',
  done: 'Done',
  close: 'Close',
  dials: 'The dials',
  dialsLine: 'Feel, not numbers. Every dial changes the game you can see, right now.',
  tryIt: 'Try it for 5 s',
  delete: 'Delete this game',
  deleteAsk: 'Delete this Studio game?',
  deleteLine: 'It goes from this device. This can’t be undone.',
  keep: 'Keep it',
  deleteYes: 'Delete it',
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
  /** Dev and design-lint builds: `&deck=seed-<starter>` makes that starter's game; `&tray=seed`, `&dials=seed` open the sheets. */
  seedAllowed?: boolean;
  random?: () => number;
}

export function Studio({ view, go, back, creations, drafts: draftsProp, debug, gamesOrigin, paused, seedAllowed = false, random }: StudioProps) {
  const [drafts] = useState(() => draftsProp ?? appStudioDrafts());
  // Dev and lint: a starter's game under `seed-<starter>`, made once.
  useState(() => {
    if (!seedAllowed || view.kind === 'studio') return null;
    const starter = view.id.startsWith('seed-') ? starterNamed(view.id.slice(5)) : undefined;
    if (starter && !drafts.get(view.id)) drafts.create({ id: view.id, deck: deckFromStarter(starter, view.id, 'a guest'), from: { kind: 'starter', id: starter.name } });
    return null;
  });
  const query = new URLSearchParams(window.location.search);
  if (view.kind === 'studio') return <StudioHome drafts={drafts} creations={creations} onBack={() => back({ kind: 'home' })} onOpen={(id, how) => go({ kind: 'studio-edit', id }, how)} random={random} />;
  const draft = drafts.get(view.id);
  if (!draft) return <StudioMissing onBack={() => back({ kind: 'studio' })} />;
  if (view.kind === 'studio-test') return <StudioTest draft={draft} onBack={() => back({ kind: 'studio-edit', id: draft.id })} debug={debug} gamesOrigin={gamesOrigin} paused={paused} />;
  return (
    <StudioWorld
      key={draft.id}
      draft={draft}
      drafts={drafts}
      onBack={() => back({ kind: 'studio' })}
      onPlay={() => go({ kind: 'studio-test', id: draft.id }, 'push')}
      onDeleted={() => back({ kind: 'studio' })}
      debug={debug}
      gamesOrigin={gamesOrigin}
      paused={paused}
      seedTray={seedAllowed && query.get('tray') === 'seed'}
      seedDials={seedAllowed && query.get('dials') === 'seed'}
    />
  );
}

function StudioMissing({ onBack }: { onBack: () => void }) {
  return (
    <div className="create__screen">
      <SubBack label={STUDIO_COPY.backToStudio} onBack={onBack} name="Studio" />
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

const titleOf = (deck: Deck) => deck.title.trim() || 'Untitled game';
/** "Run → Ask, edited today". */
const rowLine = (draft: StudioDraft, now: number) => `${deckReading(draft.deck).row}, edited ${dayLabel(draft.updatedAt, now).toLowerCase()}`;

function StudioHome({ drafts, creations, onBack, onOpen, random }: { drafts: StudioDrafts; creations: CreationsStore; onBack: () => void; onOpen: (id: string, how: 'push' | 'replace') => void; random?: () => number }) {
  const titleId = useId();
  const yoursId = useId();
  const startId = useId();
  const liteId = useId();
  const [problem, setProblem] = useState<{ id: string; message: string } | null>(null);
  const games = drafts.list();
  const lite = creations.list();
  const now = Date.now();
  const start = (name: string, how: 'push' | 'replace' = 'push') => {
    const starter = starterNamed(name);
    if (!starter) return;
    const id = newStudioId(random);
    drafts.create({ id, deck: deckFromStarter(starter, id, creatorName()), from: { kind: 'starter', id: starter.name } });
    onOpen(id, how);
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
  // A row is a link (`&start=<starter>`, `&open=<game>`): opened at that address, it makes the game in place, once.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    const query = new URLSearchParams(window.location.search);
    const starter = query.get(STUDIO_START_PARAM);
    const lite = query.get(STUDIO_OPEN_PARAM);
    if (starter) start(starter, 'replace');
    else if (lite) open(lite, 'replace');
  }, []);
  const studioHref = (param: string, value: string) => {
    const url = createUrl({ kind: 'studio' }, window.location.href);
    url.searchParams.set(param, value);
    return url.toString();
  };
  /** A plain left click moves in place; another (a new tab) follows the link. */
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
          </div>
          <section className="create__games" aria-labelledby={yoursId}>
            <h3 className="create__section-title" id={yoursId}>
              {STUDIO_COPY.yours}
            </h3>
            {games.length ? (
              <ol className="create__list" role="list" aria-labelledby={yoursId}>
                {games.map((draft) => (
                  <li key={draft.id} className="create__item" data-studio={draft.id}>
                    <a className="create__row" href={createUrl({ kind: 'studio-edit', id: draft.id }, window.location.href).toString()} data-testid="studio-row" onClick={(event) => inPlace(event, () => onOpen(draft.id, 'push'))}>
                      <span className="create__row-title">{titleOf(draft.deck)}</span>
                      <span className="create__row-line">{rowLine(draft, now)}</span>
                      <span className="create__state">Draft</span>
                    </a>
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

type Sheet = { kind: 'tray'; thing: string } | { kind: 'dials' } | null;

function StudioWorld({ draft, drafts, onBack, onPlay, onDeleted, debug, gamesOrigin, paused, seedTray, seedDials }: { draft: StudioDraft; drafts: StudioDrafts; onBack: () => void; onPlay: () => void; onDeleted: () => void; debug?: boolean; gamesOrigin?: string; paused?: boolean; seedTray?: boolean; seedDials?: boolean }) {
  const titleId = useId();
  const confirmId = useId();
  const [state, setState] = useState<{ deck: Deck; history: PatchHistory }>(() => ({ deck: draft.deck, history: emptyHistory() }));
  const deck = state.deck;
  const heroOf = (d: Deck) => cardHeroOf(d, d.cards[0] ?? { put: [] })?.id ?? d.things[0]?.id ?? null;
  const [sheet, setSheet] = useState<Sheet>(() => {
    if (seedDials) return { kind: 'dials' };
    const hero = heroOf(draft.deck);
    return seedTray && hero ? { kind: 'tray', thing: hero } : null;
  });
  const [refused, setRefused] = useState<string | null>(null);
  const [nothing, setNothing] = useState(false);
  const [trying, setTrying] = useState(false);
  // The world is paused for real: each deck the frame starts draws its first frame (the things where the card puts them),
  // then holds still there, so a finger lands on what it sees; Try it for 5 s lets it run.
  const [frozen, setFrozen] = useState(false);
  useEffect(() => setFrozen(false), [deck]);
  const [highlight, setHighlight] = useState<{ box: { x: number; y: number; w: number; h: number }; label: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const hostRef = useRef<GameHostHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const feelButton = useRef<HTMLButtonElement>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  // The deck as the world plays it: the player's own check (a deck that would not play shows the pill's warning).
  const playable = useMemo(() => validateDeckForPlay(deck).ok, [deck]);

  /** One edit: a JSON patch step, saved on the device at once. A deck that would not play is refused in its own words. */
  const edit = (change: (d: Deck) => Deck, key?: string) => {
    const result = tryEdit(deck, change);
    if (!result.ok) return setRefused(result.message);
    setRefused(null);
    drafts.save(draft.id, result.deck);
    setState((was) => ({ deck: result.deck, history: record(was.history, was.deck, result.deck, key) }));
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

  // Tap a thing: the runtime says what it drew there (`sap:hit`: a thing is `{kind: 'part', id}`).
  const turn = useRef(0);
  const onTap = (event: MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = (turn.current += 1);
    void hostRef.current?.hitTest(event.clientX - box.left, event.clientY - box.top).then((answer) => {
      if (at !== turn.current || !mounted.current) return;
      const target = answer?.target;
      const thing = target?.kind === 'part' ? deck.things.find((t) => t.id === target.id) : undefined;
      if (!thing) {
        setNothing(answer !== null);
        setHighlight(null);
        return;
      }
      setNothing(false);
      setHighlight(answer?.box ? { box: answer.box, label: thing.name } : null);
      openThing(thing.id);
    });
  };
  const openThing = (id: string) => {
    setRefused(null);
    setSheet({ kind: 'tray', thing: id });
  };
  useEffect(() => {
    if (!highlight) return;
    const timer = setTimeout(() => setHighlight(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlight]);

  // "Try it for 5 s": full pace, then paused again.
  useEffect(() => {
    if (!trying) return;
    const timer = setTimeout(() => setTrying(false), TRY_MS);
    return () => clearTimeout(timer);
  }, [trying]);

  // The world takes the screen above the bar (Lite's measure: the scroller's height less the bar's).
  useLayoutEffect(() => {
    const el = root.current;
    const bar = barRef.current;
    const scroller = el?.querySelector<HTMLElement>('.grid');
    if (!el || !bar || !scroller || typeof ResizeObserver === 'undefined') return;
    const fit = () => {
      const height = scroller.clientHeight - bar.offsetHeight;
      if (height > 0) el.style.setProperty('--world-h', `${Math.round(height)}px`);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(bar);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  const thing = sheet?.kind === 'tray' ? deck.things.find((t) => t.id === sheet.thing) : undefined;
  const title = titleOf(deck);
  const pill = !playable ? STUDIO_COPY.broken : trying ? STUDIO_COPY.trying : nothing ? STUDIO_COPY.nothing : STUDIO_COPY.paused;
  const reading = deckReading(deck);
  const closeSheet = () => {
    setSheet(null);
    setRefused(null);
  };
  const deleteGame = () => {
    drafts.remove(draft.id);
    onDeleted();
  };

  return (
    <div ref={root} className="create__screen create__screen--world studio-world" data-testid="studio-world" data-deck={draft.id} data-sheet={sheet?.kind ?? 'none'}>
      <section className="grid create create--editor" aria-labelledby={titleId}>
        <div className="create__editor">
          <div className="world" data-testid="studio-preview">
            <div className="world__stage">
              <GameHost
                ref={hostRef}
                className="create__host"
                game={deck as unknown as Record<string, unknown>}
                mode="preview"
                pace={trying ? 1 : STUDIO_PACE}
                paused={paused || (frozen && !trying)}
                onEvent={(name) => {
                  if (name === 'first-frame') setFrozen(true);
                }}
                title={`Preview of ${title}`}
                debug={debug}
                gamesOrigin={gamesOrigin}
              />
              <div className="create__tap" aria-hidden="true" data-testid="studio-tap" onClick={onTap} />
              {highlight ? (
                <div className="create__hit" aria-hidden="true" data-testid="studio-hit" style={{ left: `${Math.round(highlight.box.x)}px`, top: `${Math.round(highlight.box.y)}px`, width: `${Math.round(highlight.box.w)}px`, height: `${Math.round(highlight.box.h)}px` }}>
                  <span className="create__hit-tag">{highlight.label}</span>
                </div>
              ) : null}
            </div>
            <div className="world__back">
              <SubBack label={STUDIO_COPY.backToStudio} onBack={onBack} name="Studio" />
            </div>
            <p className="world__pill" aria-live="polite" data-testid="studio-pill" data-state={playable ? (trying ? 'trying' : 'paused') : 'stale'}>
              {pill}
            </p>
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
            <div className="quick__group">
              <span className="quick__feel-name">{STUDIO_COPY.things}</span>
              <div className="quick__row quick__row--wrap" role="group" aria-label={STUDIO_COPY.things}>
                {deck.things.map((t) => (
                  <button key={t.id} type="button" className="mood quick__chip" aria-expanded={sheet?.kind === 'tray' && sheet.thing === t.id} data-testid="studio-thing" data-thing={t.id} onClick={() => openThing(t.id)}>
                    {t.name}
                  </button>
                ))}
              </div>
            </div>
            {draft.notes?.length ? (
              <div className="studio__notes" data-testid="studio-notes">
                <p className="create__hint">{STUDIO_COPY.fromLite}</p>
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
            <div className="bar__actions studio__actions">
              <button type="button" className="btn btn--primary bar__play" data-testid="studio-play" disabled={!playable} onClick={onPlay}>
                {STUDIO_COPY.play}
              </button>
            </div>
          </div>
        </div>
      </section>
      {thing ? <TraySheet key={thing.id} deck={deck} thing={thing} refused={refused} onPick={(c) => edit(c.apply)} onClose={closeSheet} /> : null}
      {sheet?.kind === 'dials' ? <DialsSheet deck={deck} refused={refused} onPick={(dial, c) => edit(c.apply, `dial:${dial}`)} onTry={() => setTrying(true)} trying={trying} onClose={closeSheet} returnFocus={() => feelButton.current} /> : null}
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
function TraySheet({ deck, thing, refused, onPick, onClose }: { deck: Deck; thing: Thing; refused: string | null; onPick: (choice: TrayChoice) => void; onClose: () => void }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const [open, setOpen] = useState<string | null>(null);
  const rows: TrayRow[] = useMemo(() => thingTray(deck, thing.id), [deck, thing.id]);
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
                  pill.choices ? (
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
      </div>
      <p className="studio__reads" data-testid="tray-reads">
        <span className="studio__reads-label">{STUDIO_COPY.readsAs}</span> {thingSentence(thing, deck)}
      </p>
      {refused ? (
        <p className="create__hint studio__refused" role="status" data-testid="studio-refused">
          {refused}
        </p>
      ) : null}
      <button type="button" className="btn btn--ghost studio__done" data-testid="tray-done" onClick={onClose}>
        {STUDIO_COPY.done}
      </button>
    </section>
  );
}

/** Screen E as a sheet: the six dials as rows of feel words, the world reacting at once; "Try it for 5 s". */
function DialsSheet({ deck, refused, onPick, onTry, trying, onClose, returnFocus }: { deck: Deck; refused: string | null; onPick: (dial: string, choice: TrayChoice) => void; onTry: () => void; trying: boolean; onClose: () => void; returnFocus: () => HTMLElement | null }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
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
      {dialRows(deck).map((row) => (
        <div key={row.dial} className="quick__feel" role="group" aria-labelledby={`${id}-${row.dial}`} data-testid="dial" data-dial={row.dial}>
          <span className="quick__feel-name" id={`${id}-${row.dial}`}>
            {row.label}
          </span>
          <div className="quick__row quick__row--wrap">
            {row.choices.map((c) => (
              <button key={c.key} type="button" className="mood" aria-pressed={c.chosen} data-testid="dial-word" data-word={c.key} onClick={() => onPick(row.dial, c)}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
      ))}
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
