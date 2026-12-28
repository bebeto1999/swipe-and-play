import { t as tr } from '@sap/shared/i18n';
import { useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { crownAlertLine, milestoneKey, milestoneLine, type Challenge, type Milestone } from '@sap/shared';
import { loadCatalogIndex, pictureUrls, type CatalogEntry } from '../catalog/catalog';
import { CatalogFailed } from '../catalog/CatalogFailed';
import type { StudioCatalog } from '../catalog/studioGames';
import { useStudioGames } from '../catalog/useStudioGames';
import { appEvents } from '../events/app';
import { ClipIcon, CrownIcon, FlagIcon, GalleryIcon, PlaneIcon, PlayIcon, StarIcon } from '../feed/icons';
import type { Tracker } from '../events/track';
import { GamePlayer } from '../grid/GamePlayer';
import { useOpenGame } from '../grid/openGame';
import { appReports, type ReportsStore } from '../moderation/reports';
import { useVisibleGames } from '../moderation/useReports';
import { perf as appPerf, type Perf } from '../perf/perf';
import type { HistoryStore } from '../profile/history';
import { ProfileRow, dayLabel } from '../profile/Profile';
import { formatScore } from '../social/challengeLink';
import { appChallenges, receivedOutcome, type ChallengeRecord, type ChallengesStore } from '../social/challenges';
import type { ReactionsStore } from '../social/reactions';
import { appSocial, type CreatorActivityRow, type RemixAlert, type SocialSource } from '../social/creators';
import { REMIX_WORDS } from '@sap/shared/remix';
import { useChallenges } from '../social/useChallenges';
import { appAccounts } from '../identity/appAccounts';
import type { Accounts } from '../identity/account';
import { Face } from '../identity/Face';
import { useAccount } from '../identity/useAccount';
import { VerifiedBadge } from '../identity/VerifiedBadge';
import { mediaKeyUrl } from '../media/media';
import { appProfile, profilePhotoUrl, type ProfileSource } from '../profile/profileData';
import { pageShareData } from '../profile/ProfileBits';
import { useMyProfile } from '../profile/useMyProfile';
import { CreatorContext, creatorHref } from '../social/CreatorLine';
import { browserShareEnv, gameShareData, shareEventData, shareLink, shareNoteFor, type ShareEnv } from '../social/share';
import { MILESTONE_SHARE_COPY, MilestoneShareSheet, type FileShareEnv } from './MilestoneShare';
import type { MilestonePictureData } from './milestonePicture';
import { momentLiveText, momentRefusedText } from '@sap/shared/moments';
import type { MomentRecent } from '../moments/momentSource';
import { MomentsContext } from '../moments/offer';
import { teaserRefusalDetailText, teaserRefusalText, type StoryRecent } from '@sap/shared/teasers';
import { TeasersContext } from '../teasers/teaserState';

/**
 * Activity (v1.1 step 2, `soctabs`): the tab bar's fourth tab (`/?activity=1`), what happened around the
 * player, newest first, from what this device knows today (step 31's challenges, `social/challenges.ts`):
 * a friend's challenge opened here and how the player stands against it (beaten, tied, still standing,
 * not played yet), and the scores the player sent as challenges. Whether a friend beat a sent score is
 * on the friend's phone (the events carry no challenge id, by design: `docs/challenges.md`), so the
 * list says so in one line instead of guessing. Likes on the player's own games: the server counts them
 * for the creator's stats (step 39), but other players' apps do not deal creator games yet (v1.1 step 3),
 * so every like so far is the creator's own: one honest line, no count. Afterglow (AfterglowActivity): the head and its
 * muted line, then the group as the profile's rows (a 48px poster with a small mark on its corner, a flag for a friend's
 * challenge, a plane for a score sent; the title, one muted line, the day at the right, on hairlines). Empty (nothing yet):
 * the raised panel with one line on how it fills. A row opens its game over the list in the grid's player (a received
 * challenge with its target on the card), like the profile's rows.
 * Nothing here is tracked beyond what an opened card tracks itself.
 * Branch app-without-engine (2026-12-07): v2.0 step 30's "Your games" group and the "Likes on your games" line were about
 * the creator's own games, made in the makers that went with the engine; they come back with the new engine's makers.
 * Weekly crowns (2026-12-10): a signed-in player's lost crowns come first, from the server (`my_creator_activity`, kind
 * `crown`): "@kim took your crown on Hop — take it back", a crown on the poster's corner; the row opens the game. In-app only
 * (no push); the server never sends one for a held or hidden claim.
 * Part 6 (2026-12-10): "Your moments" first for a signed-in player: each moment of the last 14 days and what became of it
 * (`my_moment_status`): "Your moment on Paint Grab is live", or "couldn't be used:" and the calm reason, or still being
 * checked; the row opens the game.
 * Part 2, "Teasers" (2026-12-10), stories since docs/stories.md (2026-12-11): "Your stories" first for a signed-in
 * player: each story of the last 14 days and what became of it (`my_teaser_status`): "Your story is live", "was live for
 * 24 hours", "is being checked", "couldn't be used:" with the calm reason and then, on its own line, WHY and where ("The
 * picture check flagged the frame at 0:04.", `teaserRefusalDetailText`), or dropped when it was not checked within 48
 * hours. A story needs no game: with a tagged game the row is the game's (its poster, its title, and it opens the game);
 * without one it is a plain row (a drawn tile, the caption or "Photo story" / "Video story") that opens nothing.
 * A refused moment says its why on a second line the same way (`parseRefusalDetail` on `my_moment_status`).
 */
export const ACTIVITY_TITLE = tr('Activity');
export const ACTIVITY_LINE = tr('What happened with your challenges, newest first. Kept on this device.');
export const ACTIVITY_EMPTY = {
  title: tr('Nothing here yet'),
  line: tr('Send a friend a challenge from a game’s result, or open one a friend sent you: what happens shows up here.'),
};
export const ACTIVITY_CHALLENGES = tr('Challenges');
/** Weekly crowns: the group of crowns the player lost, and the head's line while it shows (it is not only this device's). */
export const ACTIVITY_CROWNS = tr('Crowns');
export const ACTIVITY_CROWNS_LINE = tr('Your crowns and your challenges, newest first.');
/** Part 6: the group of the player's moments (Share my run), and the head's line while it shows. */
export const ACTIVITY_MOMENTS = tr('Your moments');
export const ACTIVITY_MOMENTS_LINE = tr('Your moments, crowns and challenges, newest first.');
/** A moment still on its way through the checks. */
export const momentCheckingText = (title: string): string => tr`Checking your moment on ${title}…`;
/** Stories: the group of the player's stories, and the head's line while it shows. */
export const ACTIVITY_TEASERS = tr('Your stories');
export const ACTIVITY_TEASERS_LINE = tr('Your stories, moments, crowns and challenges, newest first.');
/** A story's lines (no game in them: a story needs none). The shared `teaserLiveText(title)` family is the teasers' of before. */
export const STORY_LIVE_TEXT = tr('Your story is live');
export const STORY_CHECKING_TEXT = tr('Your story is being checked');
export const STORY_ENDED_TEXT = tr('Your story was live for 24 hours');
/**
 * Why a story was not used, in a story's words. The shared `teaserRefusalText` is the teasers' of before: it says "the
 * video" (a photo story has none) and "creators" (everyone with a name shares stories now); the rest is said as it says it.
 */
export function storyRefusalText(reason: string | null | undefined, kind: StoryRecent['kind'] = 'video'): string {
  if (reason === 'media' && kind === 'photo') return tr('the photo could not be read.');
  if (reason === 'age') return tr('faces and voices are for people 16 and over.');
  return teaserRefusalText(reason);
}
export const storyRefusedText = (reason: string | null | undefined, kind: StoryRecent['kind'] = 'video'): string => tr`Your story couldn’t be used: ${storyRefusalText(reason, kind)}`;
export const STORY_DROPPED_TEXT = tr`Your story was dropped: ${teaserRefusalText('time')}`;
/** A story with no game: its row's title when it has no caption. */
export const STORY_PHOTO_TITLE = tr('Photo story');
export const STORY_VIDEO_TITLE = tr('Video story');
/** Part 4b: the group of the creator's milestones (100, 1,000, 10,000 plays or followers), and the head's line while it shows. */
export const ACTIVITY_MILESTONES = tr('Milestones');
export const ACTIVITY_MILESTONES_LINE = tr('Your milestones, crowns and challenges, newest first.');

/**
 * Part 4b (faces everywhere): a crown alert's words with the taker's badge right after their handle (the words stay
 * `crownAlertLine`'s; the badge says "Verified" to assistive tech).
 */
export function crownLine(alert: CrownAlert, title: string): ReactNode {
  const line = crownAlertLine(alert.byHandle, title);
  if (!alert.byHandle || !alert.byVerified) return line;
  const name = `@${alert.byHandle}`;
  return (
    <>
      {name}
      <VerifiedBadge className="activity__verified" />
      {line.slice(name.length)}
    </>
  );
}

/** The player as a milestone's picture shows them (their own profile; `adult` false: no picture with numbers). */
export interface MilestoneMe {
  handle: string;
  avatar?: string;
  /** The screened photo's key (16 and over). */
  photo?: string | null;
  adult: boolean;
  verified: boolean;
}

/** A crown alert the server sent (`my_creator_activity`, kind `crown`). */
export type CrownAlert = Extract<CreatorActivityRow, { kind: 'crown' }>;

export interface CrownItem {
  entry: CatalogEntry;
  alert: CrownAlert;
  line: ReactNode;
}

/** The crown alerts whose games are listed, newest first, each with its line. */
/** Remix, rethought (2026-12-16): the section of remixes of the player's games, and each row's words. */
export const ACTIVITY_REMIXES = tr('Remixes');
export const remixLine = (alert: Pick<RemixAlert, 'byHandle' | 'title'>): string => `${alert.byHandle ? `@${alert.byHandle}` : tr('Someone')} ${REMIX_WORDS.activity(alert.title)}`;

export interface RemixItem {
  entry: CatalogEntry;
  alert: RemixAlert;
  line: string;
}

/** The remixes whose games could be read (the remix itself: the row opens it), newest first, each remix once. */
export function remixItems(alerts: readonly RemixAlert[], games: readonly CatalogEntry[]): RemixItem[] {
  const byId = new Map(games.map((game) => [game.id, game]));
  const seen = new Set<string>();
  return alerts
    .flatMap((alert) => {
      const entry = byId.get(alert.remix);
      if (!entry || seen.has(alert.remix)) return [];
      seen.add(alert.remix);
      return [{ entry, alert, line: remixLine(alert) }];
    })
    .sort((a, b) => b.alert.at - a.alert.at);
}

export function crownItems(alerts: readonly CrownAlert[], games: readonly CatalogEntry[]): CrownItem[] {
  const byId = new Map(games.map((game) => [game.id, game]));
  return alerts
    .flatMap((alert) => {
      const entry = byId.get(alert.game);
      return entry ? [{ entry, alert, line: crownLine(alert, entry.title) }] : [];
    })
    .sort((a, b) => b.alert.at - a.alert.at);
}
/** Under the list when it holds a sent challenge: the friend's answer is not on this device. */
export const SENT_NOTE = tr('Whether a friend beats a score you sent shows on their phone, not here: there is no shared scoreboard yet.');
export const BACK_TO_ACTIVITY = tr('Back to Activity');
/** The history state key of a game opened from Activity: the browser's Back closes it. */
export const ACTIVITY_GAME_STATE = 'sapActivityGame';

/** When a record last moved: a received challenge's last run, else when it was opened or sent. */
export const activityAt = (record: ChallengeRecord): number => (record.kind === 'received' ? Math.max(record.at, record.last ?? 0) : record.at);

/** A record in one sentence, the player's side of it. */
export function activityLine(record: ChallengeRecord): string {
  const target = formatScore(record.target);
  if (record.kind === 'sent') return tr`You challenged a friend to beat your ${target}.`;
  const outcome = receivedOutcome(record);
  if (outcome === null || record.best === undefined) return tr`A friend challenged you to beat ${target}. Not played yet.`;
  if (outcome === 'beat') return tr`You beat a friend’s ${target} with ${formatScore(record.best)}.`;
  if (outcome === 'tied') return tr`You tied a friend’s ${target}.`;
  return tr`A friend’s ${target} still stands. Your best is ${formatScore(record.best)}.`;
}

export interface ActivityItem {
  entry: CatalogEntry;
  record: ChallengeRecord;
  at: number;
  line: string;
}

/** The records whose games are in the catalog, newest move first, each with its line. */
export function activityItems(records: readonly ChallengeRecord[], games: readonly CatalogEntry[]): ActivityItem[] {
  const byId = new Map(games.map((game) => [game.id, game]));
  return records
    .flatMap((record) => {
      const entry = byId.get(record.game);
      return entry ? [{ entry, record, at: activityAt(record), line: activityLine(record) }] : [];
    })
    .sort((a, b) => b.at - a.at);
}

export interface ActivityProps {
  /** The catalog as published (tests, or what the app loaded); loaded from `/catalog/index.json` without it. */
  games?: CatalogEntry[];
  challenges?: ChallengesStore;
  reports?: ReportsStore;
  reactions?: ReactionsStore;
  history?: HistoryStore;
  events?: Tracker;
  perf?: Perf;
  gamesOrigin?: string;
  /** The app holds the open game still (a sheet is over it). */
  paused?: boolean;
  /** The clock the days are read against (tests). */
  now?: () => number;
  /** The merge with mMiner: where a Studio game a challenge names is fetched by id when the catalog does not carry it; the app's by default (`null`: none). */
  studio?: StudioCatalog | null;
  /** Weekly crowns: where the crown alerts come from (`creatorActivity`); the app's by default (`null`: none). */
  social?: SocialSource | null;
  /** Part 4b: the player's own page (a milestone's picture: their face, handle, badge, and whether 16 and over). */
  profile?: ProfileSource | null;
  accounts?: Accounts;
  /** Part 4b: the phone's share abilities (tests pass fakes). */
  share?: ShareEnv;
  fileShare?: FileShareEnv;
  makePicture?: (data: MilestonePictureData) => Promise<Blob>;
}

type Lookup = { status: 'loading' } | { status: 'failed'; message: string } | { status: 'found'; games: CatalogEntry[] };

export function Activity({ games, studio, social, profile: profileProp, accounts: accountsProp, ...rest }: ActivityProps) {
  const [lookup, setLookup] = useState<Lookup>(() => (games ? { status: 'found', games } : { status: 'loading' }));
  const [tries, setTries] = useState(0);
  const [crowns, setCrowns] = useState<CrownAlert[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  // Remix, rethought: who put themselves in the player's games.
  const [remixes, setRemixes] = useState<RemixAlert[]>([]);
  // Part 6: the player's moments of the last 14 days and what became of them (none for a guest or without the server).
  const momentActions = useContext(MomentsContext);
  const [moments, setMoments] = useState<MomentRecent[]>([]);
  // Stories: the player's stories of the last 14 days (none for a guest or without the server).
  const teaserActions = useContext(TeasersContext);
  const [teasers, setTeasers] = useState<StoryRecent[]>([]);
  // Part 4b: the player's own page, for a milestone's picture (a guest, or no server: none).
  const accounts = useAccount(accountsProp ?? appAccounts());
  const view = accounts.view();
  const profileSource = profileProp === undefined ? appProfile() : profileProp;
  const mine = useMyProfile(profileSource, view.kind === 'account' ? view.id : null);
  const handle = mine?.handle ?? (view.kind === 'account' ? view.handle : undefined);
  const avatar = mine?.avatar ?? (view.kind === 'account' ? view.avatar : undefined);
  // 16 and over: the server's word when it has one, else the band this device was told; unknown is not adult.
  const adult = mine ? mine.adult : view.kind === 'account' && view.band === 'adult';
  const me: MilestoneMe | undefined = handle ? { handle, ...(avatar ? { avatar } : {}), photo: adult ? (mine?.photo ?? null) : null, adult, verified: mine?.verified === true } : undefined;
  // Weekly crowns: the server's alerts for a signed-in player (a guest, no server, or one before the migration: none).
  useEffect(() => {
    const source = social === undefined ? appSocial() : social;
    if (!source?.creatorActivity) return;
    let on = true;
    source
      .creatorActivity()
      .then((rows) => {
        if (!on) return;
        setCrowns(rows.filter((row): row is CrownAlert => row.kind === 'crown'));
        setRemixes(rows.filter((row): row is RemixAlert => row.kind === 'remix'));
        // Part 4b: the creator's milestones (one row per kind, step and game).
        const seen = new Set<string>();
        setMilestones(
          rows.flatMap((row) => {
            if (row.kind !== 'milestone' || seen.has(milestoneKey(row.milestone))) return [];
            seen.add(milestoneKey(row.milestone));
            return [row.milestone];
          }),
        );
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [social]);
  const signedIn = view.kind === 'account';
  useEffect(() => {
    if (!momentActions || !signedIn) return;
    let on = true;
    momentActions.source
      .status()
      .then((status) => {
        if (on && status) setMoments(status.recent);
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [momentActions, signedIn]);
  useEffect(() => {
    if (!teaserActions || !signedIn) return;
    let on = true;
    teaserActions.source
      .status()
      .then((status) => {
        if (on && status) setTeasers(status.recent);
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [teaserActions, signedIn]);
  // The merge with mMiner: a challenge (or a lost crown) on a Studio game older than the newest the catalog carries still lists it.
  const challenges = useChallenges(rest.challenges ?? appChallenges());
  const named = [...challenges.list().map((record) => record.game), ...crowns.map((alert) => alert.game), ...milestones.flatMap((m) => (m.game ? [m.game] : [])), ...moments.map((m) => m.game), ...teasers.flatMap((t) => (t.game ? [t.game] : [])), ...remixes.map((r) => r.remix)];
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

  if (lookup.status === 'loading') return <p className="feed__note">{tr('Finding your activity')}</p>;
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
  return <ActivityView games={listed ?? lookup.games} crowns={crowns} remixes={remixes} milestones={milestones} moments={moments} teasers={teasers} me={me} {...rest} />;
}

export interface ActivityViewProps extends Omit<ActivityProps, 'games' | 'studio' | 'social' | 'profile' | 'accounts'> {
  games: CatalogEntry[];
  /** Weekly crowns: the crowns the player lost (the server's), newest first. */
  crowns?: readonly CrownAlert[];
  /** Remix, rethought: the remixes of the player's games (the server's), newest first. */
  remixes?: readonly RemixAlert[];
  /** Part 4b: the creator's milestones (the server's), newest first. */
  milestones?: readonly Milestone[];
  /** Part 6: the player's moments (the server's), newest first. */
  moments?: readonly MomentRecent[];
  /** Stories: the player's stories (the server's), newest first. */
  teasers?: StoryRecent[];
  /** Part 4b: who the player is, for a milestone's Share (none: a guest; no Share). */
  me?: MilestoneMe | undefined;
}

export interface MomentItem {
  entry: CatalogEntry;
  moment: MomentRecent;
  line: string;
  /** Why and where it was refused ("The picture check flagged the frame at 0:04."), when the server said. */
  detail: string | null;
}

/** Part 6: the moments to list, newest first, each with its line (only while its game is listed). */
export function momentItems(moments: readonly MomentRecent[], games: readonly CatalogEntry[]): MomentItem[] {
  const byId = new Map(games.map((entry) => [entry.id, entry]));
  return moments.flatMap((moment) => {
    const entry = byId.get(moment.game);
    if (!entry) return [];
    const refused = moment.status === 'refused' || moment.status === 'error';
    const line = moment.status === 'live' ? momentLiveText(entry.title) : refused ? momentRefusedText(entry.title, moment.reason) : momentCheckingText(entry.title);
    // A moment is a video: the frame's clock when the picture check said where.
    return [{ entry, moment, line, detail: refused ? teaserRefusalDetailText(moment.reason, moment, 'video') : null }];
  });
}

export interface TeaserItem {
  /** The tagged game while it is listed here; null for a story with no game (or one whose game is not listed). */
  entry: CatalogEntry | null;
  teaser: StoryRecent;
  /** The row's title without a game: the caption, else "Photo story" / "Video story". */
  title: string;
  /** When it was made (ms). */
  at: number;
  line: string;
  /** Why and where it was refused, on its own line (`teaserRefusalDetailText`); null when there is no more to say. */
  detail: string | null;
}

/** A story's line: live, ended, refused (the calm reason), dropped (not checked within 48 h), or being checked. */
export function teaserLine(teaser: Pick<StoryRecent, 'status' | 'reason'> & Partial<Pick<StoryRecent, 'kind'>>): string {
  switch (teaser.status) {
    case 'live':
      return STORY_LIVE_TEXT;
    case 'ended':
      return STORY_ENDED_TEXT;
    case 'refused':
      return storyRefusedText(teaser.reason, teaser.kind);
    case 'error':
      return teaser.reason === 'time' ? STORY_DROPPED_TEXT : storyRefusedText(teaser.reason, teaser.kind);
    default:
      return STORY_CHECKING_TEXT;
  }
}

/** The stories to list, newest first, each with its line: every one, with or without a game. */
export function teaserItems(teasers: readonly StoryRecent[], games: readonly CatalogEntry[]): TeaserItem[] {
  const byId = new Map(games.map((entry) => [entry.id, entry]));
  return teasers.map((teaser) => {
    const at = Date.parse(teaser.at);
    const refused = teaser.status === 'refused' || teaser.status === 'error';
    return {
      entry: (teaser.game ? byId.get(teaser.game) : undefined) ?? null,
      teaser,
      title: teaser.caption || (teaser.kind === 'photo' ? STORY_PHOTO_TITLE : STORY_VIDEO_TITLE),
      at: Number.isFinite(at) ? at : 0,
      line: teaserLine(teaser),
      detail: refused ? teaserRefusalDetailText(teaser.reason, teaser, teaser.kind) : null,
    };
  });
}

/** A row's line with the refusal's detail under it (its own line, so "why" reads apart from "what"). */
const withDetail = (line: string, detail: string | null): ReactNode =>
  detail ? (
    <>
      {line}
      <span className="activity__detail" data-testid="activity-detail">
        {detail}
      </span>
    </>
  ) : (
    line
  );

export interface MilestoneItem {
  milestone: Milestone;
  /** The game (plays); none for followers. */
  entry: CatalogEntry | null;
  line: string;
}

/** The milestones to list, newest first: a plays milestone only while its game is listed (a game reported here is not). */
export function milestoneItems(milestones: readonly Milestone[], games: readonly CatalogEntry[]): MilestoneItem[] {
  const byId = new Map(games.map((game) => [game.id, game]));
  return milestones
    .flatMap((milestone): MilestoneItem[] => {
      if (milestone.kind === 'followers') return [{ milestone, entry: null, line: milestoneLine(milestone) }];
      const entry = milestone.game ? byId.get(milestone.game) : undefined;
      return entry ? [{ milestone, entry, line: milestoneLine({ ...milestone, title: entry.title }) }] : [];
    })
    .sort((a, b) => b.milestone.at - a.milestone.at);
}

/** A game's picture for a milestone's picture: its still or poster, else a Studio game's poster on the media origin. */
const gamePicture = (entry: CatalogEntry | null): string | null => (entry ? (pictureUrls(entry)[0] ?? (entry.poster ? mediaKeyUrl(entry.poster) : null)) : null);

/** The list over a loaded catalog, and the player over it when a row is open. */
export function ActivityView({ games: published, crowns = [], remixes = [], milestones = [], moments = [], teasers = [], me, challenges: challengesProp, reports, reactions, history, events: eventsProp, perf = appPerf, gamesOrigin, paused = false, now = Date.now, share, fileShare, makePicture }: ActivityViewProps) {
  // A game reported on this device is left out (and an open one closes).
  const games = useVisibleGames(published, reports ?? appReports());
  const challenges = useChallenges(challengesProp ?? appChallenges());
  const events = eventsProp ?? appEvents();
  const titleId = useId();
  const listId = useId();
  const crownsId = useId();
  const [dare, setDare] = useState<Challenge | null>(null);
  const { openId, open, back } = useOpenGame(ACTIVITY_GAME_STATE, '[data-testid="activity-player"] .card__play');
  const opened = openId === null ? null : (games.find((game) => game.id === openId) ?? null);
  const items = activityItems(challenges.list(), games);
  const lost = crownItems(crowns, games);
  const remixesId = useId();
  const remixed = remixItems(remixes, games);
  const reached = milestoneItems(milestones, games);
  const milestonesId = useId();
  const momentsId = useId();
  const posted = momentItems(moments, games);
  const teasersId = useId();
  const teased = teaserItems(teasers, games);
  const creatorActions = useContext(CreatorContext);
  // Part 4b: the milestone whose picture is being shared (16 and over), and the note a plain share leaves.
  const [sharing, setSharing] = useState<MilestonePictureData | null>(null);
  const [note, setNote] = useState('');
  const busy = useRef(false);
  const sent = items.some((item) => item.record.kind === 'sent');
  const today = now();
  const empty = items.length === 0 && lost.length === 0 && remixed.length === 0 && reached.length === 0 && posted.length === 0 && teased.length === 0;

  /**
   * A milestone's Share: 16 and over, the picture's sheet; under 16 (or an unknown band) the plain link, never a picture with
   * numbers: the game's link for plays, the player's page for followers. A game's share counts like the card's (`share`).
   */
  const shareMilestone = (item: MilestoneItem) => {
    if (!me) return;
    setNote('');
    const context = item.entry ? { game: item.entry.id, template: item.entry.template } : null;
    if (me.adult) {
      setSharing({ milestone: item.entry ? { ...item.milestone, title: item.entry.title } : item.milestone, handle: me.handle, avatar: me.avatar, photoUrl: profilePhotoUrl(me.photo), verified: me.verified, pictureUrl: gamePicture(item.entry) });
      return;
    }
    if (busy.current) return;
    busy.current = true;
    const data = item.entry ? gameShareData(item.entry) : pageShareData(me.handle);
    void shareLink(data, share ?? browserShareEnv())
      .then(({ outcome, url }) => {
        const said = shareEventData(outcome);
        if (said && context) events.track('share', said, context);
        setNote(shareNoteFor(outcome, url)?.text ?? '');
      })
      .finally(() => {
        busy.current = false;
      });
  };
  const shared = (data: MilestonePictureData) => {
    const entry = data.milestone.game ? games.find((game) => game.id === data.milestone.game) : undefined;
    if (entry) events.track('share', { via: 'native' }, { game: entry.id, template: entry.template });
  };

  // An event about a catalog game gets its template from here.
  useEffect(() => {
    events.knowGames(games);
  }, [events, games]);

  // The open game was reported from its card: it is hidden now, so the player closes.
  useEffect(() => {
    if (openId !== null && opened === null) back();
  }, [openId, opened, back]);

  return (
    <div className="activity-home" data-testid="activity-home" data-open={opened ? 'true' : undefined}>
      <div className={opened ? 'activity__screen activity__screen--behind' : 'activity__screen'} inert={opened !== null || sharing !== null}>
        <section className="grid activity" aria-labelledby={titleId} data-testid="activity" data-empty={empty ? 'true' : undefined}>
          <div className="activity__body">
            <div className="grid__head">
              <h2 className="grid__title" id={titleId} tabIndex={-1}>
                {ACTIVITY_TITLE}
              </h2>
              <p className="grid__line">{teased.length ? ACTIVITY_TEASERS_LINE : posted.length ? ACTIVITY_MOMENTS_LINE : reached.length ? ACTIVITY_MILESTONES_LINE : lost.length ? ACTIVITY_CROWNS_LINE : ACTIVITY_LINE}</p>
            </div>

            {teased.length ? (
              <section className="activity__section" aria-labelledby={teasersId} data-testid="activity-teasers">
                <h3 className="activity__section-title" id={teasersId}>
                  {ACTIVITY_TEASERS}
                </h3>
                <ol className="profile__history" role="list" aria-labelledby={teasersId}>
                  {teased.map(({ entry, teaser, title, at, line, detail }, i) => (
                    <li key={`teaser:${teaser.id}`} className="profile__row-item" data-game={entry?.id} data-kind="teaser" data-story={teaser.kind} data-status={teaser.status}>
                      {entry ? (
                        <ProfileRow
                          entry={entry}
                          line={withDetail(line, detail)}
                          at={at}
                          today={today}
                          eager={i < 6}
                          testId="activity-teaser"
                          badge={<PlayIcon width={12} height={12} strokeWidth={2.6} />}
                          onOpen={(row) => {
                            setDare(null);
                            open(entry.id, row);
                          }}
                        />
                      ) : (
                        // No game: nothing to open. The same row, drawn plain (a tile for a photo or a video).
                        <div className="profile__row activity__story" data-testid="activity-teaser">
                          <span className="profile__thumb-box">
                            <span className="profile__thumb activity__story-tile" aria-hidden="true">
                              {teaser.kind === 'photo' ? <GalleryIcon width={22} height={22} /> : <ClipIcon width={22} height={22} />}
                            </span>
                          </span>
                          <span className="profile__row-text">
                            <span className="profile__row-title">{title}</span>
                            <span className="profile__row-line">{withDetail(line, detail)}</span>
                          </span>
                          <time className="profile__row-when" dateTime={new Date(at).toISOString()}>
                            {dayLabel(at, today)}
                          </time>
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            {posted.length ? (
              <section className="activity__section" aria-labelledby={momentsId} data-testid="activity-moments">
                <h3 className="activity__section-title" id={momentsId}>
                  {ACTIVITY_MOMENTS}
                </h3>
                <ol className="profile__history" role="list" aria-labelledby={momentsId}>
                  {posted.map(({ entry, moment, line, detail }, i) => (
                    <li key={`moment:${moment.id}`} className="profile__row-item" data-game={entry.id} data-kind="moment" data-status={moment.status}>
                      <ProfileRow
                        entry={entry}
                        line={withDetail(line, detail)}
                        at={moment.at}
                        today={today}
                        eager={i < 6}
                        testId="activity-moment"
                        badge={<PlayIcon width={12} height={12} strokeWidth={2.6} />}
                        onOpen={(row) => {
                          setDare(null);
                          open(entry.id, row);
                        }}
                      />
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            {reached.length ? (
              <section className="activity__section" aria-labelledby={milestonesId} data-testid="activity-milestones">
                <h3 className="activity__section-title" id={milestonesId}>
                  {ACTIVITY_MILESTONES}
                </h3>
                <ol className="profile__history" role="list" aria-labelledby={milestonesId}>
                  {reached.map((item, i) => (
                    <li key={milestoneKey(item.milestone)} className="profile__row-item milestone-row" data-kind="milestone" data-milestone={item.milestone.kind} data-step={item.milestone.step}>
                      {item.entry ? (
                        <ProfileRow
                          entry={item.entry}
                          line={item.line}
                          at={item.milestone.at}
                          today={today}
                          eager={i < 6}
                          testId="activity-milestone"
                          badge={<StarIcon width={12} height={12} strokeWidth={2.6} />}
                          onOpen={(row) => {
                            setDare(null);
                            open(item.entry!.id, row);
                          }}
                        />
                      ) : (
                        <a
                          className="profile__row"
                          href={me ? creatorHref(me.handle) : undefined}
                          data-testid="activity-milestone"
                          onClick={(event) => {
                            if (!me || !creatorActions || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                            event.preventDefault();
                            creatorActions.open(me.handle);
                          }}
                        >
                          <span className="profile__thumb-box">
                            <Face id={me?.avatar} photo={me?.photo} adult={me?.adult === true} size="md" className="milestone-row__face" />
                            <span className="profile__badge" aria-hidden="true">
                              <StarIcon width={12} height={12} strokeWidth={2.6} />
                            </span>
                          </span>
                          <span className="profile__row-text">
                            <span className="profile__row-title">{item.line}</span>
                          </span>
                          <time className="profile__row-when" dateTime={new Date(item.milestone.at).toISOString()}>
                            {dayLabel(item.milestone.at, today)}
                          </time>
                        </a>
                      )}
                      {me ? (
                        <button type="button" className="btn btn--ghost milestone-row__share" data-testid="milestone-share" aria-label={MILESTONE_SHARE_COPY.shareLabel(item.line)} onClick={() => shareMilestone(item)}>
                          {MILESTONE_SHARE_COPY.share}
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ol>
                <p className="activity__note" role="status" data-testid="milestone-note">
                  {note}
                </p>
              </section>
            ) : null}

            {remixed.length ? (
              // Remix, rethought: somebody put themselves in one of the player's games; the row opens their remix.
              <section className="activity__section" aria-labelledby={remixesId} data-testid="activity-remixes">
                <h3 className="activity__section-title" id={remixesId}>
                  {ACTIVITY_REMIXES}
                </h3>
                <ol className="profile__history" role="list" aria-labelledby={remixesId}>
                  {remixed.map(({ entry, alert, line }, i) => (
                    <li key={`remix:${alert.remix}`} className="profile__row-item" data-game={entry.id} data-kind="remix">
                      <ProfileRow
                        entry={entry}
                        line={line}
                        at={alert.at}
                        today={today}
                        eager={i < 6}
                        testId="activity-remix"
                        onOpen={(row) => {
                          setDare(null);
                          open(entry.id, row);
                        }}
                      />
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            {lost.length ? (
              <section className="activity__section" aria-labelledby={crownsId} data-testid="activity-crowns">
                <h3 className="activity__section-title" id={crownsId}>
                  {ACTIVITY_CROWNS}
                </h3>
                <ol className="profile__history" role="list" aria-labelledby={crownsId}>
                  {lost.map(({ entry, alert, line }, i) => (
                    <li key={`crown:${alert.game}`} className="profile__row-item" data-game={entry.id} data-kind="crown" data-crown={alert.crown}>
                      <ProfileRow
                        entry={entry}
                        line={line}
                        at={alert.at}
                        today={today}
                        eager={i < 6}
                        testId="activity-crown"
                        badge={<CrownIcon width={12} height={12} strokeWidth={2.6} />}
                        onOpen={(row) => {
                          setDare(null);
                          open(entry.id, row);
                        }}
                      />
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            {empty ? (
              <div className="activity__empty diecut" data-testid="activity-empty">
                <h3 className="activity__empty-title">{ACTIVITY_EMPTY.title}</h3>
                <p className="activity__empty-line">{ACTIVITY_EMPTY.line}</p>
              </div>
            ) : items.length ? (
              <section className="activity__section" aria-labelledby={listId} data-testid="activity-challenges">
                <h3 className="activity__section-title" id={listId}>
                  {ACTIVITY_CHALLENGES}
                </h3>
                <ol className="profile__history" role="list" aria-labelledby={listId}>
                  {items.map(({ entry, record, at, line }, i) => (
                    <li key={`${record.kind}:${record.id}`} className="profile__row-item" data-game={entry.id} data-kind={record.kind} data-outcome={record.kind === 'received' ? (receivedOutcome(record) ?? 'open') : undefined}>
                      <ProfileRow
                        entry={entry}
                        line={line}
                        at={at}
                        today={today}
                        eager={i < 6}
                        testId="activity-row"
                        badge={record.kind === 'received' ? <FlagIcon width={12} height={12} strokeWidth={2.6} /> : <PlaneIcon width={12} height={12} strokeWidth={2.6} />}
                        onOpen={(row) => {
                          setDare(record.kind === 'received' ? { game: record.game, target: record.target, id: record.id, issuedAt: record.issuedAt } : null);
                          open(entry.id, row);
                        }}
                      />
                    </li>
                  ))}
                </ol>
                {sent ? (
                  <p className="activity__note" data-testid="activity-sent-note">
                    {SENT_NOTE}
                  </p>
                ) : null}
              </section>
            ) : null}

          </div>
        </section>
      </div>
      {sharing ? <MilestoneShareSheet data={sharing} onClose={() => setSharing(null)} onShared={() => shared(sharing)} {...(fileShare ? { env: fileShare } : {})} {...(makePicture ? { make: makePicture } : {})} /> : null}
      {opened ? (
        <GamePlayer
          entry={opened}
          backLabel={BACK_TO_ACTIVITY}
          onBack={back}
          testId="activity-player"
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
