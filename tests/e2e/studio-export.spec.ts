import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { GAMES_ORIGIN } from './playwright.config';
import { skipWelcome } from './helpers/welcome';
import { readStoredZip } from './helpers/zip';

// v2.0 step 21c (`e2progr`): HTML5 export of a Studio game, on a phone. Studio's "This game" → Export as HTML5 → Make the zip →
// Save the zip downloads `<id>-html5.zip`; the submission rules' own checker (`npm run sap:check`, the deployed game origin's
// headers, sandboxed, Pixel 7) passes it; unzipped, its `index.html` opened from the folder (`file://`) plays: the preview
// under "Tap to play", a tap plays. With `STEP21_SHOTS=<dir>` the screens are saved there.

const ROOT = path.resolve(__dirname, '../..');
const READY_MS = 20_000;
const SHOTS = process.env.STEP21_SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/step21-${name}.png` });
};

interface Report {
  verdict: 'pass' | 'warn' | 'fail';
  handleMode: boolean;
  checks: Array<{ id: string; status: string; summary: string }>;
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

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('Export as HTML5: a zip that passes the submission rules and plays from its unzipped folder', async ({ page, browser }) => {
  test.setTimeout(240_000);
  await page.goto('/?create=1&studio=1&start=run-hop&debug=1');
  await expect(page.getByTestId('studio-world')).toBeVisible({ timeout: READY_MS });
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  expect(page.frames().some((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`))).toBe(true);
  const id = new URL(page.url()).searchParams.get('deck') ?? '';
  await page.getByTestId('studio-game').scrollIntoViewIfNeeded();
  await shot(page, 'export-door');
  await page.getByTestId('studio-export').click();
  const sheet = page.getByTestId('export-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId('export-list')).toContainText('The Jungle pack’s art and sounds');
  await shot(page, 'export-sheet');
  await sheet.getByTestId('export-make').click();
  await expect(sheet.getByTestId('export-made')).toContainText(`${id}-html5.zip`, { timeout: 30_000 });
  await shot(page, 'export-made');
  const [download] = await Promise.all([page.waitForEvent('download'), sheet.getByTestId('export-save').click()]);
  expect(download.suggestedFilename()).toBe(`${id}-html5.zip`);
  const zipPath = test.info().outputPath(`${id}-html5.zip`);
  await download.saveAs(zipPath);

  // The submission rules: the developer checker, as the owner runs it on an upload.
  const json = test.info().outputPath('export-report.json');
  const run = await check(zipPath, id, json);
  const report = JSON.parse(readFileSync(json, 'utf8')) as Report;
  expect(report.checks.filter((c) => c.status === 'fail'), run.output).toEqual([]);
  expect(report.handleMode).toBe(false);
  expect(run.code, run.output).toBe(0);

  // Unzipped, opened from its folder: the preview plays under the sticker, a tap plays.
  const folder = test.info().outputPath('unzipped');
  for (const entry of readStoredZip(readFileSync(zipPath))) {
    const file = path.join(folder, entry.name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, entry.data);
  }
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
  const local = await context.newPage();
  const errors: string[] = [];
  local.on('pageerror', (e) => errors.push(e.message));
  await local.goto(`${pathToFileURL(path.join(folder, id, 'index.html')).href}#debug`);
  await expect(local.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(local.locator('#start')).toBeVisible();
  await expect(local.locator('#start')).toContainText('Tap to play');
  await expect.poll(() => local.evaluate(() => (window as unknown as { __sapRuntime?: () => Record<string, unknown> }).__sapRuntime?.().packArt)).toBe('ready');
  if (SHOTS) await local.screenshot({ path: `${SHOTS}/step21-export-unzipped.png` });
  await local.locator('#start').tap();
  await expect(local.locator('#start')).toBeHidden();
  await expect.poll(() => local.evaluate(() => (window as unknown as { __sapRuntime?: () => Record<string, unknown> }).__sapRuntime?.().mode)).toBe('play');
  await local.waitForTimeout(600);
  if (SHOTS) await local.screenshot({ path: `${SHOTS}/step21-export-unzipped-play.png` });
  expect(errors).toEqual([]);
  await context.close();
});
