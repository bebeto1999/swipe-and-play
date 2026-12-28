import { describe, expect, it, vi } from 'vitest';
import { parseHomePage } from '../home/homeSource';
import { MOMENT_DELETE_TIMEOUT_MS, MOMENT_POST_TIMEOUT_MS, momentForm, momentsSourceOf, parseMoment, parseMomentStatus, postProblemText } from './momentSource';
import { KEEP_BLOCK_LINE, keepBlock, keepCapable, keepSlowed, noteKeepSlow, resetKeepSlowForTests } from './keepClip';

const USER = '11111111-2222-4333-8444-555555555555';
const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const PHOTO = `photos/${USER}/${'a'.repeat(64)}.webp`;
const row = (extra: Record<string, unknown> = {}) => ({
  id: ID,
  game: 'paint-grab',
  title: 'Paint Grab',
  kind: 'record',
  score: 4210,
  caption: "beat @awa's record on Paint Grab",
  video: `moments/${USER}/${ID}.0123abcd.mp4`,
  poster: `moments/${USER}/${ID}.0123abcd.webp`,
  face: true,
  likes: 12,
  shares: 3,
  liked: true,
  mine: false,
  at: '2026-12-10T08:00:00Z',
  player: { handle: 'moussa', avatar: 'star-pink', house: false, adult: true, verified: true, photo: PHOTO, name: 'Moussa' },
  ...extra,
});

describe('part 6: reading moments', () => {
  it('reads a moment field by field', () => {
    const moment = parseMoment(row());
    expect(moment).toMatchObject({ id: ID, game: 'paint-grab', kind: 'record', score: 4210, face: true, likes: 12, shares: 3, liked: true, at: Date.parse('2026-12-10T08:00:00Z') });
    expect(moment?.player).toEqual({ handle: 'moussa', avatar: 'star-pink', house: false, adult: true, verified: true, photo: PHOTO, name: 'Moussa' });
  });

  it('a player under 16: no photo, no name, no counts; a face on their moment does not read at all', () => {
    const teen = { handle: 'kid_k', avatar: 'moon-paper', house: false, adult: false, verified: false, photo: PHOTO, name: 'Kid' };
    const moment = parseMoment(row({ face: false, player: teen }));
    expect(moment?.player).toEqual({ handle: 'kid_k', avatar: 'moon-paper', house: false, adult: false, verified: false });
    expect(moment?.likes).toBeNull();
    expect(moment?.shares).toBeNull();
    expect(parseMoment(row({ face: true, player: teen }))).toBeNull();
  });

  it('drops a moment whose files are not the bucket’s moment keys, or that misses a field', () => {
    expect(parseMoment(row({ video: 'https://evil.example/x.mp4' }))).toBeNull();
    expect(parseMoment(row({ poster: `moments/${USER}/${ID}.0123abcd.mp4` }))).toBeNull();
    expect(parseMoment(row({ kind: 'win' }))).toBeNull();
    expect(parseMoment(row({ id: 'nope' }))).toBeNull();
    expect(parseMoment(row({ caption: '' }))).toBeNull();
    expect(parseMoment(row({ player: { handle: 'X' } }))).toBeNull();
  });

  it('Home’s moment posts read as their moment; a game post still reads as before', () => {
    const page = parseHomePage({ posts: [{ kind: 'game', game: 'h1', why: 'hot' }, { kind: 'moment', why: 'popular', at: '2026-12-10T08:00:00Z', moment: row() }, { kind: 'moment', why: 'followed', moment: { id: 'x' } }], cursor: 'h1:m.x', done: false });
    expect(page?.posts).toHaveLength(2);
    expect(page?.posts[0]).toEqual({ game: 'h1', why: 'hot' });
    expect(page?.posts[1]).toMatchObject({ game: 'paint-grab', why: 'recent', moment: { id: ID } });
  });

  it('my_moment_status: the claim, the day’s count and the recent moments', () => {
    const status = parseMomentStatus({
      today: 1,
      limit: 3,
      claim: { kind: 'crown', caption: "took this week's crown on Paint Grab" },
      recent: [
        { id: ID, game: 'paint-grab', title: 'Paint Grab', status: 'refused', reason: 'words', at: '2026-12-10T08:00:00Z' },
        { id: 'bad', game: 'x', title: 'X', status: 'live', at: '2026-12-10T08:00:00Z' },
        { id: ID, game: 'paint-grab', title: 'Paint Grab', status: 'gone', at: '2026-12-10T08:00:00Z' },
      ],
    });
    expect(status).toEqual({ today: 1, limit: 3, claim: { kind: 'crown', caption: "took this week's crown on Paint Grab" }, recent: [{ id: ID, game: 'paint-grab', title: 'Paint Grab', status: 'refused', reason: 'words', at: Date.parse('2026-12-10T08:00:00Z'), rule: null, atMs: null, score: null }] });
    expect(parseMomentStatus({ today: 0, limit: 3, claim: null, recent: [] })?.claim).toBeNull();
    expect(parseMomentStatus({ limit: 3 })).toBeNull();
  });

  it('my_moment_status: why and where a refused moment was refused (docs/stories.md 2.6), read field by field', () => {
    const row = { id: ID, game: 'paint-grab', title: 'Paint Grab', status: 'refused', reason: 'picture', at: '2026-12-11T08:00:00Z' };
    const status = parseMomentStatus({ today: 0, limit: 3, claim: null, recent: [{ ...row, rule: 'violence', at_ms: 4200, score: 0.62 }, { ...row, rule: 'NOT A RULE!', at_ms: -5, score: 7 }] });
    expect(status?.recent[0]).toMatchObject({ reason: 'picture', rule: 'violence', atMs: 4200, score: 0.62 });
    expect(status?.recent[1]).toMatchObject({ reason: 'picture', rule: null, atMs: null, score: null });
  });
});

describe('part 6: sending a moment', () => {
  const clip = new Blob([new Uint8Array(10)], { type: 'video/webm;codecs=vp8,opus' });
  const face = new Blob([new Uint8Array(10)], { type: 'video/mp4' });

  it('the form has the pieces and the fields the function reads, and nothing about a face without one', () => {
    const plain = momentForm({ game: 'paint-grab', score: 4210, kind: 'best', clip, clipMs: 14_321.6 });
    expect([...plain.keys()].sort()).toEqual(['clip', 'clipMs', 'game', 'kind', 'score']);
    expect(plain.get('clipMs')).toBe('14322');
    expect((plain.get('clip') as File).name).toBe('clip.webm');
    const withFace = momentForm({ game: 'paint-grab', score: 4210, kind: 'best', clip, clipMs: 14_000, face: { blob: face, ms: 9_800, corner: 'bottom-left', mirror: true } });
    expect([...withFace.keys()].sort()).toEqual(['clip', 'clipMs', 'consent', 'corner', 'face', 'faceMs', 'game', 'kind', 'mirror', 'score']);
    expect(withFace.get('consent')).toBe('yes');
    expect((withFace.get('face') as File).name).toBe('face.mp4');
  });

  it('posts with the bearer; reads the answer or the function’s word; no session: nothing sent', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ moment: { id: ID, status: 'queued', kind: 'best', caption: 'new best on Paint Grab: 4,210' } }), { status: 202 }));
    const source = momentsSourceOf({ rpc: async () => null, token: async () => 'token-1', fetchImpl });
    await expect(source.post({ game: 'paint-grab', score: 4210, kind: 'best', clip, clipMs: 14_000 })).resolves.toEqual({ ok: true, id: ID, status: 'queued', caption: 'new best on Paint Grab: 4,210' });
    const [path, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe('/api/moments');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer token-1');
    const refused = momentsSourceOf({ rpc: async () => null, token: async () => 'token-1', fetchImpl: async () => new Response(JSON.stringify({ error: 'limit' }), { status: 429 }) });
    await expect(refused.post({ game: 'paint-grab', score: 4210, kind: 'best', clip, clipMs: 14_000 })).resolves.toEqual({ ok: false, error: 'limit' });
    expect(postProblemText('limit')).toBe('You have shared 3 moments today. Try again tomorrow.');
    const guest = vi.fn();
    const none = momentsSourceOf({ rpc: async () => null, token: async () => null, fetchImpl: guest });
    await expect(none.post({ game: 'paint-grab', score: 4210, kind: 'best', clip, clipMs: 14_000 })).resolves.toEqual({ ok: false, error: 'session' });
    expect(guest).not.toHaveBeenCalled();
  });

  it('an upload has nearly the ten minutes the server gives it; a delete is given up after 20 s, and "not there" is gone', async () => {
    const limits: number[] = [];
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      limits.push(ms);
      return new AbortController().signal;
    });
    try {
      const source = momentsSourceOf({ rpc: async () => null, token: async () => 'token', fetchImpl: async () => new Response('{"error":"not-found"}', { status: 404 }) });
      await source.post({ game: 'paint-grab', score: 4210, kind: 'best', clip, clipMs: 14_000 });
      expect(limits, 'more than the 3 minutes that cut a 20 MB run').toEqual([MOMENT_POST_TIMEOUT_MS]);
      expect(MOMENT_POST_TIMEOUT_MS).toBe(570_000);
      expect(await source.remove(ID), 'a try before did it, its answer was lost').toBe(true);
      expect(limits[1]).toBe(MOMENT_DELETE_TIMEOUT_MS);
      expect(MOMENT_DELETE_TIMEOUT_MS).toBe(20_000);
      const down = momentsSourceOf({ rpc: async () => null, token: async () => 'token', fetchImpl: async () => new Response('{}', { status: 503 }) });
      expect(await down.remove(ID)).toBe(false);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('deletes one moment by its id only; the RPCs answer null on a failure, never a throw', async () => {
    const fetchImpl = vi.fn(async () => new Response('{"deleted":true}', { status: 200 }));
    const rpc = vi.fn(async (fn: string) => {
      if (fn === 'like_moment') return { id: ID, liked: true, likes: 13 };
      throw new Error('down');
    });
    const source = momentsSourceOf({ rpc, token: async () => 'token-1', fetchImpl });
    await expect(source.remove(ID)).resolves.toBe(true);
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe(`/api/moments/${ID}`);
    await expect(source.remove('../photos')).resolves.toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await expect(source.like(ID, true)).resolves.toEqual({ liked: true, likes: 13 });
    expect(rpc).toHaveBeenLastCalledWith('like_moment', { p_id: ID });
    await expect(source.like(ID, false)).resolves.toBeNull();
    expect(rpc).toHaveBeenLastCalledWith('unlike_moment', { p_id: ID });
    await expect(source.status('paint-grab', 4210)).resolves.toBeNull();
    expect(rpc).toHaveBeenLastCalledWith('my_moment_status', { p_game: 'paint-grab', p_score: 4210 });
  });
});

describe('part 6: keeping the last 10 seconds', () => {
  const able = { MediaRecorder: class {}, HTMLCanvasElement: { prototype: { captureStream: () => null } }, navigator: {} };
  it('only where MediaRecorder and captureStream are, and the device has more than 2 GB when it says', () => {
    expect(keepCapable(able)).toBe(true);
    expect(keepCapable({ ...able, navigator: { deviceMemory: 4 } })).toBe(true);
    expect(keepCapable({ ...able, navigator: { deviceMemory: 2 } })).toBe(false);
    expect(keepCapable({ ...able, MediaRecorder: undefined })).toBe(false);
    expect(keepCapable({ ...able, HTMLCanvasElement: { prototype: {} } })).toBe(false);
    expect(keepCapable(undefined)).toBe(false);
  });
  it('never with Save data on', () => {
    expect(keepBlock(true, false)).toBeNull();
    expect(keepBlock(true, true)).toBe('save-data');
    expect(keepBlock(false, false)).toBe('device');
    expect(KEEP_BLOCK_LINE['save-data']).toBe('Off while Save data is on.');
  });
  it('the adaptive stop holds for the app session only (in memory: the next start tries again)', () => {
    resetKeepSlowForTests();
    expect(keepSlowed()).toBe(false);
    noteKeepSlow();
    noteKeepSlow();
    expect(keepSlowed()).toBe(true);
    resetKeepSlowForTests();
    expect(keepSlowed()).toBe(false);
  });
});
