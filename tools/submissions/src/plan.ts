import { createHash, randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { MOOD_LABELS, SUBMISSION_REASON_MAX, isMood, submissionKeyParts, type MoodId } from '@sap/shared';

/**
 * The owner's review planners (step 41, docs/submissions.md): pure functions the CLI (`cli.ts`) runs, each
 * unit-tested. They turn the server's rows into lines and next steps, place a pulled zip, check a checker
 * report before it is recorded, draft a rejection from a failed report, check a catalog id before a
 * build is marked published, and make the owner's review secret (never printed: only its hash is).
 */

/** One uploaded build as `public.review_submissions` returns it (the owner's view). */
export interface ReviewRow {
  id: number;
  user_id: string;
  creator: string;
  title: string;
  moods: string[];
  length: string;
  category: string;
  note: string | null;
  key: string;
  sha256: string;
  bytes: number;
  files: number;
  entry: string;
  status: 'review' | 'checked' | 'published' | 'rejected';
  verdict: 'pass' | 'warn' | 'fail' | null;
  reason: string | null;
  game: string | null;
  created_at: string;
  updated_at: string;
  checked_at: string | null;
  decided_at: string | null;
}

const STATUSES = ['review', 'checked', 'published', 'rejected'] as const;

/** The rows of an answer, each with the fields the CLI relies on (else an error naming the first bad one). */
export function parseReviewRows(json: unknown): ReviewRow[] {
  if (!Array.isArray(json)) throw new Error('review_submissions: not a list');
  return json.map((raw, i) => {
    const row = raw as Partial<ReviewRow> | null;
    if (!row || typeof row.id !== 'number' || typeof row.title !== 'string' || !(STATUSES as ReadonlyArray<string>).includes(String(row.status)) || !submissionKeyParts(row.key) || typeof row.sha256 !== 'string') {
      throw new Error(`review_submissions: row ${i} is not a submission`);
    }
    return row as ReviewRow;
  });
}

export const STATUS_WORDS: Readonly<Record<ReviewRow['status'], string>> = { review: 'in review', checked: 'checked', published: 'published', rejected: 'rejected' };

export const sizeText = (bytes: number): string => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** "3 h ago", "2 d ago", "just now". */
export function ageText(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (!Number.isFinite(minutes) || minutes < 2) return 'just now';
  if (minutes < 120) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}

const moodsText = (moods: readonly string[]) => moods.map((m) => (isMood(m) ? MOOD_LABELS[m as MoodId] : m)).join(', ');

/** What the owner does next with a row, as a command. */
export function nextStep(row: ReviewRow): string {
  if (row.status === 'review') return `npm run submissions:pull -- ${row.id}`;
  if (row.status === 'checked' && row.verdict === 'fail') return `npm run submissions:reject -- ${row.id} "<reason>" (the report names the rule that failed)`;
  if (row.status === 'checked') return `package and publish it (npm run submissions:pull -- ${row.id} prints the package command), then npm run submissions:publish -- ${row.id} <game id>`;
  return '';
}

/** The list: one block per submission, newest first, and the counts. */
export function listLines(rows: readonly ReviewRow[], now: number = Date.now()): string[] {
  if (!rows.length) return ['No submissions yet.'];
  const counts = STATUSES.map((s) => [s, rows.filter((r) => r.status === s).length] as const).filter(([, n]) => n > 0);
  const lines = [`${rows.length} submission${rows.length === 1 ? '' : 's'}: ${counts.map(([s, n]) => `${n} ${STATUS_WORDS[s]}`).join(', ')}`, ''];
  for (const row of rows) {
    const verdict = row.verdict ? `, checker ${row.verdict.toUpperCase()}` : '';
    lines.push(`#${row.id}  ${STATUS_WORDS[row.status]}${verdict}  "${row.title}" by ${row.creator}  (${row.category}, ${row.length}; ${moodsText(row.moods)})`);
    lines.push(`     ${sizeText(row.bytes)}, ${row.files} files, starts at ${row.entry}; sent ${ageText(row.created_at, now)} by user ${row.user_id.slice(0, 8)}...`);
    if (row.note) lines.push(`     note: ${row.note.replace(/\s+/g, ' ').slice(0, 300)}`);
    if (row.reason) lines.push(`     reason: ${row.reason}`);
    if (row.game) lines.push(`     published as ${row.game}`);
    const next = nextStep(row);
    if (next) lines.push(`     next: ${next}`);
  }
  return lines;
}

/** Where a pulled submission lives on the PC (git-ignored), relative to the repo root. */
export const PULL_DIR = 'sap-submissions';

export interface PullPlan {
  /** Relative to the repo root (what the printed commands use). */
  dir: string;
  zip: string;
  meta: string;
  report: string;
  key: string;
  sha256: string;
}

export function pullPlan(row: ReviewRow): PullPlan {
  const parts = submissionKeyParts(row.key);
  if (!parts || parts.sha256 !== row.sha256 || parts.user !== row.user_id) throw new Error(`#${row.id}: its key does not match its owner and hash`);
  const dir = `${PULL_DIR}/${row.id}`;
  return { dir, zip: `${dir}/build.zip`, meta: `${dir}/submission.json`, report: `${dir}/report.json`, key: row.key, sha256: row.sha256 };
}

export const absolute = (root: string, relative: string): string => join(root, ...relative.split('/'));

/** A catalog id from a title (`Lantern Leap!` → `lantern-leap`), not one of `taken`. */
export function suggestGameId(title: string, taken: ReadonlySet<string>): string {
  let base = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 34)
    .replace(/-+$/, '');
  if (!/^[a-z]/.test(base)) base = `game-${base}`.replace(/-+$/, '').slice(0, 34);
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

/** A value for a double-quoted shell argument (PowerShell and Bash alike: no quotes, no `$` or backtick). */
export const shellText = (text: string): string => `"${text.replace(/["`$\\]/g, '').replace(/\s+/g, ' ').trim()}"`;

/** `npm run sap:check` on the pulled zip, writing the JSON report beside it. */
export const checkCommand = (plan: PullPlan, gameId: string): string => `npm run sap:check -- ${plan.zip} --id ${gameId} --json ${plan.report}`;

/** `npm run sap:package` with the developer's fields (the owner may change any before running it). */
export const packageCommand = (row: ReviewRow, plan: PullPlan, gameId: string): string =>
  `npm run sap:package -- ${plan.zip} --id ${gameId} --title ${shellText(row.title)} --creator ${shellText(row.creator)} --moods ${row.moods.join(',')} --length ${row.length} --category ${row.category} --to-games`;

/** A checker report, as much as the server and the CLI need of it. */
export interface CheckerReport {
  tool: 'sap-check';
  verdict: 'pass' | 'warn' | 'fail';
  checks: Array<{ id: string; title?: string; status: string; summary?: string }>;
  handleMode?: boolean;
  [field: string]: unknown;
}

/** Reports past this are refused (the server's cap too). */
export const REPORT_MAX_BYTES = 256 * 1024;

export function readReport(json: unknown): { ok: true; report: CheckerReport; failing: string[] } | { ok: false; problem: string } {
  const report = json as Partial<CheckerReport> | null;
  if (!report || typeof report !== 'object' || Array.isArray(report)) return { ok: false, problem: 'not a JSON object' };
  if (report.tool !== 'sap-check') return { ok: false, problem: 'not a sap-check report (write it with npm run sap:check -- <zip> --json <file>)' };
  if (report.verdict !== 'pass' && report.verdict !== 'warn' && report.verdict !== 'fail') return { ok: false, problem: 'the report has no verdict' };
  if (!Array.isArray(report.checks)) return { ok: false, problem: 'the report has no checks' };
  if (Buffer.byteLength(JSON.stringify(report)) > REPORT_MAX_BYTES) return { ok: false, problem: 'the report is over 256 KB' };
  const failing = report.checks.filter((c) => c?.status === 'fail').map((c) => `${c.title ?? c.id}: ${c.summary ?? 'failed'}`);
  return { ok: true, report: report as CheckerReport, failing };
}

/** A rejection drafted from a failed report: the rules that stopped the build, as the developer will read them. */
export function rejectionFromReport(failing: readonly string[]): string {
  if (!failing.length) return '';
  const text = `It did not pass the checker. ${failing.join('; ')}.`;
  return text.length <= SUBMISSION_REASON_MAX ? text : `${text.slice(0, SUBMISSION_REASON_MAX - 1).replace(/\s+\S*$/, '')}…`;
}

export function reasonProblem(reason: string): string | null {
  const text = reason.trim();
  if (!text) return 'say why, in a sentence the developer will read';
  if (text.length > SUBMISSION_REASON_MAX) return `keep the reason to ${SUBMISSION_REASON_MAX} characters (it is ${text.length})`;
  return null;
}

/** A catalog id the build went out under: the id rule, and in the published catalog index already. */
export function gameIdProblem(id: string, catalogIds: ReadonlySet<string>): string | null {
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(id)) return 'a catalog id is lower-case letters, digits and dashes, starting with a letter';
  if (!catalogIds.has(id)) return `${id} is not in apps/web/public/catalog/index.json: package it, add it to the catalog (npm run catalog), deploy, then mark it published`;
  return null;
}

/** The env file's name of the owner's review secret (root `.env.local`, never printed). */
export const REVIEW_SECRET_NAME = 'SAP_REVIEW_SECRET';

/** A new review secret: 32 random bytes, base64url (43 characters). */
export const newReviewSecret = (): string => randomBytes(32).toString('base64url');

export const secretHash = (secret: string): string => createHash('sha256').update(secret, 'utf8').digest('hex');

/** The env file's text with the secret set (an existing line replaced in place, else appended). */
export function withSecret(envText: string, secret: string): string {
  const line = `${REVIEW_SECRET_NAME}=${secret}`;
  const pattern = new RegExp(`^(export\\s+)?${REVIEW_SECRET_NAME}=.*$`, 'm');
  if (pattern.test(envText)) return envText.replace(pattern, line);
  const base = envText.length && !envText.endsWith('\n') ? `${envText}\n` : envText;
  return `${base}# Step 41: the owner's review secret (npm run submissions:*); Supabase keeps only its SHA-256 (private.review_secrets).\n${line}\n`;
}

/** The SQL for the dashboard's SQL editor: register the hash (and, rotating, retire every other). */
export function secretSql(hash: string, rotate: boolean, today: string): string[] {
  const insert = `insert into private.review_secrets (hash, note) values ('${hash}', 'npm run submissions:secret ${today}') on conflict (hash) do nothing;`;
  return rotate ? [insert, `delete from private.review_secrets where hash <> '${hash}';`] : [insert];
}
