import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createChallenge } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { createReportsStore } from '../moderation/reports';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { testTracker } from '../test/events';
import { ACTIVITY_EMPTY, ACTIVITY_GAME_STATE, ACTIVITY_TITLE, Activity, SENT_NOTE, activityAt, activityItems, activityLine } from './Activity';

// v1.1 step 2: the Activity tab: what this device knows today (step 31's challenges), newest first. (Branch
// app-without-engine: the creator's own games, their "Your games" rows and likes line, went with the makers.)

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

function mount(options: { challenges?: ReturnType<typeof createChallengesStore> } = {}) {
  const events = testTracker();
  render(
    <Activity
      games={CATALOG}
      challenges={options.challenges ?? createChallengesStore({ storage: null, owner: () => 'guest-under-test' })}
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
});

describe('Activity (v1.1 step 2): the screen', () => {
  it('empty: the head and the paper sticker in the locked voice; nothing that pushes', () => {
    mount();
    const screenEl = screen.getByTestId('activity');
    expect(within(screenEl).getByRole('heading', { level: 2, name: ACTIVITY_TITLE })).toBeDefined();
    const empty = screen.getByTestId('activity-empty');
    expect(within(empty).getByRole('heading', { level: 3 }).textContent).toBe(ACTIVITY_EMPTY.title);
    expect(empty.textContent).toContain(ACTIVITY_EMPTY.line);
    expect(screen.queryByTestId('activity-likes'), 'no likes line: the creator games went with the makers').toBeNull();
    expect(screen.queryByTestId('activity-mine')).toBeNull();
    expect(screen.queryByRole('button'), 'no button on an empty Activity').toBeNull();
    expect(screen.queryByTestId('activity-challenges')).toBeNull();
    expect(screenEl.getAttribute('data-empty')).toBe('true');
  });

  it('lists the challenges as rows (a poster, the title, the sentence, the day) with the sent-score note', async () => {
    mount({ challenges: seeded() });
    const rows = screen.getAllByTestId('activity-row');
    expect(rows.map((r) => r.closest('li')?.dataset.kind)).toEqual(['received', 'received', 'sent']);
    expect(rows.map((r) => r.closest('li')?.dataset.outcome)).toEqual(['beat', 'open', undefined]);
    expect(rows[0]?.textContent).toContain('Dune Dash');
    expect(rows[0]?.textContent).toContain('You beat a friend’s 1,240 with 1,300.');
    expect(rows[0]?.textContent).toContain('Today');
    expect(rows[0]?.getAttribute('href')).toBe('/?g=dune-dash');
    expect(screen.getByTestId('activity-sent-note').textContent).toBe(SENT_NOTE);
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
