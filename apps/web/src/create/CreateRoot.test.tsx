import { act, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CreateRoot, MAKER_COPY, ROOT_COPY, STUDIO_URL } from './CreateRoot';
import { YOUR_GAMES_COPY, seedReactionsSource } from './reactions';
import { SUBMIT_COPY } from './submissions';
import { CHALLENGE_COPY } from './WeeklyChallenge';

// Branch app-without-engine (2026-12-07): the old makers went with the engine. The merge (2026-12-08): the game maker
// (mMiner Studio at /studio/) is back above "Made a game elsewhere?" with Submit a game.
describe('CreateRoot', () => {
  it('shows the head, "Make your own" and "Made a game elsewhere?" with Submit a game, and nothing of the old makers', () => {
    render(<CreateRoot onSubmit={vi.fn()} />);
    const root = screen.getByTestId('create');
    expect(within(root).getByRole('heading', { level: 2 }).textContent).toBe(ROOT_COPY.title);
    expect(within(root).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([MAKER_COPY.title, CHALLENGE_COPY.title, SUBMIT_COPY.entryTitle]);
    expect(screen.queryByTestId('create-yours')).toBeNull();
    expect(screen.queryByTestId('create-starters')).toBeNull();
    expect(screen.queryByTestId('create-new')).toBeNull();
    expect(screen.queryByTestId('create-remix')).toBeNull();
    const submit = screen.getByTestId('create-submit');
    expect(submit.textContent).toContain(SUBMIT_COPY.entry);
    expect(new URL(submit.getAttribute('href') ?? '', window.location.href).searchParams.get('submit')).toBe('1');
  });

  it('an account opens the game maker at /studio/', () => {
    render(<CreateRoot onSubmit={vi.fn()} maker="account" onSignIn={vi.fn()} />);
    const maker = screen.getByTestId('create-maker');
    expect(maker.tagName).toBe('A');
    expect(maker.getAttribute('href')).toBe(STUDIO_URL);
    expect(maker.textContent).toBe(MAKER_COPY.entry);
    expect(screen.getByText(MAKER_COPY.line)).toBeTruthy();
    expect(screen.queryByTestId('create-maker-signin')).toBeNull();
  });

  it('a guest is asked to sign in first (only accounts make games), never sent to the studio', () => {
    const onSignIn = vi.fn();
    render(<CreateRoot onSubmit={vi.fn()} maker="guest" onSignIn={onSignIn} />);
    expect(screen.queryByTestId('create-maker')).toBeNull();
    expect(document.querySelector(`a[href="${STUDIO_URL}"]`)).toBeNull();
    const signIn = screen.getByTestId('create-maker-signin');
    expect(signIn.tagName).toBe('BUTTON');
    expect(signIn.textContent).toBe(MAKER_COPY.signIn);
    expect(screen.getByText(MAKER_COPY.guestLine)).toBeTruthy();
    act(() => signIn.click());
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });

  it('a guest with no way to sign in here sees the line, not a dead button', () => {
    render(<CreateRoot onSubmit={vi.fn()} />);
    expect(screen.getByTestId('create-maker-signin').tagName).toBe('SPAN');
    expect(screen.queryByTestId('create-maker')).toBeNull();
  });

  it('a plain click on Submit a game moves in place; a click for a new tab is left to the browser', () => {
    const onSubmit = vi.fn();
    render(<CreateRoot onSubmit={onSubmit} />);
    const submit = screen.getByTestId('create-submit');
    act(() => submit.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })));
    expect(onSubmit).not.toHaveBeenCalled();
    act(() => submit.click());
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('a way back only when the caller gives one', () => {
    const onBack = vi.fn();
    const { unmount } = render(<CreateRoot onSubmit={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /back/i })).toBeNull();
    unmount();
    render(<CreateRoot onSubmit={vi.fn()} backLabel="Back to your profile" onBack={onBack} />);
    act(() => screen.getByRole('button', { name: /Back to your profile/ }).click());
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  // The owner's polish plan, point 4 (2026-12-09): an account's games, how players react and the advice, between the game
  // maker and "Made a game elsewhere?"; never for a guest (only accounts make games), never without a source.
  it('an account sees "Your games" between the game maker and Submit a game; a guest never does', async () => {
    const source = seedReactionsSource(Date.parse('2026-12-09T12:00:00Z'));
    const { unmount } = render(<CreateRoot onSubmit={vi.fn()} maker="account" reactions={source} />);
    const root = screen.getByTestId('create');
    const heads = within(root).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
    expect(heads.indexOf(MAKER_COPY.title)).toBeGreaterThanOrEqual(0);
    // The polish plan, point 5: this week's challenge sits between the game maker and Your games.
    expect(heads.indexOf(CHALLENGE_COPY.title)).toBe(heads.indexOf(MAKER_COPY.title) + 1);
    expect(heads.indexOf(YOUR_GAMES_COPY.title)).toBe(heads.indexOf(CHALLENGE_COPY.title) + 1);
    expect(heads.indexOf(SUBMIT_COPY.entryTitle)).toBeGreaterThan(heads.indexOf(YOUR_GAMES_COPY.title));
    expect(await screen.findAllByTestId('your-game')).toHaveLength(3);
    unmount();
    const guest = render(<CreateRoot onSubmit={vi.fn()} maker="guest" reactions={source} />);
    expect(screen.queryByTestId('your-games')).toBeNull();
    guest.unmount();
    render(<CreateRoot onSubmit={vi.fn()} maker="account" />);
    expect(screen.queryByTestId('your-games')).toBeNull();
  });
});
