import { t, tn } from '@sap/shared/i18n';
import { useContext, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { MOMENTS_TAB, MomentsGrid } from '../moments/MomentsGrid';
import { MomentsContext } from '../moments/offer';
import { HOUSE_HANDLE } from '@sap/shared';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import { isStudioGameId, type StudioCatalog } from '../catalog/studioGames';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { GamePlayer } from '../grid/GamePlayer';
import { FlagIcon, GridIcon, MoreIcon, PlayIcon, ShareIcon, TrophyIcon } from '../feed/icons';
import { GameTile, gameHref } from '../grid/GameTile';
import { useOpenGame } from '../grid/openGame';
import { Face } from '../identity/Face';
import { ProfileFace } from '../teasers/StoryRing';
import { CREATOR_TAG, SHARE_PROFILE, Trophies, VerifiedBadge, followingLabel, pageShareData } from '../profile/ProfileBits';
import { appReports, creatorReportTarget, type ReportsStore } from '../moderation/reports';
import { useReports, useVisibleGames } from '../moderation/useReports';
import { perf as appPerf, type Perf } from '../perf/perf';
import { MenuBack } from '../shell/sheetBack';
import { SubBack } from '../shell/SubBack';
import { FollowPill, creatorLabel, type CreatorActions } from '../social/CreatorLine';
import { appSocial, formatCount, localCreatorPage, type CreatorPageData, type SocialSource } from '../social/creators';
import { appReactions, type ReactionsStore } from '../social/reactions';
import { formatScore } from '../social/challengeLink';
import { browserShareEnv, shareLink, shareNoteFor, type ShareEnv } from '../social/share';
import { useShareNote } from '../social/useShareNote';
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
 *
 * The Instagram-style page (the owner's request of 2026-12-09, `public.creator_page`): the head's right is a More menu
 * (Share, Report; no Block); a creator of 16 and over shows their photo (else the drawn avatar), the counts Games, Followers
 * and Following (real numbers from 0; a teen's page none), their name with the Creator tag and the verified badge, and
 * their bio; the trophies row; the buttons Follow and Play their games (the feed, at their newest game); the tabs Games and
 * Records (the games whose all-time best they hold now, each with its score).
 */
export const CREATOR_GAME_STATE = 'sapCreatorGame';
export const BACK_FROM_CREATOR = t('Back');
export const CREATOR_HOUSE_LINE = t('The team behind Swipe And Play. Every game in the first catalog is ours.');
export const CREATOR_GAMES_TITLE = t('Games');
export const CREATOR_REPORT = t('Report');
/** The cyan tag by the name: a page with published games. */
export { CREATOR_TAG };
export const CREATOR_MORE = t('More');
export const CREATOR_SHARE = SHARE_PROFILE;
export const PLAY_THEIR_GAMES = t('Play their games');
export const CREATOR_RECORDS_TITLE = t('Records');
export const CREATOR_RECORDS_EMPTY = t('No all-time bests held right now.');
/** 2026-12-09: a player with a handle and no published game has a page too (a best's or a crown's holder). */
export const CREATOR_GAMES_EMPTY = t('No games yet.');
export const CREATOR_PLAYER_LINE = t('A player on Swipe And Play.');
export type CreatorTab = 'games' | 'records' | 'moments';
export const CREATOR_TABS: readonly { id: CreatorTab; label: string }[] = [
  { id: 'games', label: CREATOR_GAMES_TITLE },
  { id: 'records', label: CREATOR_RECORDS_TITLE },
];
/** Part 6: a player's moments, the third tab where moments are on (`MomentsContext`); never on the house's page. */
export const CREATOR_MOMENTS_TAB: { id: CreatorTab; label: string } = { id: 'moments', label: MOMENTS_TAB };
export const gamesLabel = (n: number): string => tn(n, 'game', 'games');
export const CREATOR_MISSING = { title: t('No creator here'), line: t('This page isn’t there, or it’s waiting for a review.') } as const;
/** The page was asked for and no answer came (the connection dropped): not the same as no such page (2026-12-28). */
export const CREATOR_FAILED = { title: t('This page didn’t load'), line: t('Check your connection and try again.'), again: t('Try again') } as const;
export const CREATOR_HIDDEN = { title: t('Hidden on this device'), line: t('You reported this creator. Settings can show them again.') } as const;
export const CREATOR_FINDING = t('Finding the creator');
/** v2.0 step 30, dev and design-lint builds only: `?creator=<handle>&creatorseed=seed` gives the device's page its figures (the lint renders them; the Studio tag, the remix line and the remixes figure went with the old engine). */
export const CREATOR_SEED_PARAM = 'creatorseed';

export const creatorLine = (page: Pick<CreatorPageData, 'house' | 'handle' | 'games'>): string =>
  page.house ? CREATOR_HOUSE_LINE : !page.games.length ? CREATOR_PLAYER_LINE : t`${tn(page.games.length, 'One game', '{n} games')} by @${page.handle}.`;
export const followersLabel = (n: number): string => tn(n, 'follower', 'followers');
export const playsLabel = (n: number): string => tn(n, 'play', 'plays');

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
  /** 2026-12-09: Play their games: the feed at this game (their newest); without it no button. */
  onPlay?: (game: string) => void;
  /** 2026-12-09: Share's abilities; the page's own by default (tests). */
  share?: ShareEnv;
}

/** The page and its games as catalog entries: its own, and the games whose best it holds (anyone's). */
type PageState = { status: 'finding' } | { status: 'missing' } | { status: 'failed' } | { status: 'shown'; page: CreatorPageData; games: CatalogEntry[]; held: CatalogEntry[] };

export function CreatorPage({ handle, games: given, actions = null, social: socialProp, onBack, backLabel = BACK_FROM_CREATOR, onReport, reports: reportsProp, reactions: reactionsProp, events: eventsProp, perf = appPerf, gamesOrigin, paused = false, seed = false, studio: studioProp, onPlay, share }: CreatorPageProps) {
  const social = socialProp === undefined ? appSocial() : socialProp;
  const studio = studioProp === undefined ? appStudioCatalog() : studioProp;
  const reports = useReports(reportsProp ?? appReports());
  const reactions = reactionsProp ?? appReactions();
  const events = eventsProp ?? appEvents();
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const [catalog, setCatalog] = useState<CatalogEntry[] | undefined>(given);
  const [state, setState] = useState<PageState>({ status: 'finding' });
  // Try again, after an answer that did not come.
  const [tries, setTries] = useState(0);
  const [tab, setTab] = useState<CreatorTab>('games');
  const momentActions = useContext(MomentsContext);
  const [menu, setMenu] = useState(false);
  const [note, setNote] = useShareNote();
  const tabsId = useId();
  const menuId = useId();
  const moreButton = useRef<HTMLButtonElement>(null);
  const menuBox = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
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
  }, [given, tries]);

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
      if (!page) return { status: social && !asked ? 'failed' : 'missing' };
      const byId = new Map(catalog.map((game) => [game.id, game]));
      // 2026-12-09: the bests held may be on anyone's games (a player with no game of their own holds them on others').
      const ids = [...page.games.map((game) => game.id), ...(page.records ?? []).map((record) => record.game)];
      const missing = [...new Set(ids.filter((id) => isStudioGameId(id) && !byId.has(id)))];
      if (studio && missing.length) {
        try {
          for (const entry of await studio.byIds(missing)) if (!byId.has(entry.id)) byId.set(entry.id, entry);
        } catch {
          // The ones that did not come are left out.
        }
      }
      const entries = page.games.flatMap((game) => {
        const entry = byId.get(game.id);
        return entry ? [entry] : [];
      });
      const held = (page.records ?? []).flatMap((record) => {
        const entry = byId.get(record.game);
        return entry ? [entry] : [];
      });
      // The lint's seed: both figures.
      if (seed) return { status: 'shown', page: { ...page, plays: 1240, followers: 31 }, games: entries, held };
      return { status: 'shown', page, games: entries, held };
    };
    setState({ status: 'finding' });
    void show().then((next) => {
      if (!live) return;
      // A page with no games to show opens on Records when it holds any.
      if (next.status === 'shown') {
        const hidden = new Set(reports.hiddenIds());
        const hasGames = next.games.some((game) => !hidden.has(game.id));
        setTab(!hasGames && next.held.some((game) => !hidden.has(game.id)) ? 'records' : 'games');
      }
      setState(next);
    });
    return () => {
      live = false;
    };
    // (The reports store is read once, when the page comes.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, handle, social, seed, studio, tries]);

  const shownGames = state.status === 'shown' ? state.games : null;
  const visible = useVisibleGames(shownGames, reports) ?? [];
  const heldGames = useVisibleGames(state.status === 'shown' ? state.held : null, reports) ?? [];
  const hiddenHere = reports.isHidden(creatorReportTarget(handle));
  const opened = useMemo(
    () => (openId === null ? null : (visible.find((game) => game.id === openId) ?? heldGames.find((game) => game.id === openId) ?? null)),
    [openId, visible, heldGames],
  );

  useEffect(() => {
    if (openId !== null && opened === null) back();
  }, [openId, opened, back]);

  useEffect(() => {
    if (state.status === 'shown') events.knowGames([...state.games, ...state.held]);
  }, [events, state]);

  // The keyboard starts at the page's head once it is there.
  useEffect(() => {
    if (state.status !== 'finding') title.current?.focus({ preventScroll: true });
  }, [state.status]);

  const page = state.status === 'shown' ? state.page : null;
  const house = handle === HOUSE_HANDLE;
  const own = actions?.account?.handle === handle;
  // (The merge's step 9: a server's `remixes` figure, the old engine's, is not read any more.)
  // 2026-12-09: a server with the Instagram-style page sends the counts from 0 (`followerCount`, null for a teen's page);
  // an older server and the device's own page keep the floor-held followers and plays.
  const pageCounts = page && page.followerCount !== undefined && page.followerCount !== null ? { games: page.gamesCount ?? visible.length, followers: page.followerCount, following: page.followingCount ?? null } : null;
  const counts = page && (pageCounts !== null || page.followers !== null || page.plays !== null);
  const figures = pageCounts ? (pageCounts.following !== null ? 3 : 2) : page ? [page.followers, page.plays].filter((n) => n !== null).length : 0;
  const showing = page !== null && !hiddenHere;
  const reportable = showing && onReport !== undefined && !house && !own;
  const byGame = new Map(heldGames.map((entry) => [entry.id, entry]));
  const records = (page?.records ?? []).flatMap((record) => {
    const entry = byGame.get(record.game);
    return entry ? [{ entry, score: record.score }] : [];
  });
  const first = visible[0];

  // The More menu shuts on Escape (back to its button) and on a tap outside it.
  useEffect(() => {
    if (!menu) return;
    const away = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (menuBox.current?.contains(target) || moreButton.current?.contains(target))) return;
      setMenu(false);
    };
    document.addEventListener('pointerdown', away, true);
    menuBox.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    return () => document.removeEventListener('pointerdown', away, true);
  }, [menu]);

  const shut = () => {
    setMenu(false);
    moreButton.current?.focus({ preventScroll: true });
  };
  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(menuBox.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
    const at = items.findIndex((item) => item === document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      shut();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(at + step + items.length) % items.length]?.focus();
    } else if (event.key === 'Tab') setMenu(false);
  };
  const sharePage = () => {
    setMenu(false);
    void shareLink(pageShareData(handle), share ?? browserShareEnv()).then((result) => {
      setNote(shareNoteFor(result.outcome, result.url));
    });
  };
  const tabs = momentActions && !house ? [...CREATOR_TABS, CREATOR_MOMENTS_TAB] : CREATOR_TABS;
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + tabs.length) % tabs.length;
    const id = tabs[next]?.id;
    if (!id) return;
    setTab(id);
    tabRefs.current[next]?.focus();
  };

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
              {showing ? (
                <div className="creator__more-box">
                  <button ref={moreButton} type="button" className="creator__report creator__more" aria-haspopup="menu" aria-expanded={menu} aria-controls={menu ? menuId : undefined} data-testid="creator-more" onClick={() => setMenu((open) => !open)}>
                    <MoreIcon width={22} height={22} />
                    <span className="visually-hidden">
                      {CREATOR_MORE}: {creatorLabel(handle)}
                    </span>
                  </button>
                  {menu ? (
                    <div ref={menuBox} className="creator__menu" role="menu" id={menuId} aria-label={CREATOR_MORE} data-testid="creator-menu" onKeyDown={onMenuKey}>
                      <MenuBack close={() => setMenu(false)} />
                      <button type="button" role="menuitem" className="creator__menu-item" data-testid="creator-share" onClick={sharePage}>
                        <ShareIcon width={20} height={20} />
                        {CREATOR_SHARE}
                      </button>
                      {reportable ? (
                        <button
                          type="button"
                          role="menuitem"
                          className="creator__menu-item creator__menu-item--report"
                          aria-haspopup="dialog"
                          data-testid="creator-report"
                          onClick={() => {
                            setMenu(false);
                            onReport?.(handle);
                          }}
                        >
                          <FlagIcon width={20} height={20} />
                          {CREATOR_REPORT}
                          <span className="visually-hidden"> {creatorLabel(handle)}</span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
            <div className={page && counts && !hiddenHere ? 'creator__who' : 'creator__who creator__who--bare'}>
              <ProfileFace handle={hiddenHere ? null : handle} className="creator__face">
                <Face id={page?.avatar} photo={hiddenHere ? null : page?.photo} adult={pageCounts !== null} size="xl" />
              </ProfileFace>
              {page && pageCounts && !hiddenHere ? (
                // 2026-12-09: Instagram's three numbers (a house page: games and followers).
                <dl className="creator__stats" data-testid="creator-stats" data-stats={figures} data-kind="page">
                  <div className="creator__stat" data-stat="games">
                    <dt>{gamesLabel(pageCounts.games)}</dt>
                    <dd>{formatCount(pageCounts.games)}</dd>
                  </div>
                  <div className="creator__stat" data-stat="followers">
                    <dt>{followersLabel(pageCounts.followers)}</dt>
                    <dd>{formatCount(pageCounts.followers)}</dd>
                  </div>
                  {pageCounts.following !== null ? (
                    <div className="creator__stat" data-stat="following">
                      <dt>{followingLabel(pageCounts.following)}</dt>
                      <dd>{formatCount(pageCounts.following)}</dd>
                    </div>
                  ) : null}
                </dl>
              ) : page && counts && !hiddenHere ? (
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
                {showing && page.displayName ? (
                  <p className="creator__display" data-testid="creator-display-name">
                    <span className="creator__display-text">{page.displayName}</span>
                    {page.verified ? <VerifiedBadge /> : null}
                    {visible.length ? <span className="tag creator__tag">{CREATOR_TAG}</span> : null}
                  </p>
                ) : showing && (visible.length || page.verified) ? (
                  <p className="creator__display">
                    {page.verified ? <VerifiedBadge /> : null}
                    {visible.length ? <span className="tag creator__tag">{CREATOR_TAG}</span> : null}
                  </p>
                ) : null}
                {showing && page.bio ? (
                  <p className="creator__bio" data-testid="creator-bio">
                    {page.bio}
                  </p>
                ) : state.status === 'failed' ? null : (
                  <p className="grid__line creator__line" data-testid="creator-line-text">
                    {page ? creatorLine(page) : state.status === 'finding' ? CREATOR_FINDING : CREATOR_MISSING.line}
                  </p>
                )}
                {showing && pageCounts && page.plays !== null ? (
                  <p className="creator__plays" data-testid="creator-plays">
                    <PlayIcon width={14} height={14} />
                    {formatCount(page.plays)} {playsLabel(page.plays)}
                  </p>
                ) : null}
              </div>
              {showing && ((actions && !own) || (onPlay && first)) ? (
                <div className="creator__actions">
                  {actions && !own ? <FollowPill handle={handle} actions={actions} className="creator__follow" /> : null}
                  {onPlay && first ? (
                    <button type="button" className="btn creator__play" data-testid="creator-play" onClick={() => onPlay(first.id)}>
                      <PlayIcon width={18} height={18} />
                      {PLAY_THEIR_GAMES}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
            {showing && page.trophies ? <Trophies trophies={page.trophies} testId="creator-trophies" /> : null}
            {hiddenHere || state.status === 'missing' ? (
              <div className="creator__empty diecut" data-testid="creator-empty">
                <h3 className="creator__empty-title">{hiddenHere ? CREATOR_HIDDEN.title : CREATOR_MISSING.title}</h3>
                <p className="creator__empty-line">{hiddenHere ? CREATOR_HIDDEN.line : CREATOR_MISSING.line}</p>
              </div>
            ) : state.status === 'failed' ? (
              <div className="creator__empty diecut" role="alert" data-testid="creator-failed">
                <h3 className="creator__empty-title">{CREATOR_FAILED.title}</h3>
                <p className="creator__empty-line">{CREATOR_FAILED.line}</p>
                <button type="button" className="btn btn--ghost" onClick={() => setTries((n) => n + 1)}>
                  {CREATOR_FAILED.again}
                </button>
              </div>
            ) : page ? (
              <>
                {/* 2026-12-09: the tabs, Games and Records, swapped in place. */}
                <div className="subtabs creator__tabs" role="tablist" aria-label={creatorLabel(handle)} data-testid="creator-tabs">
                  {tabs.map(({ id, label }, i) => (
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
                      {id === 'games' ? <GridIcon width={22} height={22} /> : id === 'moments' ? <PlayIcon width={22} height={22} /> : <TrophyIcon width={22} height={22} />}
                      <span className="subtabs__label">{label}</span>
                    </button>
                  ))}
                </div>
                <div className="creator__panel" role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-${tab}`} data-tab={tab}>
                  {tab === 'moments' && momentActions ? (
                    <MomentsGrid handle={handle} games={catalog ?? []} own={own} onPlay={(entry) => open(entry.id, document.activeElement instanceof HTMLElement ? document.activeElement : document.body)} reports={reports} />
                  ) : tab === 'games' && !visible.length ? (
                    <p className="creator__panel-empty" data-testid="creator-games-empty">
                      {CREATOR_GAMES_EMPTY}
                    </p>
                  ) : tab === 'games' ? (
                    <ol className="creator__grid" role="list" aria-label={t`${CREATOR_GAMES_TITLE} by ${creatorLabel(handle)}`} data-testid="creator-games">
                      {visible.map((entry, i) => (
                        <li key={entry.id} className="creator__cell" data-index={i} data-game={entry.id}>
                          {/* The poster alone (its title stays the link's name); a Studio game wears the cyan Studio tag. */}
                          <GameTile entry={entry} href={gameHref(entry.id)} eager={i < 6} studio={entry.studio === true} onOpen={(game, tile) => open(game.id, tile)} />
                        </li>
                      ))}
                    </ol>
                  ) : records.length ? (
                    <ol className="creator__grid" role="list" aria-label={t`${CREATOR_RECORDS_TITLE}: ${creatorLabel(handle)}`} data-testid="creator-records">
                      {records.map(({ entry, score }, i) => (
                        <li key={entry.id} className="creator__cell" data-index={i} data-game={entry.id}>
                          <GameTile
                            entry={entry}
                            href={gameHref(entry.id)}
                            eager={i < 6}
                            onOpen={(game, tile) => open(game.id, tile)}
                            detail={
                              <span className="tile__best" data-testid="record-score">
                                {t('Best')} <strong>{formatScore(score)}</strong>
                              </span>
                            }
                          />
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="creator__panel-empty" data-testid="creator-records-empty">
                      {CREATOR_RECORDS_EMPTY}
                    </p>
                  )}
                </div>
              </>
            ) : (
              <p className="creator__finding" aria-live="polite" data-testid="creator-finding">
                {CREATOR_FINDING}
              </p>
            )}
          </div>
        </section>
        <p className="profile__toast" aria-live="polite" data-testid="creator-note">
          {note ? <span className="card__note">{note.text}</span> : null}
        </p>
      </div>
      {opened ? (
        <GamePlayer entry={opened} backLabel={t`Back to ${creatorLabel(handle)}`} onBack={back} testId="creator-player" perf={perf} events={events} reactions={reactions} gamesOrigin={gamesOrigin} paused={paused} />
      ) : null}
    </div>
  );
}
