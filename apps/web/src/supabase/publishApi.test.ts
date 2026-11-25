import { describe, expect, it, vi } from 'vitest';
import { PUBLISH_PATH, PUBLISH_REASONS } from '@sap/shared';
import { GUEST_PUBLISH_LINE, PUBLISH_REASON_LINES, createPublishSync, readPublishAnswer } from './publishApi';

const GAME = { id: 'c-abcdefghij', template: 'runner', title: 'Ice Dash' };
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('publish for everyone through the web origin’s function (v1.2 step 1)', () => {
  it('sends the game and its poster with the session’s token, and reads live with the poster’s key', async () => {
    const fetch = vi.fn(async () => answer(200, { verdict: 'live', id: GAME.id, creator: 'robin_r', publishedAt: '2026-11-23T12:00:00Z', poster: 'creator/c-abcdefghij/poster.0123abcd.webp' }));
    const sync = createPublishSync({ token: async () => 'token-1', account: async () => true, fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await sync.submit(GAME, { poster: 'data:image/webp;base64,AAAA' })).toEqual({ ok: true, state: 'live', poster: 'creator/c-abcdefghij/poster.0123abcd.webp', publishedAt: '2026-11-23T12:00:00Z' });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(PUBLISH_PATH);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer token-1');
    expect(JSON.parse(String(init.body))).toEqual({ game: GAME, poster: 'data:image/webp;base64,AAAA' });
  });

  it('never sends a guest’s game: it stays in its own feed with the line to sign in', async () => {
    const fetch = vi.fn();
    const sync = createPublishSync({ token: async () => 'token-1', account: async () => false, fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await sync.submit(GAME)).toEqual({ ok: true, state: 'local', message: GUEST_PUBLISH_LINE });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reads every refusal as its calm line, and anything else as a reason to go again later', () => {
    for (const reason of PUBLISH_REASONS.filter((r) => r !== 'account')) {
      expect(readPublishAnswer(200, { verdict: 'refused', reason })).toEqual({ ok: false, reason, message: PUBLISH_REASON_LINES[reason] });
    }
    expect(readPublishAnswer(200, { verdict: 'refused', reason: 'account' })).toEqual({ ok: true, state: 'local', message: GUEST_PUBLISH_LINE });
    expect(readPublishAnswer(200, { verdict: 'refused', reason: 'nonsense' })).toMatchObject({ ok: false, reason: 'game' });
    expect(readPublishAnswer(422, { error: 'fields' })).toMatchObject({ ok: false, reason: 'game' });
    for (const status of [401, 413, 500, 503]) expect(() => readPublishAnswer(status, { error: 'unavailable' })).toThrow();
    expect(() => readPublishAnswer(200, null)).toThrow();
  });

  it('v2.0 step 9: a refusal for another game’s name shows the name’s line in place of the calm reason; a malformed one keeps the reason', () => {
    const line = 'Flappy Bird is the name of a game by .GEARS: pick your own name.';
    expect(readPublishAnswer(200, { verdict: 'refused', reason: 'title', names: [{ name: 'Flappy Bird', kind: 'game', field: 'title', message: line }] })).toEqual({ ok: false, reason: 'title', message: line });
    expect(readPublishAnswer(200, { verdict: 'refused', reason: 'words', names: [{ message: 7 }] })).toEqual({ ok: false, reason: 'words', message: PUBLISH_REASON_LINES.words });
    expect(readPublishAnswer(200, { verdict: 'refused', reason: 'title', names: 'Flappy' })).toEqual({ ok: false, reason: 'title', message: PUBLISH_REASON_LINES.title });
    expect(readPublishAnswer(200, { verdict: 'refused', reason: 'title', names: [{ message: 'x'.repeat(500) }] })).toEqual({ ok: false, reason: 'title', message: PUBLISH_REASON_LINES.title });
  });

  it('rejects without a session, and when the function cannot be reached (the game then waits)', async () => {
    await expect(createPublishSync({ token: async () => null, account: async () => true }).submit(GAME)).rejects.toThrow();
    const offline = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(createPublishSync({ token: async () => 't', account: async () => true, fetch: offline as unknown as typeof globalThis.fetch }).submit(GAME)).rejects.toThrow();
    const busy = vi.fn(async () => answer(503, { error: 'unavailable' }));
    await expect(createPublishSync({ token: async () => 't', account: async () => true, fetch: busy as unknown as typeof globalThis.fetch }).submit(GAME)).rejects.toThrow(/503/);
  });
});
