import { t } from '@sap/shared/i18n';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { HOUSE_HANDLE } from '@sap/shared';
import { pictureUrls, type CatalogEntry } from '../catalog/catalog';
import { CloseIcon, SearchIcon } from '../feed/icons';
import { Face } from '../identity/Face';
import { StoryFace } from '../teasers/StoryRing';
import { mediaCrossOrigin, mediaKeyUrl } from '../media/media';
import { VerifiedBadge } from '../profile/ProfileBits';
import { FollowPill, creatorHref, type CreatorActions } from '../social/CreatorLine';
import { localPlayers, searchGames } from './homeOrder';
import { addRecentSearch, recentSearches, removeRecentSearch } from './homeStore';
import type { FoundPlayer, HomePerson, HomeSource } from './homeSource';
import { personLabel } from './HomePost';
import { BackIcon } from './icons';
import { tileTone } from './PostMedia';

/**
 * Home's search (part 4a; Instagram's search page): a field at the top, results as the player types, in two tabs: Games (by
 * title or description, the house's and the Studio's alike) and Players (by handle, or by name for 16 and over: the server's
 * `search_players`; without it, the creators of the games the app has). An empty field lists the player's recent searches
 * (this device only, each with its x) and the games trending now (the server's "catching on" posts; without them, the top
 * of the Home order: "Games to try"). A game opens in the Feed; a player's row opens their page, with Follow beside it.
 */
export const SEARCH_COPY = {
  field: t('Search games and players'),
  back: t('Back to Home'),
  clear: t('Clear the search'),
  tabs: t('Results'),
  games: t('Games'),
  players: t('Players'),
  recent: t('Recent'),
  forget: (query: string) => t`Remove ${query} from recent searches`,
  trending: t('Trending'),
  toTry: t('Games to try'),
  noGames: (query: string) => t`No games for “${query}”.`,
  noPlayers: (query: string) => t`No players for “${query}”.`,
  looking: t('Looking'),
  studio: t('Studio'),
} as const;

/** How long the field waits after the last key before it asks the server for players. */
export const PLAYERS_WAIT_MS = 220;

type SearchTab = 'games' | 'players';

const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export interface HomeSearchProps {
  /** Every game the app has (the reported ones out). */
  games: readonly CatalogEntry[];
  /** The games trending now (the server's catching-on posts), or none. */
  trending: readonly CatalogEntry[];
  /** The top of the Home order, when nothing is trending. */
  toTry: readonly CatalogEntry[];
  source: HomeSource | null;
  actions: CreatorActions | null;
  onPlay: (entry: CatalogEntry) => void;
  onBack: () => void;
}

export function HomeSearch({ games, trending, toTry, source, actions, onPlay, onBack }: HomeSearchProps) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<SearchTab>('games');
  const [recent, setRecent] = useState<string[]>(() => recentSearches());
  const [players, setPlayers] = useState<{ query: string; list: readonly (FoundPlayer | HomePerson)[] } | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const tabsId = useId();
  const text = query.trim();
  const foundGames = useMemo(() => searchGames(games, text), [games, text]);

  useEffect(() => {
    field.current?.focus({ preventScroll: true });
  }, []);

  // Players: the server's after a short wait (the app's own creators while it answers, and without it).
  useEffect(() => {
    if (!text) {
      setPlayers(null);
      return;
    }
    const local = localPlayers(games, text);
    if (!source) {
      setPlayers({ query: text, list: local });
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      void source.searchPlayers(text).then((list) => {
        if (live) setPlayers({ query: text, list: list ?? local });
      });
    }, PLAYERS_WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text, games, source]);

  const keep = () => {
    if (text) setRecent(addRecentSearch(text));
  };
  const play = (entry: CatalogEntry) => {
    keep();
    onPlay(entry);
  };
  const openPlayer = (event: MouseEvent<HTMLAnchorElement>, handle: string) => {
    if (!actions || !isPlainClick(event)) return;
    event.preventDefault();
    keep();
    actions.open(handle);
  };
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') keep();
    if (event.key === 'Escape' && !query) onBack();
  };
  const moveTab = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next: SearchTab = tab === 'games' ? 'players' : 'games';
    setTab(next);
    document.getElementById(`${tabsId}-${next}`)?.focus();
  };

  const shownPlayers = players && players.query === text ? players.list : null;

  return (
    <section className="home-search" aria-label={SEARCH_COPY.field} data-testid="home-search">
      <div className="home-search__bar">
        <button type="button" className="home-search__back" aria-label={SEARCH_COPY.back} onClick={onBack} data-testid="home-search-back">
          <BackIcon />
        </button>
        <div className="home-search__field">
          <SearchIcon width={18} height={18} />
          <input
            ref={field}
            type="search"
            className="home-search__input"
            placeholder={SEARCH_COPY.field}
            aria-label={SEARCH_COPY.field}
            value={query}
            maxLength={60}
            autoComplete="off"
            enterKeyHint="search"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKey}
            data-testid="home-search-field"
          />
          {query ? (
            <button type="button" className="home-search__clear" aria-label={SEARCH_COPY.clear} onClick={() => { setQuery(''); field.current?.focus(); }}>
              <CloseIcon width={16} height={16} />
            </button>
          ) : null}
        </div>
      </div>

      {text ? (
        <>
          <div className="home-search__tabs" role="tablist" aria-label={SEARCH_COPY.tabs}>
            {(['games', 'players'] as const).map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                id={`${tabsId}-${name}`}
                className="home-search__tab"
                aria-selected={tab === name}
                aria-controls={`${tabsId}-${name}-panel`}
                tabIndex={tab === name ? 0 : -1}
                onClick={() => setTab(name)}
                onKeyDown={moveTab}
                data-testid={`home-search-tab-${name}`}
              >
                {name === 'games' ? SEARCH_COPY.games : SEARCH_COPY.players}
              </button>
            ))}
          </div>
          {tab === 'games' ? (
            <div role="tabpanel" id={`${tabsId}-games-panel`} aria-labelledby={`${tabsId}-games`} className="home-search__panel">
              {foundGames.length ? <GameRows games={foundGames} onPlay={play} /> : <p className="home-search__empty">{SEARCH_COPY.noGames(text)}</p>}
            </div>
          ) : (
            <div role="tabpanel" id={`${tabsId}-players-panel`} aria-labelledby={`${tabsId}-players`} className="home-search__panel">
              {shownPlayers === null ? (
                <p className="home-search__empty" aria-live="polite">
                  {SEARCH_COPY.looking}
                </p>
              ) : shownPlayers.length ? (
                <ul className="home-search__list" role="list" data-testid="home-search-players">
                  {shownPlayers.map((person) => (
                    <li key={person.handle} className="search-row">
                      <a className="search-row__main" href={creatorHref(person.handle)} onClick={(event) => openPlayer(event, person.handle)}>
                        <StoryFace handle={person.handle} inside>
                          <Face id={person.avatar} photo={person.photo} adult={person.adult} size="md" />
                        </StoryFace>
                        <span className="search-row__text">
                          {/* The spaces keep the link's name in words ("mia_plays Verified Mia"); a grid and a flex row draw none. */}
                          <span className="search-row__title">
                            <span className="search-row__title-text">{personLabel(person)}</span>
                            {person.verified ? (
                              <>
                                {' '}
                                <VerifiedBadge />
                              </>
                            ) : null}
                          </span>
                          {person.name && !person.house ? (
                            <>
                              {' '}
                              <span className="search-row__line">{person.name}</span>
                            </>
                          ) : null}
                        </span>
                      </a>
                      {actions && actions.account?.handle !== person.handle ? <FollowPill handle={person.handle} actions={actions} className="search-row__follow" /> : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="home-search__empty">{SEARCH_COPY.noPlayers(text)}</p>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="home-search__panel">
          {recent.length ? (
            <section className="home-search__group" aria-labelledby={`${tabsId}-recent`}>
              <h2 className="home-search__head" id={`${tabsId}-recent`}>
                {SEARCH_COPY.recent}
              </h2>
              <ul className="home-search__list" role="list" data-testid="home-search-recent">
                {recent.map((item) => (
                  <li key={item} className="search-row">
                    <button type="button" className="search-row__main" onClick={() => setQuery(item)}>
                      <span className="search-row__glyph" aria-hidden="true">
                        <SearchIcon width={18} height={18} />
                      </span>
                      <span className="search-row__title">{item}</span>
                    </button>
                    <button type="button" className="search-row__forget" aria-label={SEARCH_COPY.forget(item)} onClick={() => setRecent(removeRecentSearch(item))}>
                      <CloseIcon width={16} height={16} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {(trending.length ? trending : toTry).length ? (
            <section className="home-search__group" aria-labelledby={`${tabsId}-trending`}>
              <h2 className="home-search__head" id={`${tabsId}-trending`}>
                {trending.length ? SEARCH_COPY.trending : SEARCH_COPY.toTry}
              </h2>
              <GameRows games={(trending.length ? trending : toTry).slice(0, 8)} onPlay={play} testId="home-search-trending" />
            </section>
          ) : null}
        </div>
      )}
    </section>
  );
}

/** Game rows: the picture (or the title tile), the title, the creator; a tap plays it in the Feed. */
function GameRows({ games, onPlay, testId = 'home-search-games' }: { games: readonly CatalogEntry[]; onPlay: (entry: CatalogEntry) => void; testId?: string }) {
  return (
    <ul className="home-search__list" role="list" data-testid={testId}>
      {games.map((entry) => {
        const picture = entry.poster && !entry.cover ? mediaKeyUrl(entry.poster) : pictureUrls(entry)[0];
        return (
          <li key={entry.id} className="search-row">
            <button type="button" className="search-row__main" onClick={() => onPlay(entry)} data-game={entry.id}>
              {picture ? (
                <img className="search-row__thumb" src={picture} crossOrigin={mediaCrossOrigin(picture)} alt="" loading="lazy" decoding="async" draggable={false} />
              ) : (
                <span className={`search-row__thumb post__tile post__tile--${tileTone(entry.category)}`} aria-hidden="true" />
              )}
              <span className="search-row__text">
                <span className="search-row__title">{entry.title}</span>
                <span className="search-row__line">
                  {entry.creatorHandle ? personLabel({ handle: entry.creatorHandle, house: entry.creatorHandle === HOUSE_HANDLE }) : entry.creator}
                  {entry.studio ? <span className="search-row__tag">{SEARCH_COPY.studio}</span> : null}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
