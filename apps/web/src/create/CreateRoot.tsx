import { useContext, useEffect, useId, useMemo, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent } from 'react';
import { getManifest } from '@sap/templates';
import type { CatalogV2Deck } from '@sap/shared/catalog-v2';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import { MoreIcon, PlusIcon, RemixIcon } from '../feed/icons';
import { dayLabel } from '../profile/Profile';
import { SubBack } from '../shell/SubBack';
import { appReactions, type ReactionsStore } from '../social/reactions';
import { catalogDecks } from '../studio/catalogStarters';
import { ROOT_COPY, STUDIO_STATE_WORDS, figuresLine, readStudioGames, remixPicks, rootStarters, yourGames, type RootStarter, type StudioGameRow, type YourGame } from './rootGames';
import type { CreationsStore } from './creations';
import { STATS_DEFAULT_WINDOW, type GameStats, type StatsSource } from './gameStats';
import { ChartIcon, UploadIcon } from './photoIcons';
import { RemixContext } from './remixStart';
import { STUDIO_OPEN_PARAM, STUDIO_REMIX_PARAM, STUDIO_START_PARAM, createUrl } from './route';
import { SUBMIT_COPY } from './submissions';
import { FIX_ENTRY, STATE_WORDS, rowLine, stateOf } from './Create';

/**
 * v2.0 step 27 (`nurvkrq`): the Create tab's root (`/?create=1`), the model in `rootGames.ts`. Your games first (Lite and
 * Studio together, each a small row with where it stands and its plays and hold rate once the server counted them, and a ⋯
 * that opens the same game in Studio); then the starters and Lite's templates; then two liked games to remix (behind the
 * catalog gate: the app gives `RemixContext` only there); Submit a game last. No pink on the screen: New game is a ghost
 * here (the tab bar's plus is ink while the tab shows).
 */
export interface CreateRootProps {
  store: CreationsStore;
  /** A v1 Lite game's row: its editor (the form). */
  onOpenLite: (id: string) => void;
  /** v2.0 step 28: a Lite game on a deck (a Studio draft marked `lite`): its three questions. */
  onOpenLiteDeck: (id: string) => void;
  /** v2.0 step 30: Settings' "Open my games in Studio": a Lite game's row opens Studio's world on the same game instead. */
  openInStudio?: boolean;
  /** A Studio game's row and ⋯: that game in Studio's world. */
  onOpenStudio: (id: string) => void;
  /** A Lite game's ⋯: Studio opens a copy of it (v2.0 step 14a: the Lite game stays as it is). */
  onLiteToStudio: (id: string) => void;
  onStats: (id: string) => void;
  /** New game: v2.0 step 28's three questions on a fresh game (the Run starter). */
  onNew: () => void;
  /** v2.0 step 28: the classic v1 templates (Pick a template), a plain door under New game. */
  onClassic: () => void;
  /** A starter deck: the creator's own copy, in Lite's three questions (v2.0 step 28). */
  onStarter: (starter: RootStarter) => void;
  onSubmit: () => void;
  now: () => number;
  /** A way back from the root (its name); with `onBack`. The app passes none (the root is the + Create tab's). */
  backLabel?: string;
  onBack?: () => void;
  /** The games the app loaded (the catalog, the gated decks, published creator games): where the liked games are found. */
  games?: readonly CatalogEntry[];
  /** Without `games`: how to read them (the catalog index the feed reads), asked only behind the gate and with a like or a save. */
  loadGames?: () => Promise<readonly CatalogEntry[]>;
  /** Where this player's likes and saves are (the app's store by default). */
  reactions?: ReactionsStore;
  /** The creator's numbers (the server's; null: none here). */
  stats?: StatsSource | null;
  /** Whether to ask for them (an account; the dev stand-in): a guest's request would only be refused. */
  statsWanted?: boolean;
  /** Studio's games on this device (read from its record by default; tests pass their own). */
  studioGames?: () => StudioGameRow[];
  /** The gated catalog's decks (the loops among them), none with the gate off (tests pass their own). */
  decks?: () => Promise<readonly CatalogV2Deck[]>;
}

/** A plain left click (not a new tab or window): the screens move in place. */
const plainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
const inPlace = (event: MouseEvent, act: () => void) => {
  if (!plainClick(event)) return;
  event.preventDefault();
  act();
};

/** The games the feed reads (the catalog, behind the gate its decks, the published creator games). */
const loadCatalogGames = (): Promise<readonly CatalogEntry[]> => loadCatalogIndex().then((index) => index.games);

const reactionKey = (store: ReactionsStore): string => `${store.list('like').map((e) => e.game).join('\n')}\t${store.list('save').map((e) => e.game).join('\n')}`;
const split = (part: string | undefined): string[] => (part ? part.split('\n').filter(Boolean) : []);

const studioHref = (param: string, value: string): string => {
  const url = createUrl({ kind: 'studio' }, window.location.href);
  url.searchParams.set(param, value);
  return url.toString();
};

export function CreateRoot({ backLabel, onBack, store, onOpenLite, onOpenLiteDeck, openInStudio = false, onOpenStudio, onLiteToStudio, onStats, onNew, onClassic, onStarter, onSubmit, now, games: gamesProp, loadGames = loadCatalogGames, reactions, stats, statsWanted = false, studioGames = readStudioGames, decks = catalogDecks }: CreateRootProps) {
  const titleId = useId();
  const yoursId = useId();
  const startId = useId();
  const remixId = useId();
  const submitId = useId();
  const remix = useContext(RemixContext);
  const today = now();
  const lite = store.list();
  const [studio] = useState(studioGames);
  const mine = useMemo(() => yourGames(lite, studio), [lite, studio]);

  // The figures: the creator's own games' numbers over the last 28 days, once (a failure leaves the rows as they were).
  const [figures, setFigures] = useState<ReadonlyMap<string, GameStats>>(new Map());
  useEffect(() => {
    if (!stats || !statsWanted) return;
    let live = true;
    stats
      .all()
      .then((rows) => live && setFigures(new Map(rows.filter((r) => r.days === STATS_DEFAULT_WINDOW).map((r) => [r.game, r]))))
      .catch(() => undefined);
    return () => void (live = false);
  }, [stats, statsWanted]);

  // The starters: the Run fixture now, the loops once the gated catalog's index is in.
  const [catalog, setCatalog] = useState<readonly CatalogV2Deck[]>([]);
  useEffect(() => {
    let live = true;
    void decks().then((list) => live && setCatalog(list));
    return () => void (live = false);
  }, [decks]);
  const starters = useMemo(() => rootStarters(catalog), [catalog]);

  // Remix one you liked: the likes (then the saves) followed live, the games the app loaded, never one's own.
  const reactionStore = reactions ?? appReactions();
  const reacted = useSyncExternalStore(reactionStore.subscribe, () => reactionKey(reactionStore), () => reactionKey(reactionStore));
  const anyReaction = reacted.trim() !== '';
  const [loaded, setLoaded] = useState<readonly CatalogEntry[] | null>(null);
  useEffect(() => {
    if (!remix || gamesProp || !anyReaction || loaded) return;
    let live = true;
    loadGames()
      .then((list) => live && setLoaded(list))
      .catch(() => undefined);
    return () => void (live = false);
  }, [remix, gamesProp, anyReaction, loaded, loadGames]);
  const games = gamesProp ?? loaded;
  const picks = useMemo(() => {
    if (!remix) return [];
    const [likes, saves] = reacted.split('\t');
    return remixPicks(games ?? [], split(likes), split(saves), new Set(mine.map((g) => g.id)));
  }, [remix, reacted, games, mine]);

  const [menu, setMenu] = useState<string | null>(null);
  const hasGames = mine.length > 0;

  const yours = hasGames ? (
    <section className="create__games" aria-labelledby={yoursId} data-testid="create-yours">
      <h3 className="create__section-title" id={yoursId}>
        {ROOT_COPY.yours}
      </h3>
      <ol className="create__list" role="list" aria-labelledby={yoursId}>
        {mine.map((game) => (
          <GameRow key={game.id} game={game} today={today} stats={figures.get(game.id)} open={menu === game.id} onMenu={(on) => setMenu(on ? game.id : null)} onOpenLite={onOpenLite} onOpenLiteDeck={onOpenLiteDeck} openInStudio={openInStudio} onOpenStudio={onOpenStudio} onLiteToStudio={onLiteToStudio} onStats={onStats} />
        ))}
      </ol>
      {!statsWanted && mine.some((g) => (g.kind === 'lite' ? stateOf(g.creation) !== 'draft' : g.studio.state !== 'draft')) ? <p className="create__hint">{ROOT_COPY.guestFigures}</p> : null}
    </section>
  ) : null;

  return (
    <div className="create__screen">
      {onBack ? <SubBack label={backLabel ?? 'Back'} onBack={onBack} name="Create" /> : null}
      <section className="grid create create--root" aria-labelledby={titleId} data-testid="create" data-games={mine.length}>
        <div className="create__body create__root">
          <div className="grid__head">
            <h2 className="grid__title" id={titleId} tabIndex={-1}>
              {ROOT_COPY.title}
            </h2>
            <p className="grid__line">{ROOT_COPY.line}</p>
          </div>
          {yours}
          <section className={hasGames ? 'create__section create__starters' : 'create__starters create__starters--first'} aria-labelledby={startId} data-testid="create-starters">
            <h3 className="create__section-title" id={startId}>
              {ROOT_COPY.starters}
            </h3>
            <p className="create__hint">{ROOT_COPY.startersLine}</p>
            <ol className="create__list" role="list" aria-labelledby={startId}>
              {starters.map((starter) => (
                <li key={starter.name} className="create__item">
                  <a className="create__row" href={studioHref(STUDIO_START_PARAM, starter.name)} data-testid="root-starter" data-starter={starter.name} onClick={(event) => inPlace(event, () => onStarter(starter))}>
                    <span className="create__row-title">{starter.title}</span>
                    <span className="create__row-line">{starter.kinds}</span>
                    <span className="create__state">Start</span>
                  </a>
                </li>
              ))}
            </ol>
            <p className="create__hint">{ROOT_COPY.lite}</p>
            <button type="button" className="btn btn--ghost create__new" data-testid="create-new" onClick={onNew}>
              <PlusIcon width={20} height={20} />
              {ROOT_COPY.newGame}
            </button>
            {/* v2.0 step 28: the v1 templates stay reachable (a v1 game keeps its form), as a plain link under New game. */}
            <a className="create__classic" href={createUrl({ kind: 'pick' }, window.location.href).toString()} data-testid="create-classic" onClick={(event) => inPlace(event, onClassic)}>
              {ROOT_COPY.classic}
            </a>
          </section>
          {remix ? (
            <section className="create__section create__remix" aria-labelledby={remixId} data-testid="create-remix" data-picks={picks.length}>
              <h3 className="create__section-title" id={remixId}>
                {ROOT_COPY.remix}
              </h3>
              <p className="create__hint">{picks.length ? ROOT_COPY.remixLine : ROOT_COPY.remixNone}</p>
              {picks.length ? (
                <ol className="create__list" role="list" aria-labelledby={remixId}>
                  {picks.map((entry) => (
                    <li key={entry.id} className="create__item">
                      <a className="create__row" href={studioHref(STUDIO_REMIX_PARAM, entry.id)} aria-label={ROOT_COPY.remixLabel(entry.title, entry.creator)} data-testid="remix-pick" data-game={entry.id} onClick={(event) => inPlace(event, () => remix?.open(entry))}>
                        <span className="create__row-title">{entry.title}</span>
                        <span className="create__row-line">by {entry.creator}</span>
                        <span className="create__state create__remix-word">
                          <RemixIcon width={20} height={20} aria-hidden="true" />
                          {ROOT_COPY.remixWord}
                        </span>
                      </a>
                    </li>
                  ))}
                </ol>
              ) : null}
            </section>
          ) : null}
          {/* Step 41: a game made elsewhere (an HTML5 build) is uploaded from Submit a game, which also lists where every submission stands. */}
          <section className="create__section create__elsewhere" aria-labelledby={submitId}>
            <h3 className="create__section-title" id={submitId}>
              {SUBMIT_COPY.entryTitle}
            </h3>
            <p className="create__hint">{SUBMIT_COPY.entryLine}</p>
            <a className="btn btn--ghost create__submit" href={createUrl({ kind: 'submit' }, window.location.href).toString()} data-testid="create-submit" onClick={(event) => inPlace(event, onSubmit)}>
              <UploadIcon width={20} height={20} />
              {SUBMIT_COPY.entry}
            </a>
          </section>
        </div>
      </section>
    </div>
  );
}

interface GameRowProps {
  game: YourGame;
  today: number;
  stats: GameStats | undefined;
  open: boolean;
  onMenu: (open: boolean) => void;
  onOpenLite: (id: string) => void;
  onOpenLiteDeck: (id: string) => void;
  openInStudio: boolean;
  onOpenStudio: (id: string) => void;
  onLiteToStudio: (id: string) => void;
  onStats: (id: string) => void;
}

/** One of Your games: the row (the game's editor), a refused game's Fix, and the ⋯ with Open in Studio and, once published, its stats. */
function GameRow({ game, today, stats, open, onMenu, onOpenLite, onOpenLiteDeck, openInStudio, onOpenStudio, onLiteToStudio, onStats }: GameRowProps) {
  const menuId = useId();
  const isLite = game.kind === 'lite';
  // v2.0 step 28: a Lite game on a deck: its row opens Lite's three questions; its ⋯ the same deck in Studio.
  // (v2.0 step 30: with Settings' "Open my games in Studio" on, the row opens Studio's world on the same game.)
  const liteDeck = game.kind === 'studio' && game.studio.lite === true && !openInStudio;
  const title = isLite ? (typeof game.creation.draft.title === 'string' && game.creation.draft.title.trim() ? game.creation.draft.title : 'Untitled game') : game.studio.title;
  const state = isLite ? stateOf(game.creation) : game.studio.state;
  const word = isLite ? STATE_WORDS[stateOf(game.creation)] : game.studio.remix && game.studio.state === 'draft' ? 'Remix' : STUDIO_STATE_WORDS[game.studio.state];
  const line = isLite ? rowLine(game.creation, getManifest(game.creation.template), today) : studioLine(game.studio, today);
  const figures = figuresLine(stats);
  const published = isLite ? state !== 'draft' && state !== 'refused' : game.studio.state === 'live';
  const editHref = createUrl(isLite ? { kind: 'edit', id: game.id } : liteDeck ? { kind: 'lite', id: game.id, step: 'hero' } : { kind: 'studio-edit', id: game.id }, window.location.href).toString();
  const studioHrefOf = isLite ? studioHref(STUDIO_OPEN_PARAM, game.id) : createUrl({ kind: 'studio-edit', id: game.id }, window.location.href).toString();
  const openRow = () => (isLite ? onOpenLite(game.id) : liteDeck ? onOpenLiteDeck(game.id) : onOpenStudio(game.id));
  const toStudio = () => {
    onMenu(false);
    if (isLite) onLiteToStudio(game.id);
    else onOpenStudio(game.id);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      onMenu(false);
    }
  };
  return (
    <li className="create__item create__item--mine" data-creation={game.id} data-kind={game.kind} data-lite={liteDeck ? 'true' : undefined} data-state={state} onKeyDown={onKey}>
      <a className="create__row" href={editHref} data-testid="creation-row" data-kind={game.kind} onClick={(event) => inPlace(event, openRow)}>
        <span className="create__row-title">{title}</span>
        <span className="create__row-line">{line}</span>
        {figures ? (
          <span className="create__row-figures" data-testid="creation-figures">
            {figures}
          </span>
        ) : null}
        <span className={state === 'draft' ? 'create__state' : 'tag create__state'} data-testid="creation-state">
          {word}
        </span>
      </a>
      {/* v1.2 step 1: a game the checks did not publish: one tap to the editor, where the reason points at the field. */}
      {isLite && state === 'refused' && game.creation.submission?.reason !== 'removed' ? (
        <a className="btn btn--ghost create__fix" href={editHref} aria-label={`${FIX_ENTRY} ${title}`} data-testid="creation-fix" onClick={(event) => inPlace(event, openRow)}>
          {FIX_ENTRY}
        </a>
      ) : null}
      <button type="button" className="create__more-btn" aria-label={ROOT_COPY.more(title)} title={ROOT_COPY.more(title)} aria-expanded={open} aria-controls={menuId} data-testid="creation-more" onClick={() => onMenu(!open)}>
        <MoreIcon width={22} height={22} aria-hidden="true" />
      </button>
      {open ? (
        <div className="create__menu" id={menuId} data-testid="creation-menu" data-kind={game.kind}>
          <p className="create__menu-line">{isLite ? ROOT_COPY.liteToStudio : ROOT_COPY.studioToStudio}</p>
          <div className="create__menu-actions">
            <a className="btn btn--ghost create__menu-btn" href={studioHrefOf} data-testid="creation-studio" onClick={(event) => inPlace(event, toStudio)}>
              {ROOT_COPY.openStudio}
            </a>
            {/* Step 39: a published game's numbers (the server's, for its own creator); since step 27 under the ⋯. */}
            {published ? (
              <a className="btn btn--ghost create__menu-btn create__stats" href={createUrl({ kind: 'stats', id: game.id }, window.location.href).toString()} aria-label={`${ROOT_COPY.stats}: ${title}`} data-testid="creation-stats" onClick={(event) =>
                  inPlace(event, () => {
                    onMenu(false);
                    onStats(game.id);
                  })
                }>
                <ChartIcon width={20} height={20} />
                {ROOT_COPY.stats}
              </a>
            ) : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** A Studio game's line: a refusal's reason, else "Studio: Run → Ask, edited today" (a Lite game on a deck "Lite: Run, edited today"; a remix: "Remix of Frog Hop by kofi, edited today"). */
function studioLine(row: StudioGameRow, today: number): string {
  if (row.state === 'refused' && row.message) return row.message;
  const edited = `edited ${dayLabel(row.updatedAt, today).toLowerCase()}`;
  return row.remix ? `${row.remix}, ${edited}` : `${row.lite ? ROOT_COPY.liteLine(row.kinds) : ROOT_COPY.studioLine(row.kinds)}, ${edited}`;
}

