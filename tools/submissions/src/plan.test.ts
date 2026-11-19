import { describe, expect, it } from 'vitest';
import {
  checkCommand,
  gameIdProblem,
  listLines,
  nextStep,
  packageCommand,
  parseReviewRows,
  pullPlan,
  readReport,
  reasonProblem,
  rejectionFromReport,
  secretHash,
  secretSql,
  suggestGameId,
  withSecret,
  type ReviewRow,
} from './plan';

const USER = '0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab';
const SHA = 'c'.repeat(64);
const NOW = Date.parse('2026-11-19T12:00:00Z');
const row = (over: Partial<ReviewRow> = {}): ReviewRow => ({
  id: 12,
  user_id: USER,
  creator: 'Ana',
  title: 'Lantern Leap',
  moods: ['quick-reflex', 'silly'],
  length: 'short',
  category: 'runner',
  note: 'My first game',
  key: `submissions/${USER}/${SHA}.zip`,
  sha256: SHA,
  bytes: 2_200_000,
  files: 42,
  entry: 'index.html',
  status: 'review',
  verdict: null,
  reason: null,
  game: null,
  created_at: '2026-11-19T09:00:00Z',
  updated_at: '2026-11-19T09:00:00Z',
  checked_at: null,
  decided_at: null,
  ...over,
});
const report = (verdict: string, checks: Array<{ id: string; title?: string; status: string; summary?: string }> = [{ id: 'sandbox', title: 'Sandbox', status: 'pass', summary: 'loads' }]) => ({ tool: 'sap-check', verdict, checks, handleMode: false });

describe('the review list (step 41)', () => {
  it('reads the server’s rows and refuses anything else', () => {
    expect(parseReviewRows([row()])).toHaveLength(1);
    expect(() => parseReviewRows({})).toThrow(/not a list/);
    expect(() => parseReviewRows([{ ...row(), key: `photos/${USER}/${SHA}.png` }])).toThrow(/row 0/);
    expect(() => parseReviewRows([{ ...row(), status: 'uploading' }])).toThrow(/row 0/);
  });

  it('prints each submission with its fields, age and next step, and the counts', () => {
    const lines = listLines([row(), row({ id: 11, status: 'checked', verdict: 'fail' }), row({ id: 10, status: 'rejected', reason: 'Sandbox: an error.', note: null }), row({ id: 9, status: 'published', verdict: 'pass', game: 'lantern-leap' })], NOW);
    expect(lines[0]).toBe('4 submissions: 1 in review, 1 checked, 1 published, 1 rejected');
    const text = lines.join('\n');
    expect(text).toContain('#12  in review  "Lantern Leap" by Ana  (runner, short; Quick reflexes, Silly)');
    expect(text).toContain('2.1 MB, 42 files, starts at index.html; sent 3 h ago by user 0f8c2d3e...');
    expect(text).toContain('note: My first game');
    expect(text).toContain('next: npm run submissions:pull -- 12');
    expect(text).toContain('#11  checked, checker FAIL');
    expect(text).toContain('next: npm run submissions:reject -- 11');
    expect(text).toContain('reason: Sandbox: an error.');
    expect(text).toContain('published as lantern-leap');
    expect(listLines([], NOW)).toEqual(['No submissions yet.']);
  });

  it('has a next step for open submissions only', () => {
    expect(nextStep(row({ status: 'checked', verdict: 'warn' }))).toContain('npm run submissions:publish -- 12 <game id>');
    expect(nextStep(row({ status: 'published', game: 'x' }))).toBe('');
    expect(nextStep(row({ status: 'rejected', reason: 'x' }))).toBe('');
  });
});

describe('pulling and checking a submission (step 41)', () => {
  it('places the zip under sap-submissions/<id>/ (git-ignored), with the checker and packager commands', () => {
    const plan = pullPlan(row());
    expect(plan).toEqual({ dir: 'sap-submissions/12', zip: 'sap-submissions/12/build.zip', meta: 'sap-submissions/12/submission.json', report: 'sap-submissions/12/report.json', key: row().key, sha256: SHA });
    expect(checkCommand(plan, 'lantern-leap')).toBe('npm run sap:check -- sap-submissions/12/build.zip --id lantern-leap --json sap-submissions/12/report.json');
    expect(packageCommand(row({ title: 'Lantern "Leap" $HOME' }), plan, 'lantern-leap')).toBe('npm run sap:package -- sap-submissions/12/build.zip --id lantern-leap --title "Lantern Leap HOME" --creator "Ana" --moods quick-reflex,silly --length short --category runner --to-games');
    expect(() => pullPlan(row({ sha256: 'd'.repeat(64) }))).toThrow(/does not match/);
    expect(() => pullPlan(row({ user_id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d' }))).toThrow(/does not match/);
  });

  it('suggests a catalog id from the title that the catalog does not use', () => {
    expect(suggestGameId('Lantern Leap!', new Set())).toBe('lantern-leap');
    expect(suggestGameId('Lantern Leap', new Set(['lantern-leap', 'lantern-leap-2']))).toBe('lantern-leap-3');
    expect(suggestGameId('2048 Café', new Set())).toBe('game-2048-cafe');
    expect(suggestGameId('Ünïcode ✨ Run', new Set())).toBe('unicode-run');
    expect(suggestGameId('x'.repeat(80), new Set())).toHaveLength(34);
  });

  it('records only a sap-check report, and names the rules that failed', () => {
    expect(readReport(report('pass'))).toEqual({ ok: true, report: report('pass'), failing: [] });
    const failed = readReport(report('fail', [{ id: 'sandbox', title: 'Sandbox', status: 'fail', summary: 'the game hit 1 error in the sandbox' }, { id: 'size', title: 'Size', status: 'pass' }]));
    expect(failed).toMatchObject({ ok: true, failing: ['Sandbox: the game hit 1 error in the sandbox'] });
    expect(readReport({ verdict: 'pass', checks: [] })).toMatchObject({ ok: false, problem: expect.stringContaining('not a sap-check report') });
    expect(readReport({ tool: 'sap-check', checks: [] })).toMatchObject({ ok: false, problem: 'the report has no verdict' });
    expect(readReport([1])).toMatchObject({ ok: false });
    expect(readReport({ ...report('pass'), padding: 'x'.repeat(300 * 1024) })).toMatchObject({ ok: false, problem: 'the report is over 256 KB' });
  });

  it('drafts a rejection the developer can act on, within 200 characters', () => {
    expect(rejectionFromReport(['Sandbox: the game hit 1 error in the sandbox'])).toBe('It did not pass the checker. Sandbox: the game hit 1 error in the sandbox.');
    const long = rejectionFromReport(Array.from({ length: 10 }, (_, i) => `Rule ${i}: a long explanation of what went wrong`));
    expect(long.length).toBeLessThanOrEqual(200);
    expect(long.endsWith('…')).toBe(true);
    expect(rejectionFromReport([])).toBe('');
  });
});

describe('deciding (step 41)', () => {
  it('wants a reason of 1 to 200 characters', () => {
    expect(reasonProblem('  ')).toMatch(/say why/);
    expect(reasonProblem('x'.repeat(201))).toMatch(/200 characters/);
    expect(reasonProblem('Copied art.')).toBeNull();
  });

  it('marks published only under an id the catalog already has', () => {
    const catalog = new Set(['pop-parade', 'lantern-leap']);
    expect(gameIdProblem('lantern-leap', catalog)).toBeNull();
    expect(gameIdProblem('Lantern Leap', catalog)).toMatch(/lower-case/);
    expect(gameIdProblem('lantern-leap-2', catalog)).toMatch(/not in apps\/web\/public\/catalog\/index.json/);
  });
});

describe('the owner’s review secret (step 41)', () => {
  it('is set in the env file without touching the other lines, and only its hash goes to SQL', () => {
    const env = 'R2_BUCKET=swipeandplay-media\nR2_ACCESS_KEY_ID=abc';
    const once = withSecret(env, 's1');
    expect(once.startsWith('R2_BUCKET=swipeandplay-media\nR2_ACCESS_KEY_ID=abc\n# Step 41')).toBe(true);
    expect(once).toMatch(/\nSAP_REVIEW_SECRET=s1\n$/);
    const twice = withSecret(once, 's2');
    expect(twice).toBe(once.replace('SAP_REVIEW_SECRET=s1', 'SAP_REVIEW_SECRET=s2'));
    expect(secretHash('s1')).toMatch(/^[0-9a-f]{64}$/);
    const sql = secretSql(secretHash('s1'), false, '2026-11-19');
    expect(sql).toEqual([`insert into private.review_secrets (hash, note) values ('${secretHash('s1')}', 'npm run submissions:secret 2026-11-19') on conflict (hash) do nothing;`]);
    expect(sql.join('\n')).not.toContain('s1\'');
    expect(secretSql('h', true, 'd')[1]).toBe("delete from private.review_secrets where hash <> 'h';");
  });
});
