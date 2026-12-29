/**
 * The review job's loop: claim one queued review, read its zip, review it, put a passing game's files up,
 * close the review. One review at a time (a small server; the screening has a daily allowance).
 */
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { REVIEW_MAX_BYTES, STUDIO_GAME_ID_PATTERN, STUDIO_GAME_PREFIX, SUBMISSION_ZIP_LIMITS, contentTypeOf, inspectZip, studioGameId, studioGameKey, type ReviewRefusal } from '@sap/shared';
import type { ReadinessRecord } from '@sap/mminer/export/readiness';
import { isFeedSong } from '@sap/mminer/export/song';
import type { SapListing } from '@sap/mminer/export/swipeandplay';
import { momentOne, type MomentDeps } from './moment';
import { previewOne, type PreviewDeps } from './preview';
import { teaserOne, teaserSweep, type TeaserDeps } from './teaser';
import type { RemixListing } from '@sap/shared/remix';
import { reviewBuild, type Band, type ListenVoice, type ReviewInputs, type ScreenPhoto } from './review';
import { rowGone, type Bucket, type FinishedReview, type GameFields, type Jobs } from './services';

export interface WorkerDeps {
  jobs: Jobs;
  bucket: Bucket;
  inputs: (files: Record<string, Uint8Array>) => Promise<ReviewInputs>;
  screen: ScreenPhoto;
  /** A remix's recorded sounds are listened to (2026-12-16): the speech model. */
  listen?: ListenVoice;
  log: (line: string) => void;
  /** Part 5b: the previews made once the review queue is empty (left out: none are made). */
  previews?: PreviewDeps;
  /** Part 6: the players' moments, made once the reviews' and the previews' queues are both empty (left out: none). */
  moments?: MomentDeps;
  /**
   * Part 2 of home-b-and-teasers: the creators' teasers, made once the reviews' and the previews' queues are empty, before
   * the moments (left out: none, and no daily sweep).
   */
  teasers?: TeaserDeps;
}

/**
 * A published build's files are immutable: a new version is a new review and a new build id (`games/<build id>/`). A new
 * game's id is its first build's; an update (2026-12-14) keeps the game and points it at the update's own build, so no
 * address ever serves two versions.
 */
export const GAME_FILE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

// Each published file is stored with its type from `@sap/shared` `contentTypeOf`, the one map the game origin's `/u/<id>/`
// function also falls back to (the merge's step 9: this file kept its own copy until then).

/**
 * A published game's row fields (`finish_review`'s `p_game`, exactly these keys): the title, moods, length and
 * category from the verified listing (`reviewBuild` has checked them), handle mode when it needs vertical input, its
 * description when it has one (2026-12-09, `games.description`; supabase/migrations/20261210040000_game_descriptions.sql)
 * its song when its creator picked one (2026-12-22, `games.preview_song`; supabase/migrations/20261222010000_game_looks.sql)
 * and its readiness when the review worked it out (`{score, passed, checks: [{id, ok}]}`, stored as `games.readiness`;
 * supabase/migrations/20261209030000_readiness.sql: advice only, finish_review stores null for one it cannot read).
 */
export function gameFields(title: string, listing: SapListing, readiness: ReadinessRecord | null = null, remix: RemixListing | null = null): GameFields {
  const description = typeof listing.description === 'string' && listing.description ? listing.description : null;
  return {
    title,
    moods: listing.moods,
    length: listing.length,
    category: listing.category,
    handleMode: listing.needsVerticalInput === true,
    ...(description ? { description } : {}),
    ...(isFeedSong(listing.song) ? { song: listing.song } : {}),
    ...(readiness ? { readiness } : {}),
    // A remix (2026-12-16; supabase/migrations/20261216020000_remix.sql): the game it was made from and the player's
    // additions. Never optional: a database that does not take it yet ends the review in error (the player can send
    // it again), so a remix is never published without its credit.
    ...(remix ? { remix } : {}),
  };
}

/** The listing's fields a database may not take yet, newest migration last: each is left out when it is refused. */
export const OPTIONAL_GAME_FIELDS = ['readiness', 'description', 'song'] as const;

/**
 * Finishes a published review. A database without one of `OPTIONAL_GAME_FIELDS` yet (`games.readiness`:
 * 20261209030000_readiness.sql; `games.description`: 20261210040000_game_descriptions.sql; `games.preview_song`:
 * 20261222010000_game_looks.sql) refuses it in the listing
 * ("description: not a field of a published game"): the listing goes again without it, so the job may be deployed
 * before the migration and a game is never held up by its readiness, its description or its song.
 */
async function finishPublished(deps: WorkerDeps, id: string, game: GameFields): Promise<FinishedReview> {
  let listing = game;
  for (;;) {
    try {
      return await deps.jobs.finish(id, 'published', [], listing);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const field = OPTIONAL_GAME_FIELDS.find((key) => key in listing && message.includes(key));
      if (!field) throw error;
      const { [field]: _left, ...rest } = listing;
      deps.log(`review ${id}: finish_review does not take ${field} yet: finished without it`);
      listing = rest;
    }
  }
}

/**
 * Game updates (2026-12-14): deletes the files of a game's earlier builds that `finish_review` says a newer build
 * replaced more than an hour ago (`stale`: build ids). Never the build just published; ids that are not build ids are
 * skipped; only keys under `games/<build id>/` go. Best effort: a failure is logged and the review stays published (the
 * next update names what is left again).
 */
export async function clearStaleBuilds(deps: Pick<WorkerDeps, 'bucket' | 'log'>, review: string, live: string, stale: readonly string[]): Promise<void> {
  const list = deps.bucket.list?.bind(deps.bucket);
  if (!list) return;
  for (const build of new Set(stale)) {
    if (build === live || !STUDIO_GAME_ID_PATTERN.test(build)) continue;
    const prefix = `${STUDIO_GAME_PREFIX}${build}/`;
    try {
      const keys = (await list(prefix)).filter((key) => key.startsWith(prefix));
      if (!keys.length) continue;
      await deps.bucket.delete(keys);
      deps.log(`review ${review}: an earlier build cleared (${build}, ${keys.length} files)`);
    } catch (error) {
      deps.log(`review ${review}: an earlier build left under ${prefix}: ${error instanceof Error ? error.message : String(error)}`);
    }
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
    const outcome = await reviewBuild(files, { ...(await deps.inputs(files)), band: job.band, screen: deps.screen, ...(deps.listen ? { listen: deps.listen } : {}) });
    if (outcome.verdict === 'refused') return await done('refused', outcome.reasons, outcome.title === null ? null : { title: outcome.title }, outcome.reasons.map((r) => r.reason).join(', '));
    if (outcome.verdict === 'error') return await done('error', [], outcome.title === null ? null : { title: outcome.title }, outcome.message);
    // This build's own folder: a new game's id, or (an update, 2026-12-14) where the updated game's build_url will point.
    const build = studioGameId(job.id);
    // index.html last: a game is never reachable before every file it loads is up.
    const paths = Object.keys(outcome.files).sort((a, b) => Number(a === 'index.html') - Number(b === 'index.html') || a.localeCompare(b));
    for (const path of paths) {
      const key = studioGameKey(build, path);
      written.push(key);
      await deps.bucket.put(key, outcome.files[path] ?? new Uint8Array(), contentTypeOf(path), GAME_FILE_CACHE_CONTROL);
    }
    // finish_review checks the account again (one that may no longer publish ends `refused`, account) and, for an
    // update, the game it replaces (held since the upload: `refused`, build; gone: published as a new game).
    const finished = await finishPublished(deps, job.id, gameFields(outcome.title, outcome.listing, outcome.readiness, outcome.remix ?? null));
    if (finished.status !== 'published') {
      await takeBack();
      deps.log(`review ${job.id}: ${finished.status} (not published at the finish: the account, or the game it updates)`);
      return { idle: false, id: job.id, verdict: finished.status === 'refused' ? 'refused' : 'error' };
    }
    // From here the files are a live game's: nothing below may take them back.
    written = [];
    const game = finished.game ?? build;
    deps.log(`review ${job.id}: published (${game}${finished.updated ? `, updated: now plays build ${build}` : ''})`);
    if (finished.stale.length) await clearStaleBuilds(deps, job.id, build, finished.stale);
    return { idle: false, id: job.id, verdict: 'published' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    deps.log(`review ${job.id}: failed: ${message}`);
    // Closed as `error` when Supabase still answers; otherwise the claim goes stale and the review is tried again.
    // 2026-12-28: the files are taken back only once the database took that end (or has no such review any more). When all
    // that was lost is the ANSWER of the last finish, the game is live already: the database refuses this second end, and
    // its files must stay. A review still open is made again under the same keys.
    try {
      await deps.jobs.finish(job.id, 'error', [], null);
      await takeBack();
    } catch (failed) {
      if (rowGone(failed)) await takeBack();
      else if (written.length) deps.log(`review ${job.id}: its files stay under games/ (the end was not taken: ${failed instanceof Error ? failed.message : String(failed)})`);
    }
    return { idle: false, id: job.id, verdict: 'error' };
  }
}

export interface RunOptions {
  /** Seconds between looks at an empty queue. */
  pollSeconds: number;
  /** Stops the loop (SIGTERM): the review under way is finished first. */
  signal: AbortSignal;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  /** The clock (the teasers' daily sweep). */
  now?: () => number;
}

const sleepFor = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });

/**
 * Part 5b: one preview when the review queue is empty; true when there was none (or the previews' queue cannot be read:
 * a database without 20261210070000_previews.sql yet, Supabase away), so the reviews never wait on the previews.
 */
export async function previewTurn(deps: WorkerDeps): Promise<boolean> {
  if (!deps.previews) return true;
  try {
    return (await previewOne(deps.previews)).idle;
  } catch (error) {
    deps.log(`the previews could not be read: ${error instanceof Error ? error.message : String(error)}`);
    return true;
  }
}

/**
 * Part 6: one moment when the reviews' and the previews' queues are empty; true when there was none (or the moments'
 * queue cannot be read: a database without 20261210090000_moments.sql yet, Supabase away), so nothing waits on them.
 */
export async function momentTurn(deps: WorkerDeps): Promise<boolean> {
  if (!deps.moments) return true;
  try {
    return (await momentOne(deps.moments)).idle;
  } catch (error) {
    deps.log(`the moments could not be read: ${error instanceof Error ? error.message : String(error)}`);
    return true;
  }
}

/**
 * Part 2 (teasers): one teaser when the reviews' and the previews' queues are empty; true when there was none (or the
 * teasers' queue cannot be read: a database without 20261210110000_teasers.sql yet, Supabase away), so nothing waits on it.
 */
export async function teaserTurn(deps: WorkerDeps): Promise<boolean> {
  if (!deps.teasers) return true;
  try {
    return (await teaserOne(deps.teasers)).idle;
  } catch (error) {
    deps.log(`the teasers could not be read: ${error instanceof Error ? error.message : String(error)}`);
    return true;
  }
}

/** The teasers' sweep runs once a day when every queue is empty; after a failure, again an hour later. */
export const TEASER_SWEEP_EVERY_MS = 24 * 60 * 60 * 1000;
export const TEASER_SWEEP_RETRY_MS = 60 * 60 * 1000;

/** Part 2 (teasers): the daily sweep; the time of the next one. A failure (no table yet, Supabase or R2 away) is logged. */
export async function sweepTurn(deps: WorkerDeps, now: number): Promise<number> {
  if (!deps.teasers) return Number.POSITIVE_INFINITY;
  try {
    await teaserSweep(deps.teasers);
    return now + TEASER_SWEEP_EVERY_MS;
  } catch (error) {
    deps.log(`the teasers' sweep failed: ${error instanceof Error ? error.message : String(error)}`);
    return now + TEASER_SWEEP_RETRY_MS;
  }
}

/** Reviews until stopped: straight on while there is work, a pause when the queue is empty, a longer one after a failure. */
export async function run(deps: WorkerDeps, options: RunOptions): Promise<void> {
  const sleep = options.sleep ?? sleepFor;
  const now = options.now ?? Date.now;
  let failures = 0;
  // The first sweep once the queues are first empty after a start.
  let nextSweep = 0;
  while (!options.signal.aborted) {
    try {
      const result = await reviewOne(deps);
      failures = 0;
      // The reviews first (a game waits on its review); a preview only once their queue is empty; a creator's teaser
      // (Part 2) only once the previews' queue is empty too; a player's moment (part 6) last. Every queue empty: the
      // teasers' daily sweep when it is due, then a pause.
      if (result.idle && (await previewTurn(deps)) && (await teaserTurn(deps)) && (await momentTurn(deps))) {
        if (deps.teasers && now() >= nextSweep) nextSweep = await sweepTurn(deps, now());
        await sleep(options.pollSeconds * 1000, options.signal);
      }
    } catch (error) {
      failures += 1;
      deps.log(`the queue could not be read: ${error instanceof Error ? error.message : String(error)}`);
      await sleep(Math.min(300, options.pollSeconds * 2 ** Math.min(failures, 5)) * 1000, options.signal);
    }
  }
}
