import { describe, expect, it } from 'vitest';
import { createMediaResolver, isTeaserMediaPath } from './media';
import { MOMENT_MEDIA_RULES } from './moments';
import { PREVIEW_MUSIC } from './preview';
import {
  TEASER_CAPTION_MAX, TEASER_FILE_KEY, TEASER_FORM_FIELDS, TEASER_GAME_STICKERS, TEASER_IMPORT, TEASER_KINDS, TEASER_MEDIA_RULES, TEASER_MUSIC_IDS, TEASER_OPENS_CONSTRAINT, TEASER_OPENS_PER_DAY, TEASER_OUTPUT,
  TEASER_PHOTO_CHECK, TEASER_PHOTO_OUTPUT, TEASER_PHOTO_PIECE, TEASER_PHOTO_RULES, TEASER_REFUSAL_RULES, TEASER_SOURCES, TEASER_STICKER_NAMES, TEASER_STICKERS, TEASER_SUGGEST, TEASER_UPLOAD_ERRORS, TEASER_UPLOAD_MAX_BYTES, TEASERS_PER_DAY,
  normalizeTeaserCaption, parseHomeStories, parseHomeTeasers, parseRefusalDetail, parseStoryRow, parseStoryStatus, parseTeaserFields,
  parseTeaserRow, parseTeaserStatus, reportedTeaser, teaserCaptionProblem, teaserClockText, teaserDroppedText, teaserKindOf, teaserMusicUrl, teaserPhotoFit, teaserPhotoInfo, teaserPhotoProblem, teaserPieceKey,
  teaserPosterKey, teaserRefusalDetailText, teaserRefusedText, teaserReportTarget, teaserScoreText, teaserStickerNeedsGame, teaserStickerText, teaserVideoKey,
} from './teasers';

const USER = '11111111-2222-4333-8444-555555555555';
const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001';
const row = (extra: Record<string, unknown> = {}) => ({
  id: ID, game: 'meldrop', title: 'Meldrop', sticker: 'beat-my-score', best: 1535, face: true, mine: false,
  video: teaserVideoKey(USER, ID, '0123abcd'), poster: teaserPosterKey(USER, ID, '0123abcd'),
  at: '2026-12-10T08:00:00.000Z', until: '2026-12-11T08:00:00.000Z', ...extra,
});

describe('teasers: the contract', () => {
  it('a fixed sticker set (stories: + devlog and behind-the-scenes), the 6 tracks of the preview library, 5 a day that count and 15 uploads at most', () => {
    expect(TEASER_STICKERS).toEqual(['new-game', 'beat-my-score', 'update', 'coming-soon', 'devlog', 'behind-the-scenes']);
    expect(Object.keys(TEASER_STICKER_NAMES)).toEqual([...TEASER_STICKERS]);
    expect([TEASER_STICKER_NAMES.devlog, TEASER_STICKER_NAMES['behind-the-scenes']]).toEqual(['Devlog', 'Behind the scenes']);
    expect(TEASER_GAME_STICKERS).toEqual(['beat-my-score']);
    expect([teaserStickerNeedsGame('beat-my-score'), teaserStickerNeedsGame('devlog'), teaserStickerNeedsGame(null)]).toEqual([true, false, false]);
    expect([TEASER_OPENS_PER_DAY, TEASER_OPENS_CONSTRAINT]).toEqual([15, 'teasers_daily_opens']);
    expect(TEASER_MUSIC_IDS).toEqual(PREVIEW_MUSIC.map((t) => t.id));
    expect(TEASER_MUSIC_IDS).toHaveLength(6);
    expect(TEASERS_PER_DAY).toBe(5);
    expect(teaserMusicUrl('chill')).toBe('/studio/preview-music/chill.mp3');
    expect(teaserMusicUrl('jazz')).toBeNull();
  });

  it('takes the keeper’s clip as moments do, and a face as long as 15 s; the whole under the web server’s 15 MB body', () => {
    expect(TEASER_MEDIA_RULES.clip).toEqual(MOMENT_MEDIA_RULES.clip);
    expect(TEASER_MEDIA_RULES.face.maxMs).toBe(30_500);
    expect(TEASER_UPLOAD_MAX_BYTES).toBeLessThan(29 * 1024 * 1024);
  });

  it('the sticker’s words: "Beat my 1,535" with the best, the name otherwise', () => {
    expect(teaserStickerText('beat-my-score', 1535)).toBe('Beat my 1,535');
    expect(teaserStickerText('beat-my-score', 12.25)).toBe('Beat my 12.3');
    expect(teaserStickerText('beat-my-score', null)).toBe('Beat my score');
    expect(teaserStickerText('new-game', 900)).toBe('New game');
    expect(teaserStickerText('coming-soon', null)).toBe('Coming soon');
    expect(teaserScoreText(4210)).toBe('4,210');
  });

  it('keys: the sealed pieces under reviews/<user>/, the made files under teasers/<user>/', () => {
    expect(teaserPieceKey(USER, ID, 'clip')).toBe(`reviews/${USER}/teasers/${ID}/clip.sealed`);
    expect(TEASER_FILE_KEY.test(teaserVideoKey(USER, ID, '0123abcd'))).toBe(true);
    expect(TEASER_FILE_KEY.test(teaserPosterKey(USER, ID, '0123abcd'))).toBe(true);
    expect(TEASER_FILE_KEY.test(`moments/${USER}/${ID}.0123abcd.mp4`)).toBe(false);
    expect(reportedTeaser(teaserReportTarget(ID))).toBe(ID);
    expect(reportedTeaser(`moment:${ID}`)).toBeNull();
    expect(reportedTeaser('teaser:nope')).toBeNull();
  });

  it('Activity’s lines: refused with the calm reason; past 48 hours, dropped', () => {
    expect(teaserRefusedText('Meldrop', 'picture')).toBe("Your teaser for Meldrop couldn't be used: something in it did not pass the picture check.");
    expect(teaserDroppedText('Meldrop')).toBe("Your teaser for Meldrop was dropped: we couldn't check it within 48 hours.");
  });
});

describe('teasers: the parsers', () => {
  const fields = (values: Record<string, string>) => (name: string) => values[name] ?? null;

  it('reads the upload’s fields strictly: our stickers and tracks or none, a corner, the lengths', () => {
    expect(parseTeaserFields(fields({ game: 'meldrop', sticker: 'update', music: 'retro', corner: 'top-left', mirror: 'yes', consent: 'yes', clipMs: '15000', faceMs: '9800' }))).toEqual({
      game: 'meldrop', sticker: 'update', music: 'retro', corner: 'top-left', mirror: true, consent: true, clipMs: 15000, faceMs: 9800, source: 'run', sound: true, caption: null,
    });
    expect(parseTeaserFields(fields({ game: 'meldrop' }))).toEqual({ game: 'meldrop', sticker: null, music: null, corner: null, mirror: false, consent: false, clipMs: null, faceMs: null, source: 'run', sound: true, caption: null });
    for (const bad of [{ game: '../x' }, { game: 'meldrop', sticker: 'Free text!' }, { game: 'meldrop', music: 'my-song' }, { game: 'meldrop', corner: 'middle' }, { game: 'meldrop', clipMs: 'ten' }, {}]) {
      expect(parseTeaserFields(fields(bad as Record<string, string>)), JSON.stringify(bad)).toBeNull();
    }
  });

  it('Part 3: the clip’s source and its sound; none said: a run with its sound, an import without; a run never drops its sound', () => {
    expect(parseTeaserFields(fields({ game: 'meldrop', source: 'import', sound: 'yes', clipMs: '7000' }))).toMatchObject({ source: 'import', sound: true, clipMs: 7000 });
    expect(parseTeaserFields(fields({ game: 'meldrop', source: 'import', sound: 'no' }))).toMatchObject({ source: 'import', sound: false });
    expect(parseTeaserFields(fields({ game: 'meldrop', source: 'import' }))).toMatchObject({ source: 'import', sound: false });
    expect(parseTeaserFields(fields({ game: 'meldrop', source: 'run', sound: 'yes' }))).toMatchObject({ source: 'run', sound: true });
    expect(parseTeaserFields(fields({ game: 'meldrop', source: '' }))).toMatchObject({ source: 'run', sound: true });
    for (const bad of [{ source: 'camera' }, { source: 'Import' }, { source: 'import', sound: 'maybe' }, { source: 'run', sound: 'no' }, { sound: 'no' }] as Array<Record<string, string>>) {
      expect(parseTeaserFields(fields({ game: 'meldrop', ...bad })), JSON.stringify(bad)).toBeNull();
    }
    expect(TEASER_SOURCES).toEqual(['run', 'import', 'photo']);
  });

  it('Part 3: an import is re-recorded at the teaser’s size, 3 to 15 s, well under the clip piece’s cap', () => {
    expect([TEASER_IMPORT.width, TEASER_IMPORT.height]).toEqual([TEASER_OUTPUT.width, TEASER_OUTPUT.height]);
    expect(TEASER_IMPORT.maxMs).toBe(15_000);
    expect(TEASER_IMPORT.maxMs).toBeLessThanOrEqual(TEASER_OUTPUT.playMs);
    expect(TEASER_IMPORT.minMs).toBeGreaterThanOrEqual(TEASER_MEDIA_RULES.clip.minMs);
    expect(TEASER_IMPORT.maxMs).toBeLessThanOrEqual(TEASER_MEDIA_RULES.clip.maxMs);
    // The asked bit rates over 15 s, with half again for a recorder that overshoots, still fit the clip's cap.
    expect(((TEASER_IMPORT.videoBps + TEASER_IMPORT.audioBps) / 8) * (TEASER_IMPORT.maxMs / 1000) * 1.5).toBeLessThan(TEASER_MEDIA_RULES.clip.maxBytes);
    expect(TEASER_SUGGEST).toEqual({ untilFollows: 5, max: 10, days: 7 });
  });

  it('a row: our keys only, the best only with "Beat my score"', () => {
    expect(parseTeaserRow(row())).toMatchObject({ id: ID, sticker: 'beat-my-score', best: 1535, face: true });
    expect(parseTeaserRow(row({ sticker: 'update' }))?.best).toBeNull();
    expect(parseTeaserRow(row({ sticker: 'shout' }))?.sticker).toBeNull();
    expect(parseTeaserRow(row({ video: 'https://elsewhere.example/x.mp4' }))).toBeNull();
    expect(parseTeaserRow(row({ until: 'soon' }))).toBeNull();
  });

  it('the circles: creators with at least one readable teaser, once each; a teen never with a photo', () => {
    const read = parseHomeTeasers({
      mine: [row({ mine: true })],
      creators: [
        { person: { handle: 'fatima', adult: true, photo: 'photos/x/y.webp', avatar: 'star-pink' }, followed: true, rising: false, teasers: [row()] },
        { person: { handle: 'tia', adult: false, photo: 'photos/t/y.webp', name: 'Tia' }, followed: false, rising: true, teasers: [row()] },
        { person: { handle: 'fatima', adult: true }, teasers: [row()] },
        { person: { handle: 'empty', adult: true }, teasers: [row({ video: null })] },
      ],
    });
    expect(read.mine).toHaveLength(1);
    expect(read.creators.map((c) => c.person.handle)).toEqual(['fatima', 'tia']);
    expect(read.creators[1]?.person).toMatchObject({ adult: false, photo: null, name: null });
    expect(read.creators[1]?.rising).toBe(true);
    expect(read.creators.map((c) => c.suggested)).toEqual([false, false]);
    expect(parseHomeTeasers(null)).toEqual({ mine: [], creators: [] });
  });

  it('Part 3: a suggested creator is marked so; never one under 16 or of an unknown age (the teen rule on this side too)', () => {
    const read = parseHomeTeasers({
      mine: [],
      creators: [
        { person: { handle: 'rio', adult: true }, followed: false, rising: true, suggested: false, teasers: [row()] },
        { person: { handle: 'ada', adult: true }, followed: false, rising: false, suggested: true, teasers: [row()] },
        { person: { handle: 'tia', adult: false }, followed: false, rising: false, suggested: true, teasers: [row()] },
        { person: { handle: 'una' }, followed: false, rising: false, suggested: true, teasers: [row()] },
        { person: { handle: 'eli', adult: true }, followed: false, rising: false, suggested: 'yes', teasers: [row()] },
      ],
    });
    expect(read.creators.map((c) => [c.person.handle, c.suggested])).toEqual([['rio', false], ['ada', true], ['eli', false]]);
  });

  it('the status: may post only with a game; recent rows with a known status', () => {
    expect(parseTeaserStatus({ can: true, adult: true, today: 1, limit: 3, games: [{ id: 'meldrop', title: 'Meldrop' }], recent: [{ id: ID, game: 'meldrop', title: 'Meldrop', status: 'error', reason: 'time', at: '2026-12-10T08:00:00Z' }, { id: 'x', game: 'g', status: 'odd', at: '2026-12-10T08:00:00Z' }] })).toEqual({
      can: true, adult: true, today: 1, limit: 3, games: [{ id: 'meldrop', title: 'Meldrop' }], recent: [{ id: ID, game: 'meldrop', title: 'Meldrop', status: 'error', reason: 'time', at: '2026-12-10T08:00:00Z' }],
    });
    expect(parseTeaserStatus({ can: true, games: [] })?.can).toBe(false);
    expect(parseTeaserStatus('no')).toBeNull();
  });
});

describe('stories (2026-12-11): the contract', () => {
  const fields = (values: Record<string, string>) => (name: string) => values[name] ?? null;
  const key = { video: teaserVideoKey(USER, ID, '0123abcd'), picture: teaserPosterKey(USER, ID, '89abcdef') };

  it('the game is optional for a video or a photo, required for a run and for a score sticker', () => {
    expect(parseTeaserFields(fields({ source: 'import', clipMs: '7000' }))).toMatchObject({ game: null, source: 'import', sound: false });
    expect(parseTeaserFields(fields({ source: 'import', game: '', sticker: 'devlog' }))).toMatchObject({ game: null, sticker: 'devlog' });
    expect(parseTeaserFields(fields({ source: 'photo' }))).toMatchObject({ game: null, source: 'photo', sound: false, music: null });
    expect(parseTeaserFields(fields({ source: 'photo', game: 'meldrop', sticker: 'beat-my-score' }))).toMatchObject({ game: 'meldrop', sticker: 'beat-my-score' });
    // A run is of a game; "Beat my score" is about one.
    expect(parseTeaserFields(fields({}))).toBeNull();
    expect(parseTeaserFields(fields({ source: 'run' }))).toBeNull();
    expect(parseTeaserFields(fields({ source: 'import', sticker: 'beat-my-score' }))).toBeNull();
    expect(parseTeaserFields(fields({ source: 'photo', sticker: 'beat-my-score' }))).toBeNull();
    expect(parseTeaserFields(fields({ source: 'photo', game: '../x' }))).toBeNull();
  });

  it('a photo is one picture: no track, no face fields, no lengths, no sound', () => {
    for (const extra of [{ music: 'chill' }, { corner: 'top-left' }, { clipMs: '5000' }, { faceMs: '5000' }, { sound: 'yes' }, { consent: 'yes' }, { mirror: 'yes' }] as Array<Record<string, string>>) {
      expect(parseTeaserFields(fields({ source: 'photo', ...extra })), JSON.stringify(extra)).toBeNull();
    }
    expect(parseTeaserFields(fields({ source: 'photo', sound: 'no', sticker: 'behind-the-scenes' }))).toMatchObject({ source: 'photo', sound: false, sticker: 'behind-the-scenes' });
    expect(TEASER_PHOTO_PIECE).toBe('photo');
    expect(TEASER_KINDS).toEqual(['video', 'photo']);
    expect([teaserKindOf('run'), teaserKindOf('import'), teaserKindOf('photo')]).toEqual(['video', 'video', 'photo']);
  });

  it('the caption: normalized as a comment is, 80 characters at most (counted after trimming), none when empty', () => {
    expect(TEASER_CAPTION_MAX).toBe(80);
    expect(TEASER_FORM_FIELDS).toContain('caption');
    expect(parseTeaserFields(fields({ game: 'meldrop', caption: '  New   level\nis out  ' }))?.caption).toBe('New level is out');
    expect(parseTeaserFields(fields({ game: 'meldrop', caption: '   ' }))?.caption).toBeNull();
    expect(normalizeTeaserCaption(' a\u200b b ')).toBe('a b');
    expect(teaserCaptionProblem(`  ${'x'.repeat(80)}  `)).toBeNull();
    expect(teaserCaptionProblem('x'.repeat(81))).toBe('long');
    // Code points, as Postgres counts: 80 emoji are 80 characters.
    expect(teaserCaptionProblem('\u{1F3AE}'.repeat(80))).toBeNull();
    // The length is the function's to refuse (its own error), not the parser's.
    expect(parseTeaserFields(fields({ game: 'meldrop', caption: 'x'.repeat(200) }))?.caption).toHaveLength(200);
    for (const error of ['caption', 'caption-long', 'tries']) expect(TEASER_UPLOAD_ERRORS).toContain(error);
  });

  it('reads a photo\u2019s real type and size from its own bytes: JPEG, PNG, WebP; nothing else', () => {
    const jpeg = (w: number, h: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc2, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xda]);
    const png = (w: number, h: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, w >>> 24, (w >> 16) & 255, (w >> 8) & 255, w & 255, h >>> 24, (h >> 16) & 255, (h >> 8) & 255, h & 255, 8, 6, 0, 0, 0, 0, 0, 0, 0]);
    const webpX = (w: number, h: number) => new Uint8Array([0x52, 0x49, 0x46, 0x46, 30, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58, 10, 0, 0, 0, 0x10, 0, 0, 0, (w - 1) & 255, ((w - 1) >> 8) & 255, 0, (h - 1) & 255, ((h - 1) >> 8) & 255, 0, 0, 0]);
    expect(teaserPhotoInfo(jpeg(1920, 1080))).toEqual({ type: 'image/jpeg', width: 1920, height: 1080 });
    expect(teaserPhotoInfo(png(720, 1280))).toEqual({ type: 'image/png', width: 720, height: 1280 });
    expect(teaserPhotoInfo(webpX(1080, 1920))).toEqual({ type: 'image/webp', width: 1080, height: 1920 });
    expect(teaserPhotoInfo(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(teaserPhotoInfo(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBeNull();
    expect(teaserPhotoInfo(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    // The rules: at most 1.5 MB, the longest side at most 1920 (the app downsized it), not a speck.
    expect(TEASER_PHOTO_RULES).toMatchObject({ types: ['image/jpeg', 'image/png', 'image/webp'], maxBytes: 1_572_864, maxSide: 1920 });
    expect(teaserPhotoProblem(jpeg(1920, 1080))).toBeNull();
    expect(teaserPhotoProblem(jpeg(1921, 1080))).toBe('size');
    expect(teaserPhotoProblem(png(20000, 20000))).toBe('size');
    expect(teaserPhotoProblem(png(32, 32))).toBe('size');
    expect(teaserPhotoProblem(new Uint8Array(0))).toBe('empty');
    expect(teaserPhotoProblem(new Uint8Array(TEASER_PHOTO_RULES.maxBytes + 1))).toBe('too-big');
    expect(teaserPhotoProblem(new Uint8Array(64))).toBe('type');
  });

  it('stores a photo inside 1080x1920 (2026-12-15; 720x1280 before): the aspect kept, never cropped, never made bigger', () => {
    expect(TEASER_PHOTO_OUTPUT).toEqual({ maxWidth: 1080, maxHeight: 1920, maxBytes: 716_800 });
    expect(teaserPhotoFit(1080, 1920)).toEqual({ width: 1080, height: 1920 });
    expect(teaserPhotoFit(1920, 1080)).toEqual({ width: 1080, height: 608 });
    expect(teaserPhotoFit(1500, 1500)).toEqual({ width: 1080, height: 1080 });
    expect(teaserPhotoFit(400, 300)).toEqual({ width: 400, height: 300 });
    expect(teaserPhotoFit(900, 2880)).toEqual({ width: 600, height: 1920 });
    // The picture check still sees a copy inside 720x1280, the size it always saw.
    expect(TEASER_PHOTO_CHECK).toEqual({ maxWidth: 720, maxHeight: 1280 });
    expect(teaserPhotoFit(1080, 1920, TEASER_PHOTO_CHECK)).toEqual({ width: 720, height: 1280 });
    expect(teaserPhotoFit(1920, 1080, TEASER_PHOTO_CHECK)).toEqual({ width: 720, height: 405 });
  });

  it('a story row: a video as before, a photo with its picture and no video, the game and the caption optional', () => {
    const video = parseStoryRow({ id: ID, kind: 'video', source: 'import', game: null, title: null, sticker: 'devlog', caption: ' Day 3 of the build ', video: key.video, poster: key.picture, face: true, at: '2026-12-11T08:00:00Z', until: '2026-12-12T08:00:00Z', mine: true });
    expect(video).toEqual({ id: ID, kind: 'video', source: 'import', game: null, title: null, sticker: 'devlog', best: null, caption: 'Day 3 of the build', video: key.video, poster: key.picture, picture: null, face: true, at: '2026-12-11T08:00:00Z', until: '2026-12-12T08:00:00Z', mine: true });
    const photo = parseStoryRow({ id: ID, kind: 'photo', source: 'photo', game: 'meldrop', title: 'Meldrop', sticker: 'beat-my-score', best: 1535, caption: null, video: null, poster: key.picture, picture: key.picture, face: false, at: '2026-12-11T08:00:00Z', until: '2026-12-12T08:00:00Z' });
    expect(photo).toMatchObject({ kind: 'photo', source: 'photo', game: 'meldrop', title: 'Meldrop', best: 1535, video: null, poster: key.picture, picture: key.picture, face: false, mine: false });
    // A row from before stories (no kind, no caption) reads as a video of a run.
    expect(parseStoryRow(row())).toMatchObject({ kind: 'video', source: 'run', game: 'meldrop', caption: null, picture: null, best: 1535 });
    // No Play, no score sticker without a game; a video needs its video; keys are ours only.
    expect(parseStoryRow({ ...row(), game: null })).toMatchObject({ game: null, title: null, sticker: null, best: null });
    expect(parseStoryRow({ ...row(), video: null })).toBeNull();
    expect(parseStoryRow({ ...row(), kind: 'photo', video: null, poster: 'https://elsewhere.example/x.webp' })).toBeNull();
    expect(parseStoryRow({ ...row(), kind: 'photo', video: null, poster: key.video })).toBeNull();
    expect(parseStoryRow({ ...row(), caption: 'x'.repeat(81) })?.caption).toBeNull();
    // The older reader keeps working on the same answer: it drops what it cannot show.
    expect(parseTeaserRow({ ...row(), kind: 'photo', video: null })).toBeNull();
    expect(parseTeaserRow({ ...row(), game: null })).toBeNull();
    expect(parseTeaserRow({ ...row(), kind: 'video', caption: 'hi', source: 'run' })).toMatchObject({ id: ID, game: 'meldrop' });
  });

  it('the circles as stories: the same rules, and never a caption from an author under 16', () => {
    const story = (extra: Record<string, unknown> = {}) => ({ ...row(), kind: 'video', caption: 'hello there', ...extra });
    const read = parseHomeStories({
      mine: [story({ mine: true })],
      creators: [
        { person: { handle: 'fatima', adult: true }, followed: true, rising: false, teasers: [story(), story({ kind: 'photo', video: null, poster: key.picture, game: null })] },
        { person: { handle: 'tia', adult: false }, followed: true, rising: false, teasers: [story()] },
        { person: { handle: 'ada', adult: false }, suggested: true, teasers: [story()] },
        { person: { handle: 'empty', adult: true }, teasers: [story({ video: null })] },
      ],
    });
    expect(read.mine.map((s) => s.caption)).toEqual(['hello there']);
    expect(read.creators.map((c) => [c.person.handle, c.stories.length])).toEqual([['fatima', 2], ['tia', 1]]);
    expect(read.creators[0]?.stories[1]).toMatchObject({ kind: 'photo', game: null, picture: key.picture });
    expect(read.creators[1]?.stories[0]?.caption).toBeNull();
    expect(parseHomeStories(null)).toEqual({ mine: [], creators: [] });
  });

  it('the status as stories: may post without a game; the two counts; a refused one says which rule and where', () => {
    const answer = {
      can: true, adult: true, today: 2, limit: 5, opens: 4, opens_limit: 15, games: [],
      recent: [
        { id: ID, kind: 'video', game: 'meldrop', title: 'Meldrop', caption: null, status: 'refused', reason: 'picture', rule: 'violence', at_ms: 4500, score: 0.62, at: '2026-12-11T08:00:00Z' },
        { id: ID, kind: 'photo', game: null, title: null, caption: 'my desk', status: 'live', reason: null, rule: null, at_ms: null, score: null, at: '2026-12-11T09:00:00Z' },
        { id: 'x', status: 'odd', at: '2026-12-11T08:00:00Z' },
      ],
    };
    expect(parseStoryStatus(answer)).toEqual({
      can: true, adult: true, today: 2, limit: 5, opens: 4, opensLimit: 15, games: [],
      recent: [
        { id: ID, kind: 'video', game: 'meldrop', title: 'Meldrop', caption: null, status: 'refused', reason: 'picture', rule: 'violence', atMs: 4500, score: 0.62, at: '2026-12-11T08:00:00Z' },
        { id: ID, kind: 'photo', game: null, title: null, caption: 'my desk', status: 'live', reason: null, rule: null, atMs: null, score: null, at: '2026-12-11T09:00:00Z' },
      ],
    });
    // The older reader on the same answer: no game of their own, so its maker stays closed; a row without a game is dropped.
    expect(parseTeaserStatus(answer)).toMatchObject({ can: false, today: 2, limit: 5 });
    expect(parseTeaserStatus(answer)?.recent.map((r) => r.game)).toEqual(['meldrop']);
    // An answer from before stories: the old numbers stand in.
    expect(parseStoryStatus({ can: true, today: 1, limit: 3, games: [{ id: 'g', title: 'G' }], recent: [] })).toMatchObject({ can: true, today: 1, limit: 3, opens: 1, opensLimit: 15 });
    expect(parseStoryStatus('no')).toBeNull();
  });

  it('says where a refused story was flagged: "the frame at 0:04"', () => {
    expect(TEASER_REFUSAL_RULES).toEqual(['sexual', 'violence', 'hate', 'child', 'person', 'word', 'email', 'phone']);
    expect(parseRefusalDetail({ rule: 'violence', at_ms: 4500.4, score: 0.62 })).toEqual({ rule: 'violence', atMs: 4500, score: 0.62 });
    expect(parseRefusalDetail({ rule: 'word, email' })).toEqual({ rule: 'word, email', atMs: null, score: null });
    expect(parseRefusalDetail({ rule: '<b>', at_ms: -1, score: 7 })).toEqual({ rule: null, atMs: null, score: null });
    expect(parseRefusalDetail(null)).toEqual({ rule: null, atMs: null, score: null });
    expect([teaserClockText(4500), teaserClockText(0), teaserClockText(14_999), teaserClockText(75_000)]).toEqual(['0:04', '0:00', '0:14', '1:15']);
    expect(teaserRefusalDetailText('picture', { atMs: 4500 })).toBe('The picture check flagged the frame at 0:04.');
    expect(teaserRefusalDetailText('picture', { atMs: null })).toBe('The picture check flagged a frame.');
    expect(teaserRefusalDetailText('picture', { atMs: null }, 'photo')).toBe('The picture check flagged the photo.');
    expect(teaserRefusalDetailText('picture', { rule: 'person', atMs: 4500 })).toBe("The picture check saw a real person at 0:04. Under 16, a story can't show one.");
    expect(teaserRefusalDetailText('picture', { rule: 'person', atMs: null })).toBe("The picture check saw a real person in it. Under 16, a story can't show one.");
    expect(teaserRefusalDetailText('picture', { rule: 'person', atMs: null }, 'photo')).toBe("The picture check saw a real person in the photo. Under 16, a story can't show one.");
    expect(teaserRefusalDetailText('words', null)).toBe('The word check flagged something said in it.');
    expect(teaserRefusalDetailText('time', null)).toBeNull();
  });
});

// Found live on 2026-12-15: the resolver knew photos, creator files and moments, not stories, so a story's video and
// cover were asked from the page's own origin (which answers the app's page) and the viewer showed nothing.
describe('a story file loads from the media bucket', () => {
  const video = teaserVideoKey(USER, ID, '0123abcd');
  const poster = teaserPosterKey(USER, ID, '89abcdef');

  it('the media resolver\'s own copy of the pattern says what TEASER_FILE_KEY says', () => {
    for (const key of [video, poster, `teasers/${USER}/${ID}.0123abcd.mov`, `teasers/${USER}/../${ID}.0123abcd.mp4`, `moments/${USER}/${ID}.0123abcd.mp4`, `reviews/${USER}/teasers/${ID}/clip.sealed`]) {
      expect(isTeaserMediaPath(key)).toBe(TEASER_FILE_KEY.test(key));
    }
    expect(isTeaserMediaPath(video) && isTeaserMediaPath(poster)).toBe(true);
  });

  it('resolves to the media base with no manifest entry, and leaves anything else on the page', () => {
    const resolver = createMediaResolver({ base: 'https://media.example', origin: 'https://play.example', manifest: { version: 1, objects: {} } });
    expect(resolver.resolve(`https://play.example/${video}`)).toBe(`https://media.example/${video}`);
    expect(resolver.resolve(`https://play.example/${poster}`)).toBe(`https://media.example/${poster}`);
    expect(resolver.resolve(`https://play.example/teasers/${USER}/nope.mp4`)).toBe(`https://play.example/teasers/${USER}/nope.mp4`);
    // Without a manifest at all (it has not loaded yet) the base alone is enough, as for a moment.
    const early = createMediaResolver({ base: 'https://media.example', origin: 'https://play.example', manifest: null });
    expect(early.resolve(`https://play.example/${video}`)).toBe(`https://media.example/${video}`);
  });
});
