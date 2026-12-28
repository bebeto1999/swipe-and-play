import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SUBMISSION_NOTE_MAX, storedZip } from '@sap/shared';
import { PREVIEW_MUSIC } from '@sap/shared/preview';
import { FR } from '../i18n/fr';
import { NOTE_TYPED_MAX, REMOVED_REASON, STATUS_WORDS, noteWithSong, SUBMIT_COPY, SUBMIT_RULES, createSubmissionsApi, fileIssue, formIssues, parseSubmissionRows, refusalWords, submissionLine, submitAccess, type SubmissionForm, type SubmissionItem } from './submissions';

// Step 41: the Submit a game page's client and checks, in jsdom with the function faked behind `fetch`.
const ZIP = storedZip([['index.html', '<!doctype html>'], ['game.js', 'SAP.ready()']]);
const zipFile = (bytes: Uint8Array = ZIP, name = 'lantern-leap.zip') => new File([bytes as Uint8Array<ArrayBuffer>], name, { type: 'application/zip' });
const form = (over: Partial<SubmissionForm> = {}): SubmissionForm => ({ title: 'Lantern Leap', moods: ['aim'], length: 'short', category: 'runner', note: '', rights: true, rules: true, file: zipFile(), ...over });
const ROW = { kind: 'build', id: '3', title: 'Lantern Leap', status: 'review', reason: null, verdict: null, game: null, created_at: '2026-11-19T10:00:00Z', updated_at: '2026-11-19T10:00:00Z' };

function server(status: number, body: unknown) {
  return vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
}

describe('who may upload (step 41)', () => {
  it('a signed-in account of 16 and over; a guest is asked to sign in; a teen keeps the list only', () => {
    expect(submitAccess({ kind: 'account', id: 'a', band: 'adult' })).toBe('allowed');
    expect(submitAccess({ kind: 'account', id: 'a', band: 'teen' })).toBe('teen');
    expect(submitAccess({ kind: 'account', id: 'a' })).toBe('unknown');
    expect(submitAccess({ kind: 'guest' })).toBe('guest');
  });
});

describe('the list (step 41: builds and creator games in one place)', () => {
  it('reads the function’s rows and leaves out a malformed one', () => {
    const items = parseSubmissionRows({ submissions: [ROW, { ...ROW, kind: 'game', id: 'c-1', status: 'rejected', reason: 'Copied art.', verdict: 'fail' }, { ...ROW, status: 'uploading' }, null] });
    expect(items).toEqual([
      { kind: 'build', id: '3', title: 'Lantern Leap', status: 'review', reason: null, verdict: null, game: null, createdAt: ROW.created_at, updatedAt: ROW.updated_at },
      { kind: 'game', id: 'c-1', title: 'Lantern Leap', status: 'rejected', reason: 'Copied art.', verdict: 'fail', game: null, createdAt: ROW.created_at, updatedAt: ROW.updated_at },
    ]);
    expect(() => parseSubmissionRows({})).toThrow();
  });

  it('keeps a game its creator hid from players (2026-12-28), and says who can see it', () => {
    const [hidden, ...more] = parseSubmissionRows({ submissions: [{ ...ROW, kind: 'game', id: 'c-1', status: 'private' }, { ...ROW, status: 'private' }] });
    expect(more).toEqual([]); // an uploaded build has no such state
    expect(hidden).toMatchObject({ kind: 'game', id: 'c-1', status: 'private' });
    expect(STATUS_WORDS.private).toBe('Hidden');
    expect(submissionLine(hidden!)).toBe('Made in Create. Only you can see it, until you show it again.');
  });

  it('has the French of the reason the database writes for a game taken down without one', () => {
    const sql = readFileSync(join(import.meta.dirname, '../../../../supabase/migrations/20261119020000_submissions.sql'), 'utf8');
    expect(sql).toContain(`), '${REMOVED_REASON}'), 200)`);
    expect(FR[REMOVED_REASON]).toBe('Retiré par la vérification.');
  });

  it('says what each one is and what happened', () => {
    const item = (over: Partial<SubmissionItem>): SubmissionItem => ({ kind: 'build', id: '1', title: 't', status: 'review', reason: null, verdict: null, game: null, createdAt: '', updatedAt: '', ...over });
    expect(submissionLine(item({}))).toBe('Uploaded build. Waiting for the checks and the review.');
    expect(submissionLine(item({ kind: 'game', status: 'published' }))).toBe('Made in Create. Live for players.');
    expect(submissionLine(item({ status: 'checked', verdict: 'pass' }))).toContain('passed the checks');
    expect(submissionLine(item({ status: 'checked', verdict: 'fail' }))).toContain('didn’t pass every check');
    expect(submissionLine(item({ status: 'rejected', reason: 'It loads fonts from another site.' }))).toBe('Uploaded build. It loads fonts from another site.');
  });

  it('asks with the player’s token; no session, no request', async () => {
    const fetchImpl = server(200, { submissions: [ROW] });
    const api = createSubmissionsApi({ token: async () => 'tok', fetch: fetchImpl as unknown as typeof fetch });
    expect(await api.list()).toHaveLength(1);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/submissions');
    expect((fetchImpl.mock.calls[0]?.[1]?.headers as Record<string, string>).authorization).toBe('Bearer tok');
    const none = createSubmissionsApi({ token: async () => null, fetch: fetchImpl as unknown as typeof fetch });
    await expect(none.list()).rejects.toThrow(/no session/);
    await expect(createSubmissionsApi({ token: async () => 't', fetch: server(503, { error: 'unavailable' }) as unknown as typeof fetch }).list()).rejects.toThrow(/503/);
  });
});

describe('sending (step 41)', () => {
  it('posts the fields and the zip as a form with the player’s token', async () => {
    const fetchImpl = server(200, { submission: { id: 4, status: 'review', reused: false } });
    const api = createSubmissionsApi({ token: async () => 'tok', fetch: fetchImpl as unknown as typeof fetch });
    expect(noteWithSong('  thanks  ', 'chill'), '2026-12-22: the song goes with the note').toBe('thanks\nPreview song: Chill');
    expect(noteWithSong('', 'chill')).toBe('Preview song: Chill');
    expect(noteWithSong('thanks', '')).toBe('thanks');
    for (const track of PREVIEW_MUSIC) expect(noteWithSong('x'.repeat(NOTE_TYPED_MAX), track.id).length).toBeLessThanOrEqual(SUBMISSION_NOTE_MAX);
    expect(await api.send(form({ moods: ['aim', 'silly'], note: '  thanks  ' }))).toEqual({ outcome: 'sent', id: '4', status: 'review', reused: false });
    const init = fetchImpl.mock.calls[0]?.[1];
    expect(init?.method).toBe('POST');
    const body = init?.body as FormData;
    expect(body.getAll('moods')).toEqual(['aim', 'silly']);
    expect(body.get('note')).toBe('thanks');
    expect(body.get('rights')).toBe('yes');
    expect((body.get('build') as File).name).toBe('lantern-leap.zip');
  });

  it('turns every answer into a state: refused (with its reason), failed (try again), never a throw', async () => {
    const answer = async (status: number, body: unknown) => createSubmissionsApi({ token: async () => 't', fetch: server(status, body) as unknown as typeof fetch }).send(form());
    expect(await answer(429, { error: 'limit' })).toEqual({ outcome: 'refused', reason: 'limit' });
    expect(await answer(422, { error: 'zip', problem: 'no-index' })).toEqual({ outcome: 'refused', reason: 'zip', problem: 'no-index' });
    expect(await answer(422, { error: 'fields', fields: ['title'] })).toEqual({ outcome: 'refused', reason: 'fields', fields: ['title'] });
    expect(await answer(403, { error: 'not-allowed' })).toEqual({ outcome: 'refused', reason: 'not-allowed' });
    expect(await answer(503, { error: 'unavailable' })).toMatchObject({ outcome: 'failed' });
    expect(await answer(200, { nonsense: true })).toMatchObject({ outcome: 'failed' });
    const offline = createSubmissionsApi({ token: async () => 't', fetch: (async () => Promise.reject(new TypeError('offline'))) as unknown as typeof fetch });
    expect(await offline.send(form())).toEqual({ outcome: 'failed', why: 'offline' });
    expect(await createSubmissionsApi({ token: async () => null }).send(form())).toEqual({ outcome: 'refused', reason: 'session' });
  });

  it('words each refusal plainly', () => {
    expect(refusalWords({ outcome: 'refused', reason: 'limit' })).toMatch(/three builds today/);
    expect(refusalWords({ outcome: 'refused', reason: 'zip', problem: 'no-index' })).toMatch(/index\.html/);
    expect(refusalWords({ outcome: 'refused', reason: 'not-allowed' })).toBe(SUBMIT_COPY.guest);
  });
});

describe('the form’s checks (step 41: before anything is sent)', () => {
  it('takes a filled form with a zip of a build', async () => {
    expect(await formIssues(form())).toEqual({});
  });

  it('v2.0 step 9: says which other game’s name the title carries; the rules list says mechanics are free, names are not', async () => {
    expect((await formIssues(form({ title: 'Angry Birds Tower' }))).title).toBe('Angry Birds is the name of a game by Rovio: pick your own name.');
    expect(await formIssues(form({ title: 'Lantern Leap', note: 'Plays a bit like Geometry Dash.' }))).toEqual({});
    expect(SUBMIT_RULES.at(-1)).toMatch(/free to borrow/);
  });

  it('marks each missing field and the file, in plain words', async () => {
    const issues = await formIssues(form({ title: '', moods: [], length: '', category: '', rights: false, rules: false, file: null }));
    expect(Object.keys(issues).sort()).toEqual(['build', 'category', 'length', 'moods', 'rights', 'rules', 'title']);
    expect(issues.build).toBe('Pick the zip of your build.');
  });

  it('reads the zip in the browser: not a zip, too big, no index.html', async () => {
    expect(await fileIssue(zipFile(new TextEncoder().encode('hello'), 'game.zip'))).toMatch(/isn’t a zip/);
    expect(await fileIssue(zipFile(ZIP, 'game.rar'))).toMatch(/isn’t a zip/);
    expect(await fileIssue(zipFile(new Uint8Array(15 * 1024 * 1024 + 1)))).toMatch(/over 15 MB/);
    expect(await fileIssue(zipFile(storedZip([['play.html', 'x']])))).toMatch(/no index\.html/);
    expect(await fileIssue(zipFile(new Uint8Array()))).toBe('That file is empty.');
    expect(await fileIssue(zipFile())).toBeNull();
  });
});
