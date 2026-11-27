import { deckNameProblems, dialRangeIssues, validateDeck, type Deck } from '@sap/deck';
import type { PublishReason } from '@sap/shared';
import { creatorName, type CreationsSync, type SubmitAnswer } from '../create/creations';
import { PUBLISH_REASON_LINES } from '../supabase/publishApi';
import type { StudioDraft, StudioDrafts, StudioSubmission } from './drafts';
import { CATALOG_V2_ALLOWED, catalogV2Page } from '../catalog/gate';

/**
 * Studio's Publish (v2.0 step 14d, `e2studi`): the first client to send a DECK to the publish function (`POST
 * /api/games/publish`, its deck branch: `@sap/deck` `validateCreatorDeck`, the SQL, other games' names, the text filter on
 * the title and every word of the deck, the poster). Lite's path (`create/Editor.tsx`, `create/creations.ts`) with the same
 * seam (`CreationsSync`, `supabase/publishApi.ts`) and the same states, kept on the Studio draft (`drafts.ts`):
 *
 * 1. on the phone, before anything is sent: the whole check with names (`validateDeck`); another game's name is refused
 *    naming it, with Fix it on the title or the thing; a deck that would not pass says so (never sent);
 * 2. the deck as it goes (`deckForPublish`: the creator's name, no preview) and the poster of its first card;
 * 3. `checking` while the server checks, then `live` (published in the games table, poster first; no feed plays decks yet), `refused` (a calm reason or
 *    the name; still a draft) or `waiting` (offline, a server failure: it goes again when Studio opens, `flushStudio`);
 *    a guest's game is `local` with the line to sign in (never sent).
 *
 * A Studio game is not added to this device's feed (Lite's games are) and no other feed plays it either: the feed takes
 * decks with the catalog step (PLAN step 20). So a `live` deck is published in the server's games table and waits there;
 * the bar says it passed the checks and is saved for when Studio games open to players, Studio's home tags it Ready
 * (v2.0 step 15: the words of 14d promised "Everyone can play it now", which was not true).
 */
export const STUDIO_PUBLISH_COPY = {
  publish: 'Publish',
  checking: 'Checking…',
  checkingLine: 'Checking the title, the words and the pictures. It takes a few seconds.',
  fix: 'Fix it',
  // v2.0 step 15: true words. A published deck is in the server's games table, but no feed plays decks until the catalog
  // step (PLAN step 20), so it passed the checks and waits there; it is not "live for everyone" yet.
  live: (title: string) => `${title} passed the checks. It’s saved for when Studio games open to players.`,
  liveLine: 'Passed the checks. Saved for when Studio games open to players.',
  // v2.0 step 22: behind the catalog gate Studio games open to players (the feed plays published decks): the true words there.
  liveOpen: (title: string) => `${title} is live. Players find it in their feed.`,
  liveLineOpen: 'Live: players find it in their feed.',
  changed: 'Passed the checks. Publish again to send your changes.',
  waiting: 'Not sent yet: it goes when you are online and open Studio again.',
  broken: 'This game can’t play like this. Undo the last change, then publish.',
  needsFix: 'Something in the game needs a fix before it can be published.',
  states: { checking: 'Checking', live: 'Ready', refused: 'Not published', waiting: 'Waiting', local: 'On this device' } as Record<StudioSubmission['state'], string>,
} as const;

/** Where a refusal's Fix it goes: the field it names (`title`, a thing by id), or nothing to focus. */
export type PublishFix = { kind: 'title' } | { kind: 'thing'; id: string } | null;

export interface PublishRefusal {
  reason: PublishReason;
  message: string;
  name?: string;
  fix: PublishFix;
}

/** The deck as it is sent: the creator's name on it (the server puts the account's handle there anyway), no preview. */
export function deckForPublish(deck: Deck, creator: string = creatorName()): Deck {
  const { preview: _preview, ...rest } = deck;
  return { ...rest, creator: creator.slice(0, 40) || 'a guest' };
}

/** Where a name's or an issue's path points: the title, a thing (its tray), else nothing. */
function fixOf(path: string, deck: Deck): PublishFix {
  if (path === 'title') return { kind: 'title' };
  const thing = /^things\[(\d+)\]/.exec(path);
  const id = thing ? deck.things[Number(thing[1])]?.id : undefined;
  return id ? { kind: 'thing', id } : null;
}

/** What the phone refuses before anything is sent (another game's name, a deck that would not pass), or null. */
export function publishProblem(deck: Deck): PublishRefusal | null {
  const named = deckNameProblems(deck)[0];
  if (named) return { reason: named.field, message: named.message, name: named.name, fix: fixOf(named.path, deck) };
  // v2.0 step 29: a custom dial past its cap (a hand-edited deck: Studio's slider stops at the ends) is refused in the
  // dial's own words; the game still plays, at the clamp.
  const dial = dialRangeIssues(deck)[0];
  if (dial) return { reason: 'game', message: `${dial.message}.`, fix: null };
  const checked = validateDeck(deck);
  if (!checked.ok) return { reason: 'game', message: STUDIO_PUBLISH_COPY.needsFix, fix: fixOf(checked.issues[0]?.path ?? '', deck) };
  return null;
}

/** The submission a server answer leaves (Lite's `answered`). */
export function submissionOf(answer: SubmitAnswer, at: number): StudioSubmission {
  if (!answer.ok) return { state: 'refused', at, message: answer.message, reason: answer.reason ?? 'game' };
  if (answer.state === 'live') return { state: 'live', at };
  return { state: 'local', at, ...(answer.message ? { message: answer.message } : {}) };
}

/** A refused submission's refusal (the calm reason, the name), for the bar. */
export function refusalOf(submission: StudioSubmission | undefined, deck: Deck): PublishRefusal | null {
  if (submission?.state !== 'refused') return null;
  const reason = submission.reason ?? 'game';
  const named = submission.name ? deckNameProblems(deck).find((p) => p.name === submission.name) : undefined;
  return { reason, message: submission.message ?? PUBLISH_REASON_LINES[reason], ...(submission.name ? { name: submission.name } : {}), fix: named ? fixOf(named.path, deck) : reason === 'title' ? { kind: 'title' } : null };
}

/** v2.0 step 22: whether the feed plays published Studio games (behind the catalog gate; folded away in production without the flag). */
export const studioGamesOpen = (): boolean => CATALOG_V2_ALLOWED && catalogV2Page();

/** The bar's line once a game is live (the true words with the gate on or off). */
export const liveWords = (title: string): string => (studioGamesOpen() ? STUDIO_PUBLISH_COPY.liveOpen(title) : STUDIO_PUBLISH_COPY.live(title));

/** The line under Publish for a draft's state (none for a draft never published or a refusal: the bar shows that one). */
export function publishLine(draft: Pick<StudioDraft, 'submission' | 'published' | 'deck'>): string | null {
  const s = draft.submission;
  if (!s) return null;
  if (s.state === 'live') return JSON.stringify(draft.published) === JSON.stringify(deckForPublish(draft.deck, draft.published?.creator)) ? (studioGamesOpen() ? STUDIO_PUBLISH_COPY.liveLineOpen : STUDIO_PUBLISH_COPY.liveLine) : STUDIO_PUBLISH_COPY.changed;
  if (s.state === 'waiting') return STUDIO_PUBLISH_COPY.waiting;
  if (s.state === 'local') return s.message ?? PUBLISH_REASON_LINES.account;
  if (s.state === 'checking') return STUDIO_PUBLISH_COPY.checkingLine;
  return null;
}

/** The one send of a draft in flight, by store and id (a second tap waits for the first). */
const inFlight = new WeakMap<StudioDrafts, Map<string, Promise<StudioDraft | undefined>>>();
const sendingOf = (drafts: StudioDrafts) => {
  let map = inFlight.get(drafts);
  if (!map) inFlight.set(drafts, (map = new Map()));
  return map;
};

/**
 * Publishes a Studio draft: `checking`, the sync's answer read into the draft (`live` with the poster's key, `refused`
 * with its reason and the name, `local` for a guest), `waiting` when it could not ask. Without a sync (tests, the lint,
 * a build without a server) the game is `local`: kept on this device. Resolves with the draft as it ends.
 */
export function publishDraft(drafts: StudioDrafts, id: string, sync: CreationsSync | null, poster: string | null, now: () => number = Date.now): Promise<StudioDraft | undefined> {
  const sending = sendingOf(drafts);
  const pending = sending.get(id);
  if (pending) return pending;
  const draft = drafts.get(id);
  if (!draft) return Promise.resolve(undefined);
  const game = deckForPublish(draft.deck);
  drafts.mark(id, (d) => {
    const { poster: _old, ...rest } = d;
    return { ...rest, published: game, submission: { state: sync ? 'checking' : 'local', at: now() }, ...(poster ? { poster } : {}) };
  });
  if (!sync) return Promise.resolve(drafts.get(id));
  const run = sync
    .submit(game as unknown as Record<string, unknown>, poster ? { poster } : {})
    .then(
      (answer) =>
        drafts.mark(id, (d) => {
          const { media: _media, ...rest } = d;
          const submission = submissionOf(answer, now());
          const names = !answer.ok && answer.message !== PUBLISH_REASON_LINES[answer.reason ?? 'game'] ? deckNameProblems(game).find((p) => p.message === answer.message) : undefined;
          return { ...rest, submission: names ? { ...submission, name: names.name } : submission, ...(answer.ok && answer.state === 'live' && answer.poster ? { media: { poster: answer.poster } } : {}) };
        }),
      () => drafts.mark(id, (d) => ({ ...d, submission: { state: 'waiting', at: now() } })),
    )
    .finally(() => sending.delete(id));
  sending.set(id, run);
  return run;
}

/** Sends the Studio games still waiting (Studio's home, when it opens); resolves when every send answered. */
export async function flushStudio(drafts: StudioDrafts, sync: CreationsSync | null): Promise<void> {
  if (!sync) return;
  const sending = sendingOf(drafts);
  const due = drafts.list().filter((d) => d.submission?.state === 'waiting' || (d.submission?.state === 'checking' && !sending.has(d.id)));
  await Promise.all(due.map((d) => publishDraft(drafts, d.id, sync, d.poster ?? null)));
}
