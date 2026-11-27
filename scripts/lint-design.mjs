// Hallmark's checker over the web app: `npm run lint:design`.
// Builds apps/web, serves the build, runs sloplint (static tier over the sources, render tier over the
// live pages in Playwright's Chromium) with the app scope of design.md, and fails on any FAIL. The render
// tier opens four pages: `/` (a fresh browser: the welcome, step 15), `/?taste=1&order=hand&variant=swipe` (since v1.1 step 5 the feed with the mood card at its top; the mood-and-session screen of step 20 before), `/?g=<first catalog game>&order=hand&variant=swipe`
// (a game link skips the welcome: the feed; `order=hand` keeps the catalog's hand order, step 17, so the
// cards around the first are the same on every run; `variant=swipe` the feed arm of step 18's test) and the
// same link with `variant=grid` (the grid arm: the tiles, in hand order, the linked game first), and since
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
// signed in to a stand-in account: its line, Sign out, Delete my data); since step 35, before that last one, the Create screens:
// `/?create=1&seed=runner&variant=swipe` (your games with a seeded runner draft), `/?create=1&new=1&variant=swipe` (the template
// pick, three live previews) and `/?create=1&seed=runner&draft=seed-runner&variant=swipe` (the editor on that draft), since step 39
// `/?create=1&seed=runner&stats=seed-runner&variant=swipe` (the seeded draft's stats: stand-in numbers, no server in the lint build); since step 36, after the
// account page, `/?create=1&seed=runner&draft=seed-runner&photo=seed&account=seed&variant=swipe` (the photo tool over the editor, on a drawn picture), and since step 41 `/?create=1&submit=1&account=seed&variant=swipe` (Submit a game: the seeded list and the upload form), and last since v1.1 step 6 `/?g=<first catalog game>&comments=seed&account=seed&order=hand&variant=swipe` (the comment sheet over the feed for the stand-in account of 16 and over, with a handle), then since v1.2 step 1 `/?create=1&seed=runner&publish=seed&account=seed&variant=swipe` (Your games with every publish state) and `/?create=1&seed=runner&draft=seed-runner&publish=seed&account=seed&variant=swipe` (the editor with a refused title's reason), and since v1.1 step 2 `/?activity=1&seed=<first catalog game>&variant=swipe` (the Activity tab with the profile seed's two challenges) right after the profile; every page but the welcome and the results carries the bottom tab bar (translucent over the feed's card). The seed works only in dev builds and the lint's own build, so the app is built here with `--mode lint` into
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
const GRID_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&order=hand&variant=grid`;
// v1.1 step 5: the mood card at the top of the feed (a fresh browser has no answer; hand order, the swipe arm).
const TASTE_URL = `${URL_}?taste=1&order=hand&variant=swipe`;
const SAVED_URL = `${URL_}?saved=1&seed=${encodeURIComponent(FIRST_GAME)}&variant=swipe`;
const PROFILE_URL = `${URL_}?profile=1&seed=${encodeURIComponent(FIRST_GAME)}&variant=swipe`;
// v1.1 step 2: the Activity tab, listing the profile seed's two challenges (a received one beaten, a sent one) and the likes line.
const ACTIVITY_URL = `${URL_}?activity=1&seed=${encodeURIComponent(FIRST_GAME)}&variant=swipe`;
// v2.0 step 30: Activity with its "Your games" group (is live, remixed, took the record) above the challenges.
const ACTIVITY_MINE_URL = `${URL_}?activity=1&seed=${encodeURIComponent(FIRST_GAME)}&mine=seed&variant=swipe`;
// v1.1 step 3: the house account's creator page (from the catalog: no server in the lint build, so no counts), after Activity.
const CREATOR_URL = `${URL_}?creator=swipeandplay&variant=swipe`;
// v2.0 step 30: the same page with the scorecard's three figures, a Studio tag and a remix line (the seed, no server).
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
// Step 35: the Create screens (the game editor, from the profile): your games with one seeded draft, the template pick, the editor on that draft.
const CREATE_URL = `${URL_}?create=1&seed=runner&variant=swipe`;
const PICK_URL = `${URL_}?create=1&new=1&variant=swipe`;
const EDITOR_URL = `${URL_}?create=1&seed=runner&draft=seed-runner&variant=swipe`;
// v1.2 step 2: the text templates' editors (their seeded starter drafts): the quiz's question list, the story's map and scene list.
const QUIZ_URL = `${URL_}?create=1&seed=quiz&draft=seed-quiz&variant=swipe`;
const STORY_URL = `${URL_}?create=1&seed=story&draft=seed-story&variant=swipe`;
// v1.2 step 3: the tap-timing and flick editors, whose How it plays shows the variants as chips and switches (the runner's is EDITOR_URL).
const TAP_URL = `${URL_}?create=1&seed=tap-timing&draft=seed-tap-timing&variant=swipe`;
const FLICK_URL = `${URL_}?create=1&seed=flick&draft=seed-flick&variant=swipe`;
// v1.2 step 4: the level painter and the rule cards open on a painted runner draft (`&paint=seed`, dev and lint builds: a
// painted level with a calm warning or two, two cards, the composer).
const PAINT_URL = `${URL_}?create=1&seed=runner&paint=seed&draft=seed-painted&variant=swipe`;
// v1.2 step 5: the preview is the editor: the runner editor with its preview's sheet open on the first part (`&part=seed`,
// dev and lint builds), over the Parts row, the feel chips and the level chips (EDITOR_URL shows them closed, with the hint).
const PART_URL = `${URL_}?create=1&seed=runner&draft=seed-runner&part=seed&variant=swipe`;
// v2.0 step 2: Lite in Style 3: the runner editor's Feel sheet (the feel words over the paused game, `&feel=seed`, dev and lint
// builds); EDITOR_URL shows the paused game itself with its pill, rail and bottom bar (the callouts need the frame's answer, which the lint build has not).
const FEEL_URL = `${URL_}?create=1&seed=runner&draft=seed-runner&feel=seed&variant=swipe`;
// v1.2 step 6: Draw it yourself: the pixel tool over the runner editor, open on a drawn sample with Mirror on (`&draw=seed`, dev and lint builds; a guest's tool: the drawing stays on this device).
const DRAW_URL = `${URL_}?create=1&seed=runner&draft=seed-runner&draw=seed&variant=swipe`;
// Step 39: a game's stats (the seeded draft's stand-in numbers: the funnel, the chart, the advice; no server in the lint build).
const STATS_URL = `${URL_}?create=1&seed=runner&stats=seed-runner&variant=swipe`;
const SIGN_IN_URL = `${URL_}?profile=1&seed=${encodeURIComponent(FIRST_GAME)}&signin=1&variant=swipe`;
const ACCOUNT_URL = `${URL_}?profile=1&seed=${encodeURIComponent(FIRST_GAME)}&account=seed&variant=swipe`;
// v1.1 step 3 (after the account page, the same stand-in account): the handle and avatar sheet over the profile.
const IDENTITY_URL = `${URL_}?profile=1&seed=${encodeURIComponent(FIRST_GAME)}&account=seed&handle=seed&variant=swipe`;
// Step 36 (after the account page, signed in to the same stand-in account, 16 and over): the editor's photo tool open on a drawn picture, its background cut.
const PHOTO_URL = `${URL_}?create=1&seed=runner&draft=seed-runner&photo=seed&account=seed&variant=swipe`;
// Step 41 (last, the same stand-in account of 16 and over): Submit a game, with the seeded list (a checked build, a creator game in review, a rejected build) and the upload form.
const SUBMIT_URL = `${URL_}?create=1&submit=1&account=seed&variant=swipe`;
// v1.1 step 6 (last: it gives the stand-in account a handle): the comment sheet over the first card for that account of 16 and over, three seeded comments and the composer.
const COMMENTS_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&comments=seed&account=seed&order=hand&variant=swipe`;
// v1.2 step 1 (after the comments, the same stand-in account): Your games with every publish state (the seeded draft Not
// published for its title with its Fix, and games Checking, Live and Clip ready), then the editor of that draft with the
// calm reason next to Publish and its Fix.
const PUBLISH_URL = `${URL_}?create=1&seed=runner&publish=seed&account=seed&variant=swipe`;
const REFUSED_URL = `${URL_}?create=1&seed=runner&draft=seed-runner&publish=seed&account=seed&variant=swipe`;
// v2.0 step 14a: Studio behind Your games' More door: its home (with the seeded Lite draft to open), the world on a seeded
// starter game, the hero's sticker tray over it, and the dials over another (the seeds work in dev and lint builds only).
const STUDIO_URL = `${URL_}?create=1&studio=1&seed=runner&variant=swipe`;
const STUDIO_WORLD_URL = `${URL_}?create=1&studio=1&deck=seed-run-hop&variant=swipe`;
const STUDIO_TRAY_URL = `${URL_}?create=1&studio=1&deck=seed-run-hop&tray=seed&variant=swipe`;
const STUDIO_DIALS_URL = `${URL_}?create=1&studio=1&deck=seed-arena-swarm&dials=seed&variant=swipe`;
// v2.0 step 29: the dials with Gravity's custom value (the lime pill) and its slider open.
const STUDIO_DIALS_OWN_URL = `${URL_}?create=1&studio=1&deck=seed-arena-swarm&dials=custom&variant=swipe`;
// v2.0 step 14b: the rule sheet (a pinch of the frog and the coin) and the frog's teach sheet.
const STUDIO_RULE_URL = `${URL_}?create=1&studio=1&deck=seed-run-hop&rule=seed&variant=swipe`;
const STUDIO_TEACH_URL = `${URL_}?create=1&studio=1&deck=seed-run-hop&teach=seed&variant=swipe`;
// v2.0 step 14c: the world on the mixed starter with its deck row, Add a card, the first card's sheet, its rule cards, its
// first rule card's WHEN and THEN, and the frog's Hat mode.
const STUDIO_DECK_URL = `${URL_}?create=1&studio=1&deck=seed-mixed-frog&variant=swipe`;
const STUDIO_ADD_URL = `${URL_}?create=1&studio=1&deck=seed-mixed-frog&addcard=seed&variant=swipe`;
const STUDIO_CARD_URL = `${URL_}?create=1&studio=1&deck=seed-mixed-frog&cardsheet=seed&variant=swipe`;
const STUDIO_RULES_URL = `${URL_}?create=1&studio=1&deck=seed-mixed-frog&rules=seed&variant=swipe`;
const STUDIO_MOMENT_URL = `${URL_}?create=1&studio=1&deck=seed-mixed-frog&moment=seed&variant=swipe`;
const STUDIO_MODE_URL = `${URL_}?create=1&studio=1&deck=seed-mixed-frog&modes=seed&variant=swipe`;
// v2.0 step 14d: Publish in the world's bar (a refused name with Fix it, Name it) and Copy to another game for the frog.
const STUDIO_PUBLISH_URL = `${URL_}?create=1&studio=1&deck=seed-mixed-frog&publish=seed&variant=swipe`;
const STUDIO_COPY_URL = `${URL_}?create=1&studio=1&deck=seed-mixed-frog&copy=seed&variant=swipe`;
// v2.0 step 15: Brick Maker (the frog and the coin picked, named) and the brick shelf (a brick of the creator's on this
// device and a stand-in shelf for everyone with someone else's).
const STUDIO_BRICK_URL = `${URL_}?create=1&studio=1&deck=seed-run-hop&brick=seed&variant=swipe`;
const STUDIO_SHELF_URL = `${URL_}?create=1&studio=1&deck=seed-mixed-frog&shelf=seed&variant=swipe`;
// v2.0 step 16: the Hero tray (the frog wearing a seeded drawing: the game's drawings, Draw it, the pack's pictures) and the
// brick shelf's report (kofi's brick with its reasons open).
const STUDIO_PICTURE_URL = `${URL_}?create=1&studio=1&deck=seed-run-hop&picture=seed&variant=swipe`;
const STUDIO_SHELF_REPORT_URL = `${URL_}?create=1&studio=1&deck=seed-mixed-frog&shelf=seed&shelfreport=seed&variant=swipe`;
// v2.0 step 21: the Progress sheet (the progression stickers) on the mixed starter.
const STUDIO_PROGRESS_URL = `${URL_}?create=1&studio=1&deck=seed-mixed-frog&progress=seed&variant=swipe`;
// v2.0 step 21b: the Studio tier sheet.
const STUDIO_TIER_URL = `${URL_}?create=1&studio=1&deck=seed-mixed-frog&tier=seed&variant=swipe`;
// v2.0 step 21c: the Export as HTML5 sheet.
const STUDIO_EXPORT_URL = `${URL_}?create=1&studio=1&deck=seed-run-hop&export=seed&variant=swipe`;
// v2.0 step 22: a remix in Studio's world (its chain of credit, This game's Remixes flag) and the shelf with a remixed brick and one that says no remix.
const STUDIO_REMIX_URL = `${URL_}?create=1&studio=1&deck=seed-remix&remixseed=game&variant=swipe`;
const SHELF_REMIX_URL = `${URL_}?create=1&studio=1&deck=seed-arena-swarm&shelf=seed&remixseed=brick&variant=swipe`;
// v2.0 step 23: the game's record: the lime tag on the first card (`&record=seed`: @sam's 1,300 on every game, dev and lint builds only) and the seeded result under it (the record stands: the line and the tag).
const RECORD_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&record=seed&order=hand&variant=swipe`;
const RECORD_OVER_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&record=seed&continue=seed&order=hand&variant=swipe`;
// v2.0 step 25: the result sticker v2 behind the catalog gate (the record stands: the next rung, the record, the holder's tag,
// Challenge a friend and the new ghost Remix this under it).
const RESULT_REMIX_URL = `${URL_}?g=${encodeURIComponent(FIRST_GAME)}&record=seed&continue=seed&order=hand&variant=swipe&catalog=v2`;
// v2.0 step 17: the teach sheet with Record a reaction picked (the coin of the Run starter: its moves or when coins come).
const STUDIO_REACT_URL = `${URL_}?create=1&studio=1&deck=seed-run-hop&teach=react&variant=swipe`;
// v2.0 step 20b: behind the catalog gate (`?catalog=v2`, honoured by the lint build): Discover with the Classic shelf, and Pick a
// template with the catalog's decks as new templates.
const CLASSIC_URL = `${URL_}?order=hand&variant=grid&catalog=v2`;
const DECK_PICK_URL = `${URL_}?create=1&new=1&variant=swipe&catalog=v2`;
// v2.0 step 27: Create's root behind the gate (Your games with the seeded draft and its ⋯, the six starters, Remix one you liked's line).
const CREATE_GATED_URL = `${URL_}?create=1&seed=runner&variant=swipe&catalog=v2`;
// v2.0 step 28: Lite as three questions on a seeded Lite game (`&lite=seed-run-hop`, dev and lint builds: the Run starter's
// game marked Lite's): each question's sheet over the world (which draws no game in the lint build) and the publish screen.
const LITE_HERO_URL = `${URL_}?create=1&lite=seed-run-hop&q=hero&variant=swipe`;
const LITE_PLAY_URL = `${URL_}?create=1&lite=seed-run-hop&q=play&variant=swipe`;
const LITE_LOOK_URL = `${URL_}?create=1&lite=seed-run-hop&q=look&variant=swipe`;
const LITE_PUBLISH_URL = `${URL_}?create=1&lite=seed-run-hop&q=publish&variant=swipe`;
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
await waitForServer(URL_, 20_000);

const args = [SLOPLINT, path.join(WEB, 'src'), '--url', URL_, '--url', TASTE_URL, '--url', FEED_URL, '--url', GRID_URL, '--url', SAVED_URL, '--url', PROFILE_URL, '--url', ACTIVITY_URL, '--url', ACTIVITY_MINE_URL, '--url', CREATOR_URL, '--url', CREATOR_V2_URL, '--url', SIGN_IN_URL, '--url', CHALLENGE_URL, '--url', SETTINGS_URL, '--url', REPORT_URL, '--url', AD_URL, '--url', CONTINUE_URL, '--url', TIP_URL, '--url', END_URL, '--url', CREATE_URL, '--url', PICK_URL, '--url', EDITOR_URL, '--url', QUIZ_URL, '--url', STORY_URL, '--url', TAP_URL, '--url', FLICK_URL, '--url', PAINT_URL, '--url', PART_URL, '--url', FEEL_URL, '--url', DRAW_URL, '--url', STATS_URL, '--url', ACCOUNT_URL, '--url', IDENTITY_URL, '--url', PHOTO_URL, '--url', SUBMIT_URL, '--url', COMMENTS_URL, '--url', PUBLISH_URL, '--url', REFUSED_URL, '--url', STUDIO_URL, '--url', STUDIO_WORLD_URL, '--url', STUDIO_TRAY_URL, '--url', STUDIO_DIALS_URL, '--url', STUDIO_DIALS_OWN_URL, '--url', STUDIO_RULE_URL, '--url', STUDIO_TEACH_URL, '--url', STUDIO_DECK_URL, '--url', STUDIO_ADD_URL, '--url', STUDIO_CARD_URL, '--url', STUDIO_RULES_URL, '--url', STUDIO_MOMENT_URL, '--url', STUDIO_MODE_URL, '--url', STUDIO_PUBLISH_URL, '--url', STUDIO_COPY_URL, '--url', STUDIO_BRICK_URL, '--url', STUDIO_SHELF_URL, '--url', STUDIO_PICTURE_URL, '--url', STUDIO_SHELF_REPORT_URL, '--url', STUDIO_REACT_URL, '--url', CLASSIC_URL, '--url', DECK_PICK_URL, '--url', CREATE_GATED_URL, '--url', STUDIO_PROGRESS_URL, '--url', STUDIO_TIER_URL, '--url', STUDIO_EXPORT_URL, '--url', STUDIO_REMIX_URL, '--url', SHELF_REMIX_URL, '--url', RECORD_URL, '--url', RECORD_OVER_URL, '--url', RESULT_REMIX_URL, '--url', LITE_HERO_URL, '--url', LITE_PLAY_URL, '--url', LITE_LOOK_URL, '--url', LITE_PUBLISH_URL, '--scope', 'app', '--genre', 'playful', '--render', '--json'];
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
console.log(`lint:design: ${s.fails ?? 0} FAIL, ${s.reflex ?? 0} REFLEX, ${s.warns ?? 0} WARN (render ${s.render ?? 'off'}) over apps/web, ${URL_}, ${TASTE_URL}, ${FEED_URL}, ${GRID_URL}, ${SAVED_URL}, ${PROFILE_URL}, ${ACTIVITY_URL}, ${ACTIVITY_MINE_URL}, ${CREATOR_URL}, ${CREATOR_V2_URL}, ${SIGN_IN_URL}, ${CHALLENGE_URL}, ${SETTINGS_URL}, ${REPORT_URL}, ${AD_URL}, ${CONTINUE_URL}, ${TIP_URL}, ${END_URL}, ${CREATE_URL}, ${PICK_URL}, ${EDITOR_URL}, ${QUIZ_URL}, ${STORY_URL}, ${TAP_URL}, ${FLICK_URL}, ${PAINT_URL}, ${PART_URL}, ${DRAW_URL}, ${STATS_URL}, ${ACCOUNT_URL}, ${IDENTITY_URL}, ${PHOTO_URL}, ${SUBMIT_URL}, ${COMMENTS_URL}, ${PUBLISH_URL}, ${REFUSED_URL}, ${STUDIO_URL}, ${STUDIO_WORLD_URL}, ${STUDIO_TRAY_URL}, ${STUDIO_DIALS_URL}, ${STUDIO_DIALS_OWN_URL}, ${STUDIO_RULE_URL}, ${STUDIO_TEACH_URL}, ${STUDIO_DECK_URL}, ${STUDIO_ADD_URL}, ${STUDIO_CARD_URL}, ${STUDIO_RULES_URL}, ${STUDIO_MOMENT_URL}, ${STUDIO_MODE_URL}, ${STUDIO_PUBLISH_URL}, ${STUDIO_COPY_URL}, ${STUDIO_BRICK_URL}, ${STUDIO_SHELF_URL}, ${STUDIO_PICTURE_URL}, ${STUDIO_SHELF_REPORT_URL}, ${STUDIO_REACT_URL}, ${CLASSIC_URL}, ${DECK_PICK_URL}, ${CREATE_GATED_URL}, ${STUDIO_PROGRESS_URL}, ${STUDIO_TIER_URL}, ${STUDIO_EXPORT_URL}, ${STUDIO_REMIX_URL}, ${SHELF_REMIX_URL}, ${RECORD_URL}, ${RECORD_OVER_URL}, ${RESULT_REMIX_URL}, ${LITE_HERO_URL}, ${LITE_PLAY_URL}, ${LITE_LOOK_URL} and ${LITE_PUBLISH_URL}`);
if (typeof s.render === 'string' && s.render.startsWith('not run')) fail(`the render tier did not run: ${s.render}`);
if ((s.fails ?? 0) > 0) fail('fix every FAIL before the step is marked done (design.md)');
if ((s.reflex ?? 0) > 0) fail('fix or waive every REFLEX (a waiver line in apps/web/src/styles/app.css with a reason)');
