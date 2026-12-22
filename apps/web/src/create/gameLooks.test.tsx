import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COVER_COPY, COVER_PROBLEMS, createGameLooks, parseGameLooks, type CoverResult, type GameLook, type GameLooks } from './gameLooks';
import { parseReactions, seedReactionsAnswer, type ReactionsSource } from './reactions';
import { YourGames } from './YourGames';

// 2026-12-22: a creator's own screenshot for each of their games. jsdom draws no canvas: the picture's preparation is faked.
const prepare = vi.hoisted(() => vi.fn());
vi.mock('../profile/photoPrep', () => ({ prepareScreenshot: prepare }));

const NOW = Date.parse('2026-12-22T12:00:00Z');
const USER = '00000000-0000-4000-8000-000000000000';
const key = (letter: string) => `photos/${USER}/${letter.repeat(64)}.webp`;
const GAME = 'u-aaaaaaaaaaaa';
const picture = new Blob(['x'], { type: 'image/webp' });
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('the screenshots’ client', () => {
  it('reads each game’s pictures; a row or a key that does not read is left out; an older server is none', async () => {
    const looks = parseGameLooks([{ game: GAME, cover: key('a'), picture: null }, { game: 'u-bbbbbbbbbbbb', cover: 'https://evil.example/x', picture: 'creator/u-bbbbbbbbbbbb/poster.89abcdef.webp' }, { game: 'nope' }, null]);
    expect([...(looks ?? [])]).toEqual([[GAME, { cover: key('a'), picture: null }], ['u-bbbbbbbbbbbb', { cover: null, picture: 'creator/u-bbbbbbbbbbbb/poster.89abcdef.webp' }]]);
    expect(parseGameLooks({})).toBeNull();
    const older = createGameLooks({ rpc: async () => Promise.reject(Object.assign(new Error('no function'), { code: 'PGRST202' })), token: async () => 't' });
    expect(await older.load()).toBeNull();
  });

  it('checks the picture, puts it on the game, and removes the one it replaced', async () => {
    const rpc = vi.fn(async (_fn: string, args?: Record<string, unknown>) => ({ game: args?.p_game, cover: args?.p_key, was: key('b') }));
    const fetchFake = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => (init?.method === 'POST' ? answer({ verdict: 'approved', key: key('a') }) : answer({ deleted: 1, input: String(input) })));
    const looks = createGameLooks({ rpc, token: async () => 'token', fetch: fetchFake as typeof fetch });
    expect(await looks.set(GAME, picture)).toEqual({ ok: true, cover: key('a') });
    expect(rpc).toHaveBeenCalledWith('set_my_game_cover', { p_game: GAME, p_key: key('a') });
    expect(fetchFake.mock.calls.map(([url, init]) => [String(url), init?.method])).toEqual([['/api/photos/check', 'POST'], [`/api/photos/${'b'.repeat(64)}.webp`, 'DELETE']]);
    expect(await looks.clear(GAME)).toEqual({ ok: true, cover: null });
    expect(rpc).toHaveBeenLastCalledWith('set_my_game_cover', { p_game: GAME, p_key: null });
  });

  it('says why not: a refused picture never reaches the game; the game’s own refusals; no session; no connection', async () => {
    const rpc = vi.fn(async (): Promise<unknown> => null);
    const over = (body: unknown, status = 200) => createGameLooks({ rpc, token: async () => 'token', fetch: (async () => answer(body, status)) as typeof fetch });
    expect(await over({ verdict: 'refused' }).set(GAME, picture)).toEqual({ ok: false, problem: 'refused' });
    expect(await over({ error: 'limit' }, 429).set(GAME, picture)).toEqual({ ok: false, problem: 'limit' });
    expect(await over({}, 500).set(GAME, picture)).toEqual({ ok: false, problem: 'unavailable' });
    expect(rpc).not.toHaveBeenCalled();
    for (const [code, problem] of [['55000', 'held'], ['P0002', 'gone'], ['42501', 'not-allowed'], ['XX000', 'unavailable']] as const) {
      rpc.mockRejectedValueOnce(Object.assign(new Error(code), { code }));
      expect(await over({ verdict: 'approved', key: key('a') }).set(GAME, picture)).toEqual({ ok: false, problem });
    }
    expect(await createGameLooks({ rpc, token: async () => null }).set(GAME, picture)).toEqual({ ok: false, problem: 'session' });
    expect(await createGameLooks({ rpc, token: async () => 't', fetch: (async () => Promise.reject(new Error('offline'))) as typeof fetch }).set(GAME, picture)).toEqual({ ok: false, problem: 'offline' });
  });
});

describe('the screenshot on a Your games card', () => {
  const answerOf = parseReactions(seedReactionsAnswer(NOW))!;
  const source: ReactionsSource = { load: async () => answerOf };
  const ids = answerOf.games.map((g) => g.game);
  const fake = (over: Partial<GameLooks> = {}, first: GameLook = { cover: null, picture: null }): GameLooks => ({
    load: async () => new Map([[ids[0]!, first]]),
    set: vi.fn(async (): Promise<CoverResult> => ({ ok: true, cover: key('a') })),
    clear: vi.fn(async (): Promise<CoverResult> => ({ ok: true, cover: null })),
    forget: vi.fn(async () => undefined),
    ...over,
  });
  const show = async (looks: GameLooks | null, coverAccess: 'allowed' | 'teen' = 'allowed') => {
    await act(async () => void render(<YourGames source={source} looks={looks} coverAccess={coverAccess} />));
    return within(screen.getAllByTestId('your-game')[0]!);
  };
  const choose = async (card: ReturnType<typeof within>) => {
    await act(async () => void fireEvent.change(card.getByTestId('your-game-cover-file'), { target: { files: [new File(['x'], 'shot.png', { type: 'image/png' })] } }));
  };
  beforeEach(() => {
    prepare.mockReset().mockResolvedValue({ ok: true, blob: picture, side: 720 });
    URL.createObjectURL = vi.fn(() => 'blob:shot');
    URL.revokeObjectURL = vi.fn();
  });

  it('shows the game’s name until there is one, then the screenshot; Remove brings the name back', async () => {
    const looks = fake();
    const card = await show(looks);
    const cover = card.getByTestId('your-game-cover');
    expect(cover.getAttribute('data-cover')).toBe('name');
    expect(card.queryByTestId('your-game-shot')).toBeNull();
    expect(card.getByTestId('your-game-cover-line').textContent).toBe(COVER_COPY.none);
    expect(card.queryByTestId('your-game-cover-remove')).toBeNull();
    await choose(card);
    expect(looks.set).toHaveBeenCalledWith(ids[0], picture);
    expect(cover.getAttribute('data-cover')).toBe('own');
    expect(card.getByTestId('your-game-shot').getAttribute('src')).toBe('blob:shot');
    expect(card.getByTestId('your-game-cover-line').textContent).toBe(COVER_COPY.saved);
    expect(card.getByTestId('your-game-cover-add').textContent).toBe(COVER_COPY.change);
    await act(async () => void fireEvent.click(card.getByTestId('your-game-cover-remove')));
    expect(cover.getAttribute('data-cover')).toBe('name');
    expect(card.queryByTestId('your-game-shot')).toBeNull();
    expect(document.activeElement).toBe(card.getByTestId('your-game-cover-add'));
  });

  it('a refused picture goes again, with the reason; the one before stays', async () => {
    const card = await show(fake({ set: async () => ({ ok: false, problem: 'refused' }) }, { cover: key('b'), picture: null }));
    await choose(card);
    expect(card.getByTestId('your-game-cover-line').textContent).toBe(COVER_PROBLEMS.refused);
    expect(card.getByTestId('your-game-shot').getAttribute('src')).toContain(key('b'));
    prepare.mockResolvedValue({ ok: false, problem: 'too-small' });
    await choose(card);
    expect(card.getByTestId('your-game-cover-line').textContent).toBe(COVER_PROBLEMS['too-small']);
  });

  it('under 16 there is no picker, only when it opens; a server without screenshots shows the cards as before', async () => {
    const teen = await show(fake(), 'teen');
    expect(teen.queryByTestId('your-game-cover')).toBeNull();
    expect(teen.getByTestId('your-game-cover-teen').textContent).toBe(COVER_COPY.teen);
    document.body.innerHTML = '';
    const older = await show(fake({ load: async () => null }));
    expect(older.queryByTestId('your-game-cover')).toBeNull();
    expect(older.queryByTestId('your-game-cover-teen')).toBeNull();
  });

  it('a deleted game takes its screenshot with it', async () => {
    const looks = fake({}, { cover: key('b'), picture: null });
    const remove = vi.fn(async () => ({ ok: true as const, status: 'deleted' as const }));
    await act(async () => void render(<YourGames source={source} looks={looks} coverAccess="allowed" actions={{ hide: remove, show: remove, remove }} />));
    const card = within(screen.getAllByTestId('your-game')[0]!);
    fireEvent.click(card.getByTestId('your-game-delete'));
    await act(async () => void fireEvent.click(card.getByTestId('your-game-delete-yes')));
    expect(looks.forget).toHaveBeenCalledWith(key('b'));
  });
});
