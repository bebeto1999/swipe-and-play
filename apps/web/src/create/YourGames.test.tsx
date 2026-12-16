import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ADVICE_COPY, STATUS_COPY, YOUR_GAMES_COPY, createRpcReactionsSource, parseReactions, seedReactionsAnswer, type Reactions, type ReactionsSource } from './reactions';
import { GAME_ACTIONS_COPY, type ActionResult, type GameActions } from './gameActions';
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

/** Actions whose answers the test hands in, one call at a time. */
function manual() {
  const calls: Array<{ what: 'hide' | 'show' | 'remove'; game: string; answer: (result: ActionResult) => void }> = [];
  const make = (what: 'hide' | 'show' | 'remove') => (game: string) => new Promise<ActionResult>((resolve) => calls.push({ what, game, answer: resolve }));
  const actions: GameActions = { hide: make('hide'), show: make('show'), remove: make('remove') };
  return { actions, calls };
}

describe('YourGames: Hide, Show again and Delete (2026-12-16)', () => {
  const statuses = async (status: string[]) => {
    const answer = seedReactionsAnswer(NOW);
    const games = (answer.games as Record<string, unknown>[]).map((game, i) => ({ ...game, status: status[i] ?? 'published' }));
    return createRpcReactionsSource(async () => ({ ...answer, games }));
  };

  it('a live game offers Hide and Delete, a hidden one Show again and Delete, a held or taken-down one Delete alone; none without actions', async () => {
    const { actions } = manual();
    const { unmount } = render(<YourGames source={await statuses(['published', 'private', 'review'])} actions={actions} />);
    const games = await screen.findAllByTestId('your-game');
    const buttons = (game: HTMLElement) => within(game).queryAllByRole('button').map((b) => b.textContent);
    expect(buttons(games[0]!)).toEqual([GAME_ACTIONS_COPY.hide, GAME_ACTIONS_COPY.delete]);
    expect(buttons(games[1]!)).toEqual([GAME_ACTIONS_COPY.show, GAME_ACTIONS_COPY.delete]);
    expect(buttons(games[2]!)).toEqual([GAME_ACTIONS_COPY.delete]);
    // A hidden game says so under its tag.
    expect(within(games[1]!).getByTestId('your-game-status').textContent).toBe(STATUS_COPY.private.tag);
    expect(within(games[1]!).getByText(STATUS_COPY.private.line)).toBeTruthy();
    unmount();
    render(<YourGames source={await statuses([])} />);
    await screen.findAllByTestId('your-game');
    expect(screen.queryByTestId('your-game-actions')).toBeNull();
  });

  it('Hide makes the card hidden (tag, line, Show again focused); Show again puts it back', async () => {
    const { actions, calls } = manual();
    render(<YourGames source={await statuses([])} actions={actions} />);
    const games = await screen.findAllByTestId('your-game');
    const moon = games[1]!;
    fireEvent.click(within(moon).getByTestId('your-game-hide'));
    expect(calls.map((c) => [c.what, c.game])).toEqual([['hide', 'u-seed00000002']]);
    expect(within(moon).getByTestId('your-game-hide').textContent).toBe(GAME_ACTIONS_COPY.hiding);
    expect((within(moon).getByTestId('your-game-delete') as HTMLButtonElement).disabled).toBe(true);
    await act(async () => calls[0]!.answer({ ok: true, status: 'private' }));
    expect(moon.getAttribute('data-status')).toBe('private');
    expect(within(moon).getByTestId('your-game-status').textContent).toBe(STATUS_COPY.private.tag);
    const show = within(moon).getByTestId('your-game-show');
    expect(document.activeElement).toBe(show);
    fireEvent.click(show);
    await act(async () => calls[1]!.answer({ ok: true, status: 'published' }));
    expect(moon.getAttribute('data-status')).toBe('published');
    expect(within(moon).queryByTestId('your-game-status')).toBeNull();
    expect(document.activeElement).toBe(within(moon).getByTestId('your-game-hide'));
    // The other cards did not move.
    expect(screen.getAllByTestId('your-game').map((g) => g.getAttribute('data-status'))).toEqual(['published', 'published', 'published']);
  });

  it('works under StrictMode too (dev builds mount the card twice): the answer still lands', async () => {
    const { actions, calls } = manual();
    render(
      <StrictMode>
        <YourGames source={await statuses([])} actions={actions} />
      </StrictMode>,
    );
    const games = await screen.findAllByTestId('your-game');
    fireEvent.click(within(games[0]!).getByTestId('your-game-hide'));
    await act(async () => calls[0]!.answer({ ok: true, status: 'private' }));
    expect(games[0]!.getAttribute('data-status')).toBe('private');
    expect(within(games[0]!).getByTestId('your-game-show').textContent).toBe(GAME_ACTIONS_COPY.show);
  });

  it('a refusal says why, in plain words, and changes nothing', async () => {
    const { actions, calls } = manual();
    render(<YourGames source={await statuses([])} actions={actions} />);
    const games = await screen.findAllByTestId('your-game');
    fireEvent.click(within(games[0]!).getByTestId('your-game-hide'));
    await act(async () => calls[0]!.answer({ ok: false, problem: 'failed' }));
    const problem = within(games[0]!).getByTestId('your-game-problem');
    expect(problem.getAttribute('role')).toBe('alert');
    expect(problem.textContent).toBe(GAME_ACTIONS_COPY.failed);
    expect(games[0]!.getAttribute('data-status')).toBe('published');
    fireEvent.click(within(games[0]!).getByTestId('your-game-hide'));
    expect(within(games[0]!).queryByTestId('your-game-problem')).toBeNull();
    await act(async () => calls[1]!.answer({ ok: false, problem: 'held' }));
    expect(within(games[0]!).getByTestId('your-game-problem').textContent).toBe(GAME_ACTIONS_COPY.held);
  });

  it('Delete asks once, in plain words, that it cannot be undone; Keep it (or Escape) changes nothing', async () => {
    const { actions, calls } = manual();
    render(<YourGames source={await statuses([])} actions={actions} />);
    const games = await screen.findAllByTestId('your-game');
    const moon = games[1]!;
    fireEvent.click(within(moon).getByTestId('your-game-delete'));
    const confirm = within(moon).getByTestId('your-game-confirm');
    expect(within(confirm).getByRole('heading', { level: 5 }).textContent).toBe(GAME_ACTIONS_COPY.confirmTitle('Moon Mortar'));
    expect(confirm.textContent).toContain('This can’t be undone.');
    expect(confirm.textContent).toContain('If you made it in the game maker, your project there stays.');
    expect(document.activeElement).toBe(within(confirm).getByTestId('your-game-keep'));
    expect(calls).toEqual([]);
    fireEvent.click(within(confirm).getByTestId('your-game-keep'));
    expect(within(moon).queryByTestId('your-game-confirm')).toBeNull();
    expect(document.activeElement).toBe(within(moon).getByTestId('your-game-delete'));
    fireEvent.click(within(moon).getByTestId('your-game-delete'));
    fireEvent.keyDown(within(moon).getByTestId('your-game-confirm'), { key: 'Escape' });
    expect(within(moon).queryByTestId('your-game-confirm')).toBeNull();
    expect(calls).toEqual([]);
  });

  it('Delete for good: the card leaves the list and a line says it went; a failure keeps it and says so', async () => {
    const { actions, calls } = manual();
    render(<YourGames source={await statuses([])} actions={actions} />);
    let games = await screen.findAllByTestId('your-game');
    fireEvent.click(within(games[1]!).getByTestId('your-game-delete'));
    fireEvent.click(within(games[1]!).getByTestId('your-game-delete-yes'));
    expect(calls.map((c) => [c.what, c.game])).toEqual([['remove', 'u-seed00000002']]);
    expect(within(games[1]!).getByTestId('your-game-delete-yes').textContent).toBe(GAME_ACTIONS_COPY.deleting);
    await act(async () => calls[0]!.answer({ ok: false, problem: 'failed' }));
    expect(within(games[1]!).getByTestId('your-game-problem').textContent).toBe(GAME_ACTIONS_COPY.failed);
    expect(screen.getAllByTestId('your-game')).toHaveLength(3);
    fireEvent.click(within(games[1]!).getByTestId('your-game-delete-yes'));
    await act(async () => calls[1]!.answer({ ok: true, status: 'deleted' }));
    games = screen.getAllByTestId('your-game');
    expect(games.map((g) => within(g).getByRole('heading', { level: 4 }).textContent)).toEqual(['Lantern Leap', 'Dune Dash']);
    const notice = screen.getByTestId('your-games-notice');
    expect(notice.getAttribute('role')).toBe('status');
    expect(notice.textContent).toBe(GAME_ACTIONS_COPY.deleted('Moon Mortar'));
    expect(document.activeElement).toBe(notice);
  });

  it('a game found gone (deleted elsewhere) leaves the list with a line saying so', async () => {
    const { actions, calls } = manual();
    render(<YourGames source={await statuses([])} actions={actions} />);
    const games = await screen.findAllByTestId('your-game');
    fireEvent.click(within(games[2]!).getByTestId('your-game-hide'));
    await act(async () => calls[0]!.answer({ ok: false, problem: 'gone' }));
    expect(screen.getAllByTestId('your-game')).toHaveLength(2);
    expect(screen.getByTestId('your-games-notice').textContent).toBe(GAME_ACTIONS_COPY.gone);
  });
});
