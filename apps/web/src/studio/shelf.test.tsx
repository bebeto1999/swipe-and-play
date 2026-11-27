import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Brick, Deck } from '@sap/deck';
import { memoryKeyValue } from '../test/supabase';
import { createCreationsStore, type SubmitAnswer } from '../create/creations';
import { Studio } from './Studio';
import { BRICK_COPY } from './BrickSheets';
import { makeBrick } from './brick';
import { createStudioDrafts, type StudioDrafts } from './drafts';
import { SHELF_COPY, brickProblem, createBrickShelf, createBrickSync, flushShelf, parseShelf, publishBrick, readShelfRows, shelfKey, shelfLine, type BrickSync, type ShelfBrick } from './shelf';
import { deckFromStarter, starterNamed } from './starters';
import { atStudioTier } from './tier';

/**
 * v2.0 step 15 (`e2brick`): the brick shelf as data (this device's bricks, the server's seam, a brick's trip to the shelf)
 * and Brick Maker in Studio's world in jsdom: make a brick of the frog's coin, put it on the shelf, drop it into another
 * game; a brick from the shelf for everyone is credited.
 */
const GAMES = 'http://games.test';
// (v2.0 step 21b: a Studio game is at the Studio tier, as the drafts keep it.)
const starter = (name: string, id: string): Deck => atStudioTier(deckFromStarter(starterNamed(name)!, id, 'a guest'));
const coinBrick = (id = 'b-coinrun001'): Brick => {
  const deck = starter('run-hop', 's-runhop0001');
  const made = makeBrick(deck, deck.cards[0]!, { things: ['coin'], moments: [] }, { id, title: 'Coin run', creator: 'Ana' });
  if (!made.ok) throw new Error(made.message);
  return made.brick;
};
const syncOf = (answer: SubmitAnswer | Error, rows: ShelfBrick[] = []): BrickSync & { sent: Brick[] } => {
  const sent: Brick[] = [];
  return {
    sent,
    submit: vi.fn(async (brick: Brick) => {
      sent.push(brick);
      if (answer instanceof Error) throw answer;
      return answer;
    }),
    shelf: vi.fn(async () => rows),
  };
};

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('the brick shelf, as data', () => {
  it('keeps the creator’s bricks on this device per owner, newest first; what does not check out is dropped', () => {
    const storage = memoryKeyValue();
    let at = 1000;
    const shelf = createBrickShelf({ storage, owner: () => 'guest-1', now: () => (at += 1) });
    shelf.add(coinBrick('b-coinrun001'));
    shelf.add(coinBrick('b-coinrun002'));
    expect(shelf.list().map((e) => e.id)).toEqual(['b-coinrun002', 'b-coinrun001']);
    const raw = JSON.parse(storage.getItem(shelfKey('guest-1')) ?? 'null') as { v: number; bricks: unknown[] };
    expect(raw.v).toBe(1);
    raw.bricks.push({ id: 'b-broken0001', brick: { v: 2, brick: 'b-broken0001' }, createdAt: 1 }, 'junk');
    expect(parseShelf(JSON.stringify(raw)).map((e) => e.id)).toEqual(['b-coinrun002', 'b-coinrun001']);
    expect(createBrickShelf({ storage, owner: () => 'guest-2' }).list()).toEqual([]);
    shelf.remove('b-coinrun001');
    expect(shelf.list().map((e) => e.id)).toEqual(['b-coinrun002']);
  });

  it('on the phone first: another game’s name is refused naming it, an own picture is refused; a fine brick passes', () => {
    expect(brickProblem(coinBrick())).toBeNull();
    expect(brickProblem({ ...coinBrick(), title: 'Flappy Bird coins' })).toMatchObject({ reason: 'title', name: 'Flappy Bird' });
    const own = { ...coinBrick(), things: coinBrick().things.map((t) => ({ ...t, look: { ...t.look, art: `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'ab'.repeat(32)}.png` } })) };
    expect(brickProblem(own)).toMatchObject({ reason: 'picture', message: SHELF_COPY.reasons.picture });
  });

  it('a brick’s trip to the shelf: no server keeps it on this device; live; a refusal with the brick’s words or the name; waiting, then sent again', async () => {
    const shelf = createBrickShelf({ storage: memoryKeyValue(), owner: () => 'acct-1' });
    shelf.add(coinBrick());
    expect((await publishBrick(shelf, 'b-coinrun001', null))?.submission).toMatchObject({ state: 'local', message: SHELF_COPY.device });
    const live = syncOf({ ok: true, state: 'live' });
    const done = await publishBrick(shelf, 'b-coinrun001', live);
    expect(live.sent[0]).toEqual(coinBrick());
    expect(done?.submission?.state).toBe('live');
    expect(shelfLine(done!)).toBe(SHELF_COPY.live('Coin run'));
    const refused = await publishBrick(shelf, 'b-coinrun001', syncOf({ ok: false, reason: 'limit', message: SHELF_COPY.reasons.limit }));
    expect(refused?.submission).toMatchObject({ state: 'refused', reason: 'limit' });
    expect(shelfLine(refused!)).toBe(SHELF_COPY.reasons.limit);
    const waiting = await publishBrick(shelf, 'b-coinrun001', syncOf(new Error('offline')));
    expect(waiting?.submission?.state).toBe('waiting');
    const again = syncOf({ ok: true, state: 'live' });
    await flushShelf(shelf, again);
    expect(again.sent).toHaveLength(1);
    expect(shelf.get('b-coinrun001')?.submission?.state).toBe('live');
  });

  it('the server’s seam: the body is {brick} with the session’s token; a guest is not sent; the game’s lines become the brick’s; the shelf’s rows are checked', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const answer = (status: number, body: unknown) => async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(JSON.stringify(body), { status });
    };
    const live = createBrickSync({ account: async () => true, token: async () => 'tok', rows: async () => [], fetch: answer(200, { verdict: 'live', id: 'b-coinrun001' }) as typeof fetch });
    expect(await live.submit(coinBrick())).toMatchObject({ ok: true, state: 'live' });
    expect(calls[0]?.url).toBe('/api/games/publish');
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ brick: coinBrick() });
    expect(new Headers(calls[0]?.init.headers).get('authorization')).toBe('Bearer tok');
    const refused = createBrickSync({ account: async () => true, token: async () => 'tok', rows: async () => [], fetch: answer(200, { verdict: 'refused', reason: 'title' }) as typeof fetch });
    expect(await refused.submit(coinBrick())).toEqual({ ok: false, reason: 'title', message: SHELF_COPY.reasons.title });
    const named = createBrickSync({ account: async () => true, token: async () => 'tok', rows: async () => [], fetch: answer(200, { verdict: 'refused', reason: 'title', names: [{ name: 'Tetris', message: 'Tetris is the name of a game: pick your own name.' }] }) as typeof fetch });
    expect(await named.submit(coinBrick())).toMatchObject({ ok: false, message: 'Tetris is the name of a game: pick your own name.' });
    const guest = createBrickSync({ account: async () => false, token: async () => null, rows: async () => [], fetch: vi.fn() as unknown as typeof fetch });
    expect(await guest.submit(coinBrick())).toEqual({ ok: true, state: 'local', message: SHELF_COPY.guest });
    const rows = [
      { id: 'b-coinrun001', title: 'Coin run', creator: 'kofi', brick: { ...coinBrick(), creator: 'kofi' }, published_at: '2026-11-26T09:00:00Z' },
      { id: 'b-broken0001', title: 'Broken', creator: 'kofi', brick: { v: 2 } },
      { id: 'b-nobody0001', title: 'Nobody', brick: coinBrick('b-nobody0001') },
    ];
    expect(readShelfRows(rows).map((r) => [r.brick.brick, r.creator])).toEqual([['b-coinrun001', 'kofi']]);
    expect(readShelfRows('nope')).toEqual([]);
  });
});

function draftsWith(...decks: Deck[]): StudioDrafts {
  const drafts = createStudioDrafts({ storage: memoryKeyValue(), owner: () => 'acct-1' });
  for (const deck of decks) drafts.create({ id: deck.id, deck, from: { kind: 'starter', id: 'run-hop' } });
  return drafts;
}

describe('Brick Maker and the shelf in Studio’s world', () => {
  it('makes a brick of the coin, keeps it on this device, and drops it into another game as one edit (undo takes it out)', async () => {
    const run = starter('run-hop', 's-runhop0001');
    const arena = starter('arena-swarm', 's-arena00001');
    const drafts = draftsWith(arena, run);
    const shelf = createBrickShelf({ storage: memoryKeyValue(), owner: () => 'acct-1' });
    const creations = createCreationsStore({ storage: memoryKeyValue(), owner: () => 'acct-1' });
    const { unmount } = render(<Studio view={{ kind: 'studio-edit', id: run.id }} go={() => undefined} back={() => undefined} creations={creations} drafts={drafts} gamesOrigin={GAMES} publishSync={null} shelf={shelf} brickSync={null} random={() => 0.5} />);
    await screen.findByTestId('studio-world');
    expect(screen.getByTestId('studio-bricks').textContent).toContain(BRICK_COPY.groupLine);

    fireEvent.click(screen.getByTestId('brick-make'));
    const sheet = await screen.findByTestId('brick-sheet');
    expect(within(sheet).getByTestId('brick-reads').textContent).toContain('Pick at least one thing');
    fireEvent.click(sheet.querySelector('[data-testid="brick-thing"][data-thing="coin"]')!);
    expect((within(sheet).getByTestId('brick-name') as HTMLInputElement).value).toBe('Coin');
    expect(within(sheet).getByTestId('brick-reads').textContent).toBe(`${BRICK_COPY.readsAs} Coin.`);
    // A rule card that goes to a card is faded; the Run starter's rule cards all fit.
    expect(sheet.querySelectorAll('[data-testid="brick-moment"]').length).toBe(3);
    fireEvent.change(within(sheet).getByTestId('brick-name'), { target: { value: 'Coin run' } });
    await act(async () => {
      fireEvent.click(within(sheet).getByTestId('brick-put'));
      await Promise.resolve();
    });
    await waitFor(() => expect(within(sheet).getByTestId('brick-made').textContent).toBe(`${BRICK_COPY.made('Coin run')} ${SHELF_COPY.device}`));
    expect(shelf.list().map((e) => e.brick.title)).toEqual(['Coin run']);
    expect(drafts.get(run.id)?.deck).toEqual(run);
    unmount();

    // The other game: Drop in a brick, the coin lands on its first card.
    render(<Studio view={{ kind: 'studio-edit', id: arena.id }} go={() => undefined} back={() => undefined} creations={creations} drafts={drafts} gamesOrigin={GAMES} publishSync={null} shelf={shelf} brickSync={null} />);
    await screen.findByTestId('studio-world');
    fireEvent.click(screen.getByTestId('brick-drop'));
    const shelfSheet = await screen.findByTestId('shelf-sheet');
    expect(within(shelfSheet).getByTestId('shelf-everyone').textContent).toContain(BRICK_COPY.closed);
    const row = shelfSheet.querySelector<HTMLElement>('[data-testid="shelf-brick"][data-from="yours"]')!;
    expect(row.textContent).toContain('Coin run');
    expect(row.textContent).toContain('On this device');
    fireEvent.click(row);
    expect(within(shelfSheet).getByTestId('shelf-dropped').textContent).toBe(BRICK_COPY.dropped('Coin run', 'its card'));
    const saved = drafts.get(arena.id)!.deck;
    const added = saved.things.filter((t) => !arena.things.some((a) => a.id === t.id));
    expect(added.map((t) => t.name)).toEqual(['Coin']);
    expect(saved.cards[0]?.put.some((p) => p.of === added[0]?.id)).toBe(true);
    expect(saved.bricks).toBeUndefined();
    expect(screen.queryByTestId('brick-credits')).toBeNull();
    fireEvent.click(within(shelfSheet).getByTestId('shelf-done'));
    fireEvent.click(screen.getByTestId('studio-undo'));
    expect(drafts.get(arena.id)?.deck).toEqual(arena);
  });

  it('a brick from the shelf for everyone is listed with whose it is, and dropped in with its credit under the world', async () => {
    const arena = starter('arena-swarm', 's-arena00001');
    const drafts = draftsWith(arena);
    const shelf = createBrickShelf({ storage: memoryKeyValue(), owner: () => 'acct-1' });
    const sync = syncOf({ ok: true, state: 'live' }, [{ brick: { ...coinBrick(), creator: 'kofi' }, creator: 'kofi', publishedAt: '2026-11-26T09:00:00Z' }]);
    render(<Studio view={{ kind: 'studio-edit', id: arena.id }} go={() => undefined} back={() => undefined} creations={createCreationsStore({ storage: memoryKeyValue(), owner: () => 'acct-1' })} drafts={drafts} gamesOrigin={GAMES} publishSync={null} shelf={shelf} brickSync={sync} />);
    await screen.findByTestId('studio-world');
    fireEvent.click(screen.getByTestId('brick-drop'));
    const sheet = await screen.findByTestId('shelf-sheet');
    const row = await within(sheet).findByText('Coin run');
    expect(row.closest('[data-testid="shelf-brick"]')?.getAttribute('data-from')).toBe('shelf');
    expect(row.closest('[data-testid="shelf-brick"]')?.textContent).toContain(BRICK_COPY.by('kofi'));
    fireEvent.click(row.closest('[data-testid="shelf-brick"]')!);
    expect(drafts.get(arena.id)?.deck.bricks).toEqual([{ id: 'b-coinrun001', title: 'Coin run', creator: 'kofi' }]);
    expect(screen.getByTestId('brick-credits').textContent).toBe(BRICK_COPY.credits('Coin run by kofi'));
  });

  it('an account puts a brick on the shelf for everyone: checking, then the true line; another game’s name is refused on the phone, nothing kept or sent', async () => {
    const run = starter('run-hop', 's-runhop0001');
    const drafts = draftsWith(run);
    const shelf = createBrickShelf({ storage: memoryKeyValue(), owner: () => 'acct-1' });
    const sync = syncOf({ ok: true, state: 'live' });
    render(<Studio view={{ kind: 'studio-edit', id: run.id }} go={() => undefined} back={() => undefined} creations={createCreationsStore({ storage: memoryKeyValue(), owner: () => 'acct-1' })} drafts={drafts} gamesOrigin={GAMES} publishSync={null} shelf={shelf} brickSync={sync} />);
    await screen.findByTestId('studio-world');
    fireEvent.click(screen.getByTestId('brick-make'));
    const sheet = await screen.findByTestId('brick-sheet');
    fireEvent.click(sheet.querySelector('[data-testid="brick-thing"][data-thing="coin"]')!);
    fireEvent.change(within(sheet).getByTestId('brick-name'), { target: { value: 'Flappy Bird coins' } });
    fireEvent.click(within(sheet).getByTestId('brick-put'));
    expect(within(sheet).getByTestId('studio-refused').textContent).toBe('Flappy Bird is the name of a game by .GEARS: pick your own name.');
    expect(shelf.list()).toEqual([]);
    expect(sync.sent).toEqual([]);
    fireEvent.change(within(sheet).getByTestId('brick-name'), { target: { value: 'Coin run' } });
    await act(async () => {
      fireEvent.click(within(sheet).getByTestId('brick-put'));
      await Promise.resolve();
    });
    await waitFor(() => expect(within(sheet).getByTestId('brick-made').getAttribute('data-state')).toBe('live'));
    expect(within(sheet).getByTestId('brick-made').textContent).toBe(SHELF_COPY.live('Coin run'));
    expect(sync.sent[0]?.title).toBe('Coin run');
  });
});
