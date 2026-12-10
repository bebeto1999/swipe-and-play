// Hallmark's checker over the web app: `npm run lint:design`.
// Builds apps/web, serves the build, runs sloplint (static tier over the sources, render tier over the
// live pages in Playwright's Chromium) with the app scope of design.md, and fails on any FAIL. The render
// tier opens four pages: `/` (a fresh browser: the welcome, step 15), `/?taste=1&order=hand&variant=swipe` (since v1.1 step 5 the feed with the mood card at its top; the mood-and-session screen of step 20 before), `/?g=<first catalog game>&order=hand&variant=swipe`
// (a game link skips the welcome: the feed; `order=hand` keeps the catalog's hand order, step 17, so the
// cards around the first are the same on every run; `variant=swipe` the feed arm of step 18's test) and the
// Home (part 4a: `?home=1&people=seed&counts=seed&order=hand`, the seeded circles and posts; the grid arm's page before), and since
// step 29 `/?saved=1&seed=<first catalog game>&variant=swipe` (the Saved screen with one saved tile), and
// since step 30 `/?profile=1&seed=<first catalog game>&variant=swipe` (the profile with one recorded run and
// its best; since step 31 also a received challenge it beat and a sent one, the Challenges list), and since
// step 31 `/?g=<first catalog game>&c=seed&order=hand&variant=swipe` (the feed whose first card carries a
// friend's challenge: `c=seed` stands for a valid one in these builds only; in production it is a malformed
// token, ignored), and since step 32 `/?settings=1&seed=<first catalog game>&variant=swipe` (Settings with
// that game hidden, so the Unhide list shows a row) and `/?g=<first catalog game>&report=seed&order=hand&variant=swipe`
// (the report sheet open over the first card), and since step 34 `/?g=<first catalog game>&ads=placeholder&ad=seed&order=hand&variant=swipe`
// (the feed opening on a placeholder ad break before its first card; the lint build has no ads unless
// `ads=placeholder` asks) and `/?g=<first catalog game>&ads=placeholder&continue=seed&order=hand&variant=swipe`
// (the first card on its result sticker with the rewarded Continue offer), since v2.0 step 10+ `&tip=play` (the card with no Play
// pill under the first tip) and `&continue=seed&tip=again` (the end state with no Play again or Next under the second), and since step 24 `/?profile=1&seed=<first catalog game>&signin=1&variant=swipe`
// (the Sign in screen over the profile) and, last, `/?profile=1&seed=<first catalog game>&account=seed&variant=swipe` (the profile
// signed in to a stand-in account: its line, Sign out, Delete my data); before that last one, the Create tab's root
// `/?create=1&variant=swipe` (branch app-without-engine, 2026-12-07: the makers' pages, the editor, the photo tool, Studio,
// Lite, the gated catalog's and the remix pages, went with the engine; see HANDOFF.md), and since step 41 `/?create=1&submit=1&account=seed&variant=swipe` (Submit a game: the seeded list and the upload form), and last since v1.1 step 6 `/?g=<first catalog game>&comments=seed&account=seed&order=hand&variant=swipe` (the comment sheet over the feed for the stand-in account of 16 and over, with a handle), and since v1.1 step 2 `/?activity=1&seed=<first catalog game>&variant=swipe` (the Activity tab with the profile seed's two challenges) right after the profile; every page but the welcome and the results carries the bottom tab bar (translucent over the feed's card). The seed works only in dev builds and the lint's own build, so the app is built here with `--mode lint` into
// `apps/web/dist-lint` (git-ignored; production's `dist` is never a lint build). The results
// page (`/?results=1`) is a tool page and is left out of the render tier; the static tier reads its source.
// Env: HALLMARK_DIR (default ~/.claude/skills/hallmark), CHROME_PATH (default Playwright's Chromium),
// LINT_DESIGN_PORT (default 4173), LINT_DESIGN_SKIP_BUILD=1 to reuse apps/web/dist-lint.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.join(ROOT, 'apps', 'web');
const PORT = Number(process.env.LINT_DESIGN_PORT ?? 4173);
const URL_ = `http://localhost:${PORT}/`;
const FIRST_GAME = JSON.parse(readFileSync(path.join(WEB, 'public', 'catalog', 'index.json'), 'utf8')).games?.[0]?.id ?? 'first';
const FEED_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&order=hand&variant=swipe`;
// Part 4a (2026-12-09): Home, the landing, with the dev seed's people (`home/homeSource.ts` `?people=seed`) and counts; it took
// the grid's place (the swipe-versus-grid test ended: `variant=` is ignored now, kept on the older URLs harmlessly).
const HOME_URL = `${URL_}?home=1&people=seed&counts=seed&order=hand`;
// v1.1 step 5: the mood card at the top of the feed (a fresh browser has no answer; hand order, the swipe arm).
const TASTE_URL = `${URL_}?taste=1&order=hand&variant=swipe`;
const SAVED_URL = `${URL_}?saved=1&seed=${encodeURIComponent(FIRST_GAME)}&variant=swipe`;
const PROFILE_URL = `${URL_}?profile=1&seed=${encodeURIComponent(FIRST_GAME)}&variant=swipe`;
// v1.1 step 2: the Activity tab, listing the profile seed's two challenges (a received one beaten, a sent one) and the likes line.
const ACTIVITY_URL = `${URL_}?activity=1&seed=${encodeURIComponent(FIRST_GAME)}&variant=swipe`;
// v1.1 step 3: the house account's creator page (from the catalog: no server in the lint build, so no counts), after Activity.
const CREATOR_URL = `${URL_}?creator=swipeandplay&variant=swipe`;
// v2.0 step 30: the same page with the scorecard's figures (the seed, no server).
const CREATOR_V2_URL = `${URL_}?creator=swipeandplay&creatorseed=seed&variant=swipe`;
const CHALLENGE_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&c=seed&order=hand&variant=swipe`;
const SETTINGS_URL = `${URL_}?settings=1&seed=${encodeURIComponent(FIRST_GAME)}&variant=swipe`;
const REPORT_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&report=seed&order=hand&variant=swipe`;
const AD_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&ads=placeholder&ad=seed&order=hand&variant=swipe`;
const CONTINUE_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&ads=placeholder&continue=seed&order=hand&variant=swipe`;
// v2.0 step 10+ (tap to play): the first card in preview with no Play pill under the first-games tip (`&tip=play`, dev and lint
// builds: the tutorial primed in memory, the tip shown at once), and the end state with no Play again or Next under the
// second tip (`&continue=seed` without ads: the seeded result, nothing but Challenge a friend; `&tip=again`).
const TIP_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&tip=play&order=hand&variant=swipe`;
const END_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&continue=seed&tip=again&order=hand&variant=swipe`;
// Step 24: the Sign in screen over the profile, and (last: it signs the lint's browser in to a stand-in account) the signed-in profile.
// The Create tab's root. Branch app-without-engine (2026-12-07): the makers' pages (the editor and its sheets, the template
// pick, a game's stats, the photo and drawing tools, publish, Studio, Lite) went with the engine; Create keeps Submit a game.
const CREATE_URL = `${URL_}?create=1&variant=swipe`;
const SIGN_IN_URL = `${URL_}?profile=1&seed=${encodeURIComponent(FIRST_GAME)}&signin=1&variant=swipe`;
const ACCOUNT_URL = `${URL_}?profile=1&seed=${encodeURIComponent(FIRST_GAME)}&account=seed&variant=swipe`;
// v1.1 step 3 (after the account page, the same stand-in account): the handle and avatar sheet over the profile.
const IDENTITY_URL = `${URL_}?profile=1&seed=${encodeURIComponent(FIRST_GAME)}&account=seed&handle=seed&variant=swipe`;
// Step 41 (last, the same stand-in account of 16 and over): Submit a game, with the seeded list (a checked build, a creator game in review, a rejected build) and the upload form.
const SUBMIT_URL = `${URL_}?create=1&submit=1&account=seed&variant=swipe`;
// v1.1 step 6 (last: it gives the stand-in account a handle): the comment sheet over the first card for that account of 16 and over, three seeded comments and the composer.
const COMMENTS_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&comments=seed&account=seed&order=hand&variant=swipe`;
// v2.0 step 23: the game's record: the lime tag on the first card (`&record=seed`: @sam's 1,300 on every game, dev and lint builds only) and the seeded result under it (the record stands: the line and the tag).
const RECORD_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&record=seed&order=hand&variant=swipe`;
const RECORD_OVER_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&record=seed&continue=seed&order=hand&variant=swipe`;
// The canvas parity step (docs/engine-v2/canvas/PARITY.md, A4 and A2): the feed card with its drawn parts (the first-game
// tip, the record's tag, the rail's counts: `&counts=seed`), and the result sticker's two drawn states over the one even dim:
// the record stands (`&continue=record`: New best, the next rung, the holder's tag) and the record falls
// (`&record=beaten&continue=beaten`: You did it! in the win green, New best score, Best · you). Branch app-without-engine: no
// remix line (`&remixseed=card`) and no catalog gate (`&catalog=v2`) any more.
const CARD_PARITY_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&record=seed&counts=seed&tip=play&order=hand&variant=swipe`;
const RESULT_STANDS_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&record=seed&continue=record&counts=seed&order=hand&variant=swipe`;
const RESULT_BEATEN_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&record=beaten&continue=beaten&counts=seed&order=hand&variant=swipe`;
const OUT_DIR = 'dist-lint';
const HALLMARK = process.env.HALLMARK_DIR ?? path.join(homedir(), '.claude', 'skills', 'hallmark');
const SLOPLINT = path.join(HALLMARK, 'scripts', 'sloplint.mjs');
const NPX = process.platform === 'win32' ? 'npx.cmd' : 'npx';

function fail(message) {
  console.error(`lint:design: ${message}`);
  process.exit(2);
}

if (!existsSync(SLOPLINT)) {
  fail(`Hallmark not found at ${HALLMARK}. Install it: npx skills add nutlope/hallmark -g --agent claude-code`);
}

if (process.env.LINT_DESIGN_SKIP_BUILD !== '1' || !existsSync(path.join(WEB, OUT_DIR, 'index.html'))) {
  const build = spawnSync(`${NPX} vite build --mode lint --outDir ${OUT_DIR}`, { cwd: WEB, stdio: 'inherit', shell: true });
  if (build.status !== 0) fail('the web build failed');
}

// Playwright's headless shell is the browser: the full chrome.exe of the same revision fails to start on
// some Windows installs (a side-by-side configuration error), the shell always does.
function headlessShell(full) {
  const browsers = path.dirname(path.dirname(path.dirname(full)));
  const rev = path.basename(path.dirname(path.dirname(full))).replace(/^chromium-/, '');
  const dir = path.join(browsers, `chromium_headless_shell-${rev}`);
  if (!existsSync(dir)) return null;
  const hit = readdirSync(dir, { recursive: true, withFileTypes: true }).find(
    (e) => e.isFile() && /^chrome-headless-shell(\.exe)?$/.test(e.name),
  );
  return hit ? path.join(hit.parentPath ?? hit.path, hit.name) : null;
}
const full = chromium.executablePath();
const chrome = process.env.CHROME_PATH ?? headlessShell(full) ?? full;
if (!existsSync(chrome)) fail(`no Chromium at ${chrome}; run: npx playwright install chromium`);

const preview = spawn(`${NPX} vite preview --port ${PORT} --strictPort --outDir ${OUT_DIR}`, {
  cwd: WEB,
  stdio: ['ignore', 'pipe', 'pipe'],
  shell: true,
});
let previewLog = '';
preview.stdout.on('data', (d) => (previewLog += d));
preview.stderr.on('data', (d) => (previewLog += d));

const stopPreview = () => {
  if (preview.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(preview.pid), '/T', '/F'], { stdio: 'ignore' });
  else preview.kill('SIGTERM');
};
process.on('exit', stopPreview);

async function waitForServer(url, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    if (preview.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  stopPreview();
  fail(`the preview server did not answer on ${url}\n${previewLog}`);
}
// 60 s: on a busy machine (other sessions' builds and browsers) `npx vite preview` took over 20 s to print anything.
await waitForServer(URL_, 60_000);

const args = [SLOPLINT, path.join(WEB, 'src'), '--url', URL_, '--url', TASTE_URL, '--url', FEED_URL, '--url', HOME_URL, '--url', SAVED_URL, '--url', PROFILE_URL, '--url', ACTIVITY_URL, '--url', CREATOR_URL, '--url', CREATOR_V2_URL, '--url', SIGN_IN_URL, '--url', CHALLENGE_URL, '--url', SETTINGS_URL, '--url', REPORT_URL, '--url', AD_URL, '--url', CONTINUE_URL, '--url', TIP_URL, '--url', END_URL, '--url', CREATE_URL, '--url', ACCOUNT_URL, '--url', IDENTITY_URL, '--url', SUBMIT_URL, '--url', COMMENTS_URL, '--url', RECORD_URL, '--url', RECORD_OVER_URL, '--url', CARD_PARITY_URL, '--url', RESULT_STANDS_URL, '--url', RESULT_BEATEN_URL, '--scope', 'app', '--genre', 'playful', '--render', '--json'];
const run = spawnSync(process.execPath, args, {
  cwd: ROOT,
  encoding: 'utf8',
  env: { ...process.env, CHROME_PATH: chrome },
  maxBuffer: 64 * 1024 * 1024,
});
stopPreview();
if (run.stderr) process.stderr.write(run.stderr);
if (run.status !== 0) fail(`sloplint exited with ${run.status}\n${run.stdout}`);

let report;
try {
  report = JSON.parse(run.stdout.slice(run.stdout.indexOf('{')));
} catch {
  fail(`could not read sloplint's JSON output\n${run.stdout}`);
}

const rel = (f) => (path.isAbsolute(f) ? path.relative(ROOT, f) : f);
for (const f of report.findings ?? []) {
  console.log(`  ${f.grade} ${f.gate} ${rel(f.file)}:${f.line} ${f.evidence}${f.fix ? ` | fix: ${f.fix}` : ''}`);
}
const s = report.summary ?? {};
console.log(`lint:design: ${s.fails ?? 0} FAIL, ${s.reflex ?? 0} REFLEX, ${s.warns ?? 0} WARN (render ${s.render ?? 'off'}) over apps/web, ${URL_}, ${TASTE_URL}, ${FEED_URL}, ${HOME_URL}, ${SAVED_URL}, ${PROFILE_URL}, ${ACTIVITY_URL}, ${CREATOR_URL}, ${CREATOR_V2_URL}, ${SIGN_IN_URL}, ${CHALLENGE_URL}, ${SETTINGS_URL}, ${REPORT_URL}, ${AD_URL}, ${CONTINUE_URL}, ${TIP_URL}, ${END_URL}, ${CREATE_URL}, ${ACCOUNT_URL}, ${IDENTITY_URL}, ${SUBMIT_URL}, ${COMMENTS_URL}, ${RECORD_URL}, ${RECORD_OVER_URL}, ${CARD_PARITY_URL}, ${RESULT_STANDS_URL} and ${RESULT_BEATEN_URL}`);
if (typeof s.render === 'string' && s.render.startsWith('not run')) fail(`the render tier did not run: ${s.render}`);
if ((s.fails ?? 0) > 0) fail('fix every FAIL before the step is marked done (design.md)');
if ((s.reflex ?? 0) > 0) fail('fix or waive every REFLEX (a waiver line in apps/web/src/styles/app.css with a reason)');
