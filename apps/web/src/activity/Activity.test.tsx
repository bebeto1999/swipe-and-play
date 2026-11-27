import { act, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createChallenge } from '@sap/shared';
import { runner, starterGame } from '@sap/templates';
import type { CatalogEntry } from '../catalog/catalog';
import { GUEST_CREATOR, createCreationsStore, type GameJson } from '../create/creations';
import { createReportsStore } from '../moderation/reports';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { testTracker } from '../test/events';
import { ACTIVITY_EMPTY, ACTIVITY_GAME_STATE, ACTIVITY_TITLE, Activity, LIKES_LINES, SENT_NOTE, activityAt, activityItems, activityLine, likesLine } from './Activity';
import { createCountsCache } from '../social/counts';
import type { CreatorActivityRow, SocialSource } from '../social/creators';
import type { StudioGameRow } from '../create/rootGames';
import { STARTERS } from '../studio/starters';
import { ACTIVITY_YOUR_GAMES, YOUR_GAMES_NOTE, liveLine, liveRows, recordLine, remixedLine, serverRows, yourGameRows } from './yourGames';

// v1.1 step 2: the Activity tab: what this device knows today (step 31's challenges), newest first, and
// an honest line for likes on the player's games (other players' apps do not deal creator games yet).

const GAMES = 'http://games.test';
const NOW = 1_763_600_000_000;
const CATALOG: CatalogEntry[] = [
  { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json' },
  { id: 'neon-metronome', template: 'tap-timing', title: 'Neon Metronome', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/neon-metronome.json' },
];

/** A device with: a sent challenge (oldest), a received one beaten later (newest move), one received and not played, one for a game no longer in the catalog. */
function seeded() {
  let clock = NOW - 10_000;
  const challenges = createChallengesStore({ storage: null, owner: () => 'guest-under-test', now: () => clock });
  challenges.addSent(createChallenge({ game: 'neon-metronome', target: 950, now: NOW - 9_000 }));
  clock = NOW - 8_000;
  const beaten = createChallenge({ game: 'dune-dash', target: 1240, now: NOW - 8_500 });
  challenges.addReceived(beaten);
  clock = NOW - 5_000;
  challenges.addReceived(createChallenge({ game: 'neon-metronome', target: 30, now: NOW - 6_000 }));
  clock = NOW - 4_000;
  challenges.addReceived(createChallenge({ game: 'gone-game', target: 5, now: NOW - 4_500 }));
  clock = NOW - 1_000;
  challenges.addTry(beaten, 1300);
  return challenges;
}

const creations = () => createCreationsStore({ storage: null, owner: () => 'guest-under-test' });

function mount(options: { challenges?: ReturnType<typeof createChallengesStore>; creations?: ReturnType<typeof creations> } = {}) {
  const events = testTracker();
  render(
    <Activity
      games={CATALOG}
      challenges={options.challenges ?? createChallengesStore({ storage: null, owner: () => 'guest-under-test' })}
      creations={options.creations ?? creations()}
      reports={createReportsStore({ storage: null, owner: () => 'guest-under-test' })}
      reactions={createReactionsStore({ storage: null, owner: () => 'guest-under-test' })}
      events={events}
      gamesOrigin={GAMES}
      now={() => NOW}
    />,
  );
  return { events };
}

afterEach(() => {
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
});

describe('Activity (v1.1 step 2): the lines and the order', () => {
  it('says each record from the player’s side, in plain words', () => {
    const base = { id: 'Ab3_x-', game: 'dune-dash', target: 1240 };
    expect(activityLine({ ...base, kind: 'sent', at: 1 })).toBe('You challenged a friend to beat your 1,240.');
    expect(activityLine({ ...base, kind: 'received', issuedAt: 1, at: 2, tries: 0 })).toBe('A friend challenged you to beat 1,240. Not played yet.');
    expect(activityLine({ ...base, kind: 'received', issuedAt: 1, at: 2, tries: 2, best: 1300, last: 3 })).toBe('You beat a friend’s 1,240 with 1,300.');
    expect(activityLine({ ...base, kind: 'received', issuedAt: 1, at: 2, tries: 1, best: 1240, last: 3 })).toBe('You tied a friend’s 1,240.');
    expect(activityLine({ ...base, kind: 'received', issuedAt: 1, at: 2, tries: 1, best: 900, last: 3 })).toBe('A friend’s 1,240 still stands. Your best is 900.');
    expect(activityAt({ ...base, kind: 'received', issuedAt: 1, at: 2, tries: 1, best: 900, last: 30 }), 'a later run moves it up').toBe(30);
    expect(activityAt({ ...base, kind: 'sent', at: 7 })).toBe(7);
  });

  it('lists the catalog’s records, the newest move first; a game no longer in the catalog is left out', () => {
    const items = activityItems(seeded().list(), CATALOG);
    expect(items.map((i) => [i.record.kind, i.entry.id, i.line])).toEqual([
      ['received', 'dune-dash', 'You beat a friend’s 1,240 with 1,300.'],
      ['received', 'neon-metronome', 'A friend challenged you to beat 30. Not played yet.'],
      ['sent', 'neon-metronome', 'You challenged a friend to beat your 950.'],
    ]);
  });

  it('the likes line: nothing published yet, waiting for 20 plays, or the server’s real count (never a made-up number)', () => {
    expect(likesLine(0)).toBe(LIKES_LINES.none);
    expect(likesLine(2)).toBe(LIKES_LINES.waiting);
    expect(likesLine(2, 0)).toBe('No likes on your games yet.');
    expect(likesLine(2, 1)).toBe('Your games have 1 like.');
    expect(likesLine(2, 12_400)).toBe('Your games have 12.4K likes.');
  });

  it('counts the likes of the published games that have real counts (v1.1 step 3)', async () => {
    const asked: string[][] = [];
    const counts = createCountsCache({
      source: {
        counts: async (ids: readonly string[]) => {
          asked.push([...ids]);
          return new Map([['c-published', { plays: 25, likes: 7, saves: 2 }]]);
        },
      } as unknown as SocialSource,
    });
    const store = creations();
    const draft = { ...starterGame(runner, { id: 'c-published', creator: GUEST_CREATOR, title: 'Mine' }) } as unknown as GameJson;
    store.create(draft, 'runner');
    await store.publish('c-published', draft);
    render(<Activity games={CATALOG} creations={store} counts={counts} challenges={createChallengesStore({ storage: null, owner: () => 'guest-under-test' })} reports={createReportsStore({ storage: null, owner: () => 'guest-under-test' })} gamesOrigin={GAMES} now={() => NOW} />);
    expect(await screen.findByText('Your games have 7 likes.')).toBeTruthy();
    expect(asked).toEqual([['c-published']]);
  });
});

describe('Activity (v2.0 step 30): Your games', () => {
  const liveDeck = () => structuredClone(STARTERS.find((s) => s.name === 'run-hop')!.deck) as unknown as Record<string, unknown>;
  const studioRow = (id: string, title: string, liveAt: number): StudioGameRow => ({ id, title, kinds: 'Run', updatedAt: liveAt, state: 'live', liveAt, deck: { ...liveDeck(), id, title } });
  const activity = (rows: CreatorActivityRow[]) =>
    ({ creatorPage: vi.fn(), counts: vi.fn(), scoreRank: vi.fn(), creatorGames: vi.fn(async () => []), checkHandle: vi.fn(), setIdentity: vi.fn(), myIdentity: vi.fn(), creatorActivity: vi.fn(async () => rows) }) as unknown as SocialSource;
  const serverSaid: CreatorActivityRow[] = [
    { kind: 'record', game: 's-mine000001', title: 'Moth Road', byHandle: 'sam_plays', score: 1240, at: NOW - 1_000 },
    { kind: 'remix', game: 's-mine000001', title: 'Moth Road', remix: 'c-remix', remixTitle: 'Moth Road', byHandle: 'kofi', byName: 'kofi', at: NOW - 50_000 },
    { kind: 'remix', game: 's-mine000001', title: 'Moth Road', remix: 'c-remix-2', remixTitle: 'Moth Road', byHandle: null, byName: 'a guest', at: NOW - 60_000 },
  ];

  it('the lines name only what the card shows', () => {
    expect(liveLine('Moth Road')).toBe('Moth Road is live.');
    expect(remixedLine('Moth Road', 'kofi', 'kofi')).toBe('@kofi remixed Moth Road.');
    expect(remixedLine('Moth Road', null, 'a guest')).toBe('a guest remixed Moth Road.');
    expect(recordLine('Moth Road', 'sam_plays', 1240)).toBe('@sam_plays took the record on Moth Road with 1,240.');
    expect(recordLine('Moth Road', null, 90)).toBe('A player took the record on Moth Road with 90.');
    // A record row is dropped for an account whose band is not adult (a teen's game keeps no record).
    expect(serverRows(serverSaid, 'adult').map((r) => r.kind)).toEqual(['record', 'remix', 'remix']);
    expect(serverRows(serverSaid, 'teen').map((r) => r.kind)).toEqual(['remix', 'remix']);
    expect(serverRows(serverSaid, undefined).map((r) => r.kind)).toEqual(['remix', 'remix']);
    // Newest first, each happening once.
    const rows = yourGameRows(liveRows([], [studioRow('s-mine000001', 'Moth Road', NOW - 100_000)]), serverRows(serverSaid, 'adult'), serverRows(serverSaid, 'adult'));
    expect(rows.map((r) => [r.kind, r.line])).toEqual([
      ['record', '@sam_plays took the record on Moth Road with 1,240.'],
      ['remix', '@kofi remixed Moth Road.'],
      ['remix', 'a guest remixed Moth Road.'],
      ['live', 'Moth Road is live.'],
    ]);
  });

  it('a guest with a live Studio game: the "is live" row above the challenges, nothing asked of the server', async () => {
    const server = activity(serverSaid);
    render(<Activity games={CATALOG} challenges={seeded()} creations={creations()} reports={createReportsStore({ storage: null, owner: () => 'g' })} reactions={createReactionsStore({ storage: null, owner: () => 'g' })} events={testTracker()} gamesOrigin={GAMES} now={() => NOW} social={server} studioGames={() => [studioRow('s-mine000001', 'Moth Road', NOW - 100_000)]} />);
    const mine = await screen.findByTestId('activity-mine');
    expect(within(mine).getByRole('heading', { level: 3 }).textContent).toBe(ACTIVITY_YOUR_GAMES);
    const rows = within(mine).getAllByTestId('activity-mine-row');
    expect(rows.map((r) => [r.closest('li')?.dataset.kind, r.textContent?.includes('Moth Road is live.')])).toEqual([['live', true]]);
    // Above Challenges.
    const sections = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(sections.indexOf(ACTIVITY_YOUR_GAMES)).toBeLessThan(sections.indexOf('Challenges'));
    expect(server.creatorActivity).not.toHaveBeenCalled();
    // The row opens the live deck in the player.
    act(() => rows[0]!.click());
    expect(screen.getByTestId('activity-player')).toBeTruthy();
    expect((window.history.state as Record<string, unknown>)[ACTIVITY_GAME_STATE]).toBe('s-mine000001');
  });

  it('an account: the server’s remix and record rows join the device’s; a teen account’s record row is dropped; an older server gives no row and no error', async () => {
    const mountAs = (band: 'adult' | 'teen', server: SocialSource) =>
      render(<Activity games={CATALOG} challenges={createChallengesStore({ storage: null, owner: () => 'a' })} creations={creations()} reports={createReportsStore({ storage: null, owner: () => 'a' })} reactions={createReactionsStore({ storage: null, owner: () => 'a' })} events={testTracker()} gamesOrigin={GAMES} now={() => NOW} social={server} account={{ kind: 'account', id: 'acc-1', band }} studioGames={() => [studioRow('s-mine000001', 'Moth Road', NOW - 100_000)]} />);
    const adult = mountAs('adult', activity(serverSaid));
    const mine = await screen.findByTestId('activity-mine');
    await waitFor(() => expect(within(mine).getAllByTestId('activity-mine-row')).toHaveLength(4));
    expect(within(mine).getAllByTestId('activity-mine-row').map((r) => r.closest('li')?.dataset.kind)).toEqual(['record', 'remix', 'remix', 'live']);
    expect(within(mine).getAllByTestId('activity-mine-row')[0]?.textContent).toContain('@sam_plays took the record on Moth Road with 1,240.');
    expect(screen.getByTestId('activity-mine-note').textContent).toBe(YOUR_GAMES_NOTE);
    adult.unmount();
    const teen = mountAs('teen', activity(serverSaid));
    await waitFor(() => expect(within(screen.getByTestId('activity-mine')).getAllByTestId('activity-mine-row')).toHaveLength(3));
    expect(within(screen.getByTestId('activity-mine')).getAllByTestId('activity-mine-row').map((r) => r.closest('li')?.dataset.kind)).toEqual(['remix', 'remix', 'live']);
    teen.unmount();
    const older = activity([]);
    (older as { creatorActivity: unknown }).creatorActivity = vi.fn(async () => {
      throw new Error('function public.my_creator_activity does not exist');
    });
    mountAs('adult', older);
    await screen.findByTestId('activity-mine');
    await act(async () => {});
    expect(within(screen.getByTestId('activity-mine')).getAllByTestId('activity-mine-row')).toHaveLength(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Activity (v1.1 step 2): the screen', () => {
  it('empty: the head, the paper sticker in the locked voice, and the likes line; nothing that pushes', () => {
    mount();
    const screenEl = screen.getByTestId('activity');
    expect(within(screenEl).getByRole('heading', { level: 2, name: ACTIVITY_TITLE })).toBeDefined();
    const empty = screen.getByTestId('activity-empty');
    expect(within(empty).getByRole('heading', { level: 3 }).textContent).toBe(ACTIVITY_EMPTY.title);
    expect(empty.textContent).toContain(ACTIVITY_EMPTY.line);
    expect(screen.getByTestId('activity-likes-line').textContent).toBe(LIKES_LINES.none);
    expect(screen.queryByRole('button'), 'no button on an empty Activity').toBeNull();
    expect(screen.queryByTestId('activity-challenges')).toBeNull();
    expect(screenEl.getAttribute('data-empty')).toBe('true');
  });

  it('lists the challenges as rows (a poster, the title, the sentence, the day) with the sent-score note; a published game changes the likes line', async () => {
    const store = creations();
    const draft = { ...starterGame(runner, { id: 'c-abc', creator: GUEST_CREATOR, title: 'Mine' }) } as unknown as GameJson;
    store.create(draft, 'runner');
    await store.publish('c-abc', draft);
    mount({ challenges: seeded(), creations: store });
    const rows = screen.getAllByTestId('activity-row');
    expect(rows.map((r) => r.closest('li')?.dataset.kind)).toEqual(['received', 'received', 'sent']);
    expect(rows.map((r) => r.closest('li')?.dataset.outcome)).toEqual(['beat', 'open', undefined]);
    expect(rows[0]?.textContent).toContain('Dune Dash');
    expect(rows[0]?.textContent).toContain('You beat a friend’s 1,240 with 1,300.');
    expect(rows[0]?.textContent).toContain('Today');
    expect(rows[0]?.getAttribute('href')).toBe('/?g=dune-dash');
    expect(screen.getByTestId('activity-sent-note').textContent).toBe(SENT_NOTE);
    expect(screen.getByTestId('activity-likes-line').textContent).toBe(LIKES_LINES.waiting);
    expect(screen.queryByTestId('activity-empty')).toBeNull();
  });

  it('a received challenge’s row opens its game over the list with the friend’s target on the card, as a history entry; its Back returns', async () => {
    mount({ challenges: seeded() });
    act(() => screen.getAllByTestId('activity-row')[0]!.click());
    const player = screen.getByTestId('activity-player');
    expect(within(player).getByTestId('challenge-target').textContent).toBe('Beat 1,240');
    expect((window.history.state as Record<string, unknown>)[ACTIVITY_GAME_STATE]).toBe('dune-dash');
    expect(screen.getByTestId('activity-home').getAttribute('data-open')).toBe('true');
    act(() => within(player).getByRole('button', { name: 'Back to Activity' }).click());
    expect(screen.queryByTestId('activity-player')).toBeNull();
  });
});
