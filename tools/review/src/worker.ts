/**
 * The review job's loop: claim one queued review, read its zip, review it, put a passing game's files up,
 * close the review. One review at a time (a small server; the screening has a daily allowance).
 */
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { REVIEW_MAX_BYTES, SUBMISSION_ZIP_LIMITS, contentTypeOf, inspectZip, studioGameId, studioGameKey, type ReviewRefusal } from '@sap/shared';
import type { ReadinessRecord } from '@sap/mminer/export/readiness';
import type { SapListing } from '@sap/mminer/export/swipeandplay';
import { reviewBuild, type Band, type ReviewInputs, type ScreenPhoto } from './review';
import type { Bucket, GameFields, Jobs } from './services';

export interface WorkerDeps {
  jobs: Jobs;
  bucket: Bucket;
  inputs: (files: Record<string, Uint8Array>) => Promise<ReviewInputs>;
  screen: ScreenPhoto;
  log: (line: string) => void;
}

/** A published game's files are immutable: a new version is a new review and a new game id. */
export const GAME_FILE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

// Each published file is stored with its type from `@sap/shared` `contentTypeOf`, the one map the game origin's `/u/<id>/`
// function also falls back to (the merge's step 9: this file kept its own copy until then).

/**
 * A published game's row fields (`finish_review`'s `p_game`, exactly these keys): the title, moods, length and
 * category from the verified listing (`reviewBuild` has checked them), handle mode when it needs vertical input, and
 * its readiness when the review worked it out (`{score, passed, checks: [{id, ok}]}`, stored as `games.readiness`;
 * supabase/migrations/20261209030000_readiness.sql: advice only, finish_review stores null for one it cannot read).
 */
export function gameFields(title: string, listing: SapListing, readiness: ReadinessRecord | null = null): GameFields {
  return { title, moods: listing.moods, length: listing.length, category: listing.category, handleMode: listing.needsVerticalInput === true, ...(readiness ? { readiness } : {}) };
}

/**
 * Finishes a published review. A database without `games.readiness` yet (20261209030000_readiness.sql not applied)
 * refuses the field in the listing ("readiness: not a field of a published game"): the listing goes again without it,
 * so the job may be deployed before the migration and a game is never held up by its readiness.
 */
async function finishPublished(deps: WorkerDeps, id: string, game: GameFields): Promise<string> {
  try {
    return await deps.jobs.finish(id, 'published', [], game);
  } catch (error) {
    if (!('readiness' in game) || !/readiness/.test(error instanceof Error ? error.message : String(error))) throw error;
    const { readiness: _left, ...listing } = game;
    deps.log(`review ${id}: finish_review does not take readiness yet: finished without it`);
    return deps.jobs.finish(id, 'published', [], listing);
  }
}

/** The zip's files (directories left out), or a refusal when it is not one the upload would take. */
export function unzipBuild(zip: Uint8Array): { files: Record<string, Uint8Array> } | { refusal: ReviewRefusal } {
  const inspected = inspectZip(zip, SUBMISSION_ZIP_LIMITS, REVIEW_MAX_BYTES);
  if (!inspected.ok) return { refusal: { reason: 'build', text: `The zip was refused (${inspected.problem}).` } };
  const out: Record<string, Uint8Array> = {};
  for (const [path, bytes] of Object.entries(unzipSync(zip))) if (!path.endsWith('/')) out[path] = bytes;
  return { files: out };
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const isBand = (band: string | null): band is Band => band === 'adult' || band === 'teen';

export type OneResult = { idle: true } | { idle: false; id: string; verdict: 'published' | 'refused' | 'error' };

/** Claims and reviews one queued review; `{idle: true}` when the queue is empty. */
export async function reviewOne(deps: WorkerDeps): Promise<OneResult> {
  const job = await deps.jobs.claim();
  if (!job) return { idle: true };
  const done = async (verdict: 'published' | 'refused' | 'error', reasons: ReviewRefusal[], game: GameFields | null, note: string) => {
    await deps.jobs.finish(job.id, verdict, reasons, game);
    deps.log(`review ${job.id}: ${verdict}${note ? ` (${note})` : ''}`);
    return { idle: false as const, id: job.id, verdict };
  };
  let written: string[] = [];
  /** Takes back a game's files when it was not published after all (best effort: they are unlisted either way). */
  const takeBack = async () => {
    if (!written.length) return;
    await deps.bucket.delete(written).catch((error: unknown) => deps.log(`review ${job.id}: files left under games/: ${error instanceof Error ? error.message : String(error)}`));
    written = [];
  };
  try {
    if (!job.accountOk || !isBand(job.band)) return await done('refused', [{ reason: 'account' }], null, 'the account may not publish');
    const zip = await deps.bucket.get(job.key);
    if (!zip) return await done('error', [], null, 'the zip is not in the bucket');
    if (sha256(zip) !== job.sha256) return await done('error', [], null, 'the zip is not the one uploaded');
    const unzipped = unzipBuild(zip);
    if ('refusal' in unzipped) return await done('refused', [unzipped.refusal], null, unzipped.refusal.text ?? '');
    const files = unzipped.files;
    const outcome = await reviewBuild(files, { ...(await deps.inputs(files)), band: job.band, screen: deps.screen });
    if (outcome.verdict === 'refused') return await done('refused', outcome.reasons, outcome.title === null ? null : { title: outcome.title }, outcome.reasons.map((r) => r.reason).join(', '));
    if (outcome.verdict === 'error') return await done('error', [], outcome.title === null ? null : { title: outcome.title }, outcome.message);
    const game = studioGameId(job.id);
    // index.html last: a game is never reachable before every file it loads is up.
    const paths = Object.keys(outcome.files).sort((a, b) => Number(a === 'index.html') - Number(b === 'index.html') || a.localeCompare(b));
    for (const path of paths) {
      const key = studioGameKey(game, path);
      written.push(key);
      await deps.bucket.put(key, outcome.files[path] ?? new Uint8Array(), contentTypeOf(path), GAME_FILE_CACHE_CONTROL);
    }
    // finish_review checks the account again: one that may no longer publish ends `refused` (account).
    const status = await finishPublished(deps, job.id, gameFields(outcome.title, outcome.listing, outcome.readiness));
    if (status !== 'published') {
      await takeBack();
      deps.log(`review ${job.id}: ${status} (the account may no longer publish)`);
      return { idle: false, id: job.id, verdict: status === 'refused' ? 'refused' : 'error' };
    }
    deps.log(`review ${job.id}: published (${game})`);
    return { idle: false, id: job.id, verdict: 'published' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    deps.log(`review ${job.id}: failed: ${message}`);
    await takeBack();
    // Closed as `error` when Supabase still answers; otherwise the claim goes stale and the review is tried again.
    await deps.jobs.finish(job.id, 'error', [], null).catch(() => undefined);
    return { idle: false, id: job.id, verdict: 'error' };
  }
}

export interface RunOptions {
  /** Seconds between looks at an empty queue. */
  pollSeconds: number;
  /** Stops the loop (SIGTERM): the review under way is finished first. */
  signal: AbortSignal;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

const sleepFor = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });

/** Reviews until stopped: straight on while there is work, a pause when the queue is empty, a longer one after a failure. */
export async function run(deps: WorkerDeps, options: RunOptions): Promise<void> {
  const sleep = options.sleep ?? sleepFor;
  let failures = 0;
  while (!options.signal.aborted) {
    try {
      const result = await reviewOne(deps);
      failures = 0;
      if (result.idle) await sleep(options.pollSeconds * 1000, options.signal);
    } catch (error) {
      failures += 1;
      deps.log(`the queue could not be read: ${error instanceof Error ? error.message : String(error)}`);
      await sleep(Math.min(300, options.pollSeconds * 2 ** Math.min(failures, 5)) * 1000, options.signal);
    }
  }
}
