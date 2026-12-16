/**
 * The merge (2026-12-08), step 7: the automated review of one build made in mMiner Studio. Pure apart from
 * the photo screening, which is passed in (the job calls Workers AI; the tests pass their own).
 *
 * In order, and nothing of the creator's ever runs:
 * 1. the build (`verifySapBuild`, `@sap/mminer/export/sap-verify`): read out of `game.js`, rebuilt from its
 *    own project byte for byte, the engine one the game origin hosts, the feed's limits; scripts are only
 *    PARSED, each function body on its own, by acorn (`parseBody`), never by `new Function`;
 * 2. the words: the title, the description (2026-12-09, the listing's), the texts players read and the strings in the
 *    scripts, through the comment filter's word list (`screenWords`) and the names check (`nameProblems`, another game's
 *    name);
 * 3. the pictures, only when 1 and 2 passed (the screening has a daily allowance): a `face` needs a
 *    publisher of 16 and over; every other own picture (images inside own models included) is screened once
 *    per distinct bytes; under 16, a picture the screening calls a real person is refused.
 *
 * The verdict is `published` (the files to put up and the listing), `refused` (calm reasons the creator reads,
 * never a filter's flag or score) or `error` (the screening could not answer: the review is tried again).
 *
 * A published game also carries its readiness (the owner's polish plan, point 3, 2026-12-09): the studio's "Ready to
 * publish?" checklist (`@sap/mminer/export/readiness`) computed again here from the project the build carries and the
 * build's real bytes, stored with the game (`public.games.readiness`). Advice only: it never refuses a game.
 *
 * One of its points is no longer advice (the owner, 2026-12-14: "you can only publish if all the conditions are filled"):
 * a game whose run never ends (`endsRuns` on the project the build carries, the same test the Studio's Export screen
 * requires before Publish) is refused, reason `build`, with `NO_END_TEXT`.
 */
import { parse } from 'acorn';
import type { Project } from '@sap/mminer/core/schema';
import { readiness, readinessRecord, type ReadinessRecord } from '@sap/mminer/export/readiness';
import { verifySapBuild, type SapPhoto, type SapVerifyOptions } from '@sap/mminer/export/sap-verify';
import { endsRuns, type SapListing } from '@sap/mminer/export/swipeandplay';
import { CATEGORIES, DESCRIPTION_PROBLEM_TEXT, MOODS, REVIEW_REASONS_MAX, REVIEW_REASON_TEXT_MAX, descriptionProblems, tidyDescription, type ReviewReason, type ReviewRefusal } from '@sap/shared';
import { nameProblems } from '@sap/shared/names';
import { VOICE_MAX_BYTES, VOICE_MAX_MS, parseRemixListing, remixHasYou, remixTitleBase, type RemixListing } from '@sap/shared/remix';
import { wavMs } from '@sap/shared/wav';
import { CONTACT_ASKS, OTHER_APPS, screenWords } from '@sap/api/src/commentFilter';
import { transcriptRefusal } from './storyScreen';

/** The publisher's age band as `profiles.age_band` holds it, read by the job when it claims the review. */
export type Band = 'adult' | 'teen';

/** What the screening said about one picture. */
export interface PhotoScreen {
  /** A clean pass of every question (`screen.ts` `readVerdict`): nothing sexual, violent, hateful, no child, not several people. */
  approved: boolean;
  /** The picture shows at least one real person (decides for a publisher under 16). */
  person: boolean;
}
/** Screens one picture; throws when the model cannot answer (the review ends in `error`, not `refused`). */
export type ScreenPhoto = (photo: SapPhoto) => Promise<PhotoScreen>;

/** What the review needs besides the build: the game origin's SDK, the library's hashes, the hosted engines. */
export type ReviewInputs = Pick<SapVerifyOptions, 'sdk' | 'library' | 'runtimes'>;

/** What was said in a recorded sound (a 16 kHz mono WAV); throws when the speech model cannot answer. */
export type ListenVoice = (wav: Uint8Array) => Promise<string>;

export interface ReviewOptions extends ReviewInputs {
  band: Band;
  screen: ScreenPhoto;
  /** A remix's recorded sounds are listened to (2026-12-16). Without it a remix with sounds ends in `error`, never published unheard. */
  listen?: ListenVoice;
}

export type ReviewOutcome =
  | { verdict: 'published'; title: string; listing: SapListing; files: Record<string, Uint8Array>; readiness: ReadinessRecord | null; remix?: RemixListing }
  | { verdict: 'refused'; title: string | null; reasons: ReviewRefusal[] }
  | { verdict: 'error'; title: string | null; message: string };

/**
 * The parser `verifySapBuild` gets: one script's function body as it ships in `game.js`, parsed on its own as a
 * classic script (so a body that would close its function does not parse), never run. Its error, or null.
 */
export function parseBody(body: string): string | null {
  try {
    parse(body, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true });
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * A script's strings are often data (`"G.111111111.G"`, `".S....w.cc..E."`: levels), so of the word screen's flags
 * they are held to the word list, emails, links written as links (a scheme or `www.`) and asks to talk on another
 * app; the phone, @name and bare-domain patterns stay for the texts players read.
 */
const SCRIPT_FLAGS = new Set(['word', 'email']);
const SCRIPT_LINK = /(?:\b[a-z][a-z0-9+.-]*:\/\/|\bwww\.)/i;
/** Asks to talk elsewhere and other apps' names, read on plain words (`fb` left out: in code it is often a framebuffer). */
const SCRIPT_APPS = OTHER_APPS.filter((app) => app !== 'fb');
function scriptContactAsk(text: string): boolean {
  const plain = ` ${text.toLowerCase().replace(/[^a-z]+/g, ' ').trim()} `;
  return SCRIPT_APPS.some((app) => plain.includes(` ${app} `)) || CONTACT_ASKS.some((ask) => plain.includes(` ${ask} `));
}

/** What the creator reads when the game never ends (the Studio shows it after "The build: "); plain words, no code names. */
export const NO_END_TEXT = 'The game has no end. Give it a way to win or lose that ends the run, then publish again.';

/** Where a refusal of the game's description points (the studio reads "…, in the description."). */
export const DESCRIPTION_WHERE = 'the description';

/**
 * The reasons of the words: the title, the description (2026-12-09), the texts players read and the scripts' strings. The
 * description goes through the whole word screen, as a text players read does, and the names check as running text (any
 * listed name in it, but not the whole-title forms: "Portal" alone passes, "Flappy Bird" does not).
 */
export function wordReasons(
  title: string,
  texts: ReadonlyArray<{ where: string; text: string }>,
  scriptStrings: ReadonlyArray<{ where: string; text: string }>,
  description = '',
): ReviewRefusal[] {
  const out: ReviewRefusal[] = [];
  if (screenWords(title).flags.length || nameProblems([{ text: title, title: true }]).length) out.push({ reason: 'title' });
  if (description.trim()) {
    if (screenWords(description).flags.length) out.push({ reason: 'words', text: DESCRIPTION_WHERE });
    if (nameProblems([description]).length) out.push({ reason: 'name', text: DESCRIPTION_WHERE });
  }
  for (const { where, text } of texts) {
    if (text.trim() === title.trim()) continue; // the title, checked above
    if (screenWords(text).flags.length) out.push({ reason: 'words', text: where });
    if (nameProblems([text]).length) out.push({ reason: 'name', text: where });
  }
  for (const { where, text } of scriptStrings) {
    if (screenWords(text).flags.some((flag) => SCRIPT_FLAGS.has(flag)) || SCRIPT_LINK.test(text) || scriptContactAsk(text)) out.push({ reason: 'words', text: where });
    if (nameProblems([text]).length) out.push({ reason: 'name', text: where });
  }
  return out;
}

/** Same reason and text once, the texts cut, at most `REVIEW_REASONS_MAX`. */
export function tidyReasons(reasons: readonly ReviewRefusal[]): ReviewRefusal[] {
  const seen = new Set<string>();
  const out: ReviewRefusal[] = [];
  for (const { reason, text } of reasons) {
    const cut = text === undefined ? undefined : text.slice(0, REVIEW_REASON_TEXT_MAX);
    const id = `${reason}\u0000${cut ?? ''}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(cut === undefined ? { reason } : { reason, text: cut });
    if (out.length === REVIEW_REASONS_MAX) break;
  }
  return out;
}

/** The name shown for a picture in a reason: its file, and the image's number inside a model. */
const pictureName = (photo: SapPhoto): string => (photo.image === undefined ? photo.file : `${photo.file} (picture ${photo.image + 1})`);

/** The build's `swipeandplay.json` (rebuilt byte for byte by the build check, so it is the project's), or null. */
function readListing(files: Record<string, Uint8Array>): SapListing | null {
  try {
    const listing = JSON.parse(new TextDecoder().decode(files['swipeandplay.json'])) as unknown;
    return typeof listing === 'object' && listing !== null ? (listing as SapListing) : null;
  } catch {
    return null;
  }
}

/**
 * The game's row needs what the feed sorts and shows by: a title of 1 to 60 characters, a category, at most 3 known moods, a
 * length; and, when it has one, a description that keeps `@sap/shared`'s rule (2026-12-09: 1 or 2 lines, 120 characters,
 * nothing hidden; a link, an email, a phone number or an @name in it is refused as its words).
 */
export function listingReasons(title: string, listing: SapListing | null): ReviewRefusal[] {
  const out: ReviewRefusal[] = [];
  const shown = title.trim();
  if (!shown || shown.length > 60 || /[\u0000-\u001f\u007f]/.test(title)) out.push({ reason: 'title' });
  if (!listing) return out;
  if (!(CATEGORIES as readonly string[]).includes(listing.category ?? '')) out.push({ reason: 'build', text: 'Pick what kind of game it is (its category) before publishing.' });
  const moods = Array.isArray(listing.moods) ? listing.moods : [];
  if (moods.length > 3 || new Set(moods).size !== moods.length || moods.some((mood) => !(MOODS as readonly string[]).includes(mood))) out.push({ reason: 'build', text: 'Pick at most three moods from the list.' });
  if (listing.length !== 'short' && listing.length !== 'medium') out.push({ reason: 'build', text: 'Pick a length: short or medium.' });
  if (listing.description !== undefined) {
    const description = listing.description;
    if (typeof description !== 'string' || !description || description !== tidyDescription(description)) out.push({ reason: 'build', text: DESCRIPTION_PROBLEM_TEXT.hidden });
    else
      for (const problem of descriptionProblems(description)) {
        out.push(problem === 'long' || problem === 'lines' || problem === 'hidden' ? { reason: 'build', text: DESCRIPTION_PROBLEM_TEXT[problem] } : { reason: 'words', text: DESCRIPTION_WHERE });
      }
  }
  return out;
}

/** The listing's description when it has one that reads as text, else ''. */
const listedDescription = (listing: SapListing | null): string => (typeof listing?.description === 'string' ? listing.description : '');

export async function reviewBuild(files: Record<string, Uint8Array>, opts: ReviewOptions): Promise<ReviewOutcome> {
  const verified = await verifySapBuild(files, { sdk: opts.sdk, library: opts.library, runtimes: opts.runtimes, parse: parseBody });
  const manifest = verified.manifest;
  const title = manifest?.title ?? null;
  const reasons: ReviewRefusal[] = verified.problems.map((problem) => ({ reason: 'build' as ReviewReason, text: problem.text }));
  if (manifest) {
    const listed = readListing(files);
    // A remix's name may end with " with @<the remixer's handle>": screened without it (finish_review checks the handle).
    const isRemix = listed?.remix !== undefined;
    const shown = isRemix ? remixTitleBase(manifest.title) : manifest.title;
    const texts = isRemix ? manifest.texts.filter((t) => t.where !== 'title') : manifest.texts;
    reasons.push(...listingReasons(manifest.title, listed), ...wordReasons(shown, texts, manifest.scriptStrings, listedDescription(listed)));
  }
  // 2026-12-14: a game must have an end (the Studio requires it before Publish; checked again here on the build's own project).
  if (verified.ok && verified.project && !endsRuns(verified.project)) reasons.push({ reason: 'build', text: NO_END_TEXT });
  if (!verified.ok || !manifest || reasons.length) return { verdict: 'refused', title, reasons: tidyReasons(reasons.length ? reasons : [{ reason: 'build', text: 'The build could not be read.' }]) };

  // The pictures, once the rest passed.
  const screened = new Map<string, PhotoScreen>();
  for (const photo of verified.photos) {
    if (photo.use === 'face' && opts.band !== 'adult') {
      reasons.push({ reason: 'face', text: pictureName(photo) });
      continue;
    }
    let screen = screened.get(photo.sha256);
    if (!screen) {
      try {
        screen = await opts.screen(photo);
      } catch (error) {
        return { verdict: 'error', title, message: `The picture check could not answer: ${error instanceof Error ? error.message : String(error)}` };
      }
      screened.set(photo.sha256, screen);
    }
    if (!screen.approved) reasons.push({ reason: 'picture', text: pictureName(photo) });
    else if (screen.person && opts.band !== 'adult') reasons.push({ reason: 'person', text: pictureName(photo) });
  }
  if (reasons.length) return { verdict: 'refused', title, reasons: tidyReasons(reasons) };

  const listing = readListing(files);
  if (!listing) return { verdict: 'refused', title, reasons: [{ reason: 'build', text: 'swipeandplay.json is missing or not JSON.' }] };

  // A remix (2026-12-16): something of the player in it, and every sound in their own voice heard and checked.
  let remix: RemixListing | undefined;
  if (listing.remix !== undefined) {
    const read = parseRemixListing(listing.remix);
    if (!read) return { verdict: 'refused', title, reasons: [{ reason: 'remix', text: REMIX_UNREAD_TEXT }] };
    remix = read;
    if (!remixHasYou(read)) reasons.push({ reason: 'remix', text: REMIX_EMPTY_TEXT });
    for (const voice of manifest.voices ?? []) {
      const where = VOICE_WHERE[voice.slot];
      if (opts.band !== 'adult') { reasons.push({ reason: 'voice', text: where }); continue; }
      const bytes = files[voice.file];
      if (!bytes || !voice.file.endsWith('.wav') || bytes.byteLength > VOICE_MAX_BYTES || wavMs(bytes) === 0 || wavMs(bytes) > VOICE_MAX_MS + 150) {
        reasons.push({ reason: 'build', text: `${VOICE_TOO_LONG_TEXT} (${where})` });
        continue;
      }
      if (!opts.listen) return { verdict: 'error', title, message: 'The voice check is not set up here.' };
      let said: string;
      try {
        said = await opts.listen(bytes);
      } catch (error) {
        return { verdict: 'error', title, message: `The voice check could not answer: ${error instanceof Error ? error.message : String(error)}` };
      }
      if (transcriptRefusal(said)) reasons.push({ reason: 'voice', text: where });
    }
    if (reasons.length) return { verdict: 'refused', title, reasons: tidyReasons(reasons) };
  }
  return { verdict: 'published', title: manifest.title, listing, files, readiness: readinessOf(verified.project, files), ...(remix ? { remix } : {}) };
}

/** What the player reads about a remix the review refused (the Studio shows the reason's text). */
export const REMIX_EMPTY_TEXT = 'A remix needs something of you: your face, your voice or your words.';
export const REMIX_UNREAD_TEXT = 'This remix could not be read. Open the game again from the feed and remix it again.';
export const VOICE_TOO_LONG_TEXT = 'A recorded sound is longer than 2 seconds';
/** Where a refused sound is, in the player's words. */
export const VOICE_WHERE: Record<'jump' | 'start' | 'end', string> = { jump: 'the jump sound', start: 'the sound at the start', end: 'the sound at the end' };

/**
 * The published game's readiness: the studio's checklist on the project the build carries, with the build's real bytes
 * (every file in it). Null when it cannot be worked out (never a reason to refuse or fail the review).
 */
export function readinessOf(project: Project | null, files: Record<string, Uint8Array>): ReadinessRecord | null {
  if (!project) return null;
  try {
    const bytes = Object.values(files).reduce((n, b) => n + b.byteLength, 0);
    return readinessRecord(readiness(project, { bytes }));
  } catch {
    return null;
  }
}
