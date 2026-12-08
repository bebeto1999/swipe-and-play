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
 *
 *   node review-worker.mjs           reviews until stopped (SIGTERM / SIGINT finish the review under way)
 *   node review-worker.mjs --once    reviews what is queued now, then stops
 *   node review-worker.mjs --check   checks the settings, the two sites and the bucket; claims nothing
 */
import { siteInputs } from './inputs';
import { r2Bucket, supabaseJobs, workersAiScreen } from './services';
import { reviewOne, run, type WorkerDeps } from './worker';

const NAMES = ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'REVIEW_JOB_SECRET', 'R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'CF_ACCOUNT_ID', 'CF_AI_TOKEN', 'SAP_WEB_ORIGIN', 'SAP_GAMES_ORIGIN'] as const;
type Settings = Record<(typeof NAMES)[number], string>;

/** The settings, or the names that are missing. */
export function readSettings(env: NodeJS.ProcessEnv): Settings | { missing: string[] } {
  const missing = NAMES.filter((name) => !env[name]?.trim());
  if (missing.length) return { missing };
  return Object.fromEntries(NAMES.map((name) => [name, (env[name] ?? '').trim()])) as Settings;
}

export function depsFrom(settings: Settings, log: (line: string) => void): WorkerDeps {
  return {
    jobs: supabaseJobs({ url: settings.SUPABASE_URL, key: settings.SUPABASE_PUBLISHABLE_KEY, secret: settings.REVIEW_JOB_SECRET }),
    bucket: r2Bucket({ endpoint: settings.R2_ENDPOINT, bucket: settings.R2_BUCKET, accessKeyId: settings.R2_ACCESS_KEY_ID, secretAccessKey: settings.R2_SECRET_ACCESS_KEY }),
    inputs: siteInputs({ web: settings.SAP_WEB_ORIGIN, games: settings.SAP_GAMES_ORIGIN }),
    screen: workersAiScreen({ account: settings.CF_ACCOUNT_ID, token: settings.CF_AI_TOKEN }),
    log,
  };
}

const log = (line: string) => console.log(`${new Date().toISOString()} ${line}`);

async function main(argv: readonly string[]): Promise<number> {
  const settings = readSettings(process.env);
  if ('missing' in settings) {
    console.error(`review: missing settings: ${settings.missing.join(', ')}`);
    return 2;
  }
  const deps = depsFrom(settings, log);
  if (argv.includes('--check')) {
    const inputs = await deps.inputs({});
    log(`the web origin answers: the SDK (${inputs.sdk.length} characters) and ${inputs.library.size} library files`);
    await deps.bucket.get('reviews/check-only-no-such-object');
    log('the bucket answers with these keys');
    return 0;
  }
  if (argv.includes('--once')) {
    for (;;) if ((await reviewOne(deps)).idle) return 0;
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
