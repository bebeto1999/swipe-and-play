import { useContext, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import type { Challenge } from '@sap/shared';
import { loadCatalogIndex, previewUrl, type CatalogEntry } from '../catalog/catalog';
import { mediaCrossOrigin } from '../media/media';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { CREATE_ENTRY, CREATE_HREF } from '../create/route';
import { PlusIcon, SlidersIcon } from '../feed/icons';
import { SubBack } from '../shell/SubBack';
import { appReports, type ReportsStore } from '../moderation/reports';
import { useVisibleGames } from '../moderation/useReports';
import { SETTINGS_ENTRY, SETTINGS_HREF } from '../settings/Settings';
import { CHANGE_MOODS, TASTE_HREF } from '../welcome/Welcome';
import { GamePlayer } from '../grid/GamePlayer';
import { GameTile, gameHref, isPlainClick } from '../grid/GameTile';
import { useOpenGame } from '../grid/openGame';
import { perf as appPerf, type Perf } from '../perf/perf';
import { CHALLENGE_SHORT, canChallenge, challengeBestLabel, formatScore, sendChallenge } from '../social/challengeLink';
import { appChallenges, receivedOutcome, type ChallengeRecord, type ChallengesStore } from '../social/challenges';
import { appReactions, REACTION_KINDS, type ReactionsStore } from '../social/reactions';
import { browserShareEnv, type ShareEnv } from '../social/share';
import { useChallenges } from '../social/useChallenges';
import { useReactions } from '../social/useReactions';
import { useShareNote } from '../social/useShareNote';
import type { Accounts } from '../identity/account';
import { appAccounts } from '../identity/appAccounts';
import { useAccount } from '../identity/useAccount';
import { Avatar } from '../identity/Avatar';
import { CreatorContext, creatorHref } from '../social/CreatorLine';
import { appHistory, type HistoryStore, type PlayRecord } from './history';
import { useHistory } from './useHistory';

/**
 * Profile (step 30): the player's own page (`/?profile=1`); since v1.1 step 2 the root of the tab bar's
 * Profile tab, its Played sub-tab beside Saved (the app hands the sub-tabs in as `strip`), Settings an
 * entry on it.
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
 * Step 31: a best of a game that keeps score has a Challenge pill under its tile (the result sticker's
 * send: a challenge link with that score, the note at the foot of the screen), and the Challenges list
 * shows the challenges sent from and opened on this device, newest first (a received one with how the
 * player stands against it; a row opens its game with the target on the card). Clear my history takes
 * the challenges too.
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
/** Step 31: the challenges sent from and opened on this device. */
export const PROFILE_CHALLENGES = 'Challenges';
export const PROFILE_EMPTY = {
  title: 'No games played yet',
  line: 'Play any game and it shows up here, with your best score.',
};
export const CLEAR_HISTORY = 'Clear my history';
export const CLEAR_CONFIRM = {
  title: 'Clear this device’s history?',
  line: 'Your played games, best scores, challenges, likes and saves go from this device. This can’t be undone.',
  yes: 'Clear it',
  no: 'Keep it',
};
/** Said (politely, to assistive tech) once the history is gone. */
export const CLEARED = 'Your history is cleared from this device.';

/** Step 24: the header's line for an account: its first name or nothing (never the email). */
export const accountLine = (name?: string): string => (name ? `Signed in as ${name}. Your games are saved to your account.` : 'Signed in. Your games are saved to your account.');
export const SIGN_OUT = 'Sign out';
/** v1.1 step 3: the signed-in profile's creator identity row. */
export const PICK_HANDLE = 'Pick a handle';
export const EDIT_HANDLE = 'Edit';
export const NO_HANDLE_LINE = 'No handle yet: pick one to show your games as yours.';
export const CREATOR_PAGE_LINK = 'Your creator page';
export const SIGNING_OUT = 'Signing out';
/** Step 24: Clear my history for an account reaches every device of it. */
export const CLEAR_CONFIRM_ACCOUNT_LINE = 'Your played games, best scores, challenges, likes and saves go from your account, on every device. This can’t be undone.';
export const DELETE_MY_DATA = 'Delete my data';
export const DELETE_CONFIRM = {
  title: 'Delete your data?',
  line: 'Your account’s games, bests, likes, saves, challenges and play events are deleted from our server and this device, and you’re signed out. This can’t be undone.',
  yes: 'Delete my data',
  no: 'Keep it',
};
export const DELETING = 'Deleting your data';
export const DELETE_FAILED = 'Couldn’t delete your data. Check your connection and try again.';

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

/**
 * A challenge's row line (step 31): a received one with how the player did against it, a sent one with
 * its score (what the friend did is on the friend's device: the server could tell, after step 23).
 */
export function challengeLine(record: ChallengeRecord): string {
  const target = formatScore(record.target);
  if (record.kind === 'sent') return `Your ${target}, sent to a friend`;
  const theirs = `A friend’s ${target}`;
  const outcome = receivedOutcome(record);
  if (outcome === null || record.best === undefined) return `${theirs}, not played yet`;
  if (outcome === 'beat') return `${theirs}, beaten with ${formatScore(record.best)}`;
  if (outcome === 'tied') return `${theirs}, tied`;
  return `${theirs}, your best ${formatScore(record.best)}`;
}

/** The challenges whose games are in the catalog, in the store's order (newest first), with their entries. */
export function profileChallenges(records: readonly ChallengeRecord[], games: readonly CatalogEntry[]): { entry: CatalogEntry; record: ChallengeRecord }[] {
  const byId = new Map(games.map((game) => [game.id, game]));
  return records.flatMap((record) => {
    const entry = byId.get(record.game);
    return entry ? [{ entry, record }] : [];
  });
}

/** The history's games that are in the catalog, in the history's order, with their entries; the rest (a game since removed) are left out. */
export function profileGames(records: readonly PlayRecord[], games: readonly CatalogEntry[]): { entry: CatalogEntry; record: PlayRecord }[] {
  const byId = new Map(games.map((game) => [game.id, game]));
  return records.flatMap((record) => {
    const entry = byId.get(record.game);
    return entry ? [{ entry, record }] : [];
  });
}

export interface ProfileProps {
  /** A way back's name; with `onBack`. v1.1 step 2: the app passes none (the profile is the Profile tab's root). */
  backLabel?: string;
  /** A way back (a small round chevron at the top); none without it. */
  onBack?: () => void;
  /** v1.1 step 2: the row at the top of the screen (the Profile tab's sub-tabs, Played and Saved), in the old bar's place. */
  strip?: ReactNode;
  /** Opens the Sign in sheet (the app's; absent: no Sign in on the screen). */
  onSignIn?: () => void;
  /**
   * Step 32: the Settings pill beside Sign in, a link to `/?settings=1` (absent: none); the app opens
   * the screen in place on a plain click (`preventDefault`), a new tab opens the link.
   */
  onSettings?: (event: MouseEvent<HTMLAnchorElement>) => void;
  /**
   * v1.1 step 5: "Change your moods" beside Settings (the welcome's link of step 20 moved here), a link to
   * `/?taste=1`: the app opens the feed with the mood card at its top on a plain click. Absent: none.
   */
  onMoods?: (event: MouseEvent<HTMLAnchorElement>) => void;
  /** Step 35: the Create pill (the game editor), beside Settings; absent without it. */
  onCreate?: (event: MouseEvent<HTMLAnchorElement>) => void;
  /** v1.1 step 3: opens the handle and avatar sheet (the app's); a signed-in profile shows its row only with it. */
  onIdentity?: () => void;
  /** Step 32: the games reported on this device are left out; the app's store by default. */
  reports?: ReportsStore;
  /** The catalog as published (tests, or what the app loaded); loaded from `/catalog/index.json` without it. */
  games?: CatalogEntry[];
  history?: HistoryStore;
  reactions?: ReactionsStore;
  /** The challenges sent and received (step 31); the app's store by default. */
  challenges?: ChallengesStore;
  /** The browser's share and copy abilities for a best's Challenge (step 31); the page's own by default (tests). */
  share?: ShareEnv;
  events?: Tracker;
  perf?: Perf;
  debug?: boolean;
  gamesOrigin?: string;
  /** The app holds the open game still (the Sign in sheet is over it). */
  paused?: boolean;
  /** The clock the dates are read against (tests). */
  now?: () => number;
  /** Step 24: the accounts (signed in: the first name, Sign out, Delete my data); the app's by default. */
  accounts?: Accounts;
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
export function ProfileView({ games: published, backLabel, onBack, strip, onSignIn, onSettings, onMoods, onCreate, onIdentity, reports, history: historyProp, reactions: reactionsProp, challenges: challengesProp, share, events: eventsProp, perf = appPerf, debug = false, gamesOrigin, paused = false, now = Date.now, accounts: accountsProp }: ProfileViewProps) {
  // Step 24: signed in, the header greets the account by its first name (or not at all) and offers Sign out.
  const accounts = useAccount(accountsProp ?? appAccounts());
  const account = accounts.view();
  const signedIn = account.kind === 'account' ? account : null;
  const creatorActions = useContext(CreatorContext);
  const accountBusy = accounts.status() === 'signing-out' || accounts.status() === 'deleting';
  // Step 32: a game reported on this device is left out of every list (and an open one closes).
  const games = useVisibleGames(published, reports ?? appReports());
  const history = useHistory(historyProp ?? appHistory());
  const reactions = useReactions(reactionsProp ?? appReactions());
  const challenges = useChallenges(challengesProp ?? appChallenges());
  const events = eventsProp ?? appEvents();
  const titleId = useId();
  const bestsId = useId();
  const recentId = useId();
  const challengesId = useId();
  const confirmId = useId();
  // Step 31: the note of a best's Challenge (Link copied), and the challenge a row opened its game with.
  const [note, setNote] = useShareNote();
  const challenging = useRef(false);
  const [dare, setDare] = useState<Challenge | null>(null);
  // Which confirmation is open: Clear my history, or (step 24, an account) Delete my data.
  const [asking, setAsking] = useState<'clear' | 'delete' | null>(null);
  const confirming = asking === 'clear';
  const [cleared, setCleared] = useState(false);
  const [deleteProblem, setDeleteProblem] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  const confirmBox = useRef<HTMLDivElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const { openId, open, back } = useOpenGame(PROFILE_GAME_STATE, '[data-testid="profile-player"] .card__play');
  const opened = openId === null ? null : (games.find((game) => game.id === openId) ?? null);
  const today = now();
  const stats = history.stats();
  const recent = profileGames(history.list(), games);
  const bests = profileGames(history.bests(), games);
  const dares = profileChallenges(challenges.list(), games);
  const reacted = REACTION_KINDS.some((kind) => reactions.list(kind).length > 0) || challenges.list().length > 0;
  const empty = stats.games === 0;

  /** Opens a game from a tile or a row; a received challenge's row opens it with that challenge on the card. */
  const openGame = (id: string, from: HTMLElement, challenge: Challenge | null = null) => {
    setDare(challenge);
    open(id, from);
  };

  /** A best's Challenge (step 31): that score as a challenge, handed on like the result sticker's. */
  const challengeBest = (entry: CatalogEntry, target: number) => {
    if (challenging.current) return;
    challenging.current = true;
    setNote(null);
    void sendChallenge(entry, target, { env: share ?? browserShareEnv(), events, challenges, onNote: setNote }).finally(() => {
      challenging.current = false;
    });
  };

  // An event about a catalog game gets its template from here.
  useEffect(() => {
    events.knowGames(games);
  }, [events, games]);

  // Step 32: the open game was reported from its card: it is hidden now, so the player closes.
  useEffect(() => {
    if (openId !== null && opened === null) back();
  }, [openId, opened, back]);

  // The confirmation opens in view (it sits at the foot of the list), on its safe answer.
  useEffect(() => {
    if (!asking) return;
    confirmBox.current?.scrollIntoView?.({ block: 'nearest' });
    keep.current?.focus({ preventScroll: true });
  }, [asking]);

  const cancel = () => {
    const was = asking;
    setAsking(null);
    // Back to the control that asked, once it is in the DOM again.
    requestAnimationFrame(() => (was === 'delete' ? deleteButton : clearButton).current?.focus({ preventScroll: true }));
  };
  const clear = () => {
    history.clear();
    reactions.clear();
    challenges.clear();
    setAsking(null);
    setCleared(true);
    // The control that asked is gone with the history: the screen's head takes the focus.
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  };
  // Step 24: Delete my data (an account, asked first): the server's rows go, then the app starts again as a guest.
  const deleteData = async () => {
    if (accountBusy) return;
    setDeleteProblem(false);
    const result = await accounts.deleteMyData();
    if (!result.ok) setDeleteProblem(true);
  };
  const signOut = () => {
    if (!accountBusy) void accounts.signOut();
  };
  const onConfirmKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    cancel();
  };

  return (
    <div className="profile-home" data-testid="profile-home" data-open={opened ? 'true' : undefined}>
      <div className={opened ? 'profile__screen profile__screen--behind' : 'profile__screen'} inert={opened !== null}>
        {strip ?? (onBack ? <SubBack label={backLabel ?? PROFILE_ENTRY} onBack={onBack} name={PROFILE_ENTRY} /> : null)}
        <section className="grid profile" aria-labelledby={titleId} data-testid="profile" data-empty={empty ? 'true' : undefined}>
          <div className="profile__body">
            <div className="grid__head profile__head">
              <h2 ref={title} className="grid__title" id={titleId} tabIndex={-1}>
                {PROFILE_TITLE}
              </h2>
              <div className="profile__private">
                <p className="grid__line" data-testid="profile-private">
                  {signedIn ? accountLine(signedIn.name) : PROFILE_PRIVATE}
                </p>
                {signedIn ? (
                  <button type="button" className="btn btn--ghost profile__sign-in" data-testid="sign-out" aria-disabled={accountBusy ? 'true' : undefined} onClick={signOut}>
                    {accounts.status() === 'signing-out' ? SIGNING_OUT : SIGN_OUT}
                  </button>
                ) : onSignIn ? (
                  <button type="button" className="btn btn--ghost profile__sign-in" aria-haspopup="dialog" onClick={onSignIn}>
                    Sign in
                  </button>
                ) : null}
                {onCreate ? (
                  // Step 35: the creator's place (the game editor) under the profile; since v1.1 step 2 the tab bar's + Create (the app passes no onCreate).
                  <a className="btn btn--ghost profile__create" href={CREATE_HREF} data-testid="profile-create" onClick={onCreate}>
                    <PlusIcon width={20} height={20} />
                    {CREATE_ENTRY}
                  </a>
                ) : null}
                {onSettings ? (
                  // Step 32: Settings lives under the profile (the top bar stays two entries wide).
                  <a className="btn btn--ghost profile__settings" href={SETTINGS_HREF} data-testid="profile-settings" onClick={onSettings}>
                    <SlidersIcon width={20} height={20} />
                    {SETTINGS_ENTRY}
                  </a>
                ) : null}
                {onMoods ? (
                  // v1.1 step 5: the mood question again, as the feed's first card (`?taste=1`).
                  <a className="btn btn--ghost profile__moods" href={TASTE_HREF} data-testid="profile-moods" onClick={onMoods}>
                    {CHANGE_MOODS}
                  </a>
                ) : null}
              </div>
              {signedIn && onIdentity ? (
                // v1.1 step 3: the account's creator identity (a handle and a library avatar), editable here.
                <div className="profile__identity" data-testid="profile-identity">
                  <Avatar id={signedIn.avatar} size="md" />
                  <p className="profile__handle">{signedIn.handle ? `@${signedIn.handle}` : NO_HANDLE_LINE}</p>
                  <button type="button" className="btn btn--ghost profile__identity-edit" data-testid="identity-open" aria-haspopup="dialog" onClick={onIdentity}>
                    {signedIn.handle ? EDIT_HANDLE : PICK_HANDLE}
                    {signedIn.handle ? <span className="visually-hidden"> your handle and avatar</span> : null}
                  </button>
                  {signedIn.handle && creatorActions ? (
                    <a
                      className="profile__creator-link"
                      href={creatorHref(signedIn.handle)}
                      data-testid="own-creator-page"
                      onClick={(event) => {
                        if (!isPlainClick(event) || !signedIn.handle) return;
                        event.preventDefault();
                        creatorActions.open(signedIn.handle);
                      }}
                    >
                      {CREATOR_PAGE_LINK}
                    </a>
                  ) : null}
                </div>
              ) : null}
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
                    <ol className="grid__list profile__bests" role="list" aria-labelledby={bestsId}>
                      {bests.map(({ entry, record }, i) => (
                        <li key={entry.id} className="grid__item" data-index={i} data-game={entry.id}>
                          <GameTile
                            entry={entry}
                            href={gameHref(entry.id)}
                            eager={i < 4}
                            onOpen={(game, tile) => openGame(game.id, tile)}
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
                          {canChallenge(entry, record.best?.score, record.scored === true) ? (
                            // Step 31: this best as a friend challenge (games that keep score only).
                            <button type="button" className="btn btn--ghost profile__challenge" aria-label={challengeBestLabel(entry.title, record.best?.score ?? 0)} data-testid="best-challenge" onClick={() => challengeBest(entry, record.best?.score ?? 0)}>
                              {CHALLENGE_SHORT}
                            </button>
                          ) : null}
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
                        <HistoryRow entry={entry} record={record} today={today} eager={i < 4 && bests.length === 0} onOpen={(row) => openGame(entry.id, row)} />
                      </li>
                    ))}
                  </ol>
                </section>
              </>
            )}

            {dares.length ? (
              // Step 31: the challenges sent from and opened on this device, newest first; a received one opens its game with the target on the card.
              <section className="profile__section" aria-labelledby={challengesId} data-testid="profile-challenges">
                <h3 className="profile__section-title" id={challengesId}>
                  {PROFILE_CHALLENGES}
                </h3>
                <ol className="profile__history" role="list" aria-labelledby={challengesId}>
                  {dares.map(({ entry, record }) => (
                    <li key={`${record.kind}:${record.id}`} className="profile__row-item" data-game={entry.id} data-challenge={record.id} data-kind={record.kind} data-outcome={record.kind === 'received' ? (receivedOutcome(record) ?? 'open') : undefined}>
                      <ProfileRow
                        entry={entry}
                        line={challengeLine(record)}
                        at={record.at}
                        today={today}
                        testId="challenge-row"
                        onOpen={(row) => openGame(entry.id, row, record.kind === 'received' ? { game: record.game, target: record.target, id: record.id, issuedAt: record.issuedAt } : null)}
                      />
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            {empty && !reacted ? null : confirming ? (
              <div ref={confirmBox} className="profile__confirm diecut" role="group" aria-labelledby={confirmId} data-testid="profile-confirm" onKeyDown={onConfirmKey}>
                <h3 className="profile__confirm-title" id={confirmId}>
                  {CLEAR_CONFIRM.title}
                </h3>
                <p className="profile__confirm-line">{signedIn ? CLEAR_CONFIRM_ACCOUNT_LINE : CLEAR_CONFIRM.line}</p>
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
                <button ref={clearButton} type="button" className="btn btn--ghost" onClick={() => setAsking('clear')}>
                  {CLEAR_HISTORY}
                </button>
              </div>
            )}
            {!signedIn ? null : asking === 'delete' ? (
              // Step 24: Delete my data, asked first like Clear my history (Keep it first and focused).
              <div ref={confirmBox} className="profile__confirm diecut" role="group" aria-labelledby={confirmId} data-testid="delete-confirm" onKeyDown={onConfirmKey}>
                <h3 className="profile__confirm-title" id={confirmId}>
                  {DELETE_CONFIRM.title}
                </h3>
                <p className="profile__confirm-line">{DELETE_CONFIRM.line}</p>
                {deleteProblem ? (
                  <p className="profile__problem" role="alert" data-testid="delete-problem">
                    {DELETE_FAILED}
                  </p>
                ) : null}
                <div className="profile__confirm-actions">
                  <button ref={keep} type="button" className="btn btn--ghost" onClick={cancel}>
                    {DELETE_CONFIRM.no}
                  </button>
                  <button type="button" className="btn btn--ghost profile__clear-yes" data-testid="delete-yes" aria-disabled={accountBusy ? 'true' : undefined} onClick={() => void deleteData()}>
                    {accounts.status() === 'deleting' ? DELETING : DELETE_CONFIRM.yes}
                  </button>
                </div>
              </div>
            ) : (
              <div className="profile__clear">
                <button ref={deleteButton} type="button" className="btn btn--ghost" data-testid="delete-my-data" onClick={() => setAsking('delete')}>
                  {DELETE_MY_DATA}
                </button>
              </div>
            )}
            <p className="visually-hidden" aria-live="polite" data-testid="profile-cleared">
              {cleared && empty ? CLEARED : ''}
            </p>
          </div>
        </section>
        {/* Step 31: a best's Challenge says what happened here (Link copied), a white note at the foot of the screen. */}
        <p className="profile__toast" aria-live="polite" data-testid="profile-note">
          {note ? <span className="card__note">{note.text}</span> : null}
        </p>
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
          challenge={dare && dare.game === opened.id ? dare : undefined}
          challenges={challenges}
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
  return <ProfileRow entry={entry} line={`${playsLabel(record.plays)}, ${playTimeLabel(record.seconds)}`} at={record.last} today={today} eager={eager} testId="history-row" onOpen={onOpen} />;
}

export interface ProfileRowProps {
  entry: CatalogEntry;
  /** The line under the title. */
  line: string;
  /** The day the row is about (epoch ms). */
  at: number;
  today: number;
  eager?: boolean;
  testId: string;
  onOpen: (row: HTMLAnchorElement) => void;
}

/** A row of the profile's lists (recent games, step 31's challenges; v1.1 step 2 Activity's too): a small poster, the title, one line, the day; the whole row is the link. */
export function ProfileRow({ entry, line, at, today, eager = false, testId, onOpen }: ProfileRowProps) {
  const [posterFailed, setPosterFailed] = useState(false);
  const poster = posterFailed ? undefined : previewUrl(entry, entry.preview?.poster);
  return (
    <a
      className="profile__row"
      href={gameHref(entry.id)}
      data-testid={testId}
      onClick={(event) => {
        if (!isPlainClick(event)) return; // a new tab or window opens the link itself
        event.preventDefault();
        onOpen(event.currentTarget);
      }}
    >
      {poster ? (
        <img className="profile__thumb" src={poster} crossOrigin={mediaCrossOrigin(poster)} alt="" decoding="async" loading={eager ? 'eager' : 'lazy'} draggable={false} onError={() => setPosterFailed(true)} />
      ) : (
        <span className="profile__thumb profile__thumb--none" aria-hidden="true" />
      )}
      <span className="profile__row-text">
        <span className="profile__row-title">{entry.title}</span>
        <span className="profile__row-line">{line}</span>
      </span>
      <time className="profile__row-when" dateTime={isoDay(at)}>
        {dayLabel(at, today)}
      </time>
    </a>
  );
}
