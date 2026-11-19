import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createR2Client, parseEnvFile, readR2Env } from '@sap/catalog-form/r2';
import { createReviewApi, ReviewError, type ReviewApi } from './api';
import {
  REVIEW_SECRET_NAME,
  absolute,
  checkCommand,
  gameIdProblem,
  listLines,
  newReviewSecret,
  packageCommand,
  pullPlan,
  readReport,
  reasonProblem,
  rejectionFromReport,
  secretHash,
  secretSql,
  sizeText,
  suggestGameId,
  withSecret,
} from './plan';

// The owner's review of developer submissions (step 41, docs/submissions.md), run on the owner's PC:
//   npm run submissions:list                         every uploaded build, newest first, with the next step
//   npm run submissions:pull -- <id>                 downloads its zip from the media bucket (the root .env.local
//                                                    R2 key) to sap-submissions/<id>/, checks its SHA-256, prints
//                                                    the sap:check and sap:package commands
//   npm run submissions:report -- <id> <report.json> records the checker's JSON report (status checked)
//   npm run submissions:reject -- <id> "<reason>"    rejects it; the developer reads the reason
//   npm run submissions:publish -- <id> <game id>    marks it published once the game is in the catalog
//   npm run submissions:secret [-- --rotate]         makes the owner's review secret (root .env.local, never
//                                                    printed) and prints the SQL that registers its hash
// The Supabase URL and publishable key come from apps/web/.env.local; the review secret and the R2 key
// from the root .env.local. Nothing here prints a key or a secret. Exit 0 done, 1 refused or failed, 2 usage.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ROOT_ENV = join(ROOT, '.env.local');
const WEB_ENV = join(ROOT, 'apps', 'web', '.env.local');
const CATALOG_INDEX = join(ROOT, 'apps', 'web', 'public', 'catalog', 'index.json');
const DEPLOY = JSON.parse(readFileSync(join(ROOT, 'infra', 'deploy.json'), 'utf8')) as { r2: { bucket: string } };
const args = process.argv.slice(2).filter((a) => a !== '--');
const [command, ...rest] = args;
const base = process.env.INIT_CWD ?? process.cwd();

const USAGE = [
  'usage: npm run submissions:list',
  '       npm run submissions:pull -- <id>',
  '       npm run submissions:report -- <id> <report.json>',
  '       npm run submissions:reject -- <id> "<reason>"',
  '       npm run submissions:publish -- <id> <game id>',
  '       npm run submissions:secret [-- --rotate]',
].join('\n');

/** Ends the run with a message and an exit code (thrown, so no process.exit() cuts an open fetch short: Node on Windows asserts then). */
class CliExit extends Error {
  constructor(
    message: string,
    readonly code: number,
  ) {
    super(message);
  }
}

function usage(): never {
  throw new CliExit(USAGE, 2);
}

function fail(message: string): never {
  throw new CliExit(`submissions: ${message}`, 1);
}

const envOf = (file: string): Record<string, string> => (existsSync(file) ? parseEnvFile(readFileSync(file, 'utf8')) : {});

function reviewApi(): ReviewApi {
  const web = envOf(WEB_ENV);
  const url = web.VITE_SUPABASE_URL?.trim();
  const key = web.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) fail('apps/web/.env.local needs VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY');
  if (/^sb_secret_|service_role/i.test(key)) fail('the key in apps/web/.env.local is not a publishable key: refusing to use it');
  const secret = envOf(ROOT_ENV)[REVIEW_SECRET_NAME]?.trim();
  if (!secret) fail(`the root .env.local has no ${REVIEW_SECRET_NAME}: run npm run submissions:secret first (docs/submissions.md)`);
  return createReviewApi({ url, key, secret });
}

function idArg(value: string | undefined): number {
  const id = Number(value);
  if (!value || !Number.isInteger(id) || id < 1) usage();
  return id;
}

const catalogIds = (): Set<string> => new Set(((JSON.parse(readFileSync(CATALOG_INDEX, 'utf8')) as { games?: Array<{ id: string }> }).games ?? []).map((g) => g.id));

async function main(): Promise<void> {
  switch (command) {
    case 'list': {
      for (const line of listLines(await reviewApi().list())) console.log(line);
      return;
    }
    case 'pull': {
      const id = idArg(rest[0]);
      const [row] = await reviewApi().list(id);
      if (!row) fail(`no submission #${id}`);
      const plan = pullPlan(row);
      const env = readR2Env(ROOT_ENV, DEPLOY.r2.bucket);
      if (!env.ok) fail(env.problem);
      const started = Date.now();
      const bytes = await createR2Client(env.env).get(plan.key);
      if (!bytes) fail(`#${id}: its zip is not in the bucket (${plan.key})`);
      const { createHash } = await import('node:crypto');
      if (createHash('sha256').update(bytes).digest('hex') !== plan.sha256) fail(`#${id}: the downloaded zip is not the one recorded (SHA-256 differs): nothing written`);
      mkdirSync(absolute(ROOT, plan.dir), { recursive: true });
      writeFileSync(absolute(ROOT, plan.zip), bytes);
      writeFileSync(absolute(ROOT, plan.meta), `${JSON.stringify(row, null, 2)}\n`);
      const gameId = suggestGameId(row.title, catalogIds());
      console.log(`#${id} "${row.title}" by ${row.creator}: ${sizeText(bytes.length)} in ${((Date.now() - started) / 1000).toFixed(1)} s, SHA-256 checked`);
      console.log(`  ${plan.zip}`);
      console.log(`  ${plan.meta}`);
      if (row.note) console.log(`  the developer's note: ${row.note}`);
      console.log('\nNext:');
      console.log(`  1. ${checkCommand(plan, gameId)}`);
      console.log(`  2. npm run submissions:report -- ${id} ${plan.report}`);
      console.log(`  3a. passed: ${packageCommand(row, plan, gameId)}`);
      console.log('      then the package.json steps (definition.json into EXTERNAL_DEFINITIONS, npm run catalog, npm run media:upload, npm run deploy)');
      console.log(`      and npm run submissions:publish -- ${id} ${gameId}`);
      console.log(`  3b. not fine: npm run submissions:reject -- ${id} "<reason>"`);
      return;
    }
    case 'report': {
      const id = idArg(rest[0]);
      if (!rest[1]) usage();
      const file = resolve(base, rest[1]);
      if (!existsSync(file)) fail(`${rest[1]} does not exist`);
      let json: unknown;
      try {
        json = JSON.parse(readFileSync(file, 'utf8'));
      } catch {
        fail(`${rest[1]} is not JSON`);
      }
      const read = readReport(json);
      if (!read.ok) fail(`${rest[1]}: ${read.problem}`);
      const answer = await reviewApi().act(id, 'report', { report: read.report });
      console.log(`#${id} ${answer.status}: the checker said ${read.report.verdict.toUpperCase()}${read.report.handleMode ? ' (handle mode)' : ''}`);
      if (read.failing.length) {
        for (const line of read.failing) console.log(`  FAIL ${line}`);
        console.log(`\nNext: npm run submissions:reject -- ${id} "${rejectionFromReport(read.failing).replace(/"/g, '')}"`);
      } else console.log(`\nNext: package it (npm run submissions:pull -- ${id} prints the command), publish it, then npm run submissions:publish -- ${id} <game id>`);
      return;
    }
    case 'reject': {
      const id = idArg(rest[0]);
      const reason = rest.slice(1).join(' ');
      const problem = reasonProblem(reason);
      if (problem) fail(problem);
      const answer = await reviewApi().act(id, 'reject', { text: reason.trim() });
      console.log(`#${id} ${answer.status}: "${answer.reason}" (the developer sees it on the Submit a game page)`);
      return;
    }
    case 'publish': {
      const id = idArg(rest[0]);
      const gameId = rest[1] ?? '';
      const problem = gameIdProblem(gameId, catalogIds());
      if (problem) fail(problem);
      const answer = await reviewApi().act(id, 'publish', { text: gameId });
      console.log(`#${id} ${answer.status} as ${answer.game} (the developer sees it on the Submit a game page)`);
      return;
    }
    case 'secret': {
      const rotate = rest.includes('--rotate');
      const text = existsSync(ROOT_ENV) ? readFileSync(ROOT_ENV, 'utf8') : '';
      const existing = parseEnvFile(text)[REVIEW_SECRET_NAME]?.trim();
      let secret = existing ?? '';
      if (!existing || rotate) {
        secret = newReviewSecret();
        writeFileSync(ROOT_ENV, withSecret(text, secret));
        console.log(`submissions: ${existing ? 'replaced' : 'wrote'} ${REVIEW_SECRET_NAME} in the root .env.local (git-ignored; not shown)`);
      } else console.log(`submissions: the root .env.local already has ${REVIEW_SECRET_NAME} (not shown); --rotate makes a new one`);
      console.log('Paste into the dev project\'s SQL editor (Supabase keeps only the hash):\n');
      for (const line of secretSql(secretHash(secret), rotate && !!existing, new Date().toISOString().slice(0, 10))) console.log(line);
      return;
    }
    default:
      usage();
  }
}

main().catch((error: unknown) => {
  if (error instanceof CliExit) {
    console.error(error.message);
    process.exitCode = error.code;
    return;
  }
  console.error(`submissions: ${error instanceof ReviewError || error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
