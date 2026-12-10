import { describe, expect, it, vi } from 'vitest';
import { TEASERS_PATH, teaserPath } from '@sap/shared/teasers';
import { HOME_TEASERS_RPC, MY_TEASER_STATUS_RPC, teaserForm, teaserPostProblemText, teasersSourceOf, type TeaserUpload } from './teaserSource';

const ID = '11111111-2222-4333-8444-555555555555';
const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const key = (ext: string) => `teasers/${USER}/${ID}.0123abcd.${ext}`;

const upload = (extra: Partial<TeaserUpload> = {}): TeaserUpload => ({
  game: 'sg-meldrop',
  sticker: 'new-game',
  music: 'chill',
  clip: new Blob(['clip'], { type: 'video/webm' }),
  clipMs: 12_345.6,
  ...extra,
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('the teasers’ calls (Part 2)', () => {
  it('sends only the fields the function reads; a face with its corner, mirror and consent', () => {
    const plain = teaserForm(upload({ sticker: null, music: null }));
    expect([...plain.keys()].sort()).toEqual(['clip', 'clipMs', 'game', 'music', 'sticker']);
    expect(plain.get('sticker')).toBe('');
    expect(plain.get('music')).toBe('');
    expect(plain.get('clipMs')).toBe('12346');
    expect((plain.get('clip') as File).name).toBe('clip.webm');
    const faced = teaserForm(upload({ face: { blob: new Blob(['f'], { type: 'video/mp4' }), ms: 9000, corner: 'top-right', mirror: true } }));
    expect(faced.get('corner')).toBe('top-right');
    expect(faced.get('mirror')).toBe('yes');
    expect(faced.get('consent')).toBe('yes');
    expect(faced.get('faceMs')).toBe('9000');
    expect((faced.get('face') as File).name).toBe('face.mp4');
  });

  it('reads the circles and the status through their RPCs; a failure is null', async () => {
    const rpc = vi.fn(async (fn: string) => {
      if (fn === HOME_TEASERS_RPC) {
        return {
          mine: [],
          creators: [
            {
              person: { handle: 'ana', avatar: 'a1', adult: false, photo: 'photos/x.webp', name: 'Ana' },
              followed: true,
              rising: false,
              teasers: [{ id: ID, game: 'sg-meldrop', title: 'Meldrop', sticker: 'beat-my-score', best: 1535, video: key('mp4'), poster: key('webp'), face: false, at: '2026-12-10T10:00:00Z', until: '2026-12-11T10:00:00Z' }],
            },
          ],
        };
      }
      if (fn === MY_TEASER_STATUS_RPC) return { can: true, adult: true, today: 1, limit: 3, games: [{ id: 'sg-meldrop', title: 'Meldrop' }], recent: [] };
      throw new Error('no');
    });
    const source = teasersSourceOf({ rpc, token: async () => 'token' });
    const home = await source.home();
    expect(home?.creators[0]?.person.photo, 'never a teen’s photo').toBeNull();
    expect(home?.creators[0]?.teasers[0]?.best).toBe(1535);
    const status = await source.status();
    expect(status).toMatchObject({ can: true, today: 1, limit: 3 });
    const broken = teasersSourceOf({ rpc: async () => Promise.reject(new Error('down')), token: async () => null });
    expect(await broken.home()).toBeNull();
    expect(await broken.status()).toBeNull();
  });

  it('posts with the session as a bearer and reads the answer; refusals keep their code', async () => {
    const fetchImpl = vi.fn(async () => json(202, { teaser: { id: ID, status: 'queued' } }));
    const source = teasersSourceOf({ rpc: async () => null, token: async () => 'token', fetchImpl });
    expect(await source.post(upload())).toEqual({ ok: true, id: ID, status: 'queued' });
    const [path, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe(TEASERS_PATH);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer token');
    const limited = teasersSourceOf({ rpc: async () => null, token: async () => 'token', fetchImpl: async () => json(429, { error: 'limit' }) });
    expect(await limited.post(upload())).toEqual({ ok: false, error: 'limit' });
    const signedOut = teasersSourceOf({ rpc: async () => null, token: async () => null, fetchImpl });
    expect(await signedOut.post(upload())).toEqual({ ok: false, error: 'session' });
    const down = teasersSourceOf({ rpc: async () => null, token: async () => 'token', fetchImpl: async () => Promise.reject(new Error('offline')) });
    expect(await down.post(upload())).toEqual({ ok: false, error: 'unavailable' });
  });

  it('deletes one of the creator’s own by its id only', async () => {
    const fetchImpl = vi.fn(async () => json(200, { deleted: 2 }));
    const source = teasersSourceOf({ rpc: async () => null, token: async () => 'token', fetchImpl });
    expect(await source.remove('not-an-id')).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await source.remove(ID)).toBe(true);
    const [path, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe(teaserPath(ID));
    expect(init.method).toBe('DELETE');
  });

  it('says each refusal calmly', () => {
    expect(teaserPostProblemText('limit')).toMatch(/3 teasers today/);
    expect(teaserPostProblemText('age')).toMatch(/16 and over/);
    expect(teaserPostProblemText('media-length')).toMatch(/Play again/);
    expect(teaserPostProblemText('session')).toMatch(/Sign in/);
    expect(teaserPostProblemText('whatever')).toMatch(/Try again/);
  });
});

describe('suggested and imported teasers (Part 3)', () => {
  it('an import says its source and whether its sound is kept; a run says neither', () => {
    const kept = teaserForm(upload({ clip: new Blob(['clip'], { type: 'video/mp4' }), source: 'import', sound: true }));
    expect(kept.get('source')).toBe('import');
    expect(kept.get('sound')).toBe('yes');
    expect((kept.get('clip') as File).name).toBe('clip.mp4');
    const quiet = teaserForm(upload({ source: 'import', sound: false }));
    expect(quiet.get('sound')).toBe('no');
    const run = teaserForm(upload({ source: 'run', sound: true }));
    expect(run.has('source')).toBe(false);
    expect(run.has('sound')).toBe(false);
  });

  it('reads a suggested creator; never one under 16', async () => {
    const teaser = { id: ID, game: 'sg-meldrop', title: 'Meldrop', sticker: null, video: key('mp4'), poster: key('webp'), face: false, at: '2026-12-10T10:00:00Z', until: '2026-12-11T10:00:00Z' };
    const source = teasersSourceOf({
      rpc: async () => ({
        mine: [],
        creators: [
          { person: { handle: 'ada', adult: true }, followed: false, rising: false, suggested: true, teasers: [teaser] },
          { person: { handle: 'tia', adult: false }, followed: false, rising: false, suggested: true, teasers: [teaser] },
        ],
      }),
      token: async () => 'token',
    });
    const home = await source.home();
    expect(home?.creators.map((c) => [c.person.handle, c.suggested])).toEqual([['ada', true]]);
  });

  it('an imported video that could not be sent: try another one', () => {
    expect(teaserPostProblemText('media-type', 'import')).toBe('This video could not be sent. Try another one.');
    expect(teaserPostProblemText('too-big', 'import')).toMatch(/another one/);
    expect(teaserPostProblemText('media-type')).toMatch(/Play again/);
  });
});
