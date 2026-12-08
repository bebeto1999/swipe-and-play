import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { HOUSE_HANDLE } from '@sap/shared';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import { isStudioGameId, type StudioCatalog } from '../catalog/studioGames';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { GamePlayer } from '../grid/GamePlayer';
import { FlagIcon, GridIcon } from '../feed/icons';
import { GameTile, gameHref } from '../grid/GameTile';
import { useOpenGame } from '../grid/openGame';
import { Avatar } from '../identity/Avatar';
import { appReports, creatorReportTarget, type ReportsStore } from '../moderation/reports';
import { useReports, useVisibleGames } from '../moderation/useReports';
import { perf as appPerf, type Perf } from '../perf/perf';
import { SubBack } from '../shell/SubBack';
import { FollowPill, creatorLabel, type CreatorActions } from '../social/CreatorLine';
import { appSocial, formatCount, localCreatorPage, type CreatorPageData, type SocialSource } from '../social/creators';
import { appReactions, type ReactionsStore } from '../social/reactions';
import { appStudioCatalog } from '../supabase/studioGamesSource';

/**
 * v1.1 step 3: a creator's page (`/?creator=<handle>`, a deep link; reached from a card's creator line). A
 * screen inside the tab it was opened from, drawn as Afterglow's social page (AfterglowCreator): the head row
 * (the round way back, the name: the house account's "Swipe And Play", a player's @handle; Report as a round
 * flag at the right for a player creator: the report sheet, the first report holds the page and games for
 * review; the house account's games are reported one by one from their cards), the drawn avatar in its ring
 * beside the real counts (followers and total plays from the server's aggregates; nothing below 20,
 * never for a teen creator: a teen's page is the handle, the avatar and the games), the cyan Creator tag and
 * one line, the coral Follow (Following turns glass; an account, a guest is asked to sign in), then the
 * published games as posters three a row, each opening in the usual player over the page. Without a server: the house
 * account's page from the catalog, no counts; a player's page from the games this device knows.
 */
export const CREATOR_GAME_STATE = 'sapCreatorGame';
export const BACK_FROM_CREATOR = 'Back';
export const CREATOR_HOUSE_LINE = 'The team behind Swipe And Play. Every game in the first catalog is ours.';
export const CREATOR_GAMES_TITLE = 'Games';
export const CREATOR_REPORT = 'Report';
/** The cyan tag by the name: a page with published games. */
export const CREATOR_TAG = 'Creator';
export const CREATOR_MISSING = { title: 'No creator here', line: 'This page isn’t there, or it’s waiting for a review.' } as const;
export const CREATOR_HIDDEN = { title: 'Hidden on this device', line: 'You reported this creator. Settings can show them again.' } as const;
export const CREATOR_FINDING = 'Finding the creator';
/** v2.0 step 30, dev and design-lint builds only: `?creator=<handle>&creatorseed=seed` gives the device's page its figures (the lint renders them; the Studio tag, the remix line and the remixes figure went with the old engine). */
export const CREATOR_SEED_PARAM = 'creatorseed';

export const creatorLine = (page: Pick<CreatorPageData, 'house' | 'handle' | 'games'>): string =>
  page.house ? CREATOR_HOUSE_LINE : `${page.games.length === 1 ? 'One game' : `${page.games.length} games`} by @${page.handle}.`;
export const followersLabel = (n: number): string => (n === 1 ? 'follower' : 'followers');
export const playsLabel = (n: number): string => (n === 1 ? 'play' : 'plays');

export interface CreatorPageProps {
  handle: string;
  /** The catalog (as loaded by the app; the page loads it itself without). */
  games?: CatalogEntry[];
  /** Follow, the viewer's account and sign-in (the app's); without them no Follow pill. */
  actions?: CreatorActions | null;
  /** The server; the app's by default (`null`: the device alone). */
  social?: SocialSource | null;
  onBack: () => void;
  backLabel?: string;
  /** Opens the report sheet for this creator (the app's); without it no Report. */
  onReport?: (handle: string) => void;
  reports?: ReportsStore;
  reactions?: ReactionsStore;
  events?: Tracker;
  perf?: Perf;
  gamesOrigin?: string;
  paused?: boolean;
  /** v2.0 step 30: the lint's seed (above). */
  seed?: boolean;
  /** The merge with mMiner: where a published Studio game the catalog does not carry is fetched by id; the app's by default (`null`: none). */
  studio?: StudioCatalog | null;
}

type PageState = { status: 'finding' } | { status: 'missing' } | { status: 'shown'; page: CreatorPageData; games: CatalogEntry[] };

export function CreatorPage({ handle, games: given, actions = null, social: socialProp, onBack, backLabel = BACK_FROM_CREATOR, onReport, reports: reportsProp, reactions: reactionsProp, events: eventsProp, perf = appPerf, gamesOrigin, paused = false, seed = false, studio: studioProp }: CreatorPageProps) {
  const social = socialProp === undefined ? appSocial() : socialProp;
  const studio = studioProp === undefined ? appStudioCatalog() : studioProp;
  const reports = useReports(reportsProp ?? appReports());
  const reactions = reactionsProp ?? appReactions();
  const events = eventsProp ?? appEvents();
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const [catalog, setCatalog] = useState<CatalogEntry[] | undefined>(given);
  const [state, setState] = useState<PageState>({ status: 'finding' });
  const { openId, open, back } = useOpenGame(CREATOR_GAME_STATE, '[data-testid="creator-player"] .card__play');

  useEffect(() => {
    if (given) {
      setCatalog(given);
      return;
    }
    const controller = new AbortController();
    loadCatalogIndex(controller.signal)
      .then((index) => {
        if (!controller.signal.aborted) setCatalog(index.games);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalog([]);
      });
    return () => controller.abort();
  }, [given]);

  // The page: the server's, else what the device knows; its games as catalog entries. Branch app-without-engine
  // (2026-12-07): a published creator game this device has not loaded (an engine game) is no longer fetched. The merge
  // with mMiner (2026-12-08): a published Studio game the loaded catalog does not carry (older than the newest) is
  // fetched by id (`StudioCatalog.byIds`); one that does not come is left out.
  useEffect(() => {
    if (!catalog) return;
    let live = true;
    const show = async (): Promise<PageState> => {
      let page: CreatorPageData | null = null;
      let asked = false;
      if (social) {
        try {
          page = await social.creatorPage(handle);
          asked = true;
        } catch {
          asked = false;
        }
      }
      if (!asked) page = localCreatorPage(handle, catalog);
      if (!page) return { status: 'missing' };
      const byId = new Map(catalog.map((game) => [game.id, game]));
      const missing = page.games.map((game) => game.id).filter((id) => isStudioGameId(id) && !byId.has(id));
      if (studio && missing.length) for (const entry of await studio.byIds(missing)) if (!byId.has(entry.id)) byId.set(entry.id, entry);
      const entries = page.games.flatMap((game) => {
        const entry = byId.get(game.id);
        return entry ? [entry] : [];
      });
      // The lint's seed: both figures.
      if (seed) return { status: 'shown', page: { ...page, plays: 1240, followers: 31 }, games: entries };
      return { status: 'shown', page, games: entries };
    };
    setState({ status: 'finding' });
    void show().then((next) => {
      if (live) setState(next);
    });
    return () => {
      live = false;
    };
  }, [catalog, handle, social, seed, studio]);

  const shownGames = state.status === 'shown' ? state.games : null;
  const visible = useVisibleGames(shownGames, reports) ?? [];
  const hiddenHere = reports.isHidden(creatorReportTarget(handle));
  const opened = useMemo(() => (openId === null ? null : (visible.find((game) => game.id === openId) ?? null)), [openId, visible]);

  useEffect(() => {
    if (openId !== null && opened === null) back();
  }, [openId, opened, back]);

  useEffect(() => {
    if (shownGames) events.knowGames(shownGames);
  }, [events, shownGames]);

  // The keyboard starts at the page's head once it is there.
  useEffect(() => {
    if (state.status !== 'finding') title.current?.focus({ preventScroll: true });
  }, [state.status]);

  const page = state.status === 'shown' ? state.page : null;
  const house = handle === HOUSE_HANDLE;
  const own = actions?.account?.handle === handle;
  // (The merge's step 9: a server's `remixes` figure, the old engine's, is not read any more.)
  const counts = page && (page.followers !== null || page.plays !== null);
  const figures = page ? [page.followers, page.plays].filter((n) => n !== null).length : 0;

  return (
    <div className="creator-home" data-testid="creator-home" data-open={opened ? 'true' : undefined}>
      <div className={opened ? 'creator__screen creator__screen--behind' : 'creator__screen'} inert={opened !== null}>
        <section className="grid creator" aria-labelledby={titleId} data-testid="creator-page" data-handle={handle} data-house={house ? 'true' : undefined} data-view={hiddenHere ? 'hidden' : state.status}>
          <div className="creator__body">
            {/* The head row: the round way back, the handle, and Report at the right (a player's page). */}
            <div className="creator__top">
              <SubBack label={backLabel} onBack={onBack} name={backLabel} />
              <h2 ref={title} className="grid__title creator__name" id={titleId} tabIndex={-1}>
                {creatorLabel(handle)}
              </h2>
              {page && !hiddenHere && onReport && !house && !own ? (
                <button type="button" className="creator__report" aria-haspopup="dialog" data-testid="creator-report" onClick={() => onReport(handle)}>
                  <FlagIcon width={22} height={22} />
                  <span className="visually-hidden">
                    {CREATOR_REPORT} {creatorLabel(handle)}
                  </span>
                </button>
              ) : null}
            </div>
            <div className={page && counts && !hiddenHere ? 'creator__who' : 'creator__who creator__who--bare'}>
              <span className="creator__face">
                <Avatar id={page?.avatar} size="xl" />
              </span>
              {page && counts && !hiddenHere ? (
                <dl className="creator__stats" data-testid="creator-stats" data-stats={figures}>
                  {page.followers !== null ? (
                    <div className="creator__stat" data-stat="followers">
                      <dt>{followersLabel(page.followers)}</dt>
                      <dd>{formatCount(page.followers)}</dd>
                    </div>
                  ) : null}
                  {page.plays !== null ? (
                    <div className="creator__stat" data-stat="plays">
                      <dt>{playsLabel(page.plays)}</dt>
                      <dd>{formatCount(page.plays)}</dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}
              <div className="creator__about">
                {page && !hiddenHere && visible.length ? <span className="tag creator__tag">{CREATOR_TAG}</span> : null}
                <p className="grid__line creator__line" data-testid="creator-line-text">
                  {page ? creatorLine(page) : state.status === 'finding' ? CREATOR_FINDING : CREATOR_MISSING.line}
                </p>
              </div>
              {page && !hiddenHere && actions && !own ? (
                <div className="creator__actions">
                  <FollowPill handle={handle} actions={actions} className="creator__follow" />
                </div>
              ) : null}
            </div>
            {hiddenHere || state.status === 'missing' ? (
              <div className="creator__empty diecut" data-testid="creator-empty">
                <h3 className="creator__empty-title">{hiddenHere ? CREATOR_HIDDEN.title : CREATOR_MISSING.title}</h3>
                <p className="creator__empty-line">{hiddenHere ? CREATOR_HIDDEN.line : CREATOR_MISSING.line}</p>
              </div>
            ) : page ? (
              <>
                <h3 className="creator__section">
                  <GridIcon width={22} height={22} />
                  {CREATOR_GAMES_TITLE}
                </h3>
                <ol className="creator__grid" role="list" aria-label={`${CREATOR_GAMES_TITLE} by ${creatorLabel(handle)}`} data-testid="creator-games">
                  {visible.map((entry, i) => (
                    <li key={entry.id} className="creator__cell" data-index={i} data-game={entry.id}>
                      {/* The poster alone (its title stays the link's name); a Studio game wears the cyan Studio tag. */}
                      <GameTile entry={entry} href={gameHref(entry.id)} eager={i < 6} studio={entry.studio === true} onOpen={(game, tile) => open(game.id, tile)} />
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <p className="creator__finding" aria-live="polite" data-testid="creator-finding">
                {CREATOR_FINDING}
              </p>
            )}
          </div>
        </section>
      </div>
      {opened ? (
        <GamePlayer entry={opened} backLabel={`Back to ${creatorLabel(handle)}`} onBack={back} testId="creator-player" perf={perf} events={events} reactions={reactions} gamesOrigin={gamesOrigin} paused={paused} />
      ) : null}
    </div>
  );
}
