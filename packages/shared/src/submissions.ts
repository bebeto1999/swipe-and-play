import { t } from './i18n';
import { CATEGORIES, GAME_LENGTHS, GAME_MOODS_MAX, isCategory, isMood } from './vocabulary';

/**
 * Developer submissions (step 41, `u70s587`): a developer uploads a zipped HTML5 build from the Submit a
 * game page; the web origin's function (`apps/api`, `POST /api/submissions`) checks it, stores it in the
 * media bucket at `submissions/<user>/<sha256>.zip` and records it in review; the owner reviews it on the PC
 * (`npm run submissions:*`, the checker, the packager; docs/submissions.md). Plain TS, no imports beyond the
 * vocabulary: the page (lazy Create chunk), the function (Workers) and the owner's CLI (Node) share it. v2.0 step 9:
 * the title's trademark-name check is `submissionTitleProblem` of `@sap/shared/names`, asked by the page and the
 * function beside these issues (this module sits in the main bundle's graph; the list must not).
 */

/** The largest zip a developer may upload: the checker's size budget (`BUDGET.transferBytes`, 15 MB). */
export const SUBMISSION_MAX_BYTES = 15 * 1024 * 1024;
/** What a multipart form may add around the zip (the fields and the boundaries). */
export const SUBMISSION_FORM_OVERHEAD_BYTES = 64 * 1024;

export interface ZipLimits {
  maxEntries: number;
  /** The largest single file, unpacked. */
  maxEntryBytes: number;
  /** All files together, unpacked. */
  maxTotalBytes: number;
}

/** The zip limits the checker unpacks with (`tools/sap-check` `ZIP_LIMITS` takes these) and the upload checks against. */
export const SUBMISSION_ZIP_LIMITS: Readonly<ZipLimits> = { maxEntries: 10_000, maxEntryBytes: 100 * 1024 * 1024, maxTotalBytes: 250 * 1024 * 1024 };

export const SUBMISSION_TITLE_MAX = 60;
export const SUBMISSION_NOTE_MAX = 500;
/** A rejection's reason, as the developer reads it. */
export const SUBMISSION_REASON_MAX = 200;
/** Builds one account may upload in 24 hours (`build_submits_per_day` in SQL: schema.test.ts compares). */
export const SUBMISSIONS_PER_DAY = 3;

/** Where an upload lives in the media bucket (never on a public page: docs/submissions.md "Where the zip lives"). */
export const SUBMISSION_PREFIX = 'submissions/';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const SUBMISSION_KEY_PATTERN = new RegExp(`^submissions/(${UUID})/([0-9a-f]{64})\\.zip$`);
export const submissionKey = (user: string, sha256: string): string => `${SUBMISSION_PREFIX}${user}/${sha256}.zip`;
export function submissionKeyParts(key: unknown): { user: string; sha256: string } | null {
  if (typeof key !== 'string') return null;
  const match = SUBMISSION_KEY_PATTERN.exec(key);
  return match ? { user: match[1] ?? '', sha256: match[2] ?? '' } : null;
}

/** Where a submission stands, as its sender sees it (`uploading` never leaves the server). */
export const SUBMISSION_STATUSES = ['review', 'checked', 'published', 'rejected'] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];
export const isSubmissionStatus = (value: unknown): value is SubmissionStatus => typeof value === 'string' && (SUBMISSION_STATUSES as ReadonlyArray<string>).includes(value);
/** An uploaded build, or a creator game made in Create (`submit_game`): one list for both (`my_submissions`). */
export const SUBMISSION_KINDS = ['build', 'game'] as const;
export type SubmissionKind = (typeof SUBMISSION_KINDS)[number];
/** The checker's verdicts (`tools/sap-check` `Status`). */
export const SUBMISSION_VERDICTS = ['pass', 'warn', 'fail'] as const;
export type SubmissionVerdict = (typeof SUBMISSION_VERDICTS)[number];

/** What the developer fills in beside the zip. */
export interface SubmissionFields {
  title: string;
  moods: string[];
  length: string;
  category: string;
  note: string;
  /** "I made this game or have the rights to share it." */
  rights: boolean;
  /** "It follows the rules: no ads of its own, nothing from other sites, the feed's swipe left alone." */
  rules: boolean;
}

export type SubmissionField = keyof SubmissionFields | 'build';
export type SubmissionIssues = Partial<Record<SubmissionField, string>>;

/** What is wrong with the fields, in plain words, field by field (nothing: ready to send). */
export function submissionFieldIssues(fields: SubmissionFields): SubmissionIssues {
  const issues: SubmissionIssues = {};
  const title = fields.title.trim();
  if (!title) issues.title = t('Give your game a title.');
  else if (title.length > SUBMISSION_TITLE_MAX) issues.title = t`Keep the title to ${SUBMISSION_TITLE_MAX} characters.`;
  if (fields.moods.length < 1 || fields.moods.length > GAME_MOODS_MAX || new Set(fields.moods).size !== fields.moods.length) issues.moods = t('Pick one to three moods.');
  else if (!fields.moods.every(isMood)) issues.moods = t('Pick moods from the list.');
  if (!(GAME_LENGTHS as ReadonlyArray<string>).includes(fields.length)) issues.length = t('Pick how long a run lasts.');
  if (!isCategory(fields.category) || !(SUBMISSION_CATEGORIES as ReadonlyArray<string>).includes(fields.category)) issues.category = t('Pick what kind of game it is.');
  if (fields.note.trim().length > SUBMISSION_NOTE_MAX) issues.note = t`Keep the note to ${SUBMISSION_NOTE_MAX} characters.`;
  if (fields.rights !== true) issues.rights = t('Tick that the game is yours to share.');
  if (fields.rules !== true) issues.rules = t('Tick that the game follows the rules.');
  return issues;
}

/**
 * The categories an uploaded build may declare, and the lengths, for the form's choices. v1.2 step 2: the
 * three action categories only (the SQL's `submissions.category` check); `quiz` and `story` are the
 * engine's text templates, never a build's.
 */
export const SUBMISSION_CATEGORIES = ['timing', 'runner', 'physics'] as const satisfies ReadonlyArray<(typeof CATEGORIES)[number]>;
export const SUBMISSION_LENGTHS = GAME_LENGTHS;

export type ZipProblem = 'empty' | 'too-big' | 'not-a-zip' | 'zip64' | 'damaged' | 'too-many-files' | 'too-large-unpacked' | 'unsafe-path' | 'encrypted' | 'method' | 'no-index' | 'native';

export interface ZipSummary {
  ok: true;
  /** Files in the archive (folders not counted). */
  files: number;
  /** All files together, unpacked (as the archive declares). */
  unpackedBytes: number;
  /** Where the game starts: `index.html` or `<folder>/index.html` (a zip of the build folder). */
  entry: string;
}

export interface ZipRefusal {
  ok: false;
  problem: ZipProblem;
  /** The file or number at fault, for the owner's log (never shown as the reason). */
  detail?: string;
}

/** The plain words for each problem (the page shows them; the function answers the code). */
export const ZIP_PROBLEM_WORDS: Readonly<Record<ZipProblem, string>> = {
  empty: t('That file is empty.'),
  'too-big': t('The zip is over 15 MB. Make the build smaller (squeeze the pictures and sounds) and zip it again.'),
  'not-a-zip': t('That file isn’t a zip. Zip your build folder and pick the zip.'),
  zip64: t('That zip can’t be read. Zip the build folder again with a standard zip tool.'),
  damaged: t('That zip can’t be read. Zip the build folder again with a standard zip tool.'),
  'too-many-files': t('The zip has more than 10,000 files.'),
  'too-large-unpacked': t('The zip unpacks to more than 250 MB, or holds a file over 100 MB.'),
  'unsafe-path': t('A path in the zip climbs out of its folder. Zip the build folder itself.'),
  encrypted: t('The zip has a password. Zip it again without one.'),
  method: t('The zip uses a compression we can’t read. Zip it again with a standard zip tool.'),
  'no-index': t('There’s no index.html at the top of the zip. The game must start from index.html.'),
  native: t('This is an app, not an HTML5 build. Export it for the web first (Unity: WebGL, Godot: Web) and zip that folder.'),
};

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const NATIVE = /\.(exe|msi|msix|appx|apk|aab|xapk|ipa|dmg|pkg|x86_64|x86|appimage|deb|rpm|c3p|yyp)$/i;

/** A safe relative path, `''` for a folder entry, or null for one that could escape (the checker's `safeEntryName` rule). */
function entryName(raw: string): string | null {
  const name = raw.replace(/\\/g, '/');
  if (name.startsWith('/') || /^[a-zA-Z]:/.test(name) || name.split('/').some((part) => part === '..') || name.includes('\0')) return null;
  if (name.endsWith('/')) return '';
  return name
    .split('/')
    .filter((part) => part !== '' && part !== '.')
    .join('/');
}

/**
 * Reads a zip's central directory WITHOUT unpacking it (Workers, the browser and Node alike): a zip at all,
 * within `SUBMISSION_MAX_BYTES` and the checker's limits (files, a file's and the total unpacked size), no
 * path that climbs out, no password, stored or deflated files only, every entry's local header where the
 * directory says, and an `index.html` at the top or inside one wrapping folder (the checker's rule). A
 * native app without an `index.html` is named as such. The checker unpacks and CRC-checks it on the
 * owner's PC; this is the upload's floor.
 */
export function inspectZip(bytes: Uint8Array, limits: ZipLimits = SUBMISSION_ZIP_LIMITS, maxBytes: number = SUBMISSION_MAX_BYTES): ZipSummary | ZipRefusal {
  const refuse = (problem: ZipProblem, detail?: string): ZipRefusal => ({ ok: false, problem, ...(detail ? { detail } : {}) });
  if (bytes.length === 0) return refuse('empty');
  if (bytes.length > maxBytes) return refuse('too-big', String(bytes.length));
  if (bytes.length < 22) return refuse('not-a-zip');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== LOCAL && view.getUint32(0, true) !== EOCD) return refuse('not-a-zip');
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65_535); i -= 1) {
    if (view.getUint32(i, true) === EOCD) {
      end = i;
      break;
    }
  }
  if (end < 0) return refuse('not-a-zip');
  const count = view.getUint16(end + 10, true);
  const size = view.getUint32(end + 12, true);
  const offset = view.getUint32(end + 16, true);
  if (count === 0xffff || offset === 0xffffffff || size === 0xffffffff) return refuse('zip64');
  if (count > limits.maxEntries) return refuse('too-many-files', String(count));
  if (offset + size > end) return refuse('damaged', 'the central directory');
  const decoder = new TextDecoder();
  const names: string[] = [];
  let total = 0;
  let at = offset;
  for (let i = 0; i < count; i += 1) {
    if (at + 46 > end || view.getUint32(at, true) !== CENTRAL) return refuse('damaged', 'the central directory');
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const unpacked = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    if (at + 46 + nameLength > end) return refuse('damaged', 'a file name');
    const raw = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extraLength + commentLength;
    const name = entryName(raw);
    if (name === null) return refuse('unsafe-path', raw);
    if (name === '') continue;
    if (flags & 1) return refuse('encrypted', raw);
    if (method !== 0 && method !== 8) return refuse('method', `${raw}: method ${method}`);
    if (unpacked > limits.maxEntryBytes) return refuse('too-large-unpacked', raw);
    total += unpacked;
    if (total > limits.maxTotalBytes) return refuse('too-large-unpacked', String(total));
    if (local + 30 > offset || view.getUint32(local, true) !== LOCAL) return refuse('damaged', raw);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (start + packed > offset) return refuse('damaged', raw);
    names.push(name);
  }
  // Where the game starts: the top, else one wrapping folder (a zip of the build folder).
  let entry: string | null = names.includes('index.html') ? 'index.html' : null;
  if (!entry) {
    const tops = new Set(names.map((n) => n.split('/')[0]));
    const only = tops.size === 1 ? [...tops][0] : undefined;
    if (only && names.every((n) => n.startsWith(`${only}/`)) && names.includes(`${only}/index.html`)) entry = `${only}/index.html`;
  }
  if (!entry) {
    const native = names.find((n) => NATIVE.test(n)) ?? names.find((n) => n === 'project.godot' || n.endsWith('/project.godot') || /(^|\/)UnityPlayer\.(dll|so|dylib)$/.test(n));
    return native ? refuse('native', native) : refuse('no-index');
  }
  return { ok: true, files: names.length, unpackedBytes: total, entry };
}

/**
 * A stored (uncompressed) zip of these files, CRCs included: the unit tests, the e2e and the live check
 * build their small fixture builds with it (no zip tool, nothing committed). Not for real builds.
 */
export function storedZip(files: ReadonlyArray<readonly [string, string | Uint8Array]>): Uint8Array {
  const encoder = new TextEncoder();
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (data: Uint8Array) => {
    let c = 0xffffffff;
    for (const byte of data) c = (crcTable[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const data = typeof content === 'string' ? encoder.encode(content) : content;
    const nameBytes = encoder.encode(name);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, LOCAL, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(12, 33, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, CENTRAL, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(14, 33, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, nameBytes.length, true);
    entry.setUint32(42, offset, true);
    parts.push(new Uint8Array(local.buffer), nameBytes, data);
    central.push(new Uint8Array(entry.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const directory = central.reduce((sum, part) => sum + part.length, 0);
  const tail = new DataView(new ArrayBuffer(22));
  tail.setUint32(0, EOCD, true);
  tail.setUint16(8, files.length, true);
  tail.setUint16(10, files.length, true);
  tail.setUint32(12, directory, true);
  tail.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(tail.buffer)];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of all) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
