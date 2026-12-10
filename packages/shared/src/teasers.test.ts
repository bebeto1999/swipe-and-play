import { describe, expect, it } from 'vitest';
import { MOMENT_MEDIA_RULES } from './moments';
import { PREVIEW_MUSIC } from './preview';
import {
  TEASER_FILE_KEY, TEASER_IMPORT, TEASER_MEDIA_RULES, TEASER_MUSIC_IDS, TEASER_OUTPUT, TEASER_SOURCES, TEASER_STICKERS, TEASER_SUGGEST, TEASER_UPLOAD_MAX_BYTES, TEASERS_PER_DAY, parseHomeTeasers, parseTeaserFields,
  parseTeaserRow, parseTeaserStatus, reportedTeaser, teaserDroppedText, teaserMusicUrl, teaserPieceKey, teaserPosterKey, teaserRefusedText,
  teaserReportTarget, teaserScoreText, teaserStickerText, teaserVideoKey,
} from './teasers';

const USER = '11111111-2222-4333-8444-555555555555';
const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001';
const row = (extra: Record<string, unknown> = {}) => ({
  id: ID, game: 'meldrop', title: 'Meldrop', sticker: 'beat-my-score', best: 1535, face: true, mine: false,
  video: teaserVideoKey(USER, ID, '0123abcd'), poster: teaserPosterKey(USER, ID, '0123abcd'),
  at: '2026-12-10T08:00:00.000Z', until: '2026-12-11T08:00:00.000Z', ...extra,
});

describe('teasers: the contract', () => {
  it('a fixed sticker set, the 6 tracks of the preview library, 3 a day', () => {
    expect(TEASER_STICKERS).toEqual(['new-game', 'beat-my-score', 'update', 'coming-soon']);
    expect(TEASER_MUSIC_IDS).toEqual(PREVIEW_MUSIC.map((t) => t.id));
    expect(TEASER_MUSIC_IDS).toHaveLength(6);
    expect(TEASERS_PER_DAY).toBe(3);
    expect(teaserMusicUrl('chill')).toBe('/studio/preview-music/chill.mp3');
    expect(teaserMusicUrl('jazz')).toBeNull();
  });

  it('takes the keeper’s clip as moments do, and a face as long as 15 s; the whole under the web server’s 15 MB body', () => {
    expect(TEASER_MEDIA_RULES.clip).toEqual(MOMENT_MEDIA_RULES.clip);
    expect(TEASER_MEDIA_RULES.face.maxMs).toBe(15_500);
    expect(TEASER_UPLOAD_MAX_BYTES).toBeLessThan(15 * 1024 * 1024);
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
      game: 'meldrop', sticker: 'update', music: 'retro', corner: 'top-left', mirror: true, consent: true, clipMs: 15000, faceMs: 9800, source: 'run', sound: true,
    });
    expect(parseTeaserFields(fields({ game: 'meldrop' }))).toEqual({ game: 'meldrop', sticker: null, music: null, corner: null, mirror: false, consent: false, clipMs: null, faceMs: null, source: 'run', sound: true });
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
    expect(TEASER_SOURCES).toEqual(['run', 'import']);
  });

  it('Part 3: an import is re-recorded at the teaser’s size, 3 to 15 s, well under the clip piece’s cap', () => {
    expect([TEASER_IMPORT.width, TEASER_IMPORT.height]).toEqual([TEASER_OUTPUT.width, TEASER_OUTPUT.height]);
    expect(TEASER_IMPORT.maxMs).toBe(TEASER_OUTPUT.playMs);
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
