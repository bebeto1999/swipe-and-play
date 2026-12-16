/**
 * The review job's entry (bundled to `dist/review-worker.mjs`, run by Node 22 on the owner's server under
 * systemd: docs/review-server.md). Its settings come from the environment (systemd's `EnvironmentFile`,
 * readable by root only), never from the command line:
 *
 *   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY    the project (public values)
 *   REVIEW_JOB_SECRET                          the job's secret (Supabase keeps its SHA-256)
 *   R2_ENDPOINT, R2_BUCKET                     https://<account id>.r2.cloudflarestorage.com, swipeandplay-media
 *   R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY     an R2 token for that bucket only (Object Read & Write)
 *   CF_ACCOUNT_ID, CF_AI_TOKEN                 Workers AI (a token with Workers AI access only)
 *   SAP_WEB_ORIGIN, SAP_GAMES_ORIGIN           https://swipeandplay.pages.dev, https://swipeandplay-games.pages.dev
 *   REVIEW_POLL_SECONDS                        optional, default 10
 *   REVIEW_PREVIEWS                            optional: 0 or off makes no previews (part 5b; on by default)
 *   PREVIEW_FFMPEG                             optional: ffmpeg's path (the image's Debian ffmpeg: /usr/bin/ffmpeg)
 *   PREVIEW_MUSIC_DIR                          optional: our six tracks (the image's copy: /app/preview-music)
 *   REVIEW_MOMENTS                             optional: 0 or off makes no moments (part 6; on by default; they use
 *                                              PREVIEW_FFMPEG too)
 *   REVIEW_TEASERS                             optional: 0 or off makes no teasers and no daily sweep of their files
 *                                              (Part 2 of home-b-and-teasers; on by default; they use PREVIEW_FFMPEG
 *                                              and PREVIEW_MUSIC_DIR too)
 *
 *   node review-worker.mjs           reviews until stopped (SIGTERM / SIGINT finish the review under way)
 *   node review-worker.mjs --once    reviews what is queued now, then stops
 *   node review-worker.mjs --check   checks the settings, the two sites, the bucket, ffmpeg and the music; claims nothing
 *   node review-worker.mjs --screen-story <file> [--photo-check]
 *                                    the diagnostic of the story checks (storyCheck.ts, 2026-12-11): screens ONE local
 *                                    picture or video as a story's pictures are and prints every question's number and
 *                                    what the rules decide. No upload, no database, no queue: it needs only CF_ACCOUNT_ID,
 *                                    CF_AI_TOKEN and ffmpeg (PREVIEW_FFMPEG). Ends 0 on a pass, 1 otherwise.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PREVIEW_MUSIC } from '@sap/shared/preview';
import { siteInputs } from './inputs';
import { momentOne } from './moment';
import { previewOne } from './preview';
import { teaserOne, teaserSweep } from './teaser';
import { ffmpegAt, type Ffmpeg } from './previewMedia';
import { r2Bucket, supabaseJobs, supabaseMomentJobs, supabasePreviewJobs, supabaseTeaserJobs, workersAiScreen, workersAiStoryScreen, workersAiTranscribe } from './services';
import { storyCheck } from './storyCheck';
import { reviewOne, run, type WorkerDeps } from './worker';

const NAMES = ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'REVIEW_JOB_SECRET', 'R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'CF_ACCOUNT_ID', 'CF_AI_TOKEN', 'SAP_WEB_ORIGIN', 'SAP_GAMES_ORIGIN'] as const;
type Settings = Record<(typeof NAMES)[number], string>;

/** The settings, or the names that are missing. */
export function readSettings(env: NodeJS.ProcessEnv): Settings | { missing: string[] } {
  const missing = NAMES.filter((name) => !env[name]?.trim());
  if (missing.length) return { missing };
  return Object.fromEntries(NAMES.map((name) => [name, (env[name] ?? '').trim()])) as Settings;
}

/** Part 5b: the previews' own settings, all optional; part 6: the moments' switch; Part 2: the teasers' (they share ffmpeg). */
export interface PreviewSettings {
  on: boolean;
  ffmpeg: string;
  musicDir: string;
  /** Part 6: players' moments (REVIEW_MOMENTS). */
  moments: boolean;
  /** Part 2 of home-b-and-teasers: creators' teasers and their daily sweep (REVIEW_TEASERS). */
  teasers: boolean;
}

const off = (value: string | undefined): boolean => /^(0|off|false|no)$/i.test(value?.trim() ?? '');

export function readPreviewSettings(env: NodeJS.ProcessEnv): PreviewSettings {
  return {
    on: !off(env.REVIEW_PREVIEWS),
    ffmpeg: env.PREVIEW_FFMPEG?.trim() || 'ffmpeg',
    musicDir: env.PREVIEW_MUSIC_DIR?.trim() || path.join(process.cwd(), 'preview-music'),
    moments: !off(env.REVIEW_MOMENTS),
    teasers: !off(env.REVIEW_TEASERS),
  };
}

export function depsFrom(settings: Settings, log: (line: string) => void, previews: PreviewSettings = readPreviewSettings({})): WorkerDeps {
  const jobOptions = { url: settings.SUPABASE_URL, key: settings.SUPABASE_PUBLISHABLE_KEY, secret: settings.REVIEW_JOB_SECRET };
  const ai = { account: settings.CF_ACCOUNT_ID, token: settings.CF_AI_TOKEN };
  const bucket = r2Bucket({ endpoint: settings.R2_ENDPOINT, bucket: settings.R2_BUCKET, accessKeyId: settings.R2_ACCESS_KEY_ID, secretAccessKey: settings.R2_SECRET_ACCESS_KEY });
  // Game sprites keep the photo check as it was; video frames and story photos have the story rules (storyScreen.ts).
  const screen = workersAiScreen(ai);
  const story = workersAiStoryScreen(ai);
  const transcribe = workersAiTranscribe(ai);
  return {
    jobs: supabaseJobs(jobOptions),
    bucket,
    inputs: siteInputs({ web: settings.SAP_WEB_ORIGIN, games: settings.SAP_GAMES_ORIGIN }),
    screen,
    listen: transcribe,
    log,
    ...(previews.on
      ? { previews: { jobs: supabasePreviewJobs(jobOptions), bucket, screen: story, transcribe, ffmpeg: ffmpegAt(previews.ffmpeg), musicDir: previews.musicDir, log } }
      : {}),
    ...(previews.moments ? { moments: { jobs: supabaseMomentJobs(jobOptions), bucket, screen: story, transcribe, ffmpeg: ffmpegAt(previews.ffmpeg), log } } : {}),
    ...(previews.teasers
      ? { teasers: { jobs: supabaseTeaserJobs(jobOptions), bucket, screen: story, transcribe, ffmpeg: ffmpegAt(previews.ffmpeg), musicDir: previews.musicDir, log } }
      : {}),
  };
}

/** What the previews need on this machine: ffmpeg with H.264, AAC and WebP, and our six tracks as listed. Problems, or none. */
export async function checkPreviewTools(ffmpeg: Ffmpeg, musicDir: string): Promise<string[]> {
  const problems: string[] = [];
  try {
    const encoders = await ffmpeg(['-hide_banner', '-encoders']);
    const listed = new Set(encoders.split(/\s+/));
    for (const name of ['libx264', 'aac', 'libwebp', 'pcm_s16le']) if (!listed.has(name)) problems.push(`ffmpeg has no ${name} encoder`);
  } catch (error) {
    problems.push(`ffmpeg does not run: ${error instanceof Error ? error.message : String(error)}`);
  }
  for (const track of PREVIEW_MUSIC) {
    try {
      const digest = createHash('sha256').update(readFileSync(path.join(musicDir, track.file))).digest('hex');
      if (digest !== track.sha256) problems.push(`${track.file} is not the listed track`);
    } catch {
      problems.push(`${track.file} is missing from ${musicDir}`);
    }
  }
  return problems;
}

const log = (line: string) => console.log(`${new Date().toISOString()} ${line}`);

/**
 * `--screen-story <file>`: the story checks on one local file (storyCheck.ts). Before the other settings are asked for:
 * it needs Workers AI and ffmpeg only, and touches neither the bucket nor the database.
 */
export async function screenStoryCommand(argv: readonly string[], env: NodeJS.ProcessEnv, print: (line: string) => void = (line) => console.log(line), fetcher?: typeof fetch): Promise<number> {
  const file = argv[argv.indexOf('--screen-story') + 1];
  if (!file || file.startsWith('--')) {
    print('review: --screen-story needs a file: node review-worker.mjs --screen-story <a picture or a video> [--photo-check]');
    return 2;
  }
  const missing = (['CF_ACCOUNT_ID', 'CF_AI_TOKEN'] as const).filter((name) => !env[name]?.trim());
  if (missing.length) {
    print(`review: missing settings: ${missing.join(', ')}`);
    return 2;
  }
  const ai = { account: (env.CF_ACCOUNT_ID ?? '').trim(), token: (env.CF_AI_TOKEN ?? '').trim(), ...(fetcher ? { fetch: fetcher } : {}) };
  const verdict = await storyCheck(file, {
    screen: workersAiStoryScreen(ai),
    ffmpeg: ffmpegAt(readPreviewSettings(env).ffmpeg),
    print,
    ...(argv.includes('--photo-check') ? { photo: workersAiScreen(ai) } : {}),
  });
  return verdict === 'pass' ? 0 : 1;
}

async function main(argv: readonly string[]): Promise<number> {
  if (argv.includes('--screen-story')) return screenStoryCommand(argv, process.env);
  const settings = readSettings(process.env);
  if ('missing' in settings) {
    console.error(`review: missing settings: ${settings.missing.join(', ')}`);
    return 2;
  }
  const previewSettings = readPreviewSettings(process.env);
  const deps = depsFrom(settings, log, previewSettings);
  if (argv.includes('--check')) {
    const inputs = await deps.inputs({});
    log(`the web origin answers: the SDK (${inputs.sdk.length} characters) and ${inputs.library.size} library files`);
    await deps.bucket.get('reviews/check-only-no-such-object');
    log('the bucket answers with these keys');
    if (!previewSettings.on) {
      log('previews: off (REVIEW_PREVIEWS)');
      return 0;
    }
    const problems = await checkPreviewTools(ffmpegAt(previewSettings.ffmpeg), previewSettings.musicDir);
    for (const problem of problems) log(`previews: ${problem}`);
    if (problems.length) return 1;
    log(`previews: ffmpeg (${previewSettings.ffmpeg}) and the six tracks are ready`);
    return 0;
  }
  if (argv.includes('--once')) {
    while (!(await reviewOne(deps)).idle);
    if (deps.previews) while (!(await previewOne(deps.previews)).idle);
    if (deps.teasers) {
      while (!(await teaserOne(deps.teasers)).idle);
      await teaserSweep(deps.teasers);
    }
    if (deps.moments) while (!(await momentOne(deps.moments)).idle);
    return 0;
  }
  const stop = new AbortController();
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => { log(`${signal}: stopping after the review under way`); stop.abort(); });
  const pollSeconds = Math.max(2, Number(process.env.REVIEW_POLL_SECONDS ?? '10') || 10);
  log(`review job started (a look at the queue every ${pollSeconds} s when it is empty)`);
  await run(deps, { pollSeconds, signal: stop.signal });
  log('review job stopped');
  return 0;
}

if (process.argv[1] && /review-worker\.mjs$|main\.ts$/.test(process.argv[1])) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error: unknown) => {
      console.error(`review: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    },
  );
}
