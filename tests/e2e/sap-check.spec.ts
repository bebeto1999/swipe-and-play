import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

// The developer checker (step 40), end to end through its command line: `npm run sap:check` serves a
// build on a local game origin with the deployed headers, frames it sandboxed from a local host page
// and runs it headless on the Pixel 7 profile. On Pop Parade, the reference build rebuilt on the SDK,
// every rule passes and the entry fields it suggests are the catalog's own; on the vertical-drag fixture
// the game is tagged handle mode and nothing fails. The checker starts its own browser and servers (the
// dev servers of this suite are not used).

const ROOT = path.resolve(__dirname, '../..');
const CATALOG = path.join(ROOT, 'apps/web/public/catalog/index.json');

interface Report {
  verdict: 'pass' | 'warn' | 'fail';
  handleMode: boolean;
  checks: Array<{ id: string; status: string; summary: string }>;
  suggested: { id: string; source: string; build: string; handleMode?: true } | null;
  input: { kind: string; sdk?: string | null };
  measured: { readyMs: number | null; firstFrameMs: number | null; transferBytes: number };
}

function check(build: string, id: string, json: string): Promise<{ code: number | null; output: string }> {
  return new Promise((done) => {
    const child = spawn(`npm run sap:check -- "${build}" --id ${id} --json "${json}"`, { cwd: ROOT, shell: true, env: { ...process.env, INIT_CWD: ROOT } });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => void (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => void (output += chunk.toString()));
    child.on('close', (code) => done({ code, output }));
  });
}

test.describe.configure({ timeout: 180_000 });

test('the checker passes Pop Parade, the reference build on the SDK, with the catalog entry fields it already has', async () => {
  const json = test.info().outputPath('pop-parade.json');
  const run = await check('apps/games/public/builds/pop-parade', 'pop-parade', json);
  expect(run.code, run.output).toBe(0);
  const report = JSON.parse(readFileSync(json, 'utf8')) as Report;
  expect(report.checks.filter((c) => c.status !== 'pass'), run.output).toEqual([]);
  expect(report.verdict).toBe('pass');
  expect(report.input).toMatchObject({ kind: 'html5', sdk: '1.0.0' });
  const entry = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: Array<{ id: string; source?: string; build?: string; handleMode?: boolean }> }).games.find((g) => g.id === 'pop-parade');
  expect(report.suggested).toEqual({ id: 'pop-parade', source: entry?.source, build: entry?.build });
  expect(report.handleMode).toBe(entry?.handleMode === true);
  for (const metric of ['readyMs', 'firstFrameMs'] as const) test.info().annotations.push({ type: `sap-check-pop-parade-${metric}`, description: String(report.measured[metric]) });
  test.info().annotations.push({ type: 'sap-check-pop-parade-bytes', description: String(report.measured.transferBytes) });
  expect(run.output).toContain('Verdict: PASS');
});

test('the checker tags a vertical-drag game handle mode instead of failing it', async () => {
  const json = test.info().outputPath('vertical.json');
  const run = await check('tools/sap-check/fixtures/vertical', 'vertical', json);
  expect(run.code, run.output).toBe(0);
  const report = JSON.parse(readFileSync(json, 'utf8')) as Report;
  expect(report.checks.filter((c) => c.status === 'fail'), run.output).toEqual([]);
  expect(report.checks.find((c) => c.id === 'vertical')).toMatchObject({ status: 'warn', summary: expect.stringContaining('handleMode: true') });
  expect(report.verdict).toBe('warn');
  expect(report.handleMode).toBe(true);
  expect(report.suggested).toEqual({ id: 'vertical', source: 'submitted', build: '/builds/vertical/', handleMode: true });
  expect(run.output).toContain('Handle mode: the game needs vertical swipes');
});
