import { describe, expect, it } from 'vitest';
import { FACTS_AT_ONCE, FACT_KEPT_MS, createLinkFacts, studioGameOf } from './linkFacts';

const ID = 'u-0123456789ab';
const USER = '11111111-2222-4333-8444-555555555555';
const row = (over: Record<string, unknown> = {}) => ({ id: ID, title: 'Mia’s Run', description: 'Run and jump.', status: 'published', build_url: `/u/${ID}/`, cover: null, preview_poster: null, ...over });

/** Supabase, faked: what was asked, and the answers in turn. */
function database(answer: (url: URL, init: RequestInit) => Response | Promise<Response>) {
  const asked: { url: URL; init: RequestInit }[] = [];
  const send = (async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    asked.push({ url, init });
    return answer(url, init);
  }) as unknown as typeof fetch;
  return { asked, send };
}

describe('what a link’s preview asks Supabase (2026-12-29)', () => {
  it('asks as a visitor without an account: the publishable key, published games only', async () => {
    const { asked, send } = database(() => Response.json([row()]));
    const facts = createLinkFacts({ url: 'https://db.test/', key: 'publishable', fetch: send });
    expect(await facts.game(ID)).toEqual({ title: 'Mia’s Run', line: 'Run and jump.', picture: null });
    const [{ url, init }] = asked as [{ url: URL; init: RequestInit }];
    expect(url.origin + url.pathname).toBe('https://db.test/rest/v1/games');
    expect(url.searchParams.get('id')).toBe(`eq.${ID}`);
    expect(url.searchParams.get('status')).toBe('eq.published');
    expect(url.searchParams.get('source')).toBe('eq.submitted');
    expect(url.searchParams.get('select')).not.toMatch(/submitted_by|\*/);
    expect(init.headers).toMatchObject({ apikey: 'publishable', authorization: 'Bearer publishable' });
  });

  it('a hidden, deleted or unapproved game does not come back, and a row that says so is not believed', async () => {
    const facts = createLinkFacts({ url: 'https://db.test', key: 'k', fetch: database(() => Response.json([])).send });
    expect(await facts.game(ID)).toBeNull();
    for (const over of [{ status: 'hidden' }, { status: 'draft' }, { id: 'u-ffffffffffff' }, { build_url: 'https://evil.test/' }, { title: '  ' }, { title: 'a\u0007b' }, { title: 'x'.repeat(81) }, { title: 5 }]) expect(studioGameOf(row(over), ID), JSON.stringify(over)).toBeNull();
    for (const odd of [null, 'x', [], undefined]) expect(studioGameOf(odd, ID)).toBeNull();
  });

  it('only an id a creator’s game can have is asked for', async () => {
    const { asked, send } = database(() => Response.json([]));
    const facts = createLinkFacts({ url: 'https://db.test', key: 'k', fetch: send });
    expect(await facts.game('u-0123456789ab,id.neq.x')).toBeNull();
    expect(await facts.creator('Mia&x=1')).toBe(false);
    expect(asked).toHaveLength(0);
  });

  it('a creator’s picture counts when every preview can show it (PNG), and only the game’s own', () => {
    const png = `photos/${USER}/${'a'.repeat(64)}.png`;
    expect(studioGameOf(row({ cover: png }), ID)?.picture).toBe(png);
    expect(studioGameOf(row({ cover: png.replace('.png', '.webp') }), ID)?.picture).toBeNull();
    expect(studioGameOf(row({ preview_poster: `creator/${ID}/poster.0a1b2c3d.png` }), ID)?.picture).toBe(`creator/${ID}/poster.0a1b2c3d.png`);
    expect(studioGameOf(row({ preview_poster: `creator/${ID}/poster.0a1b2c3d.webp` }), ID)?.picture).toBeNull();
    expect(studioGameOf(row({ preview_poster: 'creator/u-ffffffffffff/poster.0a1b2c3d.png' }), ID)?.picture).toBeNull();
    expect(studioGameOf(row({ cover: 'https://evil.test/x.png' }), ID)?.picture).toBeNull();
    // A line with a link in it is dropped, the game kept (as on its card).
    expect(studioGameOf(row({ description: 'see www.evil.test' }), ID)).toEqual({ title: 'Mia’s Run', line: null, picture: null });
  });

  it('reads the best score with its holder’s handle, "a player" without one, none when nobody holds it', async () => {
    let rows: unknown = [{ game: 'beatcube', score: 5005, handle: 'sam', avatar: null, page: true, house: false, mine: false }];
    let time = 0;
    const { asked, send } = database(() => Response.json(rows));
    const facts = createLinkFacts({ url: 'https://db.test', key: 'k', fetch: send, now: () => time });
    expect(await facts.best('beatcube')).toEqual({ score: 5005, handle: 'sam' });
    expect(asked[0]?.url.pathname).toBe('/rest/v1/rpc/records_for');
    expect(JSON.parse(String(asked[0]?.init.body))).toEqual({ p_games: ['beatcube'] });
    time += FACT_KEPT_MS;
    rows = [{ game: 'beatcube', score: 7, handle: null, house: false, mine: false }];
    expect(await facts.best('beatcube')).toEqual({ score: 7, handle: null });
    time += FACT_KEPT_MS;
    rows = [{ game: 'beatcube', score: null, handle: null, house: false, mine: false }];
    expect(await facts.best('beatcube')).toBeNull();
    time += FACT_KEPT_MS;
    // Hidden by reports: the game is not in the answer.
    rows = [];
    expect(await facts.best('beatcube')).toBeNull();
  });

  it('knows a player’s page by the public view alone', async () => {
    const { asked, send } = database((url) => Response.json(url.searchParams.get('handle') === 'eq.mia' ? [{ handle: 'mia' }] : []));
    const facts = createLinkFacts({ url: 'https://db.test', key: 'k', fetch: send });
    expect(await facts.creator('mia')).toBe(true);
    expect(await facts.creator('gone_away')).toBe(false);
    expect(asked[0]?.url.pathname).toBe('/rest/v1/creators');
    expect(asked[0]?.url.searchParams.get('select')).toBe('handle');
  });

  it('keeps an answer a minute, asks a question on its way once, and forgets a failure at once', async () => {
    let time = 0;
    let fails = false;
    const lines: string[] = [];
    const { asked, send } = database(() => (fails ? new Response('down', { status: 500 }) : Response.json([row()])));
    const facts = createLinkFacts({ url: 'https://db.test', key: 'k', fetch: send, now: () => time, log: (line) => lines.push(line) });
    await Promise.all([facts.game(ID), facts.game(ID)]);
    await facts.game(ID);
    expect(asked).toHaveLength(1);
    time += FACT_KEPT_MS;
    fails = true;
    expect(await facts.game(ID)).toBeUndefined();
    expect(await facts.game(ID)).toBeUndefined();
    expect(asked).toHaveLength(3);
    // One line, and nothing in it of the link.
    expect(lines).toEqual(['links: a game could not be read (answered 500)']);
    fails = false;
    expect(await facts.game(ID)).toMatchObject({ title: 'Mia’s Run' });
  });

  it('an answer that is no answer means "not known", never "there is none"', async () => {
    for (const body of ['<html>', '', '{"a":1}', 'null', '"x"']) {
      const facts = createLinkFacts({ url: 'https://db.test', key: 'k', fetch: database(() => new Response(body)).send });
      expect([await facts.game(ID), await facts.best('beatcube'), await facts.creator('mia')], body).toEqual([undefined, undefined, undefined]);
    }
    // A list, but of nothing the app would show either.
    const facts = createLinkFacts({ url: 'https://db.test', key: 'k', fetch: database(() => Response.json([null, 5])).send });
    expect([await facts.game(ID), await facts.best('beatcube'), await facts.creator('mia')]).toEqual([null, null, false]);
  });

  it('asks only so many at once, and gives up on one that never answers', async () => {
    const { asked, send } = database((_, init) => new Promise<Response>((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new Error('timeout')))));
    const facts = createLinkFacts({ url: 'https://db.test', key: 'k', fetch: send, limitMs: 40 });
    const all = Array.from({ length: FACTS_AT_ONCE + 5 }, (_, i) => facts.game(`u-${i.toString(16).padStart(12, '0')}`));
    expect(asked).toHaveLength(FACTS_AT_ONCE);
    expect(await Promise.all(all)).toEqual(all.map(() => undefined));
    void facts.game(ID);
    expect(asked).toHaveLength(FACTS_AT_ONCE + 1);
  });
});
