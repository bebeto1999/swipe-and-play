import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { supabaseGameStats } from '../feed/stats';
import { createPublicReader } from '../supabase/reader';
import { createSupabaseStudioGames } from '../supabase/studioGamesSource';
import { loadCatalogIndex } from './catalog';
import { EARLY_KEPT_MS, askEarly, askForFirstCard, earlyFetch } from './early';
import { forgetIndex } from './keptIndex';

// 2026-12-28: the first card's few KB are asked for by the page's first small script, and the app takes those answers.
const CONFIG = { url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_test-key' };
let asked: { url: string; init: RequestInit | undefined }[];
let answer: (url: string) => Promise<Response>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const times = (part: string) => asked.filter((a) => a.url.includes(part)).length;

beforeEach(() => {
  asked = [];
  answer = async (url) => json(url.includes('index.json') ? { games: [] } : url.includes('/rest/') ? [] : {});
  vi.stubGlobal('fetch', (input: unknown, init?: RequestInit) => {
    asked.push({ url: String(input), init });
    return answer(String(input));
  });
  forgetIndex();
});
afterEach(() => vi.unstubAllGlobals());

describe('what the first card needs, asked for early', () => {
  it('the app takes the list, the players’ games and the records that are on their way: nothing is asked twice', async () => {
    askForFirstCard({ config: CONFIG, media: true });
    expect(asked.map((a) => new URL(a.url, 'https://app.test').pathname)).toEqual(['/catalog/index.json', '/catalog/media.json', '/rest/v1/games', '/rest/v1/rpc/game_stats']);
    expect(asked[0]?.init?.cache, 'never a stale list').toBe('no-cache');
    const client = async () => createPublicReader(CONFIG);
    await loadCatalogIndex();
    await expect(createSupabaseStudioGames({ client }).newest(50)).resolves.toEqual([]);
    await supabaseGameStats({ client })().catch(() => undefined);
    // Word for word the address the app's own reader makes, or a first visit would ask twice.
    expect(asked, asked.map((a) => a.url).join('\n')).toHaveLength(4);
    const sent = new Headers(asked[2]?.init?.headers);
    expect([sent.get('apikey'), sent.get('authorization')]).toEqual([CONFIG.key, `Bearer ${CONFIG.key}`]);
    // The next question is a new one.
    await createSupabaseStudioGames({ client }).newest(50);
    expect(times('/rest/v1/games')).toBe(2);
  });

  it('so does the media bucket’s list', async () => {
    vi.resetModules();
    vi.stubEnv('MODE', 'production');
    vi.stubEnv('VITE_MEDIA_BASE', 'https://media.test');
    vi.stubEnv('VITE_MEDIA_OFF', '');
    try {
      (await import('./early')).askEarly('/catalog/media.json');
      await (await import('../media/media')).loadAppMedia();
      expect(times('/catalog/media.json')).toBe(1);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it('a build without a server and without a media bucket asks for the game list alone', () => {
    askForFirstCard({ config: null, media: false });
    expect(asked.map((a) => a.url)).toEqual(['/catalog/index.json']);
  });

  it('an early answer that failed, or that is old, is asked for again; those who ask while it is on its way share it', async () => {
    answer = async () => Promise.reject(new TypeError('Failed to fetch'));
    askEarly('/a.json');
    answer = async () => json({ ok: 1 });
    expect(await (await earlyFetch('/a.json')).json()).toEqual({ ok: 1 });
    expect(times('/a.json')).toBe(2);

    answer = async () => json({}, 503);
    askEarly('/b.json');
    answer = async () => json({ ok: 2 });
    expect((await earlyFetch('/b.json')).status).toBe(200);

    askEarly('/c.json', {}, 0);
    await earlyFetch('/c.json', {}, EARLY_KEPT_MS);
    expect(times('/c.json')).toBe(2);

    askEarly('/d.json');
    const both = await Promise.all([earlyFetch('/d.json'), earlyFetch(new URL('/d.json', window.location.href).href)]);
    expect(await Promise.all(both.map((response) => response.json()))).toEqual([{ ok: 2 }, { ok: 2 }]);
    expect(times('/d.json')).toBe(1);
  });

  it('a reader that left while it was on its way gets no answer', async () => {
    askEarly('/a.json');
    const reader = new AbortController();
    const read = earlyFetch('/a.json', { signal: reader.signal });
    reader.abort();
    await expect(read).rejects.toMatchObject({ name: 'AbortError' });
  });
});
