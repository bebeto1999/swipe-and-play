import { useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react';
import type { Challenge } from '@sap/shared';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import { appCreations, type CreationsStore } from '../create/creations';
import { useCreations } from '../create/useCreations';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { GamePlayer } from '../grid/GamePlayer';
import { useOpenGame } from '../grid/openGame';
import { appReports, type ReportsStore } from '../moderation/reports';
import { useVisibleGames } from '../moderation/useReports';
import { perf as appPerf, type Perf } from '../perf/perf';
import type { HistoryStore } from '../profile/history';
import { ProfileRow } from '../profile/Profile';
import { formatScore } from '../social/challengeLink';
import { appChallenges, receivedOutcome, type ChallengeRecord, type ChallengesStore } from '../social/challenges';
import type { ReactionsStore } from '../social/reactions';
import { useChallenges } from '../social/useChallenges';
import { appCounts, type CountsCache } from '../social/counts';
import { appSocial, formatCount, type CreatorActivityRow, type SocialSource } from '../social/creators';
import { checkCreatorRows } from '../catalog/creatorGames';
import { readStudioGames, type StudioGameRow } from '../create/rootGames';
import type { AccountView } from '../identity/account';
import { ACTIVITY_YOUR_GAMES, YOUR_GAMES_NOTE, deviceEntries, liveRows, serverRows, yourGameRows, type YourGameRow } from './yourGames';

/**
 * Activity (v1.1 step 2, `soctabs`): the tab bar's fourth tab (`/?activity=1`), what happened around the
 * player, newest first, from what this device knows today (step 31's challenges, `social/challenges.ts`):
 * a friend's challenge opened here and how the player stands against it (beaten, tied, still standing,
 * not played yet), and the scores the player sent as challenges. Whether a friend beat a sent score is
 * on the friend's phone (the events carry no challenge id, by design: `docs/challenges.md`), so the
 * list says so in one line instead of guessing. Likes on the player's own games: the server counts them
 * for the creator's stats (step 39), but other players' apps do not deal creator games yet (v1.1 step 3),
 * so every like so far is the creator's own: one honest line, no count. Empty (nothing yet): the
 * profile's paper sticker with one line on how it fills. A row opens its game over the list in the
 * grid's player (a received challenge with its target on the card), like the profile's rows.
 * Nothing here is tracked beyond what an opened card tracks itself.
 * v2.0 step 30 (`kq0kpj0`): a "Your games" group ABOVE Challenges (`yourGames.ts`): "<title> is live." from the device,
 * "@sam remixed <title>." and "@sam took the record on <title> with 1,240." from the server for an account (no row, no
 * error, on a server without the migration). Dev and lint: `&mine=seed` shows the three rows on the catalog's first game.
 */
export const ACTIVITY_TITLE = 'Activity';
export const ACTIVITY_LINE = 'What happened with your challenges and your games, newest first. Kept on this device.';
export const ACTIVITY_EMPTY = {
  title: 'Nothing here yet',
  line: 'Send a friend a challenge from a game’s result, or open one a friend sent you: what happens shows up here.',
};
export const ACTIVITY_CHALLENGES = 'Challenges';
/** v2.0 step 30, dev and design-lint builds only: `?activity=1&mine=seed` shows the three "Your games" rows (the lint renders them). */
export const ACTIVITY_MINE_SEED_PARAM = 'mine';
/** Under the list when it holds a sent challenge: the friend's answer is not on this device. */
export const SENT_NOTE = 'Whether a friend beats a score you sent shows on their phone, not here: there is no shared scoreboard yet.';
export const LIKES_TITLE = 'Likes on your games';
export const LIKES_LINES = {
  /** No game of the player's is published yet. */
  none: 'Publish a game from Create and the likes it gets from other players show here.',
  /** v1.1 step 3: published, but no game of the player's has the 20 plays real counts wait for. */
  waiting: 'Likes show here once a game of yours has 20 plays: before that, no number is shown.',
} as const;

/** v1.1 step 3: the real likes of the player's games that have counts (the server's, from 20 plays). */
export const likesCountLine = (likes: number): string => (likes === 0 ? 'No likes on your games yet.' : `Your games have ${formatCount(likes)} ${likes === 1 ? 'like' : 'likes'}.`);
export const BACK_TO_ACTIVITY = 'Back to Activity';
/** The history state key of a game opened from Activity: the browser's Back closes it. */
export const ACTIVITY_GAME_STATE = 'sapActivityGame';

/** When a record last moved: a received challenge's last run, else when it was opened or sent. */
export const activityAt = (record: ChallengeRecord): number => (record.kind === 'received' ? Math.max(record.at, record.last ?? 0) : record.at);

/** A record in one sentence, the player's side of it. */
export function activityLine(record: ChallengeRecord): string {
  const target = formatScore(record.target);
  if (record.kind === 'sent') return `You challenged a friend to beat your ${target}.`;
  const outcome = receivedOutcome(record);
  if (outcome === null || record.best === undefined) return `A friend challenged you to beat ${target}. Not played yet.`;
  if (outcome === 'beat') return `You beat a friend’s ${target} with ${formatScore(record.best)}.`;
  if (outcome === 'tied') return `You tied a friend’s ${target}.`;
  return `A friend’s ${target} still stands. Your best is ${formatScore(record.best)}.`;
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

/** The likes line: none published yet, the real count (v1.1 step 3: games with 20 plays), or waiting for it. */
export const likesLine = (published: number, likes: number | null = null): string => (published === 0 ? LIKES_LINES.none : likes === null ? LIKES_LINES.waiting : likesCountLine(likes));

/** v1.1 step 3: the likes of `ids` the server counts (null while none of them has real counts). */
export function usePublishedLikes(ids: readonly string[], cache: CountsCache = appCounts()): number | null {
  useSyncExternalStore(cache.subscribe, cache.version, cache.version);
  const key = ids.join(',');
  useEffect(() => {
    for (const id of key ? key.split(',') : []) cache.request(id);
  }, [cache, key]);
  let total: number | null = null;
  for (const id of ids) {
    const counts = cache.get(id);
    if (counts) total = (total ?? 0) + counts.likes;
  }
  return total;
}

export interface ActivityProps {
  /** The catalog as published (tests, or what the app loaded); loaded from `/catalog/index.json` without it. */
  games?: CatalogEntry[];
  challenges?: ChallengesStore;
  /** The creator's games on this device (the likes line); the app's store by default. */
  creations?: CreationsStore;
  reports?: ReportsStore;
  reactions?: ReactionsStore;
  history?: HistoryStore;
  events?: Tracker;
  perf?: Perf;
  debug?: boolean;
  gamesOrigin?: string;
  /** The app holds the open game still (a sheet is over it). */
  paused?: boolean;
  /** The clock the days are read against (tests). */
  now?: () => number;
  /** v1.1 step 3: where the real likes come from; the app's counts by default (tests pass theirs). */
  counts?: CountsCache;
  /** v2.0 step 30: the server's social calls (the creator's activity); the app's by default, `null` for none. */
  social?: SocialSource | null;
  /** v2.0 step 30: who is signed in (the app's view): the server is asked for an account alone; a teen's record rows are dropped. */
  account?: AccountView;
  /** v2.0 step 30: this device's Studio games (the live ones' rows); read from storage by default. */
  studioGames?: () => StudioGameRow[];
  /** Dev and design-lint builds: `&mine=seed`: three stand-in rows on the catalog's first game. */
  seedMine?: boolean;
}

type Lookup = { status: 'loading' } | { status: 'failed'; message: string } | { status: 'found'; games: CatalogEntry[] };

export function Activity({ games, ...rest }: ActivityProps) {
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

  if (lookup.status === 'loading') return <p className="feed__note">Finding your activity</p>;
  if (lookup.status === 'failed') {
    return (
      <p className="feed__note" role="alert">
        The catalog could not be read: {lookup.message}
      </p>
    );
  }
  return <ActivityView games={lookup.games} {...rest} />;
}

export interface ActivityViewProps extends Omit<ActivityProps, 'games'> {
  games: CatalogEntry[];
}

/** The list over a loaded catalog, and the player over it when a row is open. */
export function ActivityView({ games: published, challenges: challengesProp, creations: creationsProp, counts: countsProp, reports, reactions, history, events: eventsProp, perf = appPerf, debug = false, gamesOrigin, paused = false, now = Date.now, social: socialProp, account, studioGames = readStudioGames, seedMine = false }: ActivityViewProps) {
  // A game reported on this device is left out (and an open one closes).
  const games = useVisibleGames(published, reports ?? appReports());
  const challenges = useChallenges(challengesProp ?? appChallenges());
  const creations = useCreations(creationsProp ?? appCreations());
  // v1.1 step 3: real likes on the player's published games, once one has 20 plays.
  const mine = creations.published();
  const likes = usePublishedLikes(mine.map((c) => c.id), countsProp ?? appCounts());
  const events = eventsProp ?? appEvents();
  const titleId = useId();
  const listId = useId();
  const likesId = useId();
  const mineId = useId();
  const [dare, setDare] = useState<Challenge | null>(null);
  const { openId, open, back } = useOpenGame(ACTIVITY_GAME_STATE, '[data-testid="activity-player"] .card__play');
  // v2.0 step 30: "Your games": the device's live rows at once, the server's remix and record rows for an account.
  const social = socialProp === undefined ? appSocial() : socialProp;
  const studio = useMemo(() => studioGames(), [studioGames, creations]);
  const live = useMemo(() => liveRows(creations.list(), studio), [creations, studio]);
  const [fromServer, setFromServer] = useState<{ rows: YourGameRow[]; entries: CatalogEntry[] }>({ rows: [], entries: [] });
  const band = account?.kind === 'account' ? account.band : undefined;
  useEffect(() => {
    if (account?.kind !== 'account' || !social?.creatorActivity) return;
    let on = true;
    const ask = social.creatorActivity.bind(social);
    void (async () => {
      let rows: CreatorActivityRow[] = [];
      try {
        rows = await ask();
      } catch {
        return; // an older server, or offline: the device's rows alone
      }
      const read = serverRows(rows, band);
      const known = deviceEntries(creations.list(), studio);
      const missing = [...new Set(read.map((r) => r.game).filter((id) => !known.has(id) && !published.some((g) => g.id === id)))];
      let entries: CatalogEntry[] = [];
      if (missing.length) {
        try {
          entries = await checkCreatorRows(await social.creatorGames(missing));
        } catch {
          entries = [];
        }
      }
      if (on) setFromServer({ rows: read, entries });
    })();
    return () => {
      on = false;
    };
  }, [account?.kind, band, social, creations, studio, published]);
  const seeded = useMemo<YourGameRow[]>(() => {
    const first = published[0];
    if (!seedMine || !first) return [];
    const t = now();
    return yourGameRows([
      { kind: 'record', game: first.id, title: first.title, at: t - 3_600_000, line: `@sam took the record on ${first.title} with 1,240.`, key: 'seed:record' },
      { kind: 'remix', game: first.id, title: first.title, at: t - 86_400_000, line: `@kofi remixed ${first.title}.`, key: 'seed:remix' },
      { kind: 'live', game: first.id, title: first.title, at: t - 2 * 86_400_000, line: `${first.title} is live.`, key: 'seed:live' },
    ]);
  }, [seedMine, published, now]);
  const mineEntries = useMemo(() => {
    const map = deviceEntries(creations.list(), studio);
    for (const entry of fromServer.entries) map.set(entry.id, entry);
    for (const entry of games) if (!map.has(entry.id)) map.set(entry.id, entry);
    return map;
  }, [creations, studio, fromServer.entries, games]);
  const mineRows = useMemo(() => yourGameRows(seeded, live, fromServer.rows).filter((row) => mineEntries.has(row.game)), [seeded, live, fromServer.rows, mineEntries]);
  const mineOpened = openId === null ? null : (mineEntries.get(openId) ?? null);
  const opened = openId === null ? null : (games.find((game) => game.id === openId) ?? mineOpened);
  const items = activityItems(challenges.list(), games);
  const sent = items.some((item) => item.record.kind === 'sent');
  const today = now();
  const empty = items.length === 0;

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
      <div className={opened ? 'activity__screen activity__screen--behind' : 'activity__screen'} inert={opened !== null}>
        <section className="grid activity" aria-labelledby={titleId} data-testid="activity" data-empty={empty ? 'true' : undefined}>
          <div className="activity__body">
            <div className="grid__head">
              <h2 className="grid__title" id={titleId} tabIndex={-1}>
                {ACTIVITY_TITLE}
              </h2>
              <p className="grid__line">{ACTIVITY_LINE}</p>
            </div>

            {mineRows.length ? (
              <section className="activity__section" aria-labelledby={mineId} data-testid="activity-mine">
                <h3 className="activity__section-title" id={mineId}>
                  {ACTIVITY_YOUR_GAMES}
                </h3>
                <ol className="profile__history" role="list" aria-labelledby={mineId}>
                  {mineRows.map((row, i) => {
                    const entry = mineEntries.get(row.game);
                    if (!entry) return null;
                    return (
                      <li key={row.key} className="profile__row-item" data-game={row.game} data-kind={row.kind}>
                        <ProfileRow
                          entry={entry}
                          line={row.line}
                          at={row.at}
                          today={today}
                          eager={i < 6}
                          testId="activity-mine-row"
                          onOpen={(el) => {
                            setDare(null);
                            open(entry.id, el);
                          }}
                        />
                      </li>
                    );
                  })}
                </ol>
                <p className="activity__note" data-testid="activity-mine-note">
                  {YOUR_GAMES_NOTE}
                </p>
              </section>
            ) : null}

            {empty ? (
              <>
                {mineRows.length ? (
                  // v2.0 step 30: with rows above, the empty sticker is the challenges' and says so with their head.
                  <h3 className="activity__section-title" id={listId}>
                    {ACTIVITY_CHALLENGES}
                  </h3>
                ) : null}
                <div className="activity__empty diecut" data-testid="activity-empty">
                  <h3 className="activity__empty-title">{ACTIVITY_EMPTY.title}</h3>
                  <p className="activity__empty-line">{ACTIVITY_EMPTY.line}</p>
                </div>
              </>
            ) : (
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
            )}

            <section className="activity__section" aria-labelledby={likesId} data-testid="activity-likes">
              <h3 className="activity__section-title" id={likesId}>
                {LIKES_TITLE}
              </h3>
              <p className="activity__note" data-testid="activity-likes-line">
                {likesLine(mine.length, likes)}
              </p>
            </section>
          </div>
        </section>
      </div>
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
          debug={debug}
          gamesOrigin={gamesOrigin}
          paused={paused}
        />
      ) : null}
    </div>
  );
}
