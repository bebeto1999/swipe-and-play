import { act, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ADVICE_COPY, STATUS_COPY, YOUR_GAMES_COPY, createRpcReactionsSource, parseReactions, seedReactionsAnswer, type Reactions, type ReactionsSource } from './reactions';
import { YourGames } from './YourGames';

const NOW = Date.parse('2026-12-09T12:00:00Z');
const seed = () => parseReactions(seedReactionsAnswer(NOW));
const sourceOf = (load: ReactionsSource['load']): ReactionsSource => ({ load });

/** A source whose answer the test hands in later. */
function pending() {
  let resolve: (value: Reactions | null) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const load = vi.fn(() => new Promise<Reactions | null>((ok, no) => ((resolve = ok), (reject = no))));
  return { source: sourceOf(load), load, resolve: (value: Reactions | null) => resolve(value), reject: (reason: unknown) => reject(reason) };
}

describe('YourGames', () => {
  it('says it is loading, then shows each game with its numbers, the typical game beside them, and its advice', async () => {
    const answer = pending();
    render(<YourGames source={answer.source} />);
    const section = screen.getByTestId('your-games');
    expect(section.getAttribute('data-view')).toBe('loading');
    expect(screen.getByTestId('your-games-loading').textContent).toBe(YOUR_GAMES_COPY.loading);
    expect(within(section).getByRole('heading', { level: 3 }).textContent).toBe(YOUR_GAMES_COPY.title);

    await act(async () => answer.resolve(seed()));
    expect(section.getAttribute('data-view')).toBe('ready');
    expect(screen.getByTestId('your-games-line').textContent).toBe(YOUR_GAMES_COPY.line(90));
    const games = screen.getAllByTestId('your-game');
    expect(games.map((game) => within(game).getByRole('heading', { level: 4 }).textContent)).toEqual(['Lantern Leap', 'Moon Mortar', 'Dune Dash']);

    // Moon Mortar: 410 saw it, 116 started it (28%, typical 38%), and the three tips furthest from typical.
    const moon = games[1]!;
    const numbers = within(moon).getAllByTestId('your-game-number');
    expect(numbers.map((n) => n.getAttribute('data-number'))).toEqual(['seen', 'started', 'held', 'quick', 'again']);
    expect(numbers[0]?.textContent).toBe('Saw it410');
    expect(within(numbers[1]!).getByText('Started it')).toBeTruthy();
    expect(within(numbers[1]!).getByText('116')).toBeTruthy();
    expect(within(numbers[1]!).getByText('28% of those who saw it')).toBeTruthy();
    expect(within(numbers[1]!).getByText('Typical: 38%')).toBeTruthy();
    expect(within(numbers[3]!).getByText('40% of runs')).toBeTruthy();
    const tips = within(moon).getAllByTestId('your-game-advice');
    expect(tips.map((t) => [t.getAttribute('data-advice'), t.getAttribute('data-tone'), t.textContent])).toEqual([
      ['quick', 'tip', ADVICE_COPY.quick],
      ['hold', 'tip', ADVICE_COPY.hold],
      ['replays', 'tip', ADVICE_COPY.replays],
    ]);

    // Dune Dash: praise. Lantern Leap: too few players yet, no shares, the advice waits.
    expect(within(games[2]!).getAllByTestId('your-game-advice').map((t) => t.getAttribute('data-tone'))).toEqual(['praise']);
    expect(within(games[0]!).getByTestId('your-game-advice').textContent).toBe('Advice after 30 players (12 so far).');
    expect(within(games[0]!).queryByText(/of runs|Typical/)).toBeNull();
    // Live games carry no status tag.
    expect(screen.queryByTestId('your-game-status')).toBeNull();
  });

  it('marks a game that is back in review or taken down, and still shows its numbers', async () => {
    const answer = seedReactionsAnswer(NOW);
    const [first, second] = answer.games as Record<string, unknown>[];
    const source = createRpcReactionsSource(async () => ({ ...answer, games: [{ ...first, status: 'review' }, { ...second, status: 'hidden' }] }));
    render(<YourGames source={source} />);
    const games = await screen.findAllByTestId('your-game');
    expect(games.map((g) => g.getAttribute('data-status'))).toEqual(['review', 'hidden']);
    expect(within(games[0]!).getByTestId('your-game-status').textContent).toBe(STATUS_COPY.review.tag);
    expect(within(games[0]!).getByText(STATUS_COPY.review.line)).toBeTruthy();
    expect(within(games[1]!).getByTestId('your-game-status').textContent).toBe(STATUS_COPY.hidden.tag);
    expect(within(games[1]!).getAllByTestId('your-game-number')).toHaveLength(5);
  });

  it('while the typical numbers are only the defaults, says so in its line and shows no typical share', async () => {
    const answer = seedReactionsAnswer(NOW);
    const source = createRpcReactionsSource(async () => ({ ...answer, typical: { ...(answer.typical as object), from: 'defaults', games: 2 } }));
    render(<YourGames source={source} />);
    expect((await screen.findByTestId('your-games-line')).textContent).toBe(YOUR_GAMES_COPY.lineDefaults(90));
    expect(screen.queryByText(/^Typical:/)).toBeNull();
  });

  it('an account with no game yet: one line pointing at the game maker', async () => {
    render(<YourGames source={createRpcReactionsSource(async () => ({ ...seedReactionsAnswer(NOW), games: [] }))} />);
    expect((await screen.findByTestId('your-games-empty')).textContent).toBe(YOUR_GAMES_COPY.empty);
    expect(screen.queryByTestId('your-games-line')).toBeNull();
    expect(screen.queryByTestId('your-game')).toBeNull();
  });

  it('a failed load says so, and Try again loads again', async () => {
    const answer = pending();
    render(<YourGames source={answer.source} />);
    await act(async () => answer.reject(new Error('offline')));
    const failed = screen.getByTestId('your-games-failed');
    expect(failed.getAttribute('role')).toBe('alert');
    expect(failed.textContent).toContain(YOUR_GAMES_COPY.failed);
    act(() => screen.getByTestId('your-games-retry').click());
    expect(answer.load).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('your-games').getAttribute('data-view')).toBe('loading');
    await act(async () => answer.resolve(seed()));
    expect(screen.getAllByTestId('your-game')).toHaveLength(3);
  });

  it('a server without the function leaves the whole section out', async () => {
    const answer = pending();
    const { container } = render(<YourGames source={answer.source} />);
    await act(async () => answer.resolve(null));
    expect(screen.queryByTestId('your-games')).toBeNull();
    expect(container.textContent).toBe('');
  });
});
