import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { loadCatalogIndex, previewUrl, type CatalogEntry } from '../catalog/catalog';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { ChevronIcon } from '../feed/icons';
import { GamePlayer } from '../grid/GamePlayer';
import { GameTile, gameHref, isPlainClick } from '../grid/GameTile';
import { useOpenGame } from '../grid/openGame';
import { perf as appPerf, type Perf } from '../perf/perf';
import { appReactions, REACTION_KINDS, type ReactionsStore } from '../social/reactions';
import { useReactions } from '../social/useReactions';
import { appHistory, type HistoryStore, type PlayRecord } from './history';
import { useHistory } from './useHistory';

/**
 * Profile (step 30): the player's own page, reached from the top bar's Profile entry (`/?profile=1`).
 * Private by default and local-first: everything on it is this device's play history
 * (`profile/history.ts`), shown to the player only, and nothing leaves the device until the account
 * steps (23, 24). No name and no avatar: a guest has none, and nothing about the player is shown to
 * anyone else. On it: a line saying so with the Sign in that used to sit in the top bar, three
 * numbers counted from the history (games tried, time played, personal bests), the personal bests as
 * the grid's poster tiles (best score, when it was set), the recent games newest first, and "Clear my
 * history" behind a confirmation, which wipes this device's history, likes and saves. A tap on a game
 * opens it in the grid's player (the same card and GameHost) with Back to your profile; Escape and the
 * browser's Back go back too. Only one game runs: the home is not mounted while this screen shows.
 *
 * Nothing here is tracked beyond what the opened card tracks itself; the screen is not part of the
 * feed's order, so it logs no `impression`.
 */
export const PROFILE_PARAM = 'profile';
/** Dev and design-lint builds only: `/?profile=1&seed=<id>` records a run of that game first (the lint renders a filled profile). */
export const PROFILE_SEED_PARAM = 'seed';
export const PROFILE_HREF = `/?${PROFILE_PARAM}=1`;
/** The top bar's entry. */
export const PROFILE_ENTRY = 'Profile';
export const PROFILE_TITLE = 'Your profile';
/** The header's line: honest about where the history lives, no nagging. */
export const PROFILE_PRIVATE = 'Private, and kept on this device until you sign in.';
export const BACK_TO_PROFILE = 'Back to your profile';
/** The history state key of a game opened from the profile: the browser's Back closes it. */
export const PROFILE_GAME_STATE = 'sapProfileGame';
export const PROFILE_BESTS = 'Personal bests';
export const PROFILE_RECENT = 'Recent games';
export const PROFILE_EMPTY = {
  title: 'No games played yet',
  line: 'Play any game and it shows up here, with your best score.',
};
export const CLEAR_HISTORY = 'Clear my history';
export const CLEAR_CONFIRM = {
  title: 'Clear this device’s history?',
  line: 'Your played games, best scores, likes and saves go from this device. This can’t be undone.',
  yes: 'Clear it',
  no: 'Keep it',
};
/** Said (politely, to assistive tech) once the history is gone. */
export const CLEARED = 'Your history is cleared from this device.';

const DAY_MS = 86_400_000;

/** Whether the URL asks for the profile. */
export const profileWanted = (search: string): boolean => new URLSearchParams(search).get(PROFILE_PARAM) === '1';

/** Time played as the profile says it: seconds under a minute, then minutes, then hours and minutes. */
export function playTimeLabel(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const minutes = Math.floor(s / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** How many runs, in words. */
export const playsLabel = (plays: number): string => (plays === 1 ? 'Played once' : `Played ${plays} times`);

const startOfDay = (t: number): number => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** A day as the profile says it: Today, Yesterday, else the date (with the year when it is not this one). */
export function dayLabel(at: number, now: number = Date.now(), locale?: string): string {
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).format(at);
}

const isoDay = (at: number): string => new Date(at).toISOString();

/** The history's games that are in the catalog, in the history's order, with their entries; the rest (a game since removed) are left out. */
export function profileGames(records: readonly PlayRecord[], games: readonly CatalogEntry[]): { entry: CatalogEntry; record: PlayRecord }[] {
  const byId = new Map(games.map((game) => [game.id, game]));
  return records.flatMap((record) => {
    const entry = byId.get(record.game);
    return entry ? [{ entry, record }] : [];
  });
}

export interface ProfileProps {
  /** The bar's way back home ("Back to the feed" or "Back to the grid"). */
  backLabel: string;
  /** Leaves the screen for the guest's home. */
  onBack: () => void;
  /** Opens the Sign in sheet (the app's; absent: no Sign in on the screen). */
  onSignIn?: () => void;
  /** The catalog as published (tests, or what the app loaded); loaded from `/catalog/index.json` without it. */
  games?: CatalogEntry[];
  history?: HistoryStore;
  reactions?: ReactionsStore;
  events?: Tracker;
  perf?: Perf;
  debug?: boolean;
  gamesOrigin?: string;
  /** The app holds the open game still (the Sign in sheet is over it). */
  paused?: boolean;
  /** The clock the dates are read against (tests). */
  now?: () => number;
}

type Lookup = { status: 'loading' } | { status: 'failed'; message: string } | { status: 'found'; games: CatalogEntry[] };

export function Profile({ games, ...rest }: ProfileProps) {
  const [lookup, setLookup] = useState<Lookup>(() => (games ? { status: 'found', games } : { status: 'loading' }));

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
        setLookup({ status: 'failed', message: reason instanceof Error ? reason.message : String(reason) });
      });
    return () => controller.abort();
  }, [games]);

  if (lookup.status === 'loading') return <p className="feed__note">Finding your games</p>;
  if (lookup.status === 'failed') {
    return (
      <p className="feed__note" role="alert">
        The catalog could not be read: {lookup.message}
      </p>
    );
  }
  return <ProfileView games={lookup.games} {...rest} />;
}

export interface ProfileViewProps extends Omit<ProfileProps, 'games'> {
  games: CatalogEntry[];
}

/** The profile over a loaded catalog, and the player over it when a game is open. */
export function ProfileView({ games, backLabel, onBack, onSignIn, history: historyProp, reactions: reactionsProp, events: eventsProp, perf = appPerf, debug = false, gamesOrigin, paused = false, now = Date.now }: ProfileViewProps) {
  const history = useHistory(historyProp ?? appHistory());
  const reactions = useReactions(reactionsProp ?? appReactions());
  const events = eventsProp ?? appEvents();
  const titleId = useId();
  const bestsId = useId();
  const recentId = useId();
  const confirmId = useId();
  const [confirming, setConfirming] = useState(false);
  const [cleared, setCleared] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  const confirmBox = useRef<HTMLDivElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const { openId, open, back } = useOpenGame(PROFILE_GAME_STATE, '[data-testid="profile-player"] .card__play');
  const opened = openId === null ? null : (games.find((game) => game.id === openId) ?? null);
  const today = now();
  const stats = history.stats();
  const recent = profileGames(history.list(), games);
  const bests = profileGames(history.bests(), games);
  const reacted = REACTION_KINDS.some((kind) => reactions.list(kind).length > 0);
  const empty = stats.games === 0;

  // An event about a catalog game gets its template from here.
  useEffect(() => {
    events.knowGames(games);
  }, [events, games]);

  // The confirmation opens in view (it sits at the foot of the list), on its safe answer.
  useEffect(() => {
    if (!confirming) return;
    confirmBox.current?.scrollIntoView?.({ block: 'nearest' });
    keep.current?.focus({ preventScroll: true });
  }, [confirming]);

  const cancel = () => {
    setConfirming(false);
    // Back to the control that asked, once it is in the DOM again.
    requestAnimationFrame(() => clearButton.current?.focus({ preventScroll: true }));
  };
  const clear = () => {
    history.clear();
    reactions.clear();
    setConfirming(false);
    setCleared(true);
    // The control that asked is gone with the history: the screen's head takes the focus.
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  };
  const onConfirmKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    cancel();
  };

  return (
    <div className="profile-home" data-testid="profile-home" data-open={opened ? 'true' : undefined}>
      <div className={opened ? 'profile__screen profile__screen--behind' : 'profile__screen'} inert={opened !== null}>
        <nav className="grid-player__bar" aria-label={PROFILE_ENTRY}>
          <button type="button" className="btn btn--ghost grid-player__back" onClick={onBack}>
            <ChevronIcon width={20} height={20} />
            {backLabel}
          </button>
        </nav>
        <section className="grid profile" aria-labelledby={titleId} data-testid="profile" data-empty={empty ? 'true' : undefined}>
          <div className="profile__body">
            <div className="grid__head profile__head">
              <h2 ref={title} className="grid__title" id={titleId} tabIndex={-1}>
                {PROFILE_TITLE}
              </h2>
              <div className="profile__private">
                <p className="grid__line" data-testid="profile-private">
                  {PROFILE_PRIVATE}
                </p>
                {onSignIn ? (
                  <button type="button" className="btn btn--ghost profile__sign-in" aria-haspopup="dialog" onClick={onSignIn}>
                    Sign in
                  </button>
                ) : null}
              </div>
            </div>

            {empty ? (
              <div className="profile__empty diecut" data-testid="profile-empty">
                <h3 className="profile__empty-title">{PROFILE_EMPTY.title}</h3>
                <p className="profile__empty-line">{PROFILE_EMPTY.line}</p>
              </div>
            ) : (
              <>
                <dl className="profile__stats diecut" data-testid="profile-stats">
                  <div className="profile__stat" data-stat="games">
                    <dt>{stats.games === 1 ? 'game tried' : 'games tried'}</dt>
                    <dd>{stats.games}</dd>
                  </div>
                  <div className="profile__stat" data-stat="time">
                    <dt>played</dt>
                    <dd>{playTimeLabel(stats.seconds)}</dd>
                  </div>
                  <div className="profile__stat" data-stat="bests">
                    <dt>{stats.bests === 1 ? 'personal best' : 'personal bests'}</dt>
                    <dd>{stats.bests}</dd>
                  </div>
                </dl>

                {bests.length ? (
                  <section className="profile__section" aria-labelledby={bestsId} data-testid="profile-bests">
                    <h3 className="profile__section-title" id={bestsId}>
                      {PROFILE_BESTS}
                    </h3>
                    <ol className="grid__list" role="list" aria-labelledby={bestsId}>
                      {bests.map(({ entry, record }, i) => (
                        <li key={entry.id} className="grid__item" data-index={i} data-game={entry.id}>
                          <GameTile
                            entry={entry}
                            href={gameHref(entry.id)}
                            eager={i < 4}
                            onOpen={(game, tile) => open(game.id, tile)}
                            detail={
                              <>
                                <span className="tile__best" data-testid="best-score">
                                  Best <strong>{record.best?.score}</strong>
                                </span>
                                <time className="tile__when" dateTime={isoDay(record.best?.at ?? record.last)}>
                                  {dayLabel(record.best?.at ?? record.last, today)}
                                </time>
                              </>
                            }
                          />
                        </li>
                      ))}
                    </ol>
                  </section>
                ) : null}

                <section className="profile__section" aria-labelledby={recentId} data-testid="profile-recent">
                  <h3 className="profile__section-title" id={recentId}>
                    {PROFILE_RECENT}
                  </h3>
                  <ol className="profile__history" role="list" aria-labelledby={recentId}>
                    {recent.map(({ entry, record }, i) => (
                      <li key={entry.id} className="profile__row-item" data-game={entry.id}>
                        <HistoryRow entry={entry} record={record} today={today} eager={i < 4 && bests.length === 0} onOpen={(row) => open(entry.id, row)} />
                      </li>
                    ))}
                  </ol>
                </section>
              </>
            )}

            {empty && !reacted ? null : confirming ? (
              <div ref={confirmBox} className="profile__confirm diecut" role="group" aria-labelledby={confirmId} data-testid="profile-confirm" onKeyDown={onConfirmKey}>
                <h3 className="profile__confirm-title" id={confirmId}>
                  {CLEAR_CONFIRM.title}
                </h3>
                <p className="profile__confirm-line">{CLEAR_CONFIRM.line}</p>
                <div className="profile__confirm-actions">
                  <button ref={keep} type="button" className="btn btn--ghost" onClick={cancel}>
                    {CLEAR_CONFIRM.no}
                  </button>
                  <button type="button" className="btn btn--ghost profile__clear-yes" onClick={clear}>
                    {CLEAR_CONFIRM.yes}
                  </button>
                </div>
              </div>
            ) : (
              <div className="profile__clear">
                <button ref={clearButton} type="button" className="btn btn--ghost" onClick={() => setConfirming(true)}>
                  {CLEAR_HISTORY}
                </button>
              </div>
            )}
            <p className="visually-hidden" aria-live="polite" data-testid="profile-cleared">
              {cleared && empty ? CLEARED : ''}
            </p>
          </div>
        </section>
      </div>
      {opened ? (
        <GamePlayer
          entry={opened}
          backLabel={BACK_TO_PROFILE}
          onBack={back}
          testId="profile-player"
          perf={perf}
          events={events}
          reactions={reactions}
          history={history}
          debug={debug}
          gamesOrigin={gamesOrigin}
          paused={paused}
        />
      ) : null}
    </div>
  );
}

interface HistoryRowProps {
  entry: CatalogEntry;
  record: PlayRecord;
  today: number;
  /** The poster loads eagerly (the first rows, when no tiles come before them). */
  eager?: boolean;
  onOpen: (row: HTMLAnchorElement) => void;
}

/** One game of the recent list: a small poster, the title, how often and how long, the day; the whole row is the link. */
function HistoryRow({ entry, record, today, eager = false, onOpen }: HistoryRowProps) {
  const [posterFailed, setPosterFailed] = useState(false);
  const poster = posterFailed ? undefined : previewUrl(entry, entry.preview?.poster);
  return (
    <a
      className="profile__row"
      href={gameHref(entry.id)}
      data-testid="history-row"
      onClick={(event) => {
        if (!isPlainClick(event)) return; // a new tab or window opens the link itself
        event.preventDefault();
        onOpen(event.currentTarget);
      }}
    >
      {poster ? (
        <img className="profile__thumb" src={poster} alt="" decoding="async" loading={eager ? 'eager' : 'lazy'} draggable={false} onError={() => setPosterFailed(true)} />
      ) : (
        <span className="profile__thumb profile__thumb--none" aria-hidden="true" />
      )}
      <span className="profile__row-text">
        <span className="profile__row-title">{entry.title}</span>
        <span className="profile__row-line">
          {playsLabel(record.plays)}, {playTimeLabel(record.seconds)}
        </span>
      </span>
      <time className="profile__row-when" dateTime={isoDay(record.last)}>
        {dayLabel(record.last, today)}
      </time>
    </a>
  );
}
