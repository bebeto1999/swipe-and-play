import { describe, expect, it } from 'vitest';
import { handlePublish } from './publish';
import { COMMENT_MODEL } from './commentFilter';
import { OTHER, SECRET, USER, cleanCommentAnswer, envWith, fakeAi, fakeAssets, fakeBucket, fakeSupabase, publishRequest, studioDeck, type FakeUser, type ShelfFake } from './testing';

/**
 * v2.0 step 15 (`e2brick`): the publish function's BRICK branch (`{brick}`: Studio's Brick Maker putting a brick on the
 * shelf), on the api's local fakes (the SQL of `20261126020000_brick_shelf.sql`, Workers AI, the Pages project's own
 * `library.json`).
 */
const ACCOUNT: FakeUser = { id: USER, band: 'adult', handle: 'robin_r' };
const TEEN: FakeUser = { id: USER, band: 'teen', handle: 'tia_t' };

const brick = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  v: 2,
  brick: 'b-coinrun001',
  title: 'Coin run',
  creator: 'Robin',
  counts: [{ id: 'coins', label: 'Coins', start: 0, role: 'score' }],
  things: [
    { id: 'frog', name: 'Frog', look: { art: 'pack:hero' }, body: { is: 'falls' }, control: [{ on: 'tap', does: 'jump' }], touch: [{ with: 'coin', then: { do: 'count', count: 'coins', by: 1 }, other: 'vanishes' }] },
    { id: 'coin', name: 'Coin', look: { art: 'pack:prop-1', size: 'small' }, body: { is: 'ghost' } },
  ],
  moments: [{ when: { on: 'count', count: 'coins', reaches: 5 }, then: { do: 'say', line: 'Five coins!' } }],
  put: [
    { of: 'frog', x: 80, y: 480 },
    { of: 'coin', x: 200, y: 420 },
  ],
  ...overrides,
});

function setup(users: FakeUser[] = [ACCOUNT], options: { shelf?: Record<string, ShelfFake>; text?: unknown; publishLimit?: number } = {}) {
  const supabase = fakeSupabase(users, { ...(options.shelf ? { shelf: options.shelf } : {}), ...(options.publishLimit !== undefined ? { publishLimit: options.publishLimit } : {}) });
  const ai = fakeAi();
  ai.run.mockImplementation(async (model: string) => {
    expect(model).toBe(COMMENT_MODEL);
    const answer = options.text ?? cleanCommentAnswer();
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const assets = fakeAssets();
  const lines: string[] = [];
  const env = envWith({ AI: ai, MEDIA: fakeBucket(), ASSETS: assets });
  const publish = (fields: unknown, token: string | null = `token-${USER}`) => handlePublish(publishRequest(fields, { token }), env, { fetch: supabase.fetch, log: (line) => lines.push(line) });
  return { supabase, ai, assets, lines, publish };
}
const read = async (response: Response) => ({ status: response.status, body: (await response.json()) as Record<string, unknown> });
const rpcs = (supabase: ReturnType<typeof fakeSupabase>) => supabase.calls.map((c) => c.path).filter((p) => p.startsWith('/rest/v1/rpc/'));

describe('POST /api/games/publish, the brick branch (v2.0 step 15: the brick shelf)', () => {
  it('puts a clean brick on the shelf: opened in SQL as the brick, its title then its words filtered, stored with the account’s name', async () => {
    const { supabase, ai, assets, lines, publish } = setup();
    const answer = await read(await publish({ brick: brick() }));
    expect(answer).toMatchObject({ status: 200, body: { verdict: 'live', id: 'b-coinrun001', creator: 'robin_r' } });
    expect(rpcs(supabase)).toEqual(['/rest/v1/rpc/open_brick_publish', '/rest/v1/rpc/close_brick_publish']);
    expect(supabase.calls.filter((c) => (c.body as { p_secret?: string } | undefined)?.p_secret === SECRET)).toHaveLength(2);
    expect(supabase.shelf['b-coinrun001']).toMatchObject({ owner: USER, status: 'published', creator: 'robin_r' });
    // No library picture: no index read. Two model calls: the title, then its words (things, the count, the said line).
    expect(assets.fetch).not.toHaveBeenCalled();
    expect(ai.run).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(ai.run.mock.calls[0])).toContain('Coin run');
    const words = (ai.run.mock.calls[1]?.[1] as { state?: { text?: string } }).state?.text ?? '';
    expect(words.split('\n')).toEqual(expect.arrayContaining(['Frog', 'Coin', 'Coins', 'Five coins!']));
    expect(lines.join('\n')).not.toMatch(/Coin run|Frog|robin_r/);
    // No poster, nothing in the games table.
    expect(supabase.publishes).toHaveLength(0);
  });

  it('a guest is not sent to SQL; a brick that does not check out is refused before anything opens', async () => {
    const guest = setup([{ id: USER, anonymous: true }]);
    expect((await read(await guest.publish({ brick: brick() }))).body).toEqual({ verdict: 'refused', reason: 'account' });
    expect(rpcs(guest.supabase)).toEqual([]);
    const { supabase, ai, publish } = setup();
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['a rule naming a thing it does not carry', brick({ things: [(brick().things as unknown[])[0]] }), 'game'],
      ['a placement of a thing it does not carry', brick({ put: [{ of: 'bee', x: 0, y: 0 }] }), 'game'],
      ['a card', brick({ cards: [] }), 'game'],
      ['a rule card that goes to a card', brick({ moments: [{ when: { on: 'start' }, then: { do: 'go', card: 'quiz' } }] }), 'game'],
      ['an own picture', brick({ things: [{ id: 'coin', name: 'Coin', look: { art: `photos/${USER}/${'ab'.repeat(32)}.png` }, body: { is: 'ghost' } }], moments: [], counts: [], put: [] }), 'picture'],
      ['a picture from the web', brick({ things: [{ id: 'coin', name: 'Coin', look: { art: 'https://example.com/x.png' }, body: { is: 'ghost' } }], moments: [], counts: [], put: [] }), 'picture'],
    ];
    for (const [name, b, reason] of cases) expect((await read(await publish({ brick: b }))).body, name).toMatchObject({ verdict: 'refused', reason });
    expect(rpcs(supabase)).toEqual([]);
    expect(ai.run).not.toHaveBeenCalled();
    // Not a brick at all, a bad id: the fields.
    expect((await publish({ brick: 'coins' })).status).toBe(422);
    expect((await publish({ brick: brick({ brick: '../x' }) })).status).toBe(422);
  });

  it('a library picture is weighed by the library index; one it does not know is refused', async () => {
    const lib = setup();
    const known = brick({ things: [{ id: 'coin', name: 'Coin', look: { art: '/library/runner/runner/neon.svg' }, body: { is: 'ghost' } }], moments: [], counts: [], put: [] });
    expect((await read(await lib.publish({ brick: known }))).body).toMatchObject({ verdict: 'live' });
    expect(lib.assets.fetch.mock.calls.map((call) => new URL((call[0] as Request).url).pathname)).toEqual(['/library/library.json']);
    const unknown = brick({ brick: 'b-coinrun002', things: [{ id: 'coin', name: 'Coin', look: { art: '/library/runner/runner/none.svg' }, body: { is: 'ghost' } }], moments: [], counts: [], put: [] });
    expect((await read(await lib.publish({ brick: unknown }))).body).toMatchObject({ verdict: 'refused', reason: 'picture' });
  });

  it('another game’s name is refused naming it, recorded as title or words; the filter refuses in its field; both close the attempt', async () => {
    const named = setup();
    const answer = await read(await named.publish({ brick: brick({ title: 'Flappy Bird coins' }) }));
    expect(answer.body).toMatchObject({ verdict: 'refused', reason: 'title' });
    expect((answer.body.names as Array<{ name: string }>)[0]?.name).toBe('Flappy Bird');
    expect(named.supabase.brickPublishes[0]).toMatchObject({ verdict: 'refused', reason: 'title' });
    expect(named.ai.run).not.toHaveBeenCalled();
    const thing = setup();
    const inWords = brick({ things: [(brick().things as Array<Record<string, unknown>>)[0], { id: 'coin', name: 'Pac-Man pellet', look: { art: 'pack:prop-1' }, body: { is: 'ghost' } }] });
    expect((await read(await thing.publish({ brick: inWords }))).body).toMatchObject({ verdict: 'refused', reason: 'words' });
    const filtered = setup([ACCOUNT], { text: cleanCommentAnswer({ insult: { type: 'noul', noul: 0.93 } }) });
    const refusal = await read(await filtered.publish({ brick: brick() }));
    expect(refusal.body).toMatchObject({ verdict: 'refused' });
    expect(filtered.supabase.brickPublishes[0]?.verdict).toBe('refused');
    expect(filtered.supabase.shelf['b-coinrun001']).toBeUndefined();
  });

  it('the SQL’s refusals: another player’s brick, one taken off the shelf, the daily limit; the model out of reach is 503 and nothing is stored', async () => {
    const theirs = setup([ACCOUNT], { shelf: { 'b-coinrun001': { owner: OTHER, status: 'published' } } });
    expect((await read(await theirs.publish({ brick: brick() }))).body).toEqual({ verdict: 'refused', reason: 'owner' });
    const removed = setup([ACCOUNT], { shelf: { 'b-coinrun001': { owner: USER, status: 'hidden' } } });
    expect((await read(await removed.publish({ brick: brick() }))).body).toEqual({ verdict: 'refused', reason: 'removed' });
    const limited = setup([ACCOUNT], { publishLimit: 0 });
    expect((await read(await limited.publish({ brick: brick() }))).body).toEqual({ verdict: 'refused', reason: 'limit' });
    const down = setup([ACCOUNT], { text: new Error('model down') });
    expect((await down.publish({ brick: brick() })).status).toBe(503);
    expect(down.supabase.brickPublishes[0]?.verdict).toBe('error');
    expect(down.supabase.shelf['b-coinrun001']).toBeUndefined();
    // A teen puts pack bricks on the shelf like anyone (no own picture in a brick).
    const teen = setup([TEEN]);
    expect((await read(await teen.publish({ brick: brick() }))).body).toMatchObject({ verdict: 'live', creator: 'tia_t' });
  });

  it('a deck may credit bricks now (v2.0 step 14d refused `bricks`): the credit goes through the names and the filter as a title', async () => {
    const { publish } = setup();
    const deck = { ...studioDeck(), bricks: [{ id: 'b-coinrun001', title: 'Coin run', creator: 'kofi' }] };
    expect((await read(await publish({ game: deck }))).body).toMatchObject({ verdict: 'live' });
    const named = { ...studioDeck(), bricks: [{ id: 'b-coinrun001', title: 'Tetris', creator: 'kofi' }] };
    expect((await read(await publish({ game: named }))).body).toMatchObject({ verdict: 'refused', reason: 'words' });
  });

  describe('v2.0 step 22: a remixed brick, every check again', () => {
    const KOFI: ShelfFake = { owner: OTHER, status: 'published', creator: 'kofi', definition: { ...brick({ brick: 'b-kofi000001', title: 'Coin rush', creator: 'kofi' }) } };
    const remixed = (over: Record<string, unknown> = {}) => brick({ remix: { of: 'b-kofi000001', chain: [{ id: 'b-kofi000001', creator: 'kofi', title: 'Coin rush' }] }, ...over });

    it('goes on the shelf credited to the brick it remixes, with its own "no remix"', async () => {
      const { supabase, publish } = setup([ACCOUNT], { shelf: { 'b-kofi000001': KOFI } });
      expect((await read(await publish({ brick: remixed({ noRemix: true }) }))).body).toMatchObject({ verdict: 'live', id: 'b-coinrun001' });
      expect(supabase.shelf['b-coinrun001']?.definition).toMatchObject({ noRemix: true, remix: { of: 'b-kofi000001' } });
    });

    it('refused as a remix when the parent says no remix, is off the shelf or the chain is not its own; names run again', async () => {
      for (const [why, parent, sent] of [
        ['no remix', { ...KOFI, definition: { ...KOFI.definition, noRemix: true } }, remixed()],
        ['off the shelf', { ...KOFI, status: 'hidden' as const }, remixed()],
        ['another name', KOFI, remixed({ remix: { of: 'b-kofi000001', chain: [{ id: 'b-kofi000001', creator: 'someone', title: 'Coin rush' }] } })],
      ] as Array<[string, ShelfFake, Record<string, unknown>]>) {
        const { supabase, publish } = setup([ACCOUNT], { shelf: { 'b-kofi000001': parent } });
        expect((await read(await publish({ brick: sent }))).body, why).toEqual({ verdict: 'refused', reason: 'remix' });
        expect(rpcs(supabase), why).toEqual(['/rest/v1/rpc/open_brick_publish']);
      }
      const { publish } = setup([ACCOUNT], { shelf: { 'b-kofi000001': KOFI } });
      expect((await read(await publish({ brick: remixed({ title: 'Flappy Bird coins' }) }))).body).toMatchObject({ verdict: 'refused', reason: 'title' });
    });
  });
});
