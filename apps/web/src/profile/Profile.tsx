import { language, locale as appLocale, t as tr, tn } from '@sap/shared/i18n';
import { useContext, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react';
import type { Challenge } from '@sap/shared';
import { loadCatalogIndex, pictureUrls, type CatalogEntry } from '../catalog/catalog';
import { CatalogFailed } from '../catalog/CatalogFailed';
import type { StudioCatalog } from '../catalog/studioGames';
import { useStudioGames } from '../catalog/useStudioGames';
import { mediaCrossOrigin } from '../media/media';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { CREATE_ENTRY, CREATE_HREF } from '../create/route';
import { ClockIcon, FlagIcon, GridIcon, HeartIcon, LockIcon, MenuIcon, PersonIcon, PlaneIcon, PlayIcon, PlusIcon, SaveIcon, SignOutIcon, StarIcon, TrophyIcon } from '../feed/icons';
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
import { browserShareEnv, shareLink, shareNoteFor, type ShareEnv } from '../social/share';
import { useChallenges } from '../social/useChallenges';
import { useReactions } from '../social/useReactions';
import { useShareNote } from '../social/useShareNote';
import type { Accounts } from '../identity/account';
import { appAccounts } from '../identity/appAccounts';
import { useAccount } from '../identity/useAccount';
import { Face } from '../identity/Face';
import { ProfileFace } from '../teasers/StoryRing';
import { CreatorContext, creatorHref } from '../social/CreatorLine';
import { appSocial, formatCount, type SocialSource } from '../social/creators';
import { SAVED_HREF, savedGames } from '../saved/Saved';
import { appProfile, type MyProfile, type ProfileSource } from './profileData';
import { CREATOR_TAG, SHARE_PROFILE, Trophies, VerifiedBadge, followingLabel, pageShareData } from './ProfileBits';
import { useMyProfile } from './useMyProfile';
import { appHistory, type HistoryStore, type PlayRecord } from './history';
import { useHistory } from './useHistory';
import { MOMENTS_EMPTY_OWN, MOMENTS_TAB, MomentsGrid } from '../moments/MomentsGrid';
import { MomentsContext } from '../moments/offer';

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
 * The Instagram-style profile (the owner's request of 2026-12-09, `public.my_profile`): the head is the @handle with Share
 * profile and Settings; a signed-in player of 16 and over shows their photo (else the drawn avatar), the page's counts
 * (games, followers, following), their name with the Creator tag and the verified badge, and their bio; 13 to 15 keep the
 * handle, the drawn avatar, this device's numbers and a bio. The buttons are Edit profile and Share profile; the trophies
 * row follows (crowns, all-time bests, top-3 weeks, the streak 16 and over); the grid's tabs are Games (the player's
 * published games, with their plays 16 and over), Liked and Saved. The history lists, the challenges and the foot stay.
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
export const PROFILE_ENTRY = tr('Profile');
export const PROFILE_TITLE = tr('Your profile');
/** The header's line: honest about where the history lives, no nagging. */
export const PROFILE_PRIVATE = tr('Private, and kept on this device until you sign in.');
export const BACK_TO_PROFILE = tr('Back to your profile');
/** The history state key of a game opened from the profile: the browser's Back closes it. */
export const PROFILE_GAME_STATE = 'sapProfileGame';
export const PROFILE_BESTS = tr('Personal bests');
export const PROFILE_RECENT = tr('Recent games');
/** Step 31: the challenges sent from and opened on this device. */
export const PROFILE_CHALLENGES = tr('Challenges');
export const PROFILE_EMPTY = {
  title: tr('No games played yet'),
  line: tr('Play any game and it shows up here, with your best score.'),
};
export const CLEAR_HISTORY = tr('Clear my history');
export const CLEAR_CONFIRM = {
  title: tr('Clear this device’s history?'),
  line: tr('Your played games, best scores, challenges, likes and saves go from this device. This can’t be undone.'),
  yes: tr('Clear it'),
  no: tr('Keep it'),
};
/** Said (politely, to assistive tech) once the history is gone. */
export const CLEARED = tr('Your history is cleared from this device.');

/** Step 24: the header's line for an account: its first name or nothing (never the email). */
export const accountLine = (name?: string): string => (name ? tr`Signed in as ${name}. Your games are saved to your account.` : tr('Signed in. Your games are saved to your account.'));
export const SIGN_OUT = tr('Sign out');
/** v1.1 step 3: the signed-in profile's creator identity row. */
export const PICK_HANDLE = tr('Pick a handle');
export const EDIT_HANDLE = tr('Edit');
/** The identity's button once a handle is picked (it opens the handle and avatar sheet). */
export const EDIT_PROFILE = tr('Edit profile');
/** 13 to 15 (the owner's rule of 2026-12-07): what their page shows, said plainly (a teen creator's page has no counts). */
export const PROFILE_TEEN_LINE = tr('Until you’re 16, your page shows your handle, avatar, bio and games: no photo, name or counts.');
/** The highlight rounds: their group's name and their words. */
export const HIGHLIGHTS_LABEL = tr('Jump to');
export const HIGHLIGHT_BESTS = tr('Bests');
export const HIGHLIGHT_PLAYED = tr('Played');
export const HIGHLIGHT_MOODS = tr('Moods');
export { CREATOR_TAG };
export const NO_HANDLE_LINE = tr('No handle yet: pick one to show your games as yours.');
export const CREATOR_PAGE_LINK = tr('Your creator page');
export const SIGNING_OUT = tr('Signing out');
/** Step 24: Clear my history for an account reaches every device of it. */
export const CLEAR_CONFIRM_ACCOUNT_LINE = tr('Your played games, best scores, challenges, likes and saves go from your account, on every device. This can’t be undone.');
export const DELETE_MY_DATA = tr('Delete my data');
export const DELETE_CONFIRM = {
  title: tr('Delete your data?'),
  line: tr('Your account’s games, bests, likes, saves, challenges and play events are deleted from our server and this device, and you’re signed out. This can’t be undone.'),
  yes: tr('Delete my data'),
  no: tr('Keep it'),
};
export const DELETING = tr('Deleting your data');
export const DELETE_FAILED = tr('Couldn’t delete your data. Check your connection and try again.');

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
export const playsLabel = (plays: number): string => tn(plays, 'Played once', 'Played {n} times');

const startOfDay = (t: number): number => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** A day as the profile says it: Today, Yesterday, else the date (with the year when it is not this one). */
export function dayLabel(at: number, now: number = Date.now(), locale?: string): string {
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS);
  if (days <= 0) return tr('Today');
  if (days === 1) return tr('Yesterday');
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  return new Intl.DateTimeFormat(locale ?? (language() === 'en' ? undefined : appLocale()), { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).format(at);
}

const isoDay = (at: number): string => new Date(at).toISOString();

/**
 * A challenge's row line (step 31): a received one with how the player did against it, a sent one with
 * its score (what the friend did is on the friend's device: the server could tell, after step 23).
 */
export function challengeLine(record: ChallengeRecord): string {
  const target = formatScore(record.target);
  if (record.kind === 'sent') return tr`Your ${target}, sent to a friend`;
  const theirs = tr`A friend’s ${target}`;
  const outcome = receivedOutcome(record);
  if (outcome === null || record.best === undefined) return tr`${theirs}, not played yet`;
  if (outcome === 'beat') return tr`${theirs}, beaten with ${formatScore(record.best)}`;
  if (outcome === 'tied') return tr`${theirs}, tied`;
  return tr`${theirs}, your best ${formatScore(record.best)}`;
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
  /** 2026-12-09: the Saved tab's "See all saved", a link to `/?saved=1` (the Saved screen and its filters); absent: none. */
  onSaved?: (event: MouseEvent<HTMLAnchorElement>) => void;
  /** Step 35: the Create pill (the game editor), beside Settings; absent without it. */
  onCreate?: (event: MouseEvent<HTMLAnchorElement>) => void;
  /** v1.1 step 3: opens the handle and avatar sheet (since 2026-12-09 the Edit profile sheet); a signed-in profile shows its row only with it. */
  onIdentity?: () => void;
  /** Step 32: the games reported on this device are left out; the app's store by default. */
  reports?: ReportsStore;
  /** The catalog as published (tests, or what the app loaded); loaded from `/catalog/index.json` without it. */
  games?: CatalogEntry[];
  history?: HistoryStore;
  reactions?: ReactionsStore;
  /** The challenges sent and received (step 31); the app's store by default. */
  challenges?: ChallengesStore;
  /** The browser's share and copy abilities for a best's Challenge (step 31) and Share profile; the page's own by default (tests). */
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
  /** 2026-12-09: the player's own page on the server (photo, name, bio, counts, trophies); the app's by default (`null`: the device's alone). */
  profile?: ProfileSource | null;
  /** 2026-12-09: the play counts on the Games tab's posters; the app's by default (`null`: none). */
  social?: SocialSource | null;
}

type Lookup = { status: 'loading' } | { status: 'failed'; message: string } | { status: 'found'; games: CatalogEntry[] };

export function Profile({ games, studio, profile: profileProp, social: socialProp, ...rest }: ProfileProps) {
  const [lookup, setLookup] = useState<Lookup>(() => (games ? { status: 'found', games } : { status: 'loading' }));
  const [tries, setTries] = useState(0);
  // 2026-12-09: the signed-in player's own page, as the server keeps it (none for a guest, or without a server).
  const accounts = useAccount(rest.accounts ?? appAccounts());
  const view = accounts.view();
  const source = profileProp === undefined ? appProfile() : profileProp;
  const mine = useMyProfile(source, view.kind === 'account' ? view.id : null);
  // The merge with mMiner: a Studio game played or challenged on (or, 2026-12-09, published) that is older than the newest the catalog carries still lists.
  const history = useHistory(rest.history ?? appHistory());
  const challenges = useChallenges(rest.challenges ?? appChallenges());
  const named = [...history.list(), ...history.bests(), ...challenges.list()].map((record) => record.game).concat(mine?.games.map((game) => game.id) ?? []);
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
  }, [games, tries]);

  if (lookup.status === 'loading') return <p className="feed__note">{tr('Finding your games')}</p>;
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
  return <ProfileView games={listed ?? lookup.games} mine={mine} social={socialProp === undefined ? appSocial() : socialProp} {...rest} />;
}

export interface ProfileViewProps extends Omit<ProfileProps, 'games' | 'studio' | 'profile'> {
  games: CatalogEntry[];
  /** 2026-12-09: the player's own page on the server (null: the device's alone, as before). */
  mine?: MyProfile | null;
}

/** The grid's tabs (2026-12-09): the player's published games, the liked ones, the saved ones. */
export type ProfileGridTab = 'games' | 'liked' | 'saved' | 'moments';
export const PROFILE_GRID_TABS: readonly { id: ProfileGridTab; label: string }[] = [
  { id: 'games', label: tr('Games') },
  { id: 'liked', label: tr('Liked') },
  { id: 'saved', label: tr('Saved') },
];
/** Part 6: the Moments tab, after the three, for an account with a handle where moments are on (`MomentsContext`). */
export const PROFILE_MOMENTS_TAB: { id: ProfileGridTab; label: string } = { id: 'moments', label: MOMENTS_TAB };
export const PROFILE_GRID_LABEL = tr('Your games');
export const PROFILE_GRID_EMPTY: Readonly<Record<ProfileGridTab, string>> = {
  games: tr('Games you publish show here.'),
  liked: tr('Games you like show here.'),
  saved: tr('Games you save show here.'),
  moments: MOMENTS_EMPTY_OWN,
};
export { SHARE_PROFILE };
export const SEE_ALL_SAVED = tr('See all saved');
const GRID_ICONS: Readonly<Record<ProfileGridTab, ReactNode>> = {
  games: <GridIcon width={22} height={22} />,
  liked: <HeartIcon width={22} height={22} />,
  saved: <SaveIcon width={22} height={22} />,
  moments: <PlayIcon width={22} height={22} />,
};

/** The profile over a loaded catalog, and the player over it when a game is open. */
export function ProfileView({ games: published, backLabel, onBack, onSignIn, onSettings, onMoods, onSaved, onCreate, onIdentity, reports, history: historyProp, reactions: reactionsProp, challenges: challengesProp, share, events: eventsProp, perf = appPerf, gamesOrigin, paused = false, now = Date.now, accounts: accountsProp, mine = null, social = null }: ProfileViewProps) {
  // Step 24: signed in, the foot greets the account by its first name (or not at all) over Sign out (the head, since 2026-12-09, is the name, the badge and the bio).
  const accounts = useAccount(accountsProp ?? appAccounts());
  const account = accounts.view();
  const signedIn = account.kind === 'account' ? account : null;
  const teen = signedIn ? (mine ? !mine.adult : signedIn.band === 'teen') : false;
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
  const tabsId = useId();
  // Step 31: the note of a best's Challenge (Link copied), and the challenge a row opened its game with.
  const [note, setNote] = useShareNote();
  const challenging = useRef(false);
  const [dare, setDare] = useState<Challenge | null>(null);
  // Which confirmation is open: Clear my history, or (step 24, an account) Delete my data.
  const [asking, setAsking] = useState<'clear' | 'delete' | null>(null);
  const confirming = asking === 'clear';
  const [cleared, setCleared] = useState(false);
  const [deleteProblem, setDeleteProblem] = useState(false);
  const [tab, setTab] = useState<ProfileGridTab>('games');
  // Part 6: the player's moments, for an account with a handle where moments are on.
  const momentActions = useContext(MomentsContext);
  const momentsHandle = momentActions && signedIn?.handle ? signedIn.handle : null;
  const gridTabs = momentsHandle ? [...PROFILE_GRID_TABS, PROFILE_MOMENTS_TAB] : PROFILE_GRID_TABS;
  const [plays, setPlays] = useState<ReadonlyMap<string, number>>(new Map());
  const keep = useRef<HTMLButtonElement>(null);
  const confirmBox = useRef<HTMLDivElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const bestsHead = useRef<HTMLHeadingElement>(null);
  const recentHead = useRef<HTMLHeadingElement>(null);
  const challengesHead = useRef<HTMLHeadingElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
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
  const handle = signedIn?.handle;
  // 2026-12-09, the Instagram-style head: the server's photo, name, bio, badge and counts when it has them.
  const adultCounts = signedIn && mine?.adult ? mine : null;
  const displayName = mine?.adult ? mine.displayName : null;
  const bio = signedIn ? (mine?.bio ?? null) : null;
  const verified = signedIn ? mine?.verified === true : false;
  const byId = new Map(games.map((game) => [game.id, game]));
  const ownGames = mine ? mine.games.flatMap((game) => byId.get(game.id) ?? []) : handle ? games.filter((game) => game.creatorHandle === handle) : [];
  const creator = ownGames.length > 0;
  // 2026-12-09 (the owner's player-fame decision): every player with a handle has a public page, a game or not (a held
  // page, `mine.page` false, is not offered).
  const shareable = Boolean(handle) && (mine ? mine.page : true);
  const tiles = tab === 'games' ? ownGames : savedGames(reactions.list(tab === 'liked' ? 'like' : 'save'), games);
  const ownIds = ownGames.map((game) => game.id).join(',');

  // The play counts on the Games tab's posters (an adult's own games; the server sends none for a creator under 16).
  useEffect(() => {
    if (!social || !adultCounts || !ownIds) return;
    let live = true;
    social
      .counts(ownIds.split(','))
      .then((counts) => {
        if (live) setPlays(new Map([...counts].map(([id, figures]) => [id, figures.plays])));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [social, adultCounts, ownIds]);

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

  /** 2026-12-09: Share profile, the page's link through the phone's share menu (else copied). */
  const shareProfile = () => {
    if (!handle) return;
    setNote(null);
    void shareLink(pageShareData(handle), share ?? browserShareEnv()).then((result) => setNote(shareNoteFor(result.outcome, result.url)));
  };

  /** The grid's tabs move with the arrow keys, like a tablist. */
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + gridTabs.length) % gridTabs.length;
    const id = gridTabs[next]?.id;
    if (!id) return;
    setTab(id);
    tabRefs.current[next]?.focus();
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

  const tag = creator ? <span className="tag profile__tag">{CREATOR_TAG}</span> : null;
  const badge = verified ? <VerifiedBadge /> : null;

  return (
    <div className="profile-home" data-testid="profile-home" data-open={opened ? 'true' : undefined}>
      <div className={opened ? 'profile__screen profile__screen--behind' : 'profile__screen'} inert={opened !== null}>
        {onBack ? <SubBack label={backLabel ?? PROFILE_ENTRY} onBack={onBack} name={PROFILE_ENTRY} /> : null}
        <section className="grid profile" aria-labelledby={titleId} data-testid="profile" data-empty={empty ? 'true' : undefined} data-band={teen ? 'teen' : undefined}>
          <div className="profile__body">
            {/* The head: the handle (Instagram's), Share profile and Settings as rounds at its right. */}
            <div className="profile__top">
              <h2 ref={title} className="grid__title profile__title" id={titleId} tabIndex={-1}>
                {handle ?? PROFILE_TITLE}
              </h2>
              {shareable ? (
                <button type="button" className="profile__icon" data-testid="profile-share-head" onClick={shareProfile}>
                  <PlaneIcon />
                  <span className="visually-hidden">{SHARE_PROFILE}</span>
                </button>
              ) : null}
              {onSettings ? (
                // Step 32: Settings lives under the profile: the round at the head's right (the app opens it in place).
                <a className="profile__icon" href={SETTINGS_HREF} data-testid="profile-settings" onClick={onSettings}>
                  <MenuIcon />
                  <span className="visually-hidden">{SETTINGS_ENTRY}</span>
                </a>
              ) : null}
            </div>

            {/* The face in its ring, the three numbers beside it, the name and the bio under them, then the profile's buttons.
                v1.1 step 3: an account's handle and avatar, editable here (the row's test id then). */}
            <div className={empty && !adultCounts ? 'profile__who profile__who--bare' : 'profile__who'} data-testid={identity ? 'profile-identity' : undefined}>
              <ProfileFace handle={signedIn?.handle} className="profile__face">
                {signedIn?.avatar || mine?.photo ? (
                  <Face id={signedIn?.avatar} photo={mine?.photo} adult={mine?.adult === true} size="xl" />
                ) : (
                  <span className="profile__guest" aria-hidden="true">
                    <PersonIcon width={36} height={36} />
                  </span>
                )}
              </ProfileFace>
              {adultCounts ? (
                // 2026-12-09: an adult account's page counts, as Instagram's: games, followers, following.
                <dl className="profile__stats" data-testid="profile-stats" data-kind="page">
                  <div className="profile__stat" data-stat="games">
                    <dt>{tn(adultCounts.gamesCount, 'game', 'games')}</dt>
                    <dd>{formatCount(adultCounts.gamesCount)}</dd>
                  </div>
                  <div className="profile__stat" data-stat="followers">
                    <dt>{tn(adultCounts.followerCount ?? 0, 'follower', 'followers')}</dt>
                    <dd>{formatCount(adultCounts.followerCount ?? 0)}</dd>
                  </div>
                  <div className="profile__stat" data-stat="following">
                    <dt>{followingLabel(adultCounts.followingCount ?? 0)}</dt>
                    <dd>{formatCount(adultCounts.followingCount ?? 0)}</dd>
                  </div>
                </dl>
              ) : empty ? null : (
                // A guest's, a teen's (the canvas's teen row) and a device without the server's: this device's history.
                <dl className="profile__stats" data-testid="profile-stats">
                  <div className="profile__stat" data-stat="games">
                    <dt>{tn(stats.games, 'game tried', 'games tried')}</dt>
                    <dd>{stats.games}</dd>
                  </div>
                  <div className="profile__stat" data-stat="time">
                    <dt>{tr('played')}</dt>
                    <dd>{playTimeLabel(stats.seconds)}</dd>
                  </div>
                  <div className="profile__stat" data-stat="bests">
                    <dt>{tn(stats.bests, 'personal best', 'personal bests')}</dt>
                    <dd>{stats.bests}</dd>
                  </div>
                </dl>
              )}
              <div className="profile__name">
                {displayName ? (
                  <p className="profile__display" data-testid="profile-name">
                    <span className="profile__display-text">{displayName}</span>
                    {badge}
                    {tag}
                  </p>
                ) : null}
                {identity && !displayName ? (
                  <p className="profile__handle">
                    <span>{identity.handle ? `@${identity.handle}` : NO_HANDLE_LINE}</span>
                    {identity.handle ? badge : null}
                    {identity.handle ? tag : null}
                  </p>
                ) : null}
                {bio ? (
                  <p className="profile__bio" data-testid="profile-bio">
                    {bio}
                  </p>
                ) : null}
                {/* 2026-12-09: a signed-in head is the name, the badge and the bio; "Signed in as" went to the foot, by Sign out. */}
                {signedIn ? null : (
                  <p className="grid__line profile__line" data-testid="profile-private">
                    {PROFILE_PRIVATE}
                  </p>
                )}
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
                {shareable ? (
                  <button type="button" className="btn profile__btn" data-testid="profile-share" onClick={shareProfile}>
                    {SHARE_PROFILE}
                  </button>
                ) : null}
                {identity?.handle && creatorActions ? (
                  <a
                    className="btn profile__btn profile__btn--round"
                    href={creatorHref(identity.handle)}
                    data-testid="own-creator-page"
                    onClick={(event) => {
                      if (!isPlainClick(event) || !identity.handle) return;
                      event.preventDefault();
                      creatorActions.open(identity.handle);
                    }}
                  >
                    <PersonIcon width={20} height={20} />
                    <span className="visually-hidden">{CREATOR_PAGE_LINK}</span>
                  </a>
                ) : null}
                {!signedIn && onSignIn ? (
                  <button type="button" className="btn profile__btn" aria-haspopup="dialog" onClick={onSignIn}>
                    {tr('Sign in')}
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

            {/* 2026-12-09: the trophies (the boards' figures; the streak 16 and over only). */}
            {signedIn && mine?.trophies ? <Trophies trophies={mine.trophies} testId="profile-trophies" /> : null}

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

            {/* 2026-12-09: the grid's tabs (Games, Liked, Saved) over the posters three a row, swapped in place. */}
            <div className="profile__tabs">
              <div className="subtabs" role="tablist" aria-label={PROFILE_GRID_LABEL} data-testid="profile-grid-tabs">
                {gridTabs.map(({ id, label }, i) => (
                  <button
                    key={id}
                    ref={(node) => {
                      tabRefs.current[i] = node;
                    }}
                    type="button"
                    role="tab"
                    className="subtabs__chip"
                    id={`${tabsId}-${id}`}
                    aria-selected={tab === id}
                    aria-controls={`${tabsId}-panel`}
                    tabIndex={tab === id ? 0 : -1}
                    data-subtab={id}
                    onClick={() => setTab(id)}
                    onKeyDown={(event) => onTabKey(event, i)}
                  >
                    {GRID_ICONS[id]}
                    <span className="subtabs__label">{label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="profile__panel" role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-${tab}`} data-testid="profile-panel" data-tab={tab}>
              {tab === 'moments' && momentsHandle ? (
                <MomentsGrid handle={momentsHandle} games={games} own onPlay={(entry) => openGame(entry.id, document.activeElement instanceof HTMLElement ? document.activeElement : document.body)} reports={reports} />
              ) : tiles.length ? (
                <ol className="profile__grid" role="list" data-testid="profile-grid">
                  {tiles.map((entry, i) => {
                    const played = tab === 'games' ? plays.get(entry.id) : undefined;
                    return (
                      <li key={entry.id} className="profile__cell" data-game={entry.id}>
                        <GameTile
                          entry={entry}
                          href={gameHref(entry.id)}
                          eager={i < 6}
                          testId="profile-tile"
                          studio={entry.studio === true}
                          onOpen={(game, tile) => openGame(game.id, tile)}
                          detail={
                            played ? (
                              <span className="tile__plays" data-testid="tile-plays">
                                <PlayIcon width={12} height={12} />
                                {formatCount(played)}
                                <span className="visually-hidden"> {tn(played, 'play', 'plays')}</span>
                              </span>
                            ) : undefined
                          }
                        />
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="profile__panel-empty" data-testid="profile-panel-empty">
                  {PROFILE_GRID_EMPTY[tab]}
                </p>
              )}
              {tab === 'saved' && onSaved ? (
                <a className="profile__see-all" href={SAVED_HREF} data-testid="profile-saved-all" onClick={onSaved}>
                  {SEE_ALL_SAVED}
                </a>
              ) : null}
            </div>

            {empty ? (
              <div className="profile__empty diecut" data-testid="profile-empty">
                <h3 className="profile__empty-title">{PROFILE_EMPTY.title}</h3>
                <p className="profile__empty-line">{PROFILE_EMPTY.line}</p>
              </div>
            ) : (
              <>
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
                                  {tr('Best')} <strong>{record.best?.score}</strong>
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
                <div className="profile__clear profile__signed">
                  <p className="profile__signed-line" data-testid="profile-account-line">
                    {/* 13 to 15: never the first name (the owner's rule of 2026-12-07). */}
                    {accountLine(teen ? undefined : signedIn.name)}
                  </p>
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
        {/* Step 31: a best's Challenge (and 2026-12-09 Share profile) says what happened here (Link copied), the app's note at the foot of the screen. */}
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
  /** The line under the title (part 4b: words with a handle's verified badge in them, in Activity). */
  line: ReactNode;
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
