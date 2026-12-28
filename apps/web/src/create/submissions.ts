import { mark, t, told } from '@sap/shared/i18n';
import {
  SUBMISSION_MAX_BYTES,
  SUBMISSION_NOTE_MAX,
  ZIP_PROBLEM_WORDS,
  inspectZip,
  isSubmissionStatus,
  submissionFieldIssues,
  type SubmissionFields,
  type SubmissionIssues,
  type SubmissionKind,
  type SubmissionStatus,
  type ZipProblem,
} from '@sap/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { previewTrack } from '@sap/shared/preview';
import { NAME_POLICY, submissionTitleProblem } from '@sap/shared/names';
import type { AccountView } from '../identity/account';
import type { AgeBand } from '../identity/age';
import { appCloud } from '../supabase/cloud';
import { timeoutSignal } from '../supabase/photosApi';
import { SUBMISSIONS_PATH } from '../supabase/submissionsApi';

/**
 * Submit a game (step 41, `u70s587`; docs/submissions.md): the Create chunk's client for the web origin's
 * `/api/submissions` (`apps/api`), the form's checks and the page's words. A developer (a signed-in account
 * of 16 and over) uploads a zipped HTML5 build with its title, moods, length, category and an optional
 * note, ticking that they own the rights and that it follows the rules; every signed-in player (a guest's
 * creator games too) sees one list of their submissions and where each stands.
 */
export type SubmitAccess = 'allowed' | 'guest' | 'teen' | 'unknown';

/**
 * Who may upload (the owner's default, the same rule as the photo tool's and the function's): a signed-in
 * account whose profile says 16 and over. A guest is invited to sign in; a teen sees their list only; an
 * account whose band the device has not read yet waits for it. One rule: change it here and in
 * `apps/api/src/submissions.ts` (the server's) together.
 */
export function submitAccess(view: AccountView): SubmitAccess {
  if (view.kind !== 'account') return 'guest';
  if (view.band === 'adult') return 'allowed';
  return view.band === 'teen' ? 'teen' : 'unknown';
}

/**
 * The account's age band as its profile says (step 36: read again when Create opens; another device may have answered
 * younger, the owner may have corrected it); null when the profile has none. Moved here from the photo tool's rules when
 * the makers went (branch app-without-engine): Submit a game is its one reader now.
 */
export async function readAccountBand(client: Pick<SupabaseClient, 'from'>, account: string): Promise<AgeBand | null> {
  const { data, error } = await client.from('profiles').select('age_band').eq('id', account).maybeSingle();
  if (error) throw new Error(error.message);
  const band = (data as { age_band?: unknown } | null)?.age_band;
  return band === 'teen' || band === 'adult' ? band : null;
}

/** Where a row stands: a submission's status, or `private`, a creator game its maker hid from players (2026-12-28: "Hide" in Your games; without it the row was gone from this list). */
export type ItemStatus = SubmissionStatus | 'private';
const itemStatus = (kind: SubmissionKind, status: unknown): ItemStatus | null => (isSubmissionStatus(status) ? status : kind === 'game' && status === 'private' ? 'private' : null);

/** One row of "Your submissions": an uploaded build or a game made in Create. */
export interface SubmissionItem {
  kind: SubmissionKind;
  id: string;
  title: string;
  status: ItemStatus;
  reason: string | null;
  verdict: 'pass' | 'warn' | 'fail' | null;
  game: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The function's rows, each checked (a malformed one is left out). */
export function parseSubmissionRows(json: unknown): SubmissionItem[] {
  const rows = (json as { submissions?: unknown } | null)?.submissions;
  if (!Array.isArray(rows)) throw new Error('not a list of submissions');
  const items: SubmissionItem[] = [];
  for (const raw of rows) {
    const row = raw as Record<string, unknown> | null;
    if (!row || (row.kind !== 'build' && row.kind !== 'game') || typeof row.id !== 'string' || typeof row.title !== 'string') continue;
    const status = itemStatus(row.kind, row.status);
    if (!status) continue;
    const verdict = row.verdict === 'pass' || row.verdict === 'warn' || row.verdict === 'fail' ? row.verdict : null;
    items.push({
      kind: row.kind,
      id: row.id,
      title: row.title,
      status,
      reason: typeof row.reason === 'string' && row.reason ? row.reason : null,
      verdict,
      game: typeof row.game === 'string' ? row.game : null,
      createdAt: typeof row.created_at === 'string' ? row.created_at : '',
      updatedAt: typeof row.updated_at === 'string' ? row.updated_at : '',
    });
  }
  return items;
}

/** What the form sends. */
export interface SubmissionForm extends SubmissionFields {
  file: File | null;
  /** 2026-12-22: the song under the game's card until Play, a `PREVIEW_MUSIC` id; '' or none: we pick one. Sent as the note's last line. */
  song?: string;
}

/** The note as sent (in English whatever the creator's language: the review reads it): what the creator typed, then the song they picked, for the person who adds the game. */
export function noteWithSong(note: string, song: string | undefined): string {
  const track = previewTrack(song);
  return [note.trim(), track ? `Preview song: ${track.id.charAt(0).toUpperCase()}${track.id.slice(1)}` : ''].filter(Boolean).join('\n');
}
/** The note's room for typing: the song's line always fits after it. */
export const NOTE_TYPED_MAX = SUBMISSION_NOTE_MAX - 30;

export type RefusalReason = 'session' | 'not-allowed' | 'too-big' | 'fields' | 'zip' | 'limit';

export type SendResult =
  | { outcome: 'sent'; id: string; status: SubmissionStatus; reused: boolean }
  | { outcome: 'refused'; reason: RefusalReason; fields?: string[]; problem?: ZipProblem }
  | { outcome: 'failed'; why: string };

export interface SubmissionsApi {
  list(): Promise<SubmissionItem[]>;
  send(form: SubmissionForm): Promise<SendResult>;
}

/** The upload gives up after this long (15 MB on a slow phone line). */
export const SUBMIT_TIMEOUT_MS = 180_000;
export const LIST_TIMEOUT_MS = 20_000;

export interface SubmissionsApiOptions {
  /** The player's current access token, or null (no session). */
  token: () => Promise<string | null>;
  fetch?: typeof fetch;
  endpoint?: string;
}

const REFUSALS: Record<string, RefusalReason> = { session: 'session', 'not-allowed': 'not-allowed', 'too-big': 'too-big', fields: 'fields', zip: 'zip', limit: 'limit' };

/** The client, on the given token and network. `list` rejects when the list cannot be read; `send` never rejects. */
export function createSubmissionsApi(options: SubmissionsApiOptions): SubmissionsApi {
  const fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
  const endpoint = options.endpoint ?? SUBMISSIONS_PATH;
  const tokenOf = async () => {
    try {
      return await options.token();
    } catch {
      return null;
    }
  };
  return {
    async list() {
      const token = await tokenOf();
      if (!token) throw new Error('no session');
      const response = await fetchImpl(endpoint, { headers: { authorization: `Bearer ${token}` }, credentials: 'omit', ...timeoutSignal(LIST_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return parseSubmissionRows(await response.json());
    },
    async send(form) {
      const token = await tokenOf();
      if (!token) return { outcome: 'refused', reason: 'session' };
      if (!form.file) return { outcome: 'refused', reason: 'fields', fields: ['build'] };
      const body = new FormData();
      body.append('title', form.title.trim());
      for (const mood of form.moods) body.append('moods', mood);
      body.append('length', form.length);
      body.append('category', form.category);
      body.append('note', noteWithSong(form.note, form.song));
      body.append('rights', form.rights ? 'yes' : 'no');
      body.append('rules', form.rules ? 'yes' : 'no');
      body.append('build', form.file, form.file.name || 'build.zip');
      let response: Response;
      try {
        response = await fetchImpl(endpoint, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body, credentials: 'omit', ...timeoutSignal(SUBMIT_TIMEOUT_MS) });
      } catch {
        return { outcome: 'failed', why: 'offline' };
      }
      const answer = (await response.json().catch(() => null)) as { submission?: { id?: unknown; status?: unknown; reused?: unknown }; error?: unknown; fields?: unknown; problem?: unknown } | null;
      if (response.ok) {
        const sent = answer?.submission;
        if (sent && (typeof sent.id === 'number' || typeof sent.id === 'string') && isSubmissionStatus(sent.status)) return { outcome: 'sent', id: String(sent.id), status: sent.status, reused: sent.reused === true };
        return { outcome: 'failed', why: 'an unexpected answer' };
      }
      const reason = typeof answer?.error === 'string' ? REFUSALS[answer.error] : undefined;
      if (!reason || response.status >= 500) return { outcome: 'failed', why: `HTTP ${response.status}` };
      return {
        outcome: 'refused',
        reason,
        ...(Array.isArray(answer?.fields) ? { fields: answer.fields.filter((f): f is string => typeof f === 'string') } : {}),
        ...(typeof answer?.problem === 'string' && answer.problem in ZIP_PROBLEM_WORDS ? { problem: answer.problem as ZipProblem } : {}),
      };
    },
  };
}

/** The page's words (the locked voice: plain, short, sentence case). */
export const SUBMIT_COPY = {
  entryTitle: t('Made a game elsewhere?'),
  entryLine: t('Upload an HTML5 build for review, and see where all your games stand.'),
  entry: t('Submit a game'),
  title: t('Submit a game'),
  line: t('Made an HTML5 game? Upload it here. We check every build and review it before anyone else plays it.'),
  back: t('Back to your games'),
  mineTitle: t('Your submissions'),
  mineLine: t('Builds you uploaded and games you made in Create, and where each one stands.'),
  mineEmpty: t('Nothing sent yet. Games you publish from Create and builds you upload show up here.'),
  mineLoading: t('Getting your submissions.'),
  mineFailed: t('Your submissions could not be loaded. Check your connection and try again.'),
  mineNone: t('Sign in or publish a game to see your submissions here.'),
  tryAgain: t('Try again'),
  formTitle: t('Upload a build'),
  rulesTitle: t('Before you upload'),
  sdk: t('Download the SDK'),
  guide: t('Read the guide for game makers'),
  sdkLine: t('One script file for your build: it tells the feed when your game is ready, when a run starts, the score and the end.'),
  guest: t('Sign in on your profile to upload a game. Uploads are for players 16 and over.'),
  teen: t('Uploading games is for players 16 and over. Games you make in Create are listed above.'),
  unknown: t('Checking your account. Come back to this page in a moment.'),
  gameTitle: t('Title'),
  moods: t('Moods (one to three)'),
  length: t('How long is a run?'),
  category: t('What kind of game is it?'),
  song: t('Sound on your card (optional)'),
  songListen: (name: string) => t`Listen to ${name}`,
  songStop: t('Stop'),
  songHint: t('Players hear this song on your card until they tap Play. Pick one of ours, or leave it and we pick one that fits your game.'),
  note: t('A note for the review (optional)'),
  noteHint: t('Anything we should know: controls, credits, where it was made.'),
  file: t('Your build, zipped'),
  fileHint: t('A zip of the build folder, with index.html at the top. At most 15 MB.'),
  pick: t('Pick a zip'),
  another: t('Pick another zip'),
  rights: t('I made this game, or I have the rights to share it.'),
  rules: t('It follows the rules above: nothing from other sites, no ads of its own, and it tells the feed if it uses up or down drags.'),
  send: t('Send for review'),
  sending: t('Sending your game. Keep this page open.'),
  fixFirst: t('Fix the marked fields first.'),
  sent: (title: string) => t`${title} is in review. We’ll check it and decide soon; it shows up in the list above.`,
  already: (title: string) => t`You sent this exact build before. ${title} is in the list above.`,
  failed: t('Your game didn’t send. Check your connection and try again.'),
} as const;

/** The rules a build must follow, in a few plain lines (the public guide, `/sdk/guide.html`, says the rest; docs/sdk.md is its source). */
export const SUBMIT_RULES: readonly string[] = [
  t('Add the SDK to your build and call SAP.ready() once the game can start.'),
  t('In preview the game plays itself, silent, and never ends.'),
  t('No sound from your game before the player taps Play. Your card plays the song you pick below.'),
  // 2026-12-22: drags in any direction are a normal choice a game declares (the feed then holds still while it plays).
  t('Taps, holds and sideways drags work as they are. If your game uses drags or swipes that go up or down, say so: SAP.ready({ needsVerticalInput: true }).'),
  // 2026-12-22: the app speaks English and French; a game's language is its maker's choice.
  t('Your game can be in any language. Players see it as you made it: the app does not translate it.'),
  t('Everything loads from your build: no other sites, no ads, no tracking.'),
  t('Portrait, index.html at the top of the zip, 15 MB at most. WebAssembly is fine; workers aren’t.'),
  // v2.0 step 9: other games' names, characters, art, sounds and layouts (docs/safety.md "Other games' names").
  NAME_POLICY,
];

export const LENGTH_WORDS: Readonly<Record<string, string>> = { short: t('Short: a run up to a minute'), medium: t('Medium: up to five minutes') };
export const CATEGORY_WORDS: Readonly<Record<string, string>> = { timing: t('Timing'), runner: t('Runner'), physics: t('Physics') };

/** Where a submission stands, in a few words (the row's lime tag). */
export const STATUS_WORDS: Readonly<Record<ItemStatus, string>> = { review: t('In review'), checked: t('Checked'), published: t('Published'), rejected: t('Not accepted'), private: t('Hidden') };
/** The reason `public.my_submissions()` writes for a game taken down without one: in English, said in the player's language by `told`. */
export const REMOVED_REASON = mark('Removed by the review.');

/** The row's line: what it is, and for a checked or rejected one, what happened. */
export function submissionLine(item: SubmissionItem): string {
  const what = item.kind === 'build' ? t('Uploaded build') : t('Made in Create');
  if (item.status === 'rejected') return item.reason ? `${what}. ${told(item.reason)}` : t`${what}. Not accepted by the review.`;
  if (item.status === 'checked') return item.verdict === 'fail' ? t`${what}. It didn’t pass every check: the review says why.` : t`${what}. It passed the checks: a decision comes next.`;
  if (item.status === 'published') return t`${what}. Live for players.`;
  if (item.status === 'private') return t`${what}. Only you can see it, until you show it again.`;
  return t`${what}. Waiting for the checks and the review.`;
}

/** What the server said no to, in plain words (fields are marked one by one beside them). */
export function refusalWords(result: Extract<SendResult, { outcome: 'refused' }>): string {
  if (result.reason === 'session') return t('Your session ended. Sign in again on your profile, then send it.');
  if (result.reason === 'not-allowed') return SUBMIT_COPY.guest;
  if (result.reason === 'too-big') return ZIP_PROBLEM_WORDS['too-big'];
  if (result.reason === 'limit') return t('You’ve sent three builds today. Send this one tomorrow.');
  if (result.reason === 'zip') return ZIP_PROBLEM_WORDS[result.problem ?? 'damaged'];
  return SUBMIT_COPY.fixFirst;
}

/** The file's problem before anything is sent (its name, its size, then its contents as a zip), or null. */
export async function fileIssue(file: File | null): Promise<string | null> {
  if (!file) return t('Pick the zip of your build.');
  if (file.size === 0) return ZIP_PROBLEM_WORDS.empty;
  if (file.size > SUBMISSION_MAX_BYTES) return ZIP_PROBLEM_WORDS['too-big'];
  if (!/\.zip$/i.test(file.name)) return ZIP_PROBLEM_WORDS['not-a-zip'];
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return t('That file didn’t open. Pick it again.');
  }
  const zip = inspectZip(bytes);
  return zip.ok ? null : ZIP_PROBLEM_WORDS[zip.problem];
}

/** Everything wrong with the form, field by field (`build` is the file's), in plain words. */
export async function formIssues(form: SubmissionForm): Promise<SubmissionIssues> {
  const issues = submissionFieldIssues(form);
  // v2.0 step 9: the title cannot carry another game's name (the line names it).
  const named = issues.title ? null : submissionTitleProblem(form.title);
  if (named) issues.title = named;
  const file = await fileIssue(form.file);
  return file ? { ...issues, build: file } : issues;
}

declare global {
  interface Window {
    /** Dev builds only (the e2e): a stand-in access token, so the page calls the (routed) function without Supabase. */
    __sapSubmitToken?: string;
  }
}

/** Dev and design-lint builds without a server: a list to render (a creator game in review, a checked build, a rejected one). */
export function seedSubmissionsApi(now: number = Date.now()): SubmissionsApi {
  const at = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
  const rows: SubmissionItem[] = [
    { kind: 'build', id: '3', title: 'Lantern Leap', status: 'checked', reason: null, verdict: 'pass', game: null, createdAt: at(5), updatedAt: at(2) },
    { kind: 'game', id: 'seed-runner', title: 'Dune Dash', status: 'review', reason: null, verdict: null, game: 'seed-runner', createdAt: at(26), updatedAt: at(26) },
    { kind: 'build', id: '1', title: 'Moon Mortar', status: 'rejected', reason: 'It loads its fonts from another site. Put them in the build and send it again.', verdict: 'fail', game: null, createdAt: at(80), updatedAt: at(50) },
  ];
  return {
    list: async () => rows,
    send: async () => ({ outcome: 'failed', why: 'no server in this build' }),
  };
}

/**
 * The app's client: with Supabase, the cloud session's token; in a dev build, the e2e's stand-in token
 * (`window.__sapSubmitToken`, read under `import.meta.env.DEV` only); in dev and lint builds without a
 * server, the seed (`seedAllowed`); else null (the page says it cannot reach the server).
 */
export function appSubmissionsApi({ seedAllowed = false }: { seedAllowed?: boolean } = {}): SubmissionsApi | null {
  const cloud = appCloud();
  if (cloud) {
    return createSubmissionsApi({
      token: async () => {
        await cloud.session.ready();
        const client = await cloud.client();
        const { data } = await client.auth.getSession();
        return data.session?.access_token ?? null;
      },
    });
  }
  if (import.meta.env.DEV && typeof window !== 'undefined' && typeof window.__sapSubmitToken === 'string') {
    const stand = window.__sapSubmitToken;
    return createSubmissionsApi({ token: async () => stand });
  }
  return seedAllowed ? seedSubmissionsApi() : null;
}
