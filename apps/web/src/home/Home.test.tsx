import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOUSE_HANDLE } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { createReportsStore } from '../moderation/reports';
import { createBatchCache } from '../social/counts';
import type { GameCounts } from '../social/creators';
import type { CreatorActions } from '../social/CreatorLine';
import { createFollowsStore } from '../social/follows';
import { createReactionsStore } from '../social/reactions';
import { named, testTracker } from '../test/events';
import { HOME_COPY, HOME_WAIT_MS, Home, RISING_AFTER } from './Home';
import { HOME_PEOPLE_COPY } from './HomeCards';
import { HomePost } from './HomePost';
import type { HomePage, HomePerson, HomePost as Post, HomeShelves, HomeSource, RisingCreator, WeekPlayer } from './homeSource';
import { SEARCH_COPY } from './HomeSearch';
import { SHELF_COPY } from './HomeShelves';
import { parseShelfBest } from './homeSource';

const NOW = Date.parse('2026-12-09T15:00:00Z');
const HOUR = 60 * 60 * 1000;
const house = (id: string, title: string): CatalogEntry => ({ id, template: 'runner', title, creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE, tags: [], length: 'short', url: `/catalog/${id}.json`, pictures: [`/games/${id}/poster.webp`] } as CatalogEntry);
const studio = (id: string, title: string, handle: string, added = '2026-12-08', extra: Partial<CatalogEntry> = {}): CatalogEntry => ({
  id,
  template: 'html5',
  title,
  creator: handle,
  creatorHandle: handle,
  tags: [],
  length: 'short',
  url: `https://games.test/u/${id}/`,
  build: `/u/${id}/`,
  studio: true,
  added,
  ...extra,
});

const ANA: HomePerson = { handle: 'ana_plays', avatar: 'star-pink', house: false, adult: true, verified: true, name: 'Ana' };
const BEN: HomePerson = { handle: 'ben_makes', avatar: 'bolt-lime', house: false, adult: true, verified: false };
const TIA: HomePerson = { handle: 'tia_draws', avatar: 'note-ink', house: false, adult: false, verified: false };
const HOUSE: HomePerson = { handle: HOUSE_HANDLE, house: true, adult: true, verified: false };

const GAMES: CatalogEntry[] = [
  studio('u-ana', 'Ana Jump', 'ana_plays', '2026-12-08', { description: 'Jump over the dunes and keep going as long as you can' }),
  studio('u-ben', 'Ben Stack', 'ben_makes'),
  studio('u-tia', 'Tia Paint', 'tia_draws', '2026-12-07'),
  ...Array.from({ length: 12 }, (_, i) => house(`h${i + 1}`, `House ${i + 1}`)),
];

const posts: Post[] = [
  { game: 'u-ana', why: 'followed', at: NOW - 2 * HOUR, creator: ANA },
  { game: 'u-ben', why: 'followed', at: NOW - 20 * HOUR, creator: BEN },
  { game: 'h1', why: 'hot', creator: HOUSE },
  { game: 'u-tia', why: 'trial', at: NOW - 30 * HOUR, creator: TIA },
  ...Array.from({ length: 10 }, (_, i): Post => ({ game: `h${i + 2}`, why: 'recent', creator: HOUSE })),
];

/** A stand-in server: the posts ten at a time, then done (h12 never named: a catalog game the mirror lacks). */
function stubSource(overrides: Partial<HomeSource> = {}): HomeSource & { page: ReturnType<typeof vi.fn> } {
  const page = vi.fn(async (cursor: string | null, limit: number): Promise<HomePage | null> => {
    const from = cursor ? Number(cursor.slice(3)) : 0;
    const slice = posts.slice(from, from + limit);
    const next = from + slice.length;
    return { posts: slice, cursor: `h1:${next}`, done: next >= posts.length };
  });
  const rising: RisingCreator[] = [
    { ...BEN, followers: 120, plays: 4000 },
    { ...TIA, followers: null, plays: null },
  ];
  const week: WeekPlayer = { ...ANA, crowns: 4, improved: 3 };
  return {
    page,
    rising: async () => rising,
    playerOfWeek: async () => week,
    searchPlayers: async (q) => [ANA, BEN, TIA].filter((p) => p.handle.includes(q.toLowerCase())).map((p) => ({ ...p, following: false })),
    ...overrides,
  } as HomeSource & { page: ReturnType<typeof vi.fn> };
}

const setup = (options: { source?: HomeSource | null; follow?: string[]; keep?: string } = {}) => {
  const follows = createFollowsStore({ storage: null, owner: () => 'acct-1' });
  for (const handle of options.follow ?? []) follows.set(handle, true);
  const actions: CreatorActions = { follows, account: { handle: 'me_here' }, open: vi.fn(), signIn: vi.fn() };
  const reactions = createReactionsStore({ storage: null, owner: () => 'acct-1' });
  const reports = createReportsStore({ storage: null, owner: () => 'acct-1' });
  const events = testTracker();
  const onPlay = vi.fn();
  const source = options.source === undefined ? stubSource() : options.source;
  const view = render(<Home keep={options.keep} games={GAMES} source={source} studio={null} actions={actions} reactions={reactions} reports={reports} events={events} onPlay={onPlay} now={() => NOW} />);
  return { view, actions, reactions, reports, events, onPlay, source };
};
const shownPosts = () => screen.queryAllByTestId('post').map((p) => p.dataset.game);

afterEach(() => {
  window.localStorage.clear();
  vi.useRealTimers();
});

describe('Home (part 4a): the posts', () => {
  it('the server’s order a page at a time; after its last page the catalog games it never named (the house games’ merge rule); then the end', async () => {
    const { source } = setup();
    await waitFor(() => expect(shownPosts()).toHaveLength(10));
    expect(shownPosts()).toEqual(['u-ana', 'u-ben', 'h1', 'u-tia', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7']);
    expect(source?.page).toHaveBeenCalledWith(null, 10);
    // No IntersectionObserver here: the page offers Show more.
    act(() => screen.getByTestId('home-more').click());
    await waitFor(() => expect(shownPosts()).toHaveLength(14));
    expect((source as ReturnType<typeof stubSource>).page).toHaveBeenLastCalledWith('h1:10', 10);
    act(() => screen.getByTestId('home-more').click());
    await waitFor(() => expect(shownPosts()).toEqual([...posts.map((p) => p.game), 'h12']));
    expect(screen.getByText('You are all caught up.')).toBeDefined();
    expect(screen.queryByTestId('home-more')).toBeNull();
  });

  it('2026-12-22: a new game by Swipe And Play leads Home for everyone under its own heading, once, until they have met it', async () => {
    const fresh = studio('u-new', 'Brand New', HOUSE_HANDLE, '2026-12-08');
    const games = [...GAMES, fresh];
    const plan = { algo: 'shuffle-v1' as const, mode: 'personalized' as const, seed: 7, seen: [] as string[], day: '2026-12-09' };
    const source = stubSource({ page: vi.fn(async (): Promise<HomePage> => ({ posts: [...posts.slice(0, 4), { game: 'u-new', why: 'recent', creator: HOUSE }], cursor: 'h1:5', done: false })) });
    const props = { games, source, studio: null, reactions: createReactionsStore({ storage: null, owner: () => 'acct-1' }), reports: createReportsStore({ storage: null, owner: () => 'acct-1' }), events: testTracker(), onPlay: vi.fn(), now: () => NOW };
    const { unmount } = render(<Home {...props} order={plan} />);
    await waitFor(() => expect(shownPosts()).toEqual(['u-new', 'u-ana', 'u-ben', 'h1', 'u-tia']));
    expect(within(screen.getByTestId('home-news')).getByRole('heading', { name: HOME_COPY.news })).toBeDefined();
    expect(screen.getByTestId('posts-following'), 'the list below keeps its own headings').toBeDefined();
    unmount();
    render(<Home {...props} order={{ ...plan, seen: ['u-new'] }} />);
    await waitFor(() => expect(shownPosts()).toEqual(['u-ana', 'u-ben', 'h1', 'u-tia', 'u-new']));
    expect(screen.queryByTestId('home-news')).toBeNull();
  });

  it('a post: the face, the handle, the badge; Follow only for someone not followed; New in the trial; the time ago; the caption; nothing live', async () => {
    setup();
    await waitFor(() => expect(shownPosts().length).toBeGreaterThan(3));
    const [ana, ben, h1, tia] = screen.getAllByTestId('post');
    expect(within(ana!).getByTestId('post-creator').textContent).toContain('ana_plays');
    expect(within(ana!).getByTestId('verified')).toBeDefined();
    expect(within(ben!).queryByTestId('verified')).toBeNull();
    expect(within(ana!).queryByRole('button', { name: /^Follow/ }), 'a followed creator’s post').toBeNull();
    expect(within(ana!).getByText('2 h')).toBeDefined();
    expect(within(ana!).getByText(/Jump over the dunes/).closest('.post__caption')).not.toBeNull();
    expect(within(tia!).getByTestId('post-new').textContent).toContain('New');
    expect(within(tia!).getByRole('button', { name: /^Follow/ })).toBeDefined();
    expect(within(h1!).queryByTestId('post-new')).toBeNull();
    expect(h1!.querySelector('time'), 'a house game has no date').toBeNull();
    expect(within(h1!).getByTestId('post-creator').textContent).toContain('Swipe And Play');
    expect(within(ben!).getByTestId('post-tile').textContent, 'a Studio game without a picture: its title tile').toBe('Ben Stack');
    expect(document.querySelector('iframe'), 'no game runs on Home').toBeNull();
    expect(screen.queryByTestId('post-video'), 'no clip without a preview video').toBeNull();
  });

  it('a tap on the media opens the game in the Feed; a double tap likes it (never unlikes) and opens nothing', async () => {
    const { onPlay, reactions, events } = setup();
    await waitFor(() => expect(shownPosts().length).toBeGreaterThan(3));
    const media = within(screen.getAllByTestId('post')[2]!).getByTestId('post-media');
    vi.useFakeTimers();
    fireEvent.click(media, { clientX: 100, clientY: 100 });
    act(() => void vi.advanceTimersByTime(400));
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({ id: 'h1' }));
    onPlay.mockClear();
    fireEvent.click(media, { clientX: 100, clientY: 100 });
    fireEvent.click(media, { clientX: 104, clientY: 102 });
    act(() => void vi.advanceTimersByTime(400));
    expect(onPlay).not.toHaveBeenCalled();
    expect(reactions.has('like', 'h1')).toBe(true);
    fireEvent.click(media, { clientX: 100, clientY: 100 });
    fireEvent.click(media, { clientX: 100, clientY: 100 });
    act(() => void vi.advanceTimersByTime(400));
    expect(reactions.has('like', 'h1'), 'a second double tap keeps the like').toBe(true);
    expect(named(events.recent(), 'like').map((e) => [e.game, e.data])).toEqual([['h1', {}]]);
  });

  it('Like, Save and Share under the media; Like and Save toggle and are logged as the card’s', async () => {
    const { reactions, events } = setup();
    await waitFor(() => expect(shownPosts().length).toBeGreaterThan(3));
    const post = screen.getAllByTestId('post')[0]!;
    const actions = post.querySelector('.post__actions') as HTMLElement;
    expect(within(actions).getAllByRole('button').map((b) => b.dataset.action)).toEqual(['like', 'share', 'save']);
    act(() => within(actions).getByRole('button', { name: 'Like' }).click());
    expect(within(actions).getByRole('button', { name: 'Like' }).getAttribute('aria-pressed')).toBe('true');
    act(() => within(actions).getByRole('button', { name: 'Save' }).click());
    act(() => within(actions).getByRole('button', { name: 'Like' }).click());
    expect(reactions.has('like', 'u-ana')).toBe(false);
    expect(reactions.has('save', 'u-ana')).toBe(true);
    expect(named(events.recent(), 'like').map((e) => e.data)).toEqual([{}, { undo: true }]);
    expect(named(events.recent(), 'save').map((e) => e.game)).toEqual(['u-ana']);
  });

  it('2026-12-28: a server that never answers is waited for a moment only: then the device’s own order and shelves', async () => {
    vi.useFakeTimers();
    const never = () => new Promise<never>(() => undefined);
    setup({ source: stubSource({ page: vi.fn(never), shelves: never }), follow: ['ben_makes'] });
    await act(async () => void (await vi.advanceTimersByTimeAsync(HOME_WAIT_MS - 100)));
    expect(shownPosts()).toEqual([]);
    await act(async () => void (await vi.advanceTimersByTimeAsync(200)));
    expect(shownPosts()[0], 'a followed creator’s new game first').toBe('u-ben');
    expect(shownPosts()).toHaveLength(10);
    expect(screen.queryByText(HOME_COPY.finding)).toBeNull();
    expect(screen.getByTestId('trending-shelf')).toBeDefined();
  });

  it('2026-12-28: an answer within the moment keeps the server’s order', async () => {
    vi.useFakeTimers();
    const quick = stubSource();
    const slow = vi.fn(async (cursor: string | null, limit: number) => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return quick.page(cursor, limit) as Promise<HomePage | null>;
    });
    setup({ source: { ...quick, page: slow } });
    await act(async () => void (await vi.advanceTimersByTimeAsync(3000)));
    expect(shownPosts()).toEqual(['u-ana', 'u-ben', 'h1', 'u-tia', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7']);
  });

  it('a game reported on this device leaves Home at once', async () => {
    const { reports } = setup();
    await waitFor(() => expect(shownPosts()).toContain('h1'));
    act(() => void reports.report('h1', 'broken'));
    await waitFor(() => expect(shownPosts()).not.toContain('h1'));
  });

  it('without the server: the device’s own order (a followed creator’s new game first), and the people from the games it has', async () => {
    setup({ source: null, follow: ['ben_makes'] });
    await waitFor(() => expect(shownPosts().length).toBeGreaterThan(3));
    expect(shownPosts()[0]).toBe('u-ben');
    expect(within(screen.getAllByTestId('post')[0]!).getByTestId('post-creator').textContent).toContain('ben_makes');
    const circles = screen.getByTestId('circles');
    expect(within(circles).getAllByTestId('circle').map((c) => c.getAttribute('aria-label'))).toEqual(['ben_makes: Ben Stack, new']);
    expect(screen.queryByTestId('rising-card'), 'no server: no Rising creators').toBeNull();
    expect(screen.queryByTestId('week-card')).toBeNull();
  });
});

describe('Home (part 4a): the people', () => {
  it('the circles: followed creators with a new game, a ring until opened here; a tap opens their game in the Feed', async () => {
    const { onPlay } = setup();
    const circles = await screen.findByTestId('circles');
    const rings = within(circles).getAllByTestId('circle');
    expect(rings.map((c) => c.textContent)).toEqual(['ana_plays', 'ben_makes']);
    expect(rings.every((c) => c.dataset.seen === undefined)).toBe(true);
    act(() => rings[1]!.click());
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({ id: 'u-ben' }));
    await waitFor(() => expect(within(circles).getAllByTestId('circle').map((c) => [c.textContent, c.dataset.seen])).toEqual([
      ['ana_plays', undefined],
      ['ben_makes', 'true'],
    ]));
  });

  it('Rising creators after the 4th post (real numbers; a teen gets no figure); Home B: the Player of the week above the posts', async () => {
    setup();
    const rising = await screen.findByTestId('rising-card');
    const postsBefore = (node: Element) => [...document.querySelectorAll('[data-testid="post"]')].filter((p) => p.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING).length;
    expect(postsBefore(rising)).toBe(RISING_AFTER);
    expect(within(rising).getAllByTestId('rising-person').map((p) => p.textContent)).toEqual([`ben_makes${HOME_PEOPLE_COPY.risingFollowers(120)}Follow @ben_makes`, `tia_draws${HOME_PEOPLE_COPY.risingTeen}Follow @tia_draws`]);
    const week = await screen.findByTestId('week-card');
    expect(postsBefore(week), 'under the shelves, before the posts').toBe(0);
    expect(within(week).getByText('4 crowns this week')).toBeDefined();
    expect(within(week).getByText('3 more than last week')).toBeDefined();
    expect(within(week).getByRole('link', { name: 'See profile' }).getAttribute('href')).toBe('/?creator=ana_plays');
  });

  it('nobody followed with a new game: Rising creators take the circles’ row (and the card between posts is left out)', async () => {
    const quiet = posts.map((p): Post => (p.why === 'followed' ? { ...p, why: 'recent' } : p));
    const source = stubSource({ page: vi.fn(async () => ({ posts: quiet.slice(0, 10), cursor: 'h1:x', done: true })) as HomeSource['page'] });
    setup({ source });
    const row = await screen.findByTestId('circles-rising');
    expect(within(row).getByRole('heading', { name: 'Rising creators' })).toBeDefined();
    expect(within(row).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/?creator=ben_makes', '/?creator=tia_draws']);
    expect(screen.queryByTestId('circles')).toBeNull();
    await waitFor(() => expect(shownPosts().length).toBeGreaterThan(RISING_AFTER));
    expect(screen.queryByTestId('rising-card')).toBeNull();
  });
});

describe('Home (part 4a): a post’s counts', () => {
  const counts = (value: GameCounts) => createBatchCache<GameCounts>({ fetch: async (ids) => new Map(ids.map((id) => [id, value])) });
  const base = (creator: HomePerson) => ({
    item: { entry: GAMES[0]!, post: { game: 'u-ana', why: 'hot' as const, creator } },
    now: NOW,
    today: '2026-12-09',
    reactions: createReactionsStore({ storage: null, owner: () => 'acct-1' }),
    events: testTracker(),
    onPlay: () => undefined,
    reducedMotion: true,
    actions: null,
    comments: null,
  });

  it('each count beside its icon from the first, none at 0, the likes in words', async () => {
    render(<HomePost {...base(ANA)} counts={counts({ plays: 9000, likes: 1240, saves: 0, shares: 86 })} />);
    expect((await screen.findByTestId('post-likes')).textContent).toBe('1,240 likes');
    expect(screen.getByRole('button', { name: 'Share, 86 shares' }).textContent).toBe('86');
    expect(screen.getByRole('button', { name: 'Save' }).textContent, 'none at 0').toBe('');
  });

  it('no counts at all on a game by a player under 16', async () => {
    render(<HomePost {...base(TIA)} counts={counts({ plays: 9000, likes: 1240, saves: 30, shares: 86 })} />);
    await act(async () => {});
    expect(screen.queryByTestId('post-likes')).toBeNull();
    expect(screen.getByRole('button', { name: 'Share' }).textContent).toBe('');
    expect(screen.getByRole('button', { name: 'Save' }).textContent).toBe('');
  });
});

describe('Home (part 4a): the search', () => {
  it('opens over Home; the field finds games as the player types, house and Studio alike; a game plays in the Feed and the search is kept', async () => {
    const { onPlay } = setup();
    await waitFor(() => expect(shownPosts().length).toBeGreaterThan(3));
    act(() => screen.getByTestId('home-search-open').click());
    const search = screen.getByTestId('home-search');
    const field = within(search).getByRole('searchbox', { name: SEARCH_COPY.field });
    expect(document.activeElement).toBe(field);
    expect(screen.getByTestId('home-scroll').hasAttribute('inert'), 'Home behind, inert').toBe(true);
    // Empty: the trending games (the server’s catching-on posts).
    expect(within(screen.getByTestId('home-search-trending')).getAllByRole('button').map((b) => b.dataset.game)).toEqual(['h1']);
    fireEvent.change(field, { target: { value: 'jump' } });
    const found = within(screen.getByTestId('home-search-games')).getAllByRole('button');
    expect(found.map((b) => b.dataset.game)).toEqual(['u-ana']);
    fireEvent.change(field, { target: { value: 'house 1' } });
    expect(within(screen.getByTestId('home-search-games')).getAllByRole('button').map((b) => b.dataset.game)).toEqual(['h1', 'h10', 'h11', 'h12']);
    act(() => within(screen.getByTestId('home-search-games')).getAllByRole('button')[0]!.click());
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({ id: 'h1' }));
    expect(JSON.parse(window.localStorage.getItem('sap:home-searches') ?? '[]')).toEqual(['house 1']);
  });

  it('Players: the server’s answer after a short wait, each with Follow; the empty field lists recent searches with their x; Back closes it', async () => {
    window.localStorage.setItem('sap:home-searches', JSON.stringify(['dune', 'ana']));
    setup();
    await waitFor(() => expect(shownPosts().length).toBeGreaterThan(3));
    act(() => screen.getByTestId('home-search-open').click());
    const recent = screen.getByTestId('home-search-recent');
    expect(within(recent).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['dune', 'ana']);
    act(() => within(recent).getByRole('button', { name: 'Remove dune from recent searches' }).click());
    expect(within(screen.getByTestId('home-search-recent')).getAllByRole('listitem')).toHaveLength(1);
    act(() => within(screen.getByTestId('home-search-recent')).getByRole('button', { name: 'ana' }).click());
    act(() => screen.getByTestId('home-search-tab-players').click());
    const players = await screen.findByTestId('home-search-players');
    expect(within(players).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/?creator=ana_plays']);
    expect(within(players).getByRole('button', { name: /^Follow/ })).toBeDefined();
    act(() => screen.getByTestId('home-search-back').click());
    await waitFor(() => expect(screen.queryByTestId('home-search')).toBeNull());
    expect(screen.getByTestId('home-scroll').hasAttribute('inert')).toBe(false);
  });
});

describe('Home (part 6): players’ moments among the posts', () => {
  const AWA = { handle: 'awa_runs', avatar: 'leaf-lime', house: false, adult: true, verified: true, photo: null, name: 'Awa' };
  const KID = { handle: 'kid_k', avatar: 'moon-paper', house: false, adult: false, verified: false, photo: null, name: null };
  const ID1 = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001';
  const ID2 = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000002';
  const USER = '11111111-2222-4333-8444-555555555555';
  const row = (id: string, player: typeof AWA | typeof KID, extra: Record<string, unknown> = {}) => ({
    id,
    game: 'u-ana',
    title: 'Ana Jump',
    kind: 'record',
    score: 4210,
    caption: "beat @ana_plays's record on Ana Jump",
    video: `moments/${USER}/${id}.0123abcd.mp4`,
    poster: `moments/${USER}/${id}.0123abcd.webp`,
    face: player.adult,
    likes: player.adult ? 12 : null,
    shares: player.adult ? 0 : null,
    liked: false,
    mine: false,
    at: new Date(NOW - 3 * HOUR).toISOString(),
    player,
    ...extra,
  });
  // What home_feed answers: game posts with a moment dealt 3rd and 8th (never two in a row).
  const raw = [
    { kind: 'game', game: 'u-ana', why: 'followed', at: new Date(NOW - 2 * HOUR).toISOString(), creator: ANA },
    { kind: 'game', game: 'u-ben', why: 'followed', at: new Date(NOW - 20 * HOUR).toISOString(), creator: BEN },
    { kind: 'moment', why: 'popular', at: new Date(NOW - 3 * HOUR).toISOString(), moment: row(ID1, AWA) },
    { kind: 'game', game: 'h1', why: 'hot', creator: HOUSE },
    { kind: 'game', game: 'h2', why: 'recent', creator: HOUSE },
    { kind: 'game', game: 'h3', why: 'recent', creator: HOUSE },
    { kind: 'game', game: 'h4', why: 'recent', creator: HOUSE },
    { kind: 'moment', why: 'followed', at: new Date(NOW - 5 * HOUR).toISOString(), moment: row(ID2, KID, { mine: true }) },
  ];

  const mountMoments = async () => {
    const { parseHomePage } = await import('./homeSource');
    const { MomentsContext } = await import('../moments/offer');
    const page = parseHomePage({ posts: raw, cursor: 'h1:x', done: true });
    expect(page?.posts.map((p) => (p.moment ? `m:${p.moment.player.handle}` : p.game))).toEqual(['u-ana', 'u-ben', 'm:awa_runs', 'h1', 'h2', 'h3', 'h4', 'm:kid_k']);
    const source = stubSource({ page: vi.fn(async () => page) as HomeSource['page'] });
    const follows = createFollowsStore({ storage: null, owner: () => 'acct-1' });
    const actions: CreatorActions = { follows, account: { handle: 'kid_k' }, open: vi.fn(), signIn: vi.fn() };
    const reports = createReportsStore({ storage: null, owner: () => 'acct-1' });
    const onPlay = vi.fn();
    const liked: Array<[string, boolean]> = [];
    const removed: string[] = [];
    const reported: string[] = [];
    const moments = {
      source: {
        status: vi.fn(async () => null),
        post: vi.fn(async () => ({ ok: false as const, error: 'unavailable' })),
        remove: vi.fn(async (id: string) => {
          removed.push(id);
          return true;
        }),
        like: vi.fn(async (id: string, on: boolean) => {
          liked.push([id, on]);
          return { liked: on, likes: on ? 13 : 12 };
        }),
        share: vi.fn(async () => null),
        player: vi.fn(async () => []),
      },
      account: () => ({ handle: 'kid_k', adult: false }),
      report: (moment: { id: string }) => void reported.push(moment.id),
    };
    render(
      <MomentsContext.Provider value={moments}>
        <Home games={GAMES} source={source} studio={null} actions={actions} reactions={createReactionsStore({ storage: null, owner: () => 'acct-1' })} reports={reports} events={testTracker()} onPlay={onPlay} now={() => NOW} />
      </MomentsContext.Provider>,
    );
    await waitFor(() => expect(screen.getAllByTestId('moment-post')).toHaveLength(2));
    return { onPlay, liked, removed, reported, reports };
  };

  it('a moment post: the player’s face, handle and badge, the server’s caption with the game as a link, the video, Like with its count, Play', async () => {
    const { onPlay, liked } = await mountMoments();
    const [awa] = screen.getAllByTestId('moment-post');
    expect(within(awa!).getByTestId('moment-player').textContent).toContain('awa_runs');
    expect(within(awa!).getByTestId('moment-player').querySelector('.verified-badge, [data-testid="verified-badge"], svg')).not.toBeNull();
    expect(within(awa!).getByTestId('moment-caption').textContent).toBe("awa_runs beat @ana_plays's record on Ana Jump");
    expect(within(awa!).getByRole('link', { name: 'Ana Jump' })).toBeTruthy();
    expect(within(awa!).getByTestId('moment-media').querySelector('.preview-media')).not.toBeNull();
    const like = within(awa!).getByRole('button', { name: 'Like, 12 likes' });
    await act(async () => like.click());
    expect(liked).toEqual([[ID1, true]]);
    expect(within(awa!).getByRole('button', { name: 'Like, 13 likes' }).getAttribute('aria-pressed')).toBe('true');
    act(() => within(awa!).getByTestId('moment-play').click());
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({ id: 'u-ana' }));
    // The moment's game keeps its own post (a moment names no game).
    expect(shownPosts()).toContain('u-ana');
    // Never two moments in a row on the page.
    const order = Array.from(document.querySelectorAll('[data-testid="post"], [data-testid="moment-post"]')).map((node) => node.getAttribute('data-testid'));
    expect(order.some((kind, i) => kind === 'moment-post' && order[i + 1] === 'moment-post')).toBe(false);
  });

  it('a player under 16: no counts at all; their own moment offers Delete (asked first), not Report', async () => {
    const { removed } = await mountMoments();
    const kid = screen.getAllByTestId('moment-post')[1]!;
    expect(within(kid).getByRole('button', { name: 'Like' })).toBeTruthy();
    expect(kid.querySelector('.post__count')).toBeNull();
    act(() => within(kid).getByTestId('moment-more').click());
    expect(within(kid).queryByTestId('moment-report')).toBeNull();
    act(() => within(kid).getByTestId('moment-delete').click());
    expect(within(kid).getByText('Delete this moment? It can’t be undone.')).toBeTruthy();
    await act(async () => within(kid).getByTestId('moment-delete-yes').click());
    expect(removed).toEqual([ID2]);
    expect(screen.getByTestId('moment-gone').textContent).toBe('Your moment was deleted.');
  });

  it('Report opens the app’s sheet; a reported moment leaves Home at once', async () => {
    const { reported, reports } = await mountMoments();
    const awa = screen.getAllByTestId('moment-post')[0]!;
    act(() => within(awa).getByTestId('moment-more').click());
    act(() => within(awa).getByTestId('moment-report').click());
    expect(reported).toEqual([ID1]);
    act(() => void reports.report(`moment:${ID1}`, 'scary'));
    await waitFor(() => expect(screen.getAllByTestId('moment-post')).toHaveLength(1));
  });
});

/** Home B (2026-12-10): the header's buttons, the shelves, the screens over Home, the posts' headings. */
describe('Home B (2026-12-10): the shelves', () => {
  const best = (game: string, person: HomePerson, score: number, mine = false) => parseShelfBest(game, { score, handle: person.handle, avatar: person.avatar, photo: person.adult ? 'photos/0123456789abcdef0123456789abcdef/0123456789abcdef0123456789abcdef.webp' : undefined, verified: person.verified, mine })!;
  const answer = (overrides: Partial<HomeShelves> = {}): HomeShelves => ({
    day: '2026-12-09',
    dayGame: { game: 'u-ben', why: 'played', best: best('u-ben', ANA, 1110) },
    trending: [
      { game: 'h3', plays: 640 },
      { game: 'u-tia', plays: null },
      { game: 'h4', plays: 312 },
      { game: 'gone-game', plays: 99 },
      { game: 'h5', plays: 1 },
    ],
    crowns: [
      { game: 'h6', best: best('h6', BEN, 66) },
      { game: 'h7', best: best('h7', TIA, 23) },
      { game: 'h8', best: best('h8', ANA, 2) },
      { game: 'h9', best: best('h9', BEN, 1300) },
    ],
    ...overrides,
  });
  const withShelves = (shelves: HomeShelves | null = answer()) => stubSource({ shelves: vi.fn(async () => shelves) });

  it('the header: Search and This week’s crowns as round buttons; the search bar is gone', async () => {
    setup({ source: withShelves() });
    await waitFor(() => expect(shownPosts().length).toBeGreaterThan(3));
    const head = screen.getByTestId('home-head');
    expect(within(head).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([SHELF_COPY.search, SHELF_COPY.crownsOpen]);
    expect(screen.queryByText(SHELF_COPY.search, { selector: 'span' }), 'no bar with words').toBeNull();
  });

  it('the server’s shelves: the game of the day with its best and Play, Trending with ranks and plays (none for a teen’s game), the crowns as big cards', async () => {
    const { onPlay } = setup({ source: withShelves() });
    const day = await screen.findByTestId('day-card');
    expect(day.dataset.game).toBe('u-ben');
    expect(within(day).getByRole('heading', { name: SHELF_COPY.day })).toBeDefined();
    expect(within(day).getByTestId('day-best').textContent?.replace('Verified', '')).toBe('Best · @ana_plays · 1,110');
    expect(within(day).getByTestId('verified')).toBeDefined();
    act(() => within(day).getByTestId('day-play').click());
    expect(onPlay).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'u-ben' }));

    const trending = screen.getByTestId('trending-shelf');
    const tiles = within(trending).getAllByTestId('trending-tile');
    // A game the app does not have is left out.
    expect(tiles.map((t) => t.dataset.game)).toEqual(['h3', 'u-tia', 'h4', 'h5']);
    expect(within(trending).getAllByTestId('trending-rank').map((r) => r.textContent)).toEqual(['#1', '#2', '#3']);
    expect(tiles.map((t) => t.textContent)).toEqual(['#1House 3640 plays', '#2Tia Paint', '#3House 4312 plays', 'House 51 play']);
    act(() => tiles[1]!.click());
    expect(onPlay).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'u-tia' }));

    const crowns = screen.getByTestId('crowns-shelf');
    const cards = within(crowns).getAllByTestId('crown-card');
    expect(cards.map((c) => c.dataset.game)).toEqual(['h6', 'h7', 'h8', 'h9']);
    // Each says its name, shows its media and has the red Beat it.
    expect(cards.map((c) => c.querySelector('.day__title')?.textContent)).toEqual(['House 6', 'House 7', 'House 8', 'House 9']);
    expect(cards.every((c) => within(c).getByTestId('crown-beat').classList.contains('btn--primary'))).toBe(true);
    act(() => within(cards[0]!).getByTestId('crown-media').click());
    expect(onPlay).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'h6' }));
    expect(within(crowns).getAllByTestId('crown-line').map((l) => l.textContent?.replace('Verified', ''))).toEqual(['Best 66 · @ben_makes', 'Best 23 · @tia_draws', 'Best 2 · @ana_plays', 'Best 1,300 · @ben_makes']);
    // A teen holder: the drawn avatar, never a photo.
    expect([...cards[1]!.querySelectorAll('img')].map((img) => img.getAttribute('src') ?? '').filter((src) => src.includes('photos/'))).toEqual([]);
    // The red button names the holder (2026-12-27).
    expect(cards.map((c) => within(c).getByTestId('crown-beat').textContent)).toEqual(['Beat @ben_makes', 'Beat @tia_draws', 'Beat @ana_plays', 'Beat @ben_makes']);
    act(() => within(cards[2]!).getByRole('button', { name: SHELF_COPY.beatWhoOn('ana_plays', 'House 8') }).click());
    expect(onPlay).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'h8' }));

    // The order: the crowns, the game of the day, Trending, the Player of the week, then the posts.
    const order = ['crowns-shelf', 'day-card', 'trending-shelf', 'week-card', 'home-posts'].map((id) => screen.getByTestId(id));
    for (let i = 1; i < order.length; i += 1) expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('the crown opens This week’s crowns over Home (every crown) in a history entry; Back closes it and the focus returns', async () => {
    setup({ source: withShelves() });
    await screen.findByTestId('crowns-shelf');
    const open = screen.getByTestId('home-crowns-open');
    act(() => open.click());
    const list = screen.getByTestId('crowns-screen');
    expect(within(list).getByRole('heading', { name: SHELF_COPY.crownsScreen })).toBeDefined();
    expect(within(list).getAllByTestId('crown-row').map((r) => r.dataset.game)).toEqual(['h6', 'h7', 'h8', 'h9']);
    expect(window.history.state?.sapHomeSearch).toBe('crowns');
    expect(screen.getByTestId('home-scroll').hasAttribute('inert')).toBe(true);
    expect(document.activeElement).toBe(within(list).getByTestId('crowns-screen-back'));
    act(() => within(list).getByTestId('crowns-screen-back').click());
    await waitFor(() => expect(screen.queryByTestId('crowns-screen')).toBeNull());
    expect(document.activeElement).toBe(open);
  });

  it('the shelf’s See all opens the crowns too; Trending’s See all lists every trending game', async () => {
    const { onPlay } = setup({ source: withShelves() });
    const crowns = await screen.findByTestId('crowns-shelf');
    act(() => within(crowns).getByTestId('crowns-all').click());
    expect(screen.getByTestId('crowns-screen')).toBeDefined();
    act(() => screen.getByTestId('crowns-screen-back').click());
    await waitFor(() => expect(screen.queryByTestId('crowns-screen')).toBeNull());
    act(() => screen.getByTestId('trending-all').click());
    const list = screen.getByTestId('trending-screen');
    expect(within(list).getAllByRole('button').slice(1).map((b) => b.textContent)).toEqual(['1House 3640 plays', '2Tia Paint', '3House 4312 plays', '4House 51 play']);
    act(() => within(list).getAllByRole('button')[2]!.click());
    expect(onPlay).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'u-tia' }));
  });

  it('the game of the day is not shown twice: its crown leaves the big cards, and stays in the full list', async () => {
    setup({ source: withShelves(answer({ crowns: [{ game: 'u-ben', best: best('u-ben', ANA, 1110) }, { game: 'h6', best: best('h6', BEN, 66) }] })) });
    const crowns = await screen.findByTestId('crowns-shelf');
    expect(within(crowns).getAllByTestId('crown-card').map((c) => c.dataset.game)).toEqual(['h6']);
    act(() => within(crowns).getByTestId('crowns-all').click());
    expect(within(screen.getByTestId('crowns-screen')).getAllByTestId('crown-row').map((r) => r.dataset.game)).toEqual(['u-ben', 'h6']);
  });

  it('back from a game, the crowns’ row is at the card the player left', async () => {
    const source = withShelves();
    const first = setup({ source, keep: 'home-crowns' });
    const row = await screen.findByTestId('crown-cards');
    act(() => {
      row.scrollLeft = 614;
      row.dispatchEvent(new Event('scroll'));
    });
    first.view.unmount();
    setup({ source, keep: 'home-crowns' });
    expect((await screen.findByTestId('crown-cards')).scrollLeft).toBe(614);
  });

  it('one crown: no See all on the shelf', async () => {
    setup({ source: withShelves(answer({ crowns: [{ game: 'h6', best: best('h6', BEN, 66) }] })) });
    expect(within(await screen.findByTestId('crowns-shelf')).getAllByTestId('crown-card')).toHaveLength(1);
    expect(screen.queryByTestId('crowns-all')).toBeNull();
  });

  it('no crowns: no shelf, and the screen says so', async () => {
    setup({ source: withShelves(answer({ crowns: [] })) });
    await screen.findByTestId('trending-shelf');
    expect(screen.queryByTestId('crowns-shelf')).toBeNull();
    act(() => screen.getByTestId('home-crowns-open').click());
    expect(within(screen.getByTestId('crowns-screen')).getByText(SHELF_COPY.crownsEmpty)).toBeDefined();
  });

  it('a game reported on this device leaves the shelves at once', async () => {
    const { reports } = setup({ source: withShelves() });
    await screen.findByTestId('day-card');
    act(() => void reports.report('u-ben', 'broken'));
    act(() => void reports.report('h3', 'broken'));
    await waitFor(() => expect(screen.queryByTestId('day-card')).toBeNull());
    expect(within(screen.getByTestId('trending-shelf')).getAllByTestId('trending-tile').map((t) => t.dataset.game)).toEqual(['u-tia', 'h4', 'h5']);
  });

  it('without the server’s shelves (an older stand-in, a failure): the device fills them from the catalog, no numbers, no crowns', async () => {
    setup({ source: withShelves(null) });
    const day = await screen.findByTestId('day-card');
    // A house game, turned by the UTC day.
    expect(day.dataset.game).toMatch(/^h\d+$/);
    expect(within(day).queryByTestId('day-best')).toBeNull();
    const tiles = within(screen.getByTestId('trending-shelf')).getAllByTestId('trending-tile');
    expect(tiles).toHaveLength(10);
    expect(tiles.every((t) => !/plays?$/.test(t.textContent ?? ''))).toBe(true);
    expect(screen.queryByTestId('crowns-shelf')).toBeNull();
  });

  it('the posts’ headings: From people you follow over the followed creators’ posts, then More for you', async () => {
    setup({ source: withShelves() });
    await waitFor(() => expect(shownPosts().length).toBeGreaterThan(3));
    const following = screen.getByTestId('posts-following');
    const forYou = screen.getByTestId('posts-for-you');
    expect(following.textContent).toBe(HOME_COPY.following);
    expect(forYou.textContent).toBe(HOME_COPY.forYou);
    const postsBefore = (node: Element) => [...document.querySelectorAll('[data-testid="post"]')].filter((p) => p.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING).length;
    expect(postsBefore(following)).toBe(0);
    expect(postsBefore(forYou), 'after Ana’s and Ben’s').toBe(2);
  });

  it('nobody followed: More for you over the posts, no From people you follow', async () => {
    const quiet = posts.map((p): Post => (p.why === 'followed' ? { ...p, why: 'recent' } : p));
    setup({ source: stubSource({ page: vi.fn(async () => ({ posts: quiet.slice(0, 10), cursor: 'h1:x', done: true })) as HomeSource['page'] }) });
    await waitFor(() => expect(shownPosts().length).toBeGreaterThan(3));
    expect(screen.queryByTestId('posts-following')).toBeNull();
    expect(screen.getByTestId('posts-for-you')).toBeDefined();
  });
});
