import { useContext, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react';
import type { Challenge } from '@sap/shared';
import { loadCatalogIndex, pictureUrls, type CatalogEntry } from '../catalog/catalog';
import type { StudioCatalog } from '../catalog/studioGames';
import { useStudioGames } from '../catalog/useStudioGames';
import { mediaCrossOrigin } from '../media/media';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { CREATE_ENTRY, CREATE_HREF } from '../create/route';
import { ClockIcon, FlagIcon, LockIcon, MenuIcon, PersonIcon, PlusIcon, SignOutIcon, StarIcon, TrophyIcon } from '../feed/icons';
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
 * Profile (step 30): the player's own page (`/?profile=1`), the root of the tab bar's Profile tab (v1.1 step 2), drawn as
 * Afterglow's social profile (AfterglowProfile, approved 2026-12-07). The head "Your profile" with Settings as a round at its
 * right; the player's drawn avatar in a coral-to-cyan ring (a guest's a plain round) beside the three numbers counted from
 * this device's history (games tried, time played, personal bests: Unbounded figures over muted words); the @handle and the
 * line on where the games live (13 to 15: never the first name, and a lock line on what their page shows); the profile's
 * buttons (Edit profile, Your creator page, Sign in: 44px glass at a 12px radius); highlight rounds that lead to what is on
 * the page (Bests, Challenges, Played) and to the mood question; the Played and Saved sub-tabs as the grid's tabs over the
 * played games as posters three a row; then the personal bests (each with its Challenge), the recent games and the
 * challenges as rows (a 48px poster, the title, one line, the day, on hairlines); at the foot Clear my history, Delete my
 * data and Sign out, the first two asked first. Private by default and local-first: everything here is this device's play
 * history (`profile/history.ts`) until an account keeps it. A tap on a game opens it in the grid's player (the same card
 * and GameHost) with Back to your profile; Escape and the browser's Back go back too. Only one game runs.
 *
 * Step 31: a best of a game that keeps score has a Challenge (a challenge link with that score, the note at the foot of the
 * screen); the Challenges list shows the challenges sent from and opened on this device (a row opens its game with the
 * target on the card). Clear my history takes the challenges too. Nothing here is tracked beyond what the opened card
 * tracks itself (no `impression`).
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
/** The identity's button once a handle is picked (it opens the handle and avatar sheet). */
export const EDIT_PROFILE = `${EDIT_HANDLE} profile`;
/** 13 to 15 (the owner's rule of 2026-12-07): what their page shows, said plainly (a teen creator's page has no counts). */
export const PROFILE_TEEN_LINE = 'Until you’re 16, your creator page shows your handle, avatar and games, and no counts.';
/** The highlight rounds: their group's name and their words. */
export const HIGHLIGHTS_LABEL = 'Jump to';
export const HIGHLIGHT_BESTS = 'Bests';
export const HIGHLIGHT_PLAYED = 'Played';
export const HIGHLIGHT_MOODS = 'Moods';
/** The poster grid under the tabs: the games played on this device, newest first. */
export const PROFILE_PLAYED_GRID = 'Played games';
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
  gamesOrigin?: string;
  /** The app holds the open game still (the Sign in sheet is over it). */
  paused?: boolean;
  /** The clock the dates are read against (tests). */
  now?: () => number;
  /** Step 24: the accounts (signed in: the first name, Sign out, Delete my data); the app's by default. */
  accounts?: Accounts;
  /** The merge with mMiner: where a played or challenged Studio game the catalog does not carry is fetched by id; the app's by default (`null`: none). */
  studio?: StudioCatalog | null;
}

type Lookup = { status: 'loading' } | { status: 'failed'; message: string } | { status: 'found'; games: CatalogEntry[] };

export function Profile({ games, studio, ...rest }: ProfileProps) {
  const [lookup, setLookup] = useState<Lookup>(() => (games ? { status: 'found', games } : { status: 'loading' }));
  // The merge with mMiner: a Studio game played or challenged on that is older than the newest the catalog carries still lists.
  const history = useHistory(rest.history ?? appHistory());
  const challenges = useChallenges(rest.challenges ?? appChallenges());
  const named = [...history.list(), ...history.bests(), ...challenges.list()].map((record) => record.game);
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
  return <ProfileView games={listed ?? lookup.games} {...rest} />;
}

export interface ProfileViewProps extends Omit<ProfileProps, 'games' | 'studio'> {
  games: CatalogEntry[];
}

/** The profile over a loaded catalog, and the player over it when a game is open. */
export function ProfileView({ games: published, backLabel, onBack, strip, onSignIn, onSettings, onMoods, onCreate, onIdentity, reports, history: historyProp, reactions: reactionsProp, challenges: challengesProp, share, events: eventsProp, perf = appPerf, gamesOrigin, paused = false, now = Date.now, accounts: accountsProp }: ProfileViewProps) {
  // Step 24: signed in, the header greets the account by its first name (or not at all) and offers Sign out.
  const accounts = useAccount(accountsProp ?? appAccounts());
  const account = accounts.view();
  const signedIn = account.kind === 'account' ? account : null;
  const teen = signedIn?.band === 'teen';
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
  const bestsHead = useRef<HTMLHeadingElement>(null);
  const recentHead = useRef<HTMLHeadingElement>(null);
  const challengesHead = useRef<HTMLHeadingElement>(null);
  const { openId, open, back } = useOpenGame(PROFILE_GAME_STATE, '[data-testid="profile-player"] .card__play');
  const opened = openId === null ? null : (games.find((game) => game.id === openId) ?? null);
  const today = now();
  const stats = history.stats();
  const recent = profileGames(history.list(), games);
  const bests = profileGames(history.bests(), games);
  const dares = profileChallenges(challenges.list(), games);
  const reacted = REACTION_KINDS.some((kind) => reactions.list(kind).length > 0) || challenges.list().length > 0;
  const empty = stats.games === 0;
  // v1.1 step 3: the handle and avatar row (an account, with the app's sheet to edit it).
  const identity = signedIn && onIdentity ? signedIn : null;

  /** A highlight: its section's head scrolled into view and focused. */
  const jump = (target: RefObject<HTMLHeadingElement | null>) => {
    const head = target.current;
    if (!head) return;
    const still = document.documentElement.classList.contains('reduce-motion') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    head.scrollIntoView?.({ block: 'start', behavior: still ? 'auto' : 'smooth' });
    head.focus({ preventScroll: true });
  };

  /** Opens a game from a tile or a row; a received challenge's row opens it with that challenge on the card. */
  const openGame = (id: string, from: HTMLElement, challenge: Challenge | null = null) => {
    setDare(challenge);
    open(id, from);
  };

  /** A best's Challenge (step 31): that score as a challenge, handed on like the result panel's. */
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
        {onBack && !strip ? <SubBack label={backLabel ?? PROFILE_ENTRY} onBack={onBack} name={PROFILE_ENTRY} /> : null}
        <section className="grid profile" aria-labelledby={titleId} data-testid="profile" data-empty={empty ? 'true' : undefined} data-band={teen ? 'teen' : undefined}>
          <div className="profile__body">
            <div className="profile__top">
              <h2 ref={title} className="grid__title profile__title" id={titleId} tabIndex={-1}>
                {PROFILE_TITLE}
              </h2>
              {onSettings ? (
                // Step 32: Settings lives under the profile: the round at the head's right (the app opens it in place).
                <a className="profile__icon" href={SETTINGS_HREF} data-testid="profile-settings" onClick={onSettings}>
                  <MenuIcon />
                  <span className="visually-hidden">{SETTINGS_ENTRY}</span>
                </a>
              ) : null}
            </div>

            {/* The head: the drawn avatar in its ring, the three numbers beside it, the handle and the line under them, then the
                profile's buttons. v1.1 step 3: an account's handle and avatar, editable here (the row's test id then). */}
            <div className={empty ? 'profile__who profile__who--bare' : 'profile__who'} data-testid={identity ? 'profile-identity' : undefined}>
              <span className="profile__face">
                {signedIn?.avatar ? (
                  <Avatar id={signedIn.avatar} size="xl" />
                ) : (
                  <span className="profile__guest" aria-hidden="true">
                    <PersonIcon width={36} height={36} />
                  </span>
                )}
              </span>
              {empty ? null : (
                <dl className="profile__stats" data-testid="profile-stats">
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
              )}
              <div className="profile__name">
                {identity ? <p className="profile__handle">{identity.handle ? `@${identity.handle}` : NO_HANDLE_LINE}</p> : null}
                <p className="grid__line profile__line" data-testid="profile-private">
                  {/* 13 to 15: never the first name (the owner's rule of 2026-12-07). */}
                  {signedIn ? accountLine(teen ? undefined : signedIn.name) : PROFILE_PRIVATE}
                </p>
                {teen ? (
                  <p className="profile__lock" data-testid="profile-teen-line">
                    <LockIcon width={16} height={16} />
                    {PROFILE_TEEN_LINE}
                  </p>
                ) : null}
              </div>
              <div className="profile__actions">
                {identity ? (
                  <button type="button" className="btn profile__btn" data-testid="identity-open" aria-haspopup="dialog" onClick={onIdentity}>
                    {identity.handle ? EDIT_PROFILE : PICK_HANDLE}
                  </button>
                ) : null}
                {identity?.handle && creatorActions ? (
                  <a
                    className="btn profile__btn"
                    href={creatorHref(identity.handle)}
                    data-testid="own-creator-page"
                    onClick={(event) => {
                      if (!isPlainClick(event) || !identity.handle) return;
                      event.preventDefault();
                      creatorActions.open(identity.handle);
                    }}
                  >
                    {CREATOR_PAGE_LINK}
                  </a>
                ) : null}
                {!signedIn && onSignIn ? (
                  <button type="button" className="btn profile__btn" aria-haspopup="dialog" onClick={onSignIn}>
                    Sign in
                  </button>
                ) : null}
                {onCreate ? (
                  // Step 35: the game editor; since v1.1 step 2 the tab bar's Create (the app passes no onCreate).
                  <a className="btn profile__btn" href={CREATE_HREF} data-testid="profile-create" onClick={onCreate}>
                    <PlusIcon width={18} height={18} />
                    {CREATE_ENTRY}
                  </a>
                ) : null}
              </div>
            </div>

            {/* The highlights: rounds that lead to what is already on the page (and the mood question, `?taste=1`). */}
            {bests.length || dares.length || !empty || onMoods ? (
              <div className="profile__highlights" role="group" aria-label={HIGHLIGHTS_LABEL}>
                {bests.length ? (
                  <button type="button" className="profile__highlight" data-tone="info" onClick={() => jump(bestsHead)}>
                    <span className="profile__ring">
                      <TrophyIcon width={26} height={26} />
                    </span>
                    {HIGHLIGHT_BESTS}
                  </button>
                ) : null}
                {dares.length ? (
                  <button type="button" className="profile__highlight" data-tone="win" onClick={() => jump(challengesHead)}>
                    <span className="profile__ring">
                      <FlagIcon width={24} height={24} />
                    </span>
                    {PROFILE_CHALLENGES}
                  </button>
                ) : null}
                {empty ? null : (
                  <button type="button" className="profile__highlight" onClick={() => jump(recentHead)}>
                    <span className="profile__ring">
                      <ClockIcon width={24} height={24} />
                    </span>
                    {HIGHLIGHT_PLAYED}
                  </button>
                )}
                {onMoods ? (
                  // v1.1 step 5: the mood question again, as the feed's first card (`?taste=1`).
                  <a className="profile__highlight" href={TASTE_HREF} data-testid="profile-moods" aria-label={CHANGE_MOODS} onClick={onMoods}>
                    <span className="profile__ring">
                      <StarIcon width={24} height={24} />
                    </span>
                    {HIGHLIGHT_MOODS}
                  </a>
                ) : null}
              </div>
            ) : null}

            {/* v1.1 step 2: the Profile tab's sub-tabs (Played, Saved) are the grid's tabs. */}
            {strip ? <div className="profile__tabs">{strip}</div> : null}

            {empty ? (
              <div className="profile__empty diecut" data-testid="profile-empty">
                <h3 className="profile__empty-title">{PROFILE_EMPTY.title}</h3>
                <p className="profile__empty-line">{PROFILE_EMPTY.line}</p>
              </div>
            ) : (
              <>
                {/* The games played here, newest first, as posters three a row (the rows under say how often and how long). */}
                <ol className="profile__grid" role="list" aria-label={PROFILE_PLAYED_GRID} data-testid="profile-grid">
                  {recent.map(({ entry }, i) => (
                    <li key={entry.id} className="profile__cell" data-game={entry.id}>
                      <GameTile entry={entry} href={gameHref(entry.id)} eager={i < 6} testId="played-tile" onOpen={(game, tile) => openGame(game.id, tile)} />
                    </li>
                  ))}
                </ol>

                {bests.length ? (
                  <section className="profile__section" aria-labelledby={bestsId} data-testid="profile-bests">
                    <h3 ref={bestsHead} className="profile__section-title" id={bestsId} tabIndex={-1}>
                      {PROFILE_BESTS}
                    </h3>
                    <ol className="profile__history profile__bests" role="list" aria-labelledby={bestsId}>
                      {bests.map(({ entry, record }, i) => (
                        <li key={entry.id} className="profile__row-item profile__best" data-index={i} data-game={entry.id}>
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
                  <h3 ref={recentHead} className="profile__section-title" id={recentId} tabIndex={-1}>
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
                <h3 ref={challengesHead} className="profile__section-title" id={challengesId} tabIndex={-1}>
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

            {/* The foot: Clear my history, Delete my data and Sign out, each asked first where it cannot be undone. */}
            <div className="profile__foot">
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
                  <button ref={clearButton} type="button" className="btn profile__btn" onClick={() => setAsking('clear')}>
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
                  <button ref={deleteButton} type="button" className="btn profile__btn" data-testid="delete-my-data" onClick={() => setAsking('delete')}>
                    {DELETE_MY_DATA}
                  </button>
                </div>
              )}
              {signedIn ? (
                <div className="profile__clear">
                  <button type="button" className="btn profile__btn" data-testid="sign-out" aria-disabled={accountBusy ? 'true' : undefined} onClick={signOut}>
                    <SignOutIcon width={18} height={18} />
                    {accounts.status() === 'signing-out' ? SIGNING_OUT : SIGN_OUT}
                  </button>
                </div>
              ) : null}
            </div>
            <p className="visually-hidden" aria-live="polite" data-testid="profile-cleared">
              {cleared && empty ? CLEARED : ''}
            </p>
          </div>
        </section>
        {/* Step 31: a best's Challenge says what happened here (Link copied), the app's note at the foot of the screen. */}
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
  /** A small mark on the poster's corner (Activity: what kind of news the row is). */
  badge?: ReactNode;
  onOpen: (row: HTMLAnchorElement) => void;
}

/** A row of the profile's lists (recent games, step 31's challenges; v1.1 step 2 Activity's too): a small poster, the title, one line, the day; the whole row is the link. */
export function ProfileRow({ entry, line, at, today, eager = false, testId, badge, onOpen }: ProfileRowProps) {
  // The game's own picture (its still) first, the drawn poster when that fails (`pictureUrls`).
  const [failed, setFailed] = useState(0);
  const poster = pictureUrls(entry)[failed];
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
      <span className="profile__thumb-box">
        {poster ? (
          <img key={poster} className="profile__thumb" src={poster} crossOrigin={mediaCrossOrigin(poster)} alt="" decoding="async" loading={eager ? 'eager' : 'lazy'} draggable={false} onError={() => setFailed((n) => n + 1)} />
        ) : (
          <span className="profile__thumb profile__thumb--none" aria-hidden="true" />
        )}
        {badge ? (
          <span className="profile__badge" aria-hidden="true">
            {badge}
          </span>
        ) : null}
      </span>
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
