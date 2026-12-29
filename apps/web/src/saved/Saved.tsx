import { t, tn } from '@sap/shared/i18n';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import { CatalogFailed } from '../catalog/CatalogFailed';
import type { StudioCatalog } from '../catalog/studioGames';
import { useStudioGames } from '../catalog/useStudioGames';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { GamePlayer } from '../grid/GamePlayer';
import { GameTile, gameHref } from '../grid/GameTile';
import { useOpenGame } from '../grid/openGame';
import { perf as appPerf, type Perf } from '../perf/perf';
import {
  appReactions,
  REACTION_KINDS,
  type ReactionEntry,
  type ReactionKind,
  type ReactionsStore,
} from '../social/reactions';
import { useReactions } from '../social/useReactions';
import { appReports, type ReportsStore } from '../moderation/reports';
import { useVisibleGames } from '../moderation/useReports';
import { SubBack } from '../shell/SubBack';

/**
 * Saved (step 29): the player's own list (`/?saved=1`); since v1.1 step 2 the Profile tab's Saved
 * sub-tab (the app hands it the sub-tabs as `strip`, at the top). Afterglow (AfterglowSaved): the head
 * "Saved games" with how many at its right, one muted line, the Saved and Liked chips, then the games
 * saved on a card's rail, newest first, as tall posters two a row (an 18px radius, the title in 800,
 * the creator muted); the Liked chip shows the liked ones. A tap opens the game in the same card and GameHost as the feed (the grid's player:
 * its Back to Saved; Escape and the browser's Back go back too); the list stays behind it with
 * its scroll. Only one game runs: the feed (or the grid) is not mounted while this screen shows. The
 * list is the device's (`social/reactions.ts`): no network, no counts but the player's own.
 *
 * Nothing here is tracked beyond what the opened card tracks itself (its preview, play and rail
 * signals): the screen is not part of the feed's order, so it logs no `impression`.
 */
export const SAVED_PARAM = 'saved';
/** Dev and design-lint builds only: `/?saved=1&seed=<id>` saves that game first (the lint renders a list with a tile). */
export const SAVED_SEED_PARAM = 'seed';
export const SAVED_HREF = `/?${SAVED_PARAM}=1`;
/** The top bar's entry. */
export const SAVED_ENTRY = t('Saved');
export const SAVED_TITLE = t('Saved games');
export const BACK_TO_FEED = t('Back to the feed');
export const BACK_TO_SAVED = t('Back to Saved');
/** The history state key of a game opened from the list: the browser's Back closes it. */
export const SAVED_GAME_STATE = 'sapSavedGame';

export interface SavedFilter {
  kind: ReactionKind;
  label: string;
  /** The list's accessible name. */
  list: string;
}

/** The chips, in order: what was saved first (the screen's name), then what was liked. */
export const SAVED_FILTERS: readonly SavedFilter[] = [
  { kind: 'save', label: t('Saved'), list: t('Saved games') },
  { kind: 'like', label: t('Liked'), list: t('Liked games') },
];

/** The empty states: how to fill the list, said once, without a button that pushes. */
export const SAVED_EMPTY: Record<ReactionKind, { title: string; line: string }> = {
  save: {
    title: t('Nothing saved yet'),
    line: t('Tap Save on a game’s card and it waits here, ready to replay.'),
  },
  like: {
    title: t('No liked games yet'),
    line: t('Tap Like on a game’s card and it shows up here too.'),
  },
};

/** Whether the URL asks for the Saved screen. */
export const savedWanted = (search: string): boolean =>
  new URLSearchParams(search).get(SAVED_PARAM) === '1';

/** How many, at the head's right. */
export const savedCount = (count: number): string => tn(count, '1 game', '{n} games');

/** The line under the head: how many, and the order. */
export function savedLine(kind: ReactionKind, count: number): string {
  return kind === 'save' ? tn(count, 'One game you saved.', '{n} games you saved, newest first.') : tn(count, 'One game you liked.', '{n} games you liked, newest first.');
}

/** The catalog games of a reaction list, in its order (newest first); ids no longer in the catalog are left out. */
export function savedGames(
  list: readonly ReactionEntry[],
  games: readonly CatalogEntry[],
): CatalogEntry[] {
  const byId = new Map(games.map((game) => [game.id, game]));
  return list
    .map((item) => byId.get(item.game))
    .filter((game): game is CatalogEntry => game !== undefined);
}

export interface SavedProps {
  /** A way back's name ("Back to your profile"); with `onBack`. v1.1 step 2: the app passes none (Saved is a sub-tab of the Profile tab). */
  backLabel?: string;
  /** A way back (a small round chevron at the top); none without it. */
  onBack?: () => void;
  /** v1.1 step 2: the row at the top of the screen (the Profile tab's sub-tabs, Played and Saved), in the old bar's place. */
  strip?: ReactNode;
  /** The catalog as published (tests, or what the app loaded); loaded from `/catalog/index.json` without it. */
  games?: CatalogEntry[];
  reactions?: ReactionsStore;
  events?: Tracker;
  perf?: Perf;
  gamesOrigin?: string;
  /** The app holds the open game still (the Sign in sheet is over it). */
  paused?: boolean;
  /** The chip on screen first; Saved by default. */
  initialFilter?: ReactionKind;
  /** Step 32: the games reported on this device are left out (an open one closes); the app's store by default. */
  reports?: ReportsStore;
  /** The merge with mMiner: where a saved or liked Studio game the catalog does not carry is fetched by id; the app's by default (`null`: none). */
  studio?: StudioCatalog | null;
}

type Lookup =
  | { status: 'loading' }
  | { status: 'failed'; message: string }
  | { status: 'found'; games: CatalogEntry[] };

export function Saved({ games, studio, ...rest }: SavedProps) {
  const [lookup, setLookup] = useState<Lookup>(() =>
    games ? { status: 'found', games } : { status: 'loading' },
  );
  const [tries, setTries] = useState(0);
  // The merge with mMiner: a saved or liked Studio game older than the newest the catalog carries still lists.
  const reactions = useReactions(rest.reactions ?? appReactions());
  const named = REACTION_KINDS.flatMap((kind) => reactions.list(kind).map((item) => item.game));
  const listed = useStudioGames(lookup.status === 'found' ? lookup.games : null, named, studio);

  useEffect(() => {
    if (games) {
      setLookup({ status: 'found', games });
      return;
    }
    const controller = new AbortController();
    loadCatalogIndex(controller.signal)
      .then((index) => setLookup({ status: 'found', games: index.games }))
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setLookup({
          status: 'failed',
          message: reason instanceof Error ? reason.message : String(reason),
        });
      });
    return () => controller.abort();
  }, [games, tries]);

  if (lookup.status === 'loading') return <p className="feed__note">{t('Finding your games')}</p>;
  if (lookup.status === 'failed') {
    return (
      <CatalogFailed
        message={lookup.message}
        onAgain={() => {
          setLookup({ status: 'loading' });
          setTries((n) => n + 1);
        }}
      />
    );
  }
  return <SavedList games={listed ?? lookup.games} {...rest} />;
}

export interface SavedListProps extends Omit<SavedProps, 'games' | 'studio'> {
  games: CatalogEntry[];
}

/** The list over a loaded catalog, and the player over it when a tile is open. */
export function SavedList({
  games: published,
  reports,
  backLabel,
  onBack,
  strip,
  reactions: reactionsProp,
  events: eventsProp,
  perf = appPerf,
  gamesOrigin,
  paused = false,
  initialFilter = 'save',
}: SavedListProps) {
  // Step 32: a game reported on this device is left out of the list (and an open one closes).
  const games = useVisibleGames(published, reports ?? appReports());
  const reactions = useReactions(reactionsProp ?? appReactions());
  const events = eventsProp ?? appEvents();
  const titleId = useId();
  const firstChip = useRef<HTMLButtonElement>(null);
  const [filter, setFilter] = useState<ReactionKind>(initialFilter);
  const { openId, open, back } = useOpenGame(
    SAVED_GAME_STATE,
    '[data-testid="saved-player"] .card__play',
  );
  const listed = savedGames(reactions.list(filter), games);
  // Looked up in the whole catalog: a game un-saved from its own card stays open until Back.
  const opened = openId === null ? null : (games.find((game) => game.id === openId) ?? null);
  const shown = SAVED_FILTERS.find((f) => f.kind === filter) ?? SAVED_FILTERS[0]!;
  const empty = SAVED_EMPTY[filter];

  // An event about a catalog game gets its template from here.
  useEffect(() => {
    events.knowGames(games);
  }, [events, games]);

  // The screen opens on its first chip, so the keyboard starts at the list's controls.
  useEffect(() => {
    firstChip.current?.focus({ preventScroll: true });
  }, []);

  // Step 32: the open game was reported from its card: it is hidden now, so the player closes.
  useEffect(() => {
    if (openId !== null && opened === null) back();
  }, [openId, opened, back]);

  return (
    <div className="saved-home" data-testid="saved-home" data-open={opened ? 'true' : undefined}>
      <div
        className={opened ? 'saved__screen saved__screen--behind' : 'saved__screen'}
        inert={opened !== null}
      >
        {strip ?? (onBack ? <SubBack label={backLabel ?? SAVED_ENTRY} onBack={onBack} name={SAVED_ENTRY} /> : null)}
        <section
          className="grid saved"
          aria-labelledby={titleId}
          data-testid="saved"
          data-filter={filter}
        >
          <div className="saved__body">
            <div className="grid__head saved__head">
              <div className="saved__title-row">
                <h2 className="grid__title" id={titleId}>
                  {SAVED_TITLE}
                </h2>
                {listed.length ? (
                  <span className="saved__count" data-testid="saved-count">
                    {savedCount(listed.length)}
                  </span>
                ) : null}
              </div>
              <p className="grid__line" data-testid="saved-line">
                {listed.length
                  ? savedLine(filter, listed.length)
                  : t('Your games, kept on this device.')}
              </p>
            </div>
            <div className="saved__filters" role="group" aria-label={t('Show')}>
              {SAVED_FILTERS.map(({ kind, label }, i) => (
                <button
                  key={kind}
                  ref={i === 0 ? firstChip : undefined}
                  type="button"
                  className="chip saved__filter"
                  aria-pressed={filter === kind}
                  data-filter={kind}
                  onClick={() => setFilter(kind)}
                >
                  {label}
                </button>
              ))}
            </div>
            {listed.length ? (
              <ol className="grid__list" role="list" aria-label={shown.list}>
                {listed.map((entry, i) => (
                  <li key={entry.id} className="grid__item" data-index={i} data-game={entry.id}>
                    <GameTile
                      entry={entry}
                      href={gameHref(entry.id)}
                      eager={i < 6}
                      onOpen={(game, tile) => open(game.id, tile)}
                    />
                  </li>
                ))}
              </ol>
            ) : (
              <div className="saved__empty diecut" data-testid="saved-empty">
                <h3 className="saved__empty-title">{empty.title}</h3>
                <p className="saved__empty-line">{empty.line}</p>
              </div>
            )}
          </div>
        </section>
      </div>
      {opened ? (
        <GamePlayer
          entry={opened}
          backLabel={BACK_TO_SAVED}
          onBack={back}
          testId="saved-player"
          perf={perf}
          events={events}
          reactions={reactions}
          gamesOrigin={gamesOrigin}
          paused={paused}
        />
      ) : null}
    </div>
  );
}
