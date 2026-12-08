import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { buildExternal, CLIP_PREVIEW, seedOf, type ClipEntry, type ExternalDefinition, type Palette } from '@sap/catalog-form';
import { CATEGORIES, CLIP_FPS, GAME_LENGTHS, GAME_MOODS_MAX, isCategory, isMood, type CategoryId, type GameLength, type MoodId, type ThirdPartySource } from '@sap/shared';
import { checkBuild, CHECKER_VERSION, WRAPPING_NOTE, type Report } from './check';
import { readBuild } from './input';
import { launch } from './observe';
import { formatReport } from './report';
import { startServers } from './server';

/**
 * The packager (step 40, `npm run sap:package`): a build that passed the checker becomes a folder ready
 * to publish, laid out like the two origins it will live on:
 *
 *   <out>/<id>/builds/<id>/...            the developer's files, copied untouched (the game origin's /builds/<id>/)
 *   <out>/<id>/catalog/<id>.json          the validated `submitted` entry (the catalog form's external kind)
 *   <out>/<id>/catalog/assets/<id>/...    the stand-in poster and the preview clip recorded from real play
 *   <out>/<id>/definition.json            the `ExternalDefinition` to add to EXTERNAL_DEFINITIONS
 *   <out>/<id>/clip.json                  the clip's manifest entry (catalog/clips.json)
 *   <out>/<id>/check.json, check.txt      the checker's report
 *   <out>/<id>/package.json               what is in the package (sizes and SHA-256) and how to publish it
 *
 * Nothing is injected into the build (`WRAPPING_NOTE`). With `toGames` the build is also copied into the
 * game origin's own folder (`apps/games/public/builds/<id>/`); the catalog half stays a review step.
 */
export interface PackageArgs {
  build: string;
  id: string;
  title: string;
  creator: string;
  moods: string[];
  length: string;
  category: string;
  source?: ThirdPartySource;
  /** The package folder's parent. */
  out: string;
  /** Record the preview clip (default true; needs ffmpeg). */
  clip?: boolean;
  ffmpeg?: string;
  /** Also copy the build into this folder of the game origin (`apps/games/public/builds`). */
  toGames?: string;
  /** Replace an existing package (and, with `toGames`, an existing build folder). */
  force?: boolean;
  /** Run the fake-clock comparison of the vertical check (default true). */
  compare?: boolean;
  /** A folder the game origin serves at `/assets/` while checking and recording (a shared engine runtime); not packaged. */
  shared?: string | null;
  log?: (line: string) => void;
  now?: () => Date;
}

export class PackageError extends Error {
  constructor(
    message: string,
    readonly report?: Report,
  ) {
    super(message);
  }
}

/** Poster colours for a submitted build without art of its own: one of a few, picked by its id. */
export const STAND_IN_PALETTES: ReadonlyArray<Palette> = [
  { bg: '#1d3557', bg2: '#457b9d', primary: '#ffd166', secondary: '#ef476f', accent: '#06d6a0', ink: '#0b132b' }, // FIRST_PALETTE
  { bg: '#3b1d6e', bg2: '#ff8fb8', primary: '#ffe66d', secondary: '#43e0ff', accent: '#ff4fa3', ink: '#1a0f33' },
  { bg: '#0f5257', bg2: '#4fb286', primary: '#fef6c9', secondary: '#f28f3b', accent: '#c8553d', ink: '#0b2e30' },
  { bg: '#2b2d42', bg2: '#8d99ae', primary: '#ef233c', secondary: '#edf2f4', accent: '#ffb703', ink: '#14151f' },
];

const FIRST_PALETTE: Palette = { bg: '#1d3557', bg2: '#457b9d', primary: '#ffd166', secondary: '#ef476f', accent: '#06d6a0', ink: '#0b132b' };

/** The developer's fields, checked one by one with plain messages (the entry schema checks them again). */
export function fieldProblems(args: Pick<PackageArgs, 'id' | 'title' | 'creator' | 'moods' | 'length' | 'category'>): string[] {
  const problems: string[] = [];
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(args.id)) problems.push('--id: lower-case letters, digits and dashes, starting with a letter (at most 40)');
  if (!args.title.trim() || args.title.length > 60) problems.push('--title: 1 to 60 characters');
  if (!args.creator.trim() || args.creator.length > 40) problems.push('--creator: 1 to 40 characters');
  if (args.moods.length < 1 || args.moods.length > GAME_MOODS_MAX || new Set(args.moods).size !== args.moods.length) problems.push(`--moods: 1 to ${GAME_MOODS_MAX} different moods, comma-separated`);
  for (const mood of args.moods) if (!isMood(mood)) problems.push(`--moods: "${mood}" is not a mood (chill, quick-reflex, aim, rhythm, brainy, silly)`);
  if (!(GAME_LENGTHS as ReadonlyArray<string>).includes(args.length)) problems.push(`--length: ${GAME_LENGTHS.join(' or ')} (a run up to 60 s, or up to 5 minutes)`);
  // The merge (2026-12-08): a packaged build takes any of the catalog's categories. The engine's text templates that
  // quiz and story were made for are gone (app-without-engine); the mMiner engine's puzzle, word and card games are
  // quiz, its narrative games story. Creator uploads still offer the three action categories (SUBMISSION_CATEGORIES).
  if (!isCategory(args.category)) problems.push(`--category: one of ${CATEGORIES.join(', ')}`);
  return problems;
}

/** The catalog form's external definition for a checked build: the developer's fields plus the checker's handle-mode tag. */
export function packageDefinition(args: Pick<PackageArgs, 'id' | 'title' | 'creator' | 'moods' | 'length' | 'category' | 'source'>, report: Pick<Report, 'handleMode'>): ExternalDefinition {
  const problems = fieldProblems(args);
  if (problems.length) throw new PackageError(problems.join('\n'));
  return {
    kind: 'external',
    id: args.id,
    source: args.source ?? 'submitted',
    title: args.title.trim(),
    creator: args.creator.trim(),
    category: args.category as CategoryId,
    tags: args.moods as MoodId[],
    length: args.length as GameLength,
    build: `/builds/${args.id}/`,
    palette: STAND_IN_PALETTES[seedOf(args.id) % STAND_IN_PALETTES.length] ?? FIRST_PALETTE,
    preview: CLIP_PREVIEW,
    ...(report.handleMode ? { handleMode: true } : {}),
  };
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  const walk = (at: string) => {
    for (const name of readdirSync(at)) {
      const path = join(at, name);
      if (statSync(path).isDirectory()) walk(path);
      else out.push(path);
    }
  };
  walk(dir);
  return out.sort();
}

export interface PackageResult {
  dir: string;
  report: Report;
  definition: ExternalDefinition;
  clip: ClipEntry | null;
  /** Where the build was copied on the game origin, with `toGames`. */
  games: string | null;
}

/** Checks, then packages. Throws `PackageError` (with the report) when the build failed the checker. */
export async function packageBuild(args: PackageArgs): Promise<PackageResult> {
  const log = args.log ?? (() => undefined);
  const now = args.now ?? (() => new Date());
  const problems = fieldProblems(args);
  if (problems.length) throw new PackageError(problems.join('\n'));
  const dir = join(resolve(args.out), args.id);
  if (existsSync(dir) && !args.force) throw new PackageError(`${dir} exists (--force replaces it)`);
  const gamesDir = args.toGames ? join(resolve(args.toGames), args.id) : null;
  if (gamesDir && existsSync(gamesDir) && !args.force) throw new PackageError(`${gamesDir} exists on the game origin (--force replaces it)`);

  const report = await checkBuild(args.build, { id: args.id, compare: args.compare, shared: args.shared, log, now });
  if (report.verdict === 'fail') throw new PackageError(`${args.id} did not pass the checker: nothing packaged`, report);
  const definition = packageDefinition(args, report);
  const built = buildExternal(definition); // validates the entry (`validateEntry`), or throws

  const input = readBuild(args.build);
  if (input.kind !== 'html5') throw new PackageError('the build changed while it was checked');
  rmSync(dir, { recursive: true, force: true });
  let clip: ClipEntry | null = null;
  try {
    const buildDir = join(dir, 'builds', args.id);
    mkdirSync(buildDir, { recursive: true });
    cpSync(input.dir, buildDir, { recursive: true });
    for (const file of built.files) {
      const path = join(dir, 'catalog', file.path);
      mkdirSync(join(path, '..'), { recursive: true });
      writeFileSync(path, file.content);
    }
    if (args.clip !== false) {
      if (!args.ffmpeg || !existsSync(args.ffmpeg)) throw new PackageError('no ffmpeg to record the clip (npm install fetches ffmpeg-static; FFMPEG_PATH overrides; --no-clip skips it)');
      clip = await recordClip(input.dir, args.id, definition.title, built.entry, join(dir, 'catalog'), args.ffmpeg, log, args.shared ?? null);
      writeFileSync(join(dir, 'clip.json'), `${JSON.stringify(clip, null, 2)}\n`);
    }
  } finally {
    input.dispose();
  }
  writeFileSync(join(dir, 'definition.json'), `${JSON.stringify(definition, null, 2)}\n`);
  writeFileSync(join(dir, 'check.json'), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(join(dir, 'check.txt'), formatReport(report));
  const files = filesUnder(dir).map((path) => {
    const bytes = readFileSync(path);
    return { path: relative(dir, path).replace(/\\/g, '/'), bytes: bytes.length, sha256: sha256(bytes) };
  });
  const manifest = {
    tool: 'sap-package',
    version: CHECKER_VERSION,
    id: args.id,
    packagedAt: now().toISOString(),
    check: { verdict: report.verdict, handleMode: report.handleMode, checkedAt: report.checkedAt },
    wrapping: WRAPPING_NOTE,
    clip: clip ? 'recorded from the build’s own preview mode (catalog/assets)' : 'not recorded (--no-clip): npm run catalog:clips records it once the game is in the catalog',
    publish: [
      `copy builds/${args.id}/ to apps/games/public/builds/${args.id}/ (or pass --to-games)`,
      'add definition.json to EXTERNAL_DEFINITIONS in tools/catalog-form/src/definitions.ts (at the end)',
      `copy catalog/assets/${args.id}/ to apps/web/public/catalog/assets/${args.id}/ and clip.json into catalog/clips.json (or run npm run catalog:clips -- ${args.id})`,
      'npm run catalog, then npm run media:upload, then npm run deploy (catalog:check must pass)',
    ],
    files,
  };
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  if (gamesDir) {
    rmSync(gamesDir, { recursive: true, force: true });
    cpSync(join(dir, 'builds', args.id), gamesDir, { recursive: true });
  }
  log(`sap:package: ${dir}${gamesDir ? ` (and ${gamesDir})` : ''}`);
  return { dir, report, definition, clip, games: gamesDir };
}

/** Records the preview clip with the catalog's recorder, through the checker's host page (the build is not in the catalog yet). */
async function recordClip(buildDir: string, id: string, title: string, entry: ReturnType<typeof buildExternal>['entry'], catalogDir: string, ffmpeg: string, log: (line: string) => void, shared: string | null): Promise<ClipEntry> {
  const { recordGame } = await import('@sap/catalog-form/record');
  const servers = await startServers(buildDir, id, shared);
  const browser = await launch();
  const workDir = mkdtempSync(join(tmpdir(), 'sap-clip-'));
  try {
    log(`sap:package: recording the preview clip (a 20 s take of the build's preview mode)`);
    return await recordGame(browser, entry, { web: servers.hostOrigin, pageUrl: () => servers.hostUrl({ record: true, title, id }), catalogDir, workDir, ffmpeg, takeSeconds: 20, fps: CLIP_FPS, log });
  } finally {
    await browser.close();
    await servers.close();
    rmSync(workDir, { recursive: true, force: true });
  }
}
