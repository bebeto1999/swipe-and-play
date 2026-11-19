import { inflateRawSync, deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  SUBMISSION_MAX_BYTES,
  SUBMISSION_ZIP_LIMITS,
  ZIP_PROBLEM_WORDS,
  inspectZip,
  isSubmissionStatus,
  storedZip,
  submissionFieldIssues,
  submissionKey,
  submissionKeyParts,
  type SubmissionFields,
} from './submissions';

const USER = '0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab';
const SHA = 'ab'.repeat(32);
const fields = (over: Partial<SubmissionFields> = {}): SubmissionFields => ({ title: 'Lantern Leap', moods: ['quick-reflex'], length: 'short', category: 'runner', note: '', rights: true, rules: true, ...over });
const build = (extra: ReadonlyArray<readonly [string, string]> = []) => storedZip([['index.html', '<!doctype html><title>x</title>'], ['game.js', 'SAP.ready()'], ...extra]);

describe('submission keys (step 41)', () => {
  it('is submissions/<user>/<sha256>.zip, and nothing else parses', () => {
    expect(submissionKey(USER, SHA)).toBe(`submissions/${USER}/${SHA}.zip`);
    expect(submissionKeyParts(submissionKey(USER, SHA))).toEqual({ user: USER, sha256: SHA });
    for (const key of [`photos/${USER}/${SHA}.png`, `submissions/${USER}/${SHA}.zip.exe`, `submissions/${USER}/../${SHA}.zip`, `submissions/x/${SHA}.zip`, 42]) expect(submissionKeyParts(key), String(key)).toBeNull();
  });

  it('has four statuses a sender sees', () => {
    expect(['review', 'checked', 'published', 'rejected'].every(isSubmissionStatus)).toBe(true);
    expect(isSubmissionStatus('uploading')).toBe(false);
  });
});

describe('the fields (step 41)', () => {
  it('takes a filled form', () => {
    expect(submissionFieldIssues(fields())).toEqual({});
    expect(submissionFieldIssues(fields({ moods: ['chill', 'aim', 'silly'], length: 'medium', category: 'physics', note: 'x'.repeat(500) }))).toEqual({});
  });

  it('says what is missing or wrong, field by field, in plain words', () => {
    const issues = submissionFieldIssues({ title: '  ', moods: [], length: '', category: 'shooter', note: 'x'.repeat(501), rights: false, rules: false });
    expect(Object.keys(issues).sort()).toEqual(['category', 'length', 'moods', 'note', 'rights', 'rules', 'title']);
    expect(issues.title).toBe('Give your game a title.');
    expect(issues.moods).toBe('Pick one to three moods.');
    expect(submissionFieldIssues(fields({ title: 'x'.repeat(61) })).title).toBe('Keep the title to 60 characters.');
    expect(submissionFieldIssues(fields({ moods: ['chill', 'chill'] })).moods).toBe('Pick one to three moods.');
    expect(submissionFieldIssues(fields({ moods: ['chill', 'aim', 'silly', 'rhythm'] })).moods).toBeDefined();
    expect(submissionFieldIssues(fields({ moods: ['spooky'] })).moods).toBe('Pick moods from the list.');
  });
});

describe('inspectZip (step 41: the upload’s floor, no unpacking)', () => {
  it('takes a build with index.html at the top, or inside one wrapping folder', () => {
    expect(inspectZip(build())).toEqual({ ok: true, files: 2, unpackedBytes: 42, entry: 'index.html' });
    const wrapped = storedZip([['lantern/', ''], ['lantern/index.html', 'x'], ['lantern/Build/game.wasm', 'w']]);
    expect(inspectZip(wrapped)).toMatchObject({ ok: true, files: 2, entry: 'lantern/index.html' });
  });

  it('reads a deflated zip the way the checker does (sizes from the directory)', () => {
    // The node:zlib round trip only proves the fixture; inspectZip never inflates.
    const data = new TextEncoder().encode('<!doctype html>'.repeat(20));
    const zip = storedZip([['index.html', data]]);
    expect(inflateRawSync(deflateRawSync(data)).length).toBe(data.length);
    expect(inspectZip(zip)).toMatchObject({ ok: true, unpackedBytes: data.length });
  });

  it('refuses what is not a zip, an empty file and one over 15 MB before reading it', () => {
    expect(inspectZip(new Uint8Array())).toEqual({ ok: false, problem: 'empty' });
    expect(inspectZip(new TextEncoder().encode('<!doctype html> not a zip at all, just a page'))).toMatchObject({ ok: false, problem: 'not-a-zip' });
    expect(inspectZip(new Uint8Array(SUBMISSION_MAX_BYTES + 1))).toMatchObject({ ok: false, problem: 'too-big' });
    const truncated = build().subarray(0, 60);
    expect(inspectZip(truncated)).toMatchObject({ ok: false, problem: 'not-a-zip' });
  });

  it('refuses a path that climbs out, a password, an unknown compression and a damaged directory', () => {
    for (const name of ['../evil.js', '/etc/passwd', 'C:/x.js', 'a/../../b.js']) expect(inspectZip(build([[name, 'x']])), name).toMatchObject({ ok: false, problem: 'unsafe-path' });
    const zip = build();
    const view = new DataView(zip.buffer);
    const central = zip.length - 22 - (46 + 'index.html'.length + 46 + 'game.js'.length);
    const encrypted = zip.slice();
    new DataView(encrypted.buffer).setUint16(central + 8, 1, true);
    expect(inspectZip(encrypted)).toMatchObject({ ok: false, problem: 'encrypted' });
    const lzma = zip.slice();
    new DataView(lzma.buffer).setUint16(central + 10, 14, true);
    expect(inspectZip(lzma)).toMatchObject({ ok: false, problem: 'method' });
    const damaged = zip.slice();
    new DataView(damaged.buffer).setUint32(view.getUint32(zip.length - 6, true), 0, true);
    expect(inspectZip(damaged)).toMatchObject({ ok: false, problem: 'damaged' });
  });

  it('holds the checker’s limits: files, one file’s and the total unpacked size', () => {
    const zip = build();
    const central = zip.length - 22 - (46 + 'index.html'.length + 46 + 'game.js'.length);
    const huge = zip.slice();
    new DataView(huge.buffer).setUint32(central + 24, SUBMISSION_ZIP_LIMITS.maxEntryBytes + 1, true);
    expect(inspectZip(huge)).toMatchObject({ ok: false, problem: 'too-large-unpacked' });
    expect(inspectZip(build([['a.js', 'x'], ['b.js', 'x']]), { maxEntries: 3, maxEntryBytes: 1e6, maxTotalBytes: 1e6 })).toMatchObject({ ok: false, problem: 'too-many-files' });
    expect(inspectZip(build(), { maxEntries: 10, maxEntryBytes: 1e6, maxTotalBytes: 40 })).toMatchObject({ ok: false, problem: 'too-large-unpacked' });
  });

  it('wants an index.html, and names a native app as such', () => {
    expect(inspectZip(storedZip([['game.html', 'x'], ['game.js', 'x']]))).toEqual({ ok: false, problem: 'no-index' });
    expect(inspectZip(storedZip([['a/index.html', 'x'], ['b/index.html', 'x']]))).toEqual({ ok: false, problem: 'no-index' });
    expect(inspectZip(storedZip([['MyGame.exe', 'MZ'], ['UnityPlayer.dll', 'x']]))).toEqual({ ok: false, problem: 'native', detail: 'MyGame.exe' });
    expect(inspectZip(storedZip([['game/project.godot', 'x']]))).toMatchObject({ ok: false, problem: 'native' });
    // With an index.html it is a web build, whatever else it carries.
    expect(inspectZip(storedZip([['index.html', 'x'], ['tools/setup.exe', 'MZ']]))).toMatchObject({ ok: true });
  });

  it('has words for every problem', () => {
    for (const words of Object.values(ZIP_PROBLEM_WORDS)) expect(words).toMatch(/^[A-Z].*\.$/);
  });
});
