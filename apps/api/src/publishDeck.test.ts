import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { blankDrawing, encodeDrawing } from '@sap/shared';
import { handlePublish } from './publish';
import { COMMENT_MODEL } from './commentFilter';
import { PHOTO_MODEL } from './screen';
import { OTHER, SECRET, USER, cleanAnswer, cleanCommentAnswer, envWith, fakeAi, fakeAssets, fakeBucket, fakeSupabase, pngBytes, publishRequest, studioDeck, webpBytes, type FakeUser } from './testing';

/**
 * v2.0 step 14d (`e2studi`): the publish function's DECK branch, Studio's Publish, on the same local fakes as the v1
 * tests (Supabase's SQL rules, the bucket, Workers AI, and the Pages project's own `packs.json` and `library.json`).
 */
const ACCOUNT: FakeUser = { id: USER, band: 'adult', handle: 'robin_r' };
const TEEN: FakeUser = { id: USER, band: 'teen', handle: 'tia_t' };
const posterData = () => `data:image/webp;base64,${Buffer.from(webpBytes(360, 640)).toString('base64')}`;

function scriptedAi(text: unknown = cleanCommentAnswer(), picture: unknown = cleanAnswer()) {
  const ai = fakeAi();
  ai.run.mockImplementation(async (model: string, input: Record<string, unknown>) => {
    const answer = Array.isArray(input.images) ? picture : text;
    if (answer instanceof Error) throw answer;
    expect([COMMENT_MODEL, PHOTO_MODEL]).toContain(model);
    return answer;
  });
  return ai;
}

function setup(users: FakeUser[] = [ACCOUNT], env: Parameters<typeof envWith>[0] = {}) {
  const supabase = fakeSupabase(users);
  const bucket = fakeBucket();
  const ai = scriptedAi();
  const assets = fakeAssets();
  const lines: string[] = [];
  const full = envWith({ AI: ai, MEDIA: bucket, ASSETS: assets, ...env });
  const publish = (fields: unknown) => handlePublish(publishRequest(fields), full, { fetch: supabase.fetch, log: (line) => lines.push(line) });
  return { supabase, bucket, ai, assets, lines, publish };
}
const read = async (response: Response) => ({ status: response.status, body: (await response.json()) as Record<string, unknown> });
const rpcs = (supabase: ReturnType<typeof fakeSupabase>) => supabase.calls.map((c) => c.path).filter((p) => p.startsWith('/rest/v1/rpc/'));
type DeckJson = Record<string, unknown> & { things: Array<Record<string, unknown>>; cards: Array<Record<string, unknown>> };
const deck = (overrides: Record<string, unknown> = {}) => studioDeck(overrides) as DeckJson;
/** The deck with its frog wearing `art`. */
const frogIn = (art: string): DeckJson => {
  const d = deck();
  return { ...d, things: d.things.map((t) => (t.id === 'frog' ? { ...t, look: { ...(t.look as object), art } } : t)) };
};
const keyOf = (bytes: Uint8Array, ext: 'png' | 'webp' = 'png') => `photos/${USER}/${createHash('sha256').update(bytes).digest('hex')}.${ext}`;

describe('POST /api/games/publish, the deck branch (v2.0 step 14d: Studio’s Publish)', () => {
  it('publishes a clean Studio deck: weighed by the pack index, opened in SQL as the deck, its title then its words filtered, the poster stored, live', async () => {
    const { supabase, bucket, ai, assets, lines, publish } = setup();
    const answer = await read(await publish({ game: deck(), poster: posterData() }));
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ verdict: 'live', id: 's-abcdefghij', creator: 'robin_r' });
    expect(answer.body.poster).toMatch(/^creator\/s-abcdefghij\/poster\.[0-9a-f]{8}\.webp$/);
    expect(bucket.objects.size).toBe(1);
    // The pack's index from the Pages project's own files (the library's only for a deck with library art).
    expect(assets.fetch.mock.calls.map((call) => new URL((call[0] as Request).url).pathname)).toEqual(['/packs/packs.json']);
    // SQL opened the deck itself, and published it.
    expect(rpcs(supabase)).toEqual(['/rest/v1/rpc/open_publish', '/rest/v1/rpc/close_publish']);
    expect(supabase.publishes[0]).toMatchObject({ game: 's-abcdefghij', verdict: 'passed' });
    expect(supabase.publishes[0]?.definition).toMatchObject({ v: 2, id: 's-abcdefghij', title: 'Pond Hop' });
    expect(supabase.calls.filter((c) => (c.body as { p_secret?: string } | undefined)?.p_secret === SECRET)).toHaveLength(2);
    // The title, then the deck's words (things' names, counts' labels, the card's name): two model calls, nothing of the player.
    expect(ai.run).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(ai.run.mock.calls[0])).toContain('Pond Hop');
    const words = (ai.run.mock.calls[1]?.[1] as { state?: { text?: string } }).state?.text ?? '';
    expect(words.split('\n')).toEqual(expect.arrayContaining(['Frog', 'Coin', 'Coins', 'Lives', 'The meadow']));
    expect(words).not.toContain('Pond Hop');
    expect(JSON.stringify(ai.run.mock.calls)).not.toMatch(new RegExp(`${USER}|robin_r|s-abcdefghij`));
    expect(lines.join('\n')).not.toMatch(/Pond Hop|Frog|robin_r/);
  });

  it('every starter Studio offers publishes (each wears a pack the index knows)', async () => {
    for (const name of ['run-hop', 'arena-swarm', 'aim-knock', 'beat-tap', 'ask-jump', 'tell-fork', 'dress-frog', 'mixed-frog']) {
      const { readFileSync } = await import('node:fs');
      const raw = JSON.parse(readFileSync(new URL(`../../../packages/deck/fixtures/${name}.json`, import.meta.url), 'utf8')) as Record<string, unknown>;
      delete raw.preview;
      // (Studio's starters leave out the mixed starter's remix credit and the Dress starter's sample "Drawn by you", a key that
      // is not the creator's: `deckFromStarter`.)
      delete raw.remix;
      for (const card of raw.cards as Array<{ options?: Array<{ look: { art: string } }> }>) if (card.options) card.options = card.options.filter((o) => !o.look.art.startsWith('photos/'));
      const { publish } = setup();
      expect((await read(await publish({ game: { ...raw, id: `s-${name.replace(/-/g, '').slice(0, 10)}`, creator: 'robin_r' } }))).body, name).toMatchObject({ verdict: 'live' });
    }
  });

  it('refuses a deck the creator rules refuse (game), before anything opens and before any model', async () => {
    const { publish, supabase, ai } = setup();
    const d = deck();
    const broken: Array<[string, unknown]> = [
      ['a placement of nothing', { ...d, cards: [{ ...d.cards[0], put: [{ of: 'nobody', x: 0, y: 0 }] }] }],
      ['a preview (the server’s media)', { ...d, preview: { clip: 'x.mp4' } }],
      ['a remix whose chain does not end with what it remixed', { ...d, remix: { of: 'fixture-run-hop', chain: [] } }],
      ['a pack slot the pack lacks', frogIn('pack:no-such-slot')],
      ['a pack that does not exist', { ...d, pack: 'no-such-pack' }],
      ['another source', { ...d, source: 'licensed' }],
      ['a game past 64 KB', { ...d, title: 'x'.repeat(70_000) }],
      ['a vertical swipe', { ...d, things: d.things.map((t) => (t.id === 'frog' ? { ...t, control: [{ on: 'vswipe', does: 'jump' }] } : t)) }],
    ];
    for (const [why, game] of broken) expect((await read(await publish({ game }))).body, why).toEqual({ verdict: 'refused', reason: 'game' });
    expect(rpcs(supabase)).toEqual([]);
    expect(ai.run).not.toHaveBeenCalled();
  });

  it('a deck needs the Pages project’s files: without ASSETS it is not configured; an index out of reach is unavailable (nothing opens)', async () => {
    expect((await read(await setup([ACCOUNT], { ASSETS: undefined }).publish({ game: deck() }))).body).toEqual({ error: 'not-configured' });
    const down = setup([ACCOUNT], { ASSETS: fakeAssets({ down: true }) });
    expect(await read(await down.publish({ game: deck() }))).toEqual({ status: 503, body: { error: 'unavailable' } });
    const missing = setup([ACCOUNT], { ASSETS: fakeAssets({ missing: true }) });
    expect((await read(await missing.publish({ game: deck() }))).status).toBe(503);
    expect(rpcs(down.supabase)).toEqual([]);
  });

  describe('pictures', () => {
    it('a picture still on the device is refused (picture) before anything opens', async () => {
      const { publish, supabase } = setup();
      expect((await read(await publish({ game: frogIn('photo:p-abcdefghij') }))).body).toEqual({ verdict: 'refused', reason: 'picture' });
      expect(rpcs(supabase)).toEqual([]);
    });

    it('an adult’s approved photo goes live, weighed by the bucket, the poster screened like a photo', async () => {
      const bytes = webpBytes(256, 256);
      const key = keyOf(bytes, 'webp');
      const { publish, supabase, bucket, ai } = setup();
      await bucket.put(key, bytes);
      supabase.rows.push({ user: USER, key, sha256: key.slice(-69, -5), verdict: 'approved', categories: [] });
      expect((await read(await publish({ game: frogIn(key), poster: posterData() }))).body).toMatchObject({ verdict: 'live' });
      expect(bucket.head).toHaveBeenCalledWith(key);
      expect(ai.run.mock.calls.map((call) => call[0])).toEqual([COMMENT_MODEL, COMMENT_MODEL, PHOTO_MODEL]);
    });

    it('a checked key the bucket lacks, or an unscreened or another player’s picture, is refused (picture)', async () => {
      const bytes = webpBytes(256, 256);
      const key = keyOf(bytes, 'webp');
      const lacking = setup();
      expect((await read(await lacking.publish({ game: frogIn(key) }))).body).toEqual({ verdict: 'refused', reason: 'picture' });
      expect(rpcs(lacking.supabase)).toEqual([]);
      // In the bucket but never approved: SQL refuses it before the model runs.
      const unscreened = setup();
      await unscreened.bucket.put(key, bytes);
      expect((await read(await unscreened.publish({ game: frogIn(key) }))).body).toEqual({ verdict: 'refused', reason: 'picture' });
      expect(unscreened.ai.run).not.toHaveBeenCalled();
      const theirs = `photos/${OTHER}/${'cd'.repeat(32)}.webp`;
      const other = setup();
      await other.bucket.put(theirs, bytes);
      expect((await read(await other.publish({ game: frogIn(theirs) }))).body).toEqual({ verdict: 'refused', reason: 'picture' });
    });

    it('a teen publishes a DRAWING, never a photo; an account without a band no own picture', async () => {
      const d = blankDrawing(32);
      for (let i = 0; i < 40; i += 1) d.pixels[200 + i] = 9;
      const drawing = encodeDrawing(d);
      const drawn = keyOf(drawing);
      const teen = setup([TEEN]);
      await teen.bucket.put(drawn, drawing);
      teen.supabase.rows.push({ user: USER, key: drawn, sha256: drawn.slice(-68, -4), verdict: 'approved', categories: [], drawing: true });
      expect((await read(await teen.publish({ game: frogIn(drawn) }))).body).toMatchObject({ verdict: 'live' });
      expect(teen.bucket.get).toHaveBeenCalledWith(drawn);
      const photo = pngBytes(64, 64);
      const dressed = keyOf(photo);
      const fake = setup([TEEN]);
      await fake.bucket.put(dressed, photo);
      fake.supabase.rows.push({ user: USER, key: dressed, sha256: dressed.slice(-68, -4), verdict: 'approved', categories: [], drawing: true });
      expect((await read(await fake.publish({ game: frogIn(dressed) }))).body).toEqual({ verdict: 'refused', reason: 'picture' });
      expect(rpcs(fake.supabase)).toEqual([]);
      const nobody = setup([{ id: USER, band: null, handle: 'x_y' }]);
      await nobody.bucket.put(drawn, drawing);
      expect((await read(await nobody.publish({ game: frogIn(drawn) }))).body).toEqual({ verdict: 'refused', reason: 'picture' });
    });

    it('a Lite game opened in Studio keeps its library art: weighed by the library index; a library path it lacks is refused (picture)', async () => {
      const { publish, assets } = setup();
      expect((await read(await publish({ game: frogIn('/library/runner/runner/neon.svg') }))).body).toMatchObject({ verdict: 'live' });
      expect(assets.fetch.mock.calls.map((call) => new URL((call[0] as Request).url).pathname)).toEqual(['/packs/packs.json', '/library/library.json']);
      for (const art of ['/library/runner/runner/nowhere.svg', 'assets/frog.png']) expect((await read(await setup().publish({ game: frogIn(art) }))).body, art).toEqual({ verdict: 'refused', reason: 'picture' });
    });

    it('the whole game weighs at most 6 MB: the pack, the JSON and the own pictures by the bucket’s sizes (game)', async () => {
      const { publish, supabase, bucket } = setup();
      const keys: string[] = [];
      for (let i = 0; i < 6; i += 1) {
        const bytes = new Uint8Array(1024 * 1024 + i);
        const key = keyOf(bytes, 'webp');
        await bucket.put(key, bytes);
        supabase.rows.push({ user: USER, key, sha256: key.slice(-69, -5), verdict: 'approved', categories: [] });
        keys.push(key);
      }
      const d = deck();
      // Four of the six pictures (4 MB) and the pack pass; all six with the pack do not.
      const light = { ...d, things: d.things.map((t, i) => ({ ...t, look: { ...(t.look as object), art: keys[i] } })) };
      expect((await read(await publish({ game: light }))).body).toMatchObject({ verdict: 'live' });
      const more = { ...light, things: [...light.things, { id: 'rock', name: 'Rock', look: { art: keys[4], size: 'small' }, body: { is: 'still' } }, { id: 'reed', name: 'Reed', look: { art: keys[5], size: 'small' }, body: { is: 'still' } }] };
      expect((await read(await publish({ game: { ...more, id: 's-bcdefghijk' } }))).body).toEqual({ verdict: 'refused', reason: 'game' });
    });
  });

  describe('names and words', () => {
    it('another game’s name in the title (title) or a thing’s name (words) is refused, naming it, with no model call; the attempt closes refused', async () => {
      const titled = setup();
      const answer = await read(await titled.publish({ game: deck({ title: 'Flappy Bird 2' }) }));
      expect(answer.body).toEqual({ verdict: 'refused', reason: 'title', names: [{ name: 'Flappy Bird', kind: 'game', field: 'title', message: 'Flappy Bird is the name of a game by .GEARS: pick your own name.' }] });
      expect(titled.ai.run).not.toHaveBeenCalled();
      expect(rpcs(titled.supabase)).toEqual(['/rest/v1/rpc/open_publish', '/rest/v1/rpc/close_publish']);
      expect(titled.supabase.publishes[0]).toMatchObject({ verdict: 'refused', reason: 'title' });
      expect(titled.lines).toEqual([JSON.stringify({ publish: 'names', field: 'title', names: ['Flappy Bird'] })]);
      const thing = setup();
      const d = deck();
      const named = { ...d, things: d.things.map((t) => (t.id === 'frog' ? { ...t, name: 'Mighty Eagle' } : t)) };
      expect((await read(await thing.publish({ game: named }))).body).toMatchObject({ verdict: 'refused', reason: 'words', names: [{ name: 'Mighty Eagle', kind: 'character', field: 'words' }] });
    });

    it('a said line and a rule card’s line reach the filter (the word list refuses without a model; a sentence may name a game)', async () => {
      const d = deck();
      const card = d.cards[0] as Record<string, unknown>;
      const said = (line: string) => ({ ...d, cards: [{ ...card, moments: [...((card.moments as unknown[]) ?? []), { when: { on: 'start' }, then: { do: 'say', line } }] }] });
      const rude = setup();
      expect((await read(await rude.publish({ game: said('add me on snapchat') }))).body).toEqual({ verdict: 'refused', reason: 'words' });
      expect(rude.ai.run).not.toHaveBeenCalled();
      expect(rude.supabase.publishes[0]).toMatchObject({ verdict: 'refused', reason: 'words' });
      const fine = setup();
      expect((await read(await fine.publish({ game: said('Faster than Mario!') }))).body).toMatchObject({ verdict: 'live' });
      expect(JSON.stringify(fine.ai.run.mock.calls[1])).toContain('Faster than Mario!');
    });
  });

  describe('v2.0 step 22: a remix, every check again', () => {
    const PARENT = { owner: OTHER, status: 'published' as const, creator: 'kofi', title: 'Frog Hop', definition: { ...deck({ id: 's-kofi000001', creator: 'kofi', title: 'Frog Hop' }) } };
    const remixed = (over: Record<string, unknown> = {}) => deck({ id: 's-mira000001', remix: { of: 's-kofi000001', chain: [{ id: 's-kofi000001', creator: 'kofi', title: 'Frog Hop' }] }, ...over });
    const withParent = (parent: Record<string, unknown> = PARENT) => {
      const supabase = fakeSupabase([ACCOUNT], { published: { 's-kofi000001': parent as never } });
      const full = envWith({ AI: scriptedAi(), MEDIA: fakeBucket(), ASSETS: fakeAssets() });
      return { supabase, publish: (fields: unknown) => handlePublish(publishRequest(fields), full, { fetch: supabase.fetch, log: () => undefined }) };
    };

    it('a remix of a published game goes live with its chain of credit, through the same deck branch', async () => {
      const { supabase, publish } = withParent();
      expect((await read(await publish({ game: remixed() }))).body).toMatchObject({ verdict: 'live', id: 's-mira000001' });
      expect(rpcs(supabase)).toEqual(['/rest/v1/rpc/open_publish', '/rest/v1/rpc/close_publish']);
      const opened = supabase.calls.find((c) => c.path === '/rest/v1/rpc/open_publish')?.body as { p_game: { remix: unknown } };
      expect(opened.p_game.remix).toEqual({ of: 's-kofi000001', chain: [{ id: 's-kofi000001', creator: 'kofi', title: 'Frog Hop' }] });
    });

    it('refused as a remix when the parent says no remix, is not up, or the chain is not the parent’s (nothing published)', async () => {
      for (const [why, parent, game] of [
        ['no remix', { ...PARENT, definition: { ...PARENT.definition, noRemix: true } }, remixed()],
        ['taken down', { ...PARENT, status: 'hidden' }, remixed()],
        ['another name in the chain', PARENT, remixed({ remix: { of: 's-kofi000001', chain: [{ id: 's-kofi000001', creator: 'someone', title: 'Frog Hop' }] } })],
        ['a made-up chain before it', PARENT, remixed({ remix: { of: 's-kofi000001', chain: [{ id: 'puff-flyer', creator: 'Swipe And Play', title: 'Puff Flyer' }, { id: 's-kofi000001', creator: 'kofi', title: 'Frog Hop' }] } })],
      ] as Array<[string, Record<string, unknown>, unknown]>) {
        const { supabase, publish } = withParent(parent);
        expect((await read(await publish({ game }))).body, why).toEqual({ verdict: 'refused', reason: 'remix' });
        expect(rpcs(supabase), why).toEqual(['/rest/v1/rpc/open_publish']);
      }
    });

    it('the names check and the text filter run again on what the remix carries; the parent’s own picture is refused', async () => {
      const d = remixed();
      const named = { ...d, things: d.things.map((t) => (t.id === 'frog' ? { ...t, name: 'Mighty Eagle' } : t)) };
      expect((await read(await withParent().publish({ game: named }))).body).toMatchObject({ verdict: 'refused', reason: 'words', names: [{ name: 'Mighty Eagle' }] });
      const card = d.cards[0] as Record<string, unknown>;
      const rude = { ...d, cards: [{ ...card, moments: [...((card.moments as unknown[]) ?? []), { when: { on: 'start' }, then: { do: 'say', line: 'add me on snapchat' } }] }] };
      expect((await read(await withParent().publish({ game: rude }))).body).toEqual({ verdict: 'refused', reason: 'words' });
      // kofi's own drawing, carried over by hand (Studio swaps it for the pack's): refused before anything opens.
      const kofis = { ...d, things: d.things.map((t) => (t.id === 'frog' ? { ...t, look: { ...(t.look as object), art: `photos/${OTHER}/${'ab'.repeat(32)}.png` } } : t)) };
      const drawn = withParent();
      expect((await read(await drawn.publish({ game: kofis }))).body).toEqual({ verdict: 'refused', reason: 'picture' });
      expect(rpcs(drawn.supabase)).toEqual([]);
    });
  });
});
