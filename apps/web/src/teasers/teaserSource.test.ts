import { describe, expect, it, vi } from 'vitest';
import { TEASER_UPLOAD_ERRORS, TEASERS_PATH, teaserPath } from '@sap/shared/teasers';
import {
  HOME_TEASERS_RPC,
  MY_TEASER_STATUS_RPC,
  STORIES_OF_MAX,
  STORIES_OF_RPC,
  STORY_TRIES_TEXT,
  TEASER_DELETE_TIMEOUT_MS,
  TEASER_POST_TIMEOUT_MS,
  standInTeasers,
  storyLimitReached,
  storyLimitText,
  storyPostProblemText,
  teaserForm,
  teasersSourceOf,
  uploadSource,
  type TeaserUpload,
} from './teaserSource';

const ID = '11111111-2222-4333-8444-555555555555';
const PHOTO_ID = '11111111-2222-4333-8444-666666666666';
const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const key = (ext: string, id = ID) => `teasers/${USER}/${id}.0123abcd.${ext}`;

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
      if (fn === MY_TEASER_STATUS_RPC) return { can: true, adult: true, today: 1, limit: 5, opens: 2, opens_limit: 15, games: [{ id: 'sg-meldrop', title: 'Meldrop' }], recent: [] };
      throw new Error('no');
    });
    const source = teasersSourceOf({ rpc, token: async () => 'token' });
    const home = await source.home();
    expect(home?.creators[0]?.person.photo, 'never a teen’s photo').toBeNull();
    expect(home?.creators[0]?.stories[0]).toMatchObject({ kind: 'video', source: 'run', game: 'sg-meldrop', best: 1535, caption: null, picture: null });
    const status = await source.status();
    expect(status).toMatchObject({ can: true, today: 1, limit: 5, opens: 2, opensLimit: 15 });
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

  it('an upload has nearly the ten minutes the server gives it; a delete is given up after 20 s, and "not there" is gone', async () => {
    const limits: number[] = [];
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      limits.push(ms);
      return new AbortController().signal;
    });
    try {
      const source = teasersSourceOf({ rpc: async () => null, token: async () => 'token', fetchImpl: async () => new Response('{"error":"not-found"}', { status: 404 }) });
      await source.post(upload());
      expect(limits, 'more than the 3 minutes that cut a 20 MB run').toEqual([TEASER_POST_TIMEOUT_MS]);
      expect(TEASER_POST_TIMEOUT_MS).toBe(570_000);
      expect(await source.remove(ID), 'a try before did it, its answer was lost').toBe(true);
      expect(limits[1]).toBe(TEASER_DELETE_TIMEOUT_MS);
      expect(TEASER_DELETE_TIMEOUT_MS).toBe(20_000);
      const down = teasersSourceOf({ rpc: async () => null, token: async () => 'token', fetchImpl: async () => new Response('{}', { status: 503 }) });
      expect(await down.remove(ID)).toBe(false);
    } finally {
      vi.restoreAllMocks();
    }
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
});

describe('stories (docs/stories.md, 2026-12-11)', () => {
  it('a video with no game sends no game; a caption goes only when there is one', () => {
    const free = teaserForm(upload({ game: null, source: 'import', sound: false, caption: '  day 3 of my platformer ' }));
    expect(free.has('game')).toBe(false);
    expect(free.get('caption')).toBe('day 3 of my platformer');
    expect(free.get('source')).toBe('import');
    expect(teaserForm(upload({ caption: '   ' })).has('caption')).toBe(false);
    expect(teaserForm(upload({ caption: null })).has('caption')).toBe(false);
  });

  it('a photo: its source and the file `photo`; no track, no length, no sound, no face', () => {
    const photo = new Blob(['jpeg'], { type: 'image/jpeg' });
    const form = teaserForm({ game: null, sticker: 'devlog', music: 'chill', photo, source: 'photo', caption: 'hello', face: { blob: new Blob(['f'], { type: 'video/webm' }), ms: 5000, corner: 'top-left', mirror: true } });
    expect([...form.keys()].sort()).toEqual(['caption', 'photo', 'source', 'sticker']);
    expect(form.get('source')).toBe('photo');
    expect((form.get('photo') as File).name).toBe('photo.jpg');
    expect((form.get('photo') as File).type).toBe('image/jpeg');
    const tagged = teaserForm({ game: 'sg-meldrop', sticker: null, music: null, photo: new Blob(['webp'], { type: 'image/webp' }), source: 'photo' });
    expect(tagged.get('game')).toBe('sg-meldrop');
    expect((tagged.get('photo') as File).name).toBe('photo.webp');
    expect(uploadSource({ photo })).toBe('photo');
    expect(uploadSource({ source: 'import' })).toBe('import');
    expect(uploadSource({})).toBe('run');
  });

  it('reads a photo story and a story with no game; a caption only from 16 and over', async () => {
    const at = { at: '2026-12-11T10:00:00Z', until: '2026-12-12T10:00:00Z' };
    const rows = [
      { id: ID, kind: 'video', source: 'import', game: null, title: null, sticker: 'beat-my-score', best: 12, caption: 'no game here', video: key('mp4'), poster: key('webp'), face: false, ...at },
      { id: PHOTO_ID, kind: 'photo', source: 'photo', game: 'sg-meldrop', title: 'Meldrop', sticker: 'devlog', caption: 'my desk', video: null, poster: key('webp', PHOTO_ID), picture: key('webp', PHOTO_ID), face: true, ...at },
    ];
    const source = teasersSourceOf({
      rpc: async () => ({
        mine: [{ ...rows[1], mine: true }],
        creators: [
          { person: { handle: 'ada', adult: true }, followed: true, rising: false, teasers: rows },
          { person: { handle: 'tia', adult: false }, followed: true, rising: false, teasers: rows },
        ],
      }),
      token: async () => 'token',
    });
    const home = await source.home();
    const [video, photo] = home?.creators[0]?.stories ?? [];
    expect(video).toMatchObject({ kind: 'video', source: 'import', game: null, title: null, caption: 'no game here' });
    expect(video?.sticker, 'a score sticker with no game is not drawn').toBeNull();
    expect(photo).toMatchObject({ kind: 'photo', source: 'photo', game: 'sg-meldrop', title: 'Meldrop', sticker: 'devlog', caption: 'my desk', video: null, picture: key('webp', PHOTO_ID), face: false });
    expect(home?.creators[1]?.stories.map((story) => story.caption), 'never a caption from under 16').toEqual([null, null]);
    expect(home?.mine[0]).toMatchObject({ kind: 'photo', mine: true });
  });

  it('reads the status: the two counts, the handy games, and why a recent one was refused', async () => {
    const source = teasersSourceOf({
      rpc: async () => ({
        can: true,
        adult: false,
        today: 5,
        limit: 5,
        opens: 7,
        opens_limit: 15,
        games: [],
        recent: [
          { id: ID, kind: 'video', game: null, title: null, caption: null, status: 'refused', reason: 'picture', at: '2026-12-11T10:00:00Z', rule: 'violence', at_ms: 4200, score: 0.62 },
          { id: PHOTO_ID, kind: 'photo', game: 'sg-meldrop', title: 'Meldrop', caption: 'my desk', status: 'live', reason: null, at: '2026-12-11T11:00:00Z' },
        ],
      }),
      token: async () => 'token',
    });
    const status = await source.status();
    expect(status).toMatchObject({ can: true, adult: false, today: 5, limit: 5, opens: 7, opensLimit: 15, games: [] });
    expect(status?.recent[0]).toMatchObject({ kind: 'video', game: null, title: null, status: 'refused', reason: 'picture', rule: 'violence', atMs: 4200, score: 0.62 });
    expect(status?.recent[1]).toMatchObject({ kind: 'photo', game: 'sg-meldrop', caption: 'my desk', status: 'live', rule: null, atMs: null });
  });

  it('a caption that did not pass keeps its why', async () => {
    const refused = teasersSourceOf({ rpc: async () => null, token: async () => 'token', fetchImpl: async () => json(422, { error: 'caption', why: 'contact' }) });
    expect(await refused.post(upload({ caption: 'call me' }))).toEqual({ ok: false, error: 'caption', why: 'contact' });
  });

  it('says which daily limit is reached', () => {
    expect(storyLimitReached({ today: 4, limit: 5, opens: 14, opensLimit: 15 })).toBeNull();
    expect(storyLimitReached({ today: 5, limit: 5, opens: 5, opensLimit: 15 })).toBe('limit');
    expect(storyLimitReached({ today: 2, limit: 5, opens: 15, opensLimit: 15 })).toBe('tries');
    expect(storyLimitReached({ today: 5, limit: 5, opens: 15, opensLimit: 15 }), 'the stories that count first').toBe('limit');
    expect(storyLimitReached(null)).toBeNull();
    expect(storyLimitText()).toBe('You have shared 5 stories today.');
    expect(storyLimitText(1)).toBe('You have shared 1 story today.');
    expect(STORY_TRIES_TEXT).toBe('Too many tries today. Come back tomorrow.');
  });

  it('says every refusal of the upload with the contract’s line', () => {
    const lines: Record<string, string> = {
      shape: 'Something went wrong.',
      'media-missing': 'Something went wrong.',
      'media-type': 'This file can’t be used.',
      'media-length': 'The video is too short or too long.',
      'caption-long': 'The caption is too long.',
      session: 'Sign in again to share a story.',
      'not-allowed': 'Stories need an account with a name.',
      age: 'Faces, voices and captions are for 16 and over.',
      'not-found': 'This game can’t be tagged.',
      'too-big': 'The file is too big.',
      caption: 'Some words in the caption aren’t allowed.',
      limit: 'You have shared 5 stories today.',
      tries: 'Too many tries today. Come back tomorrow.',
      unavailable: 'Try again in a moment.',
      'not-configured': 'Try again in a moment.',
      method: 'Something went wrong.',
    };
    for (const error of TEASER_UPLOAD_ERRORS) expect(storyPostProblemText(error), error).toBe(lines[error]);
    expect(storyPostProblemText('caption', { why: 'contact' })).toBe('A caption can’t have links, emails, phone numbers or @names.');
    expect(storyPostProblemText('caption', { why: 'words' })).toBe('Some words in the caption aren’t allowed.');
    expect(storyPostProblemText('limit', { limit: 3 })).toBe('You have shared 3 stories today.');
    expect(storyPostProblemText('whatever')).toBe('Something went wrong.');
  });

  it('the dev stand-in is read by the same parsers, in the database’s keys or the app’s', async () => {
    const at = { at: '2026-12-11T10:00:00Z', until: '2026-12-12T10:00:00Z' };
    const post = vi.fn(async () => ({ ok: false as const, error: 'caption', why: 'words' }));
    const source = standInTeasers({
      home: async () => ({ mine: [], creators: [{ person: { handle: 'ada', adult: true }, followed: false, rising: false, stories: [{ id: PHOTO_ID, kind: 'photo', poster: key('webp', PHOTO_ID), ...at }, { id: 'nope', kind: 'photo', ...at }] }] }),
      status: async () => ({ can: true, adult: true, today: 0, limit: 5, opens: 15, opensLimit: 15, games: [], recent: [{ id: ID, status: 'refused', reason: 'picture', at: at.at, rule: 'person', atMs: 1000 }] }),
      post,
      remove: async () => true,
    });
    const home = await source.home();
    expect(home?.creators[0]?.stories.map((story) => [story.id, story.kind, story.game]), 'a row that does not read is dropped').toEqual([[PHOTO_ID, 'photo', null]]);
    const status = await source.status();
    expect(status).toMatchObject({ opens: 15, opensLimit: 15 });
    expect(status?.recent[0]).toMatchObject({ rule: 'person', atMs: 1000 });
    expect(await source.post(upload())).toEqual({ ok: false, error: 'caption', why: 'words' });
    expect(await source.remove(ID)).toBe(true);
    const broken = standInTeasers({ home: async () => Promise.reject(new Error('x')), status: async () => 'oops', post: async () => Promise.reject(new Error('x')), remove: async () => Promise.reject(new Error('x')) });
    expect(await broken.home()).toBeNull();
    expect(await broken.status()).toBeNull();
    expect(await broken.post(upload())).toEqual({ ok: false, error: 'unavailable' });
    expect(await broken.remove(ID)).toBe(false);
  });

  it('stories everywhere (2026-12-16): the stories of the people asked for, read like Home’s (`stories_of`, 50 at most)', async () => {
    const at = { at: '2026-12-16T10:00:00Z', until: '2026-12-17T10:00:00Z' };
    const rpc = vi.fn(async (_fn: string, _args: Record<string, unknown>) => ({ creators: [{ person: { handle: 'ada', adult: true }, followed: true, rising: false, suggested: false, teasers: [{ id: ID, kind: 'video', video: key('mp4'), poster: key('webp'), ...at, mine: false }] }] }));
    const source = teasersSourceOf({ rpc, token: async () => 'token' });
    const handles = Array.from({ length: STORIES_OF_MAX + 5 }, (_, i) => `p${i}`);
    const read = await source.storiesOf?.(handles);
    expect(rpc).toHaveBeenCalledWith(STORIES_OF_RPC, { p_handles: handles.slice(0, STORIES_OF_MAX) });
    expect(STORIES_OF_RPC).toBe('stories_of');
    expect(read?.map((creator) => [creator.person.handle, creator.followed, creator.stories.map((story) => story.id)])).toEqual([['ada', true, [ID]]]);
    expect(await source.storiesOf?.([])).toEqual([]);
    const down = teasersSourceOf({ rpc: async () => Promise.reject(new Error('no such function')), token: async () => null });
    expect(await down.storiesOf?.(['ada']), 'a database without the read: no rings').toBeNull();
    const standIn = standInTeasers({ home: async () => null, status: async () => null, post: async () => ({ ok: false as const, error: 'unavailable' }), remove: async () => true, storiesOf: async (asked) => ({ creators: asked.includes('ada') ? [{ person: { handle: 'ada', adult: true }, followed: false, rising: false, stories: [{ id: PHOTO_ID, kind: 'photo', poster: key('webp', PHOTO_ID), ...at }] }] : [] }) });
    expect((await standIn.storiesOf?.(['ada']))?.[0]?.stories[0]?.kind).toBe('photo');
    expect(await standIn.storiesOf?.(['bo'])).toEqual([]);
    const without = standInTeasers({ home: async () => null, status: async () => null, post: async () => ({ ok: false as const, error: 'unavailable' }), remove: async () => true });
    expect(await without.storiesOf?.(['ada'])).toBeNull();
  });
});
