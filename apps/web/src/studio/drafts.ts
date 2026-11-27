import { isDeckJson, type Deck } from '@sap/deck';
import { isPublishReason, readCreatorMedia, type CreatorMedia, type PublishReason } from '@sap/shared';
import { safeLocalStorage, who as currentWho, type KeyValueStore } from '../identity/guest';
import { atStudioTier } from './tier';

/**
 * Studio's drafts on this device (v2.0 step 14): one record per owner (the guest id, the account id) under
 * `studioKey(owner)` (`sap:studio:<owner>`), JSON `{v: 1, decks: [StudioDraft]}`, memory where storage refuses.
 * Studio autosaves every edit here; Clear everything forgets it with every other `sap:` key. A draft is a JSON v2
 * deck plus where it came from (a starter deck, or a Lite game opened in Studio: a copy, the Lite game stays as it is)
 * and, for a Lite game, the converter's notes (what did not carry across), shown when Studio opens it.
 */
export const STUDIO_KEY_PREFIX = 'sap:studio:';
export const STUDIO_VERSION = 1;
/** The most Studio games one owner keeps on a device (the oldest edited go first). */
export const STUDIO_MAX = 30;
export const studioKey = (owner: string): string => `${STUDIO_KEY_PREFIX}${owner}`;

export interface StudioDraft {
  readonly id: string;
  readonly deck: Deck;
  readonly createdAt: number;
  readonly updatedAt: number;
  /**
   * Where it started: a starter deck (`starter`, its name) or a Lite game (`lite`, the creation's id); v2.0 step 22: a remix
   * of a public game (`remix`, that game's id; the deck's `remix` carries the credit) or a bench for a shelf brick's remix
   * (`brick`, that brick's id; `brickRemix` the credit its brick will carry).
   */
  readonly from?: { readonly kind: 'starter' | 'lite' | 'remix' | 'brick'; readonly id: string };
  /** v2.0 step 22 (part 22b): on a bench game, the shelf brick a brick made here remixes. */
  readonly brickRemix?: { readonly id: string; readonly title: string; readonly creator: string; readonly things: readonly string[]; readonly remix?: { readonly of: string; readonly chain: ReadonlyArray<{ readonly id: string; readonly creator: string; readonly title?: string }> } };
  /** A Lite game's converter notes, in plain words. */
  readonly notes?: readonly string[];
  /**
   * v2.0 step 28: a game made by Lite's three questions (`lite/liteDeck.ts` `liteMark`: the starter it began from). The deck
   * is Studio's as any other (Studio opens and changes it; Lite opens it again); the mark only says which editor made it, so
   * Create's root opens it in Lite. It is this device's record, never the published deck.
   */
  readonly lite?: { readonly starter: string; readonly version: number };
  /** v2.0 step 14d: where Publish stands (`studio/publish.ts`); absent: a draft never published. */
  readonly submission?: StudioSubmission;
  /** v2.0 step 14d: the deck as it was last sent to Publish (the live one when `live`). */
  readonly published?: Deck;
  /** v2.0 step 14d: the poster drawn at Publish (a WebP data URL), kept for a send that waited. */
  readonly poster?: string;
  /** v2.0 step 14d: the game's media on the server (the poster's key from the live answer). */
  readonly media?: CreatorMedia;
}

/**
 * v2.0 step 14d: where a Studio game's Publish stands, Lite's states (`create/creations.ts`): `checking` (the server checks
 * it), `live` (published for everyone), `refused` (a calm reason, and the name for another game's; it stays a draft),
 * `waiting` (offline or the server failed: it goes again when Studio opens), `local` (a guest's: kept on this device).
 */
export const STUDIO_SUBMISSION_STATES = ['checking', 'live', 'refused', 'waiting', 'local'] as const;
export type StudioSubmissionState = (typeof STUDIO_SUBMISSION_STATES)[number];
export interface StudioSubmission {
  readonly state: StudioSubmissionState;
  readonly at: number;
  readonly message?: string;
  readonly reason?: PublishReason;
  /** Another game's name the refusal names ("Flappy Bird"). */
  readonly name?: string;
}

function readSubmission(value: unknown): StudioSubmission | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  if (!(STUDIO_SUBMISSION_STATES as readonly unknown[]).includes(v.state) || typeof v.at !== 'number') return undefined;
  return {
    state: v.state as StudioSubmissionState,
    at: v.at,
    ...(typeof v.message === 'string' ? { message: v.message.slice(0, 300) } : {}),
    ...(isPublishReason(v.reason) ? { reason: v.reason } : {}),
    ...(typeof v.name === 'string' ? { name: v.name.slice(0, 80) } : {}),
  };
}

/** A stored draft with its publish fields read (what is unreadable among them dropped). */
function readDraft(value: StudioDraft): StudioDraft {
  const { submission, published, poster, media, ...rest } = value as StudioDraft & Record<string, unknown>;
  const read = readSubmission(submission);
  const kept = readCreatorMedia(media, rest.id);
  return {
    ...rest,
    // v2.0 step 21b: every Studio game is at the Studio tier (free during the beta), a draft made before it too.
    deck: atStudioTier(rest.deck),
    ...(read ? { submission: read } : {}),
    ...(isDeckJson(published) ? { published: published as Deck } : {}),
    ...(typeof poster === 'string' && /^data:image\/(?:webp|png);base64,/.test(poster) ? { poster } : {}),
    ...(kept ? { media: kept } : {}),
  };
}

export interface StudioDrafts {
  list(): StudioDraft[];
  get(id: string): StudioDraft | undefined;
  create(draft: Omit<StudioDraft, 'createdAt' | 'updatedAt'>): StudioDraft;
  save(id: string, deck: Deck): StudioDraft | undefined;
  /** v2.0 step 14d: a draft's publish fields changed (`change` gets the draft as it is now; the deck and its edit time stay). */
  mark(id: string, change: (draft: StudioDraft) => StudioDraft): StudioDraft | undefined;
  remove(id: string): void;
  /** Whether the drafts reach storage (false: memory only, a private window or a full disk). */
  stored(): boolean;
}

const isDraft = (value: unknown): value is StudioDraft => {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === 'string' && isDeckJson(v.deck) && typeof v.createdAt === 'number' && typeof v.updatedAt === 'number';
};

/** A stored record's drafts, what is unreadable dropped; [] when there is none. */
export function parseDrafts(text: string | null): StudioDraft[] {
  if (!text) return [];
  try {
    const json = JSON.parse(text) as { v?: unknown; decks?: unknown };
    return json.v === STUDIO_VERSION && Array.isArray(json.decks) ? json.decks.filter(isDraft).map(readDraft) : [];
  } catch {
    return [];
  }
}

const newestEdited = (a: StudioDraft, b: StudioDraft) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1);

export function createStudioDrafts(options: { storage?: KeyValueStore | null; owner?: () => string; now?: () => number; max?: number } = {}): StudioDrafts {
  const storage = options.storage === undefined ? safeLocalStorage() : options.storage;
  const owner = options.owner ?? currentWho;
  const now = options.now ?? (() => Date.now());
  const max = options.max ?? STUDIO_MAX;
  const memory = new Map<string, StudioDraft[]>();
  let stored = storage !== null;
  const read = (): StudioDraft[] => {
    const whom = owner();
    const kept = memory.get(whom);
    if (kept) return kept;
    try {
      return parseDrafts(storage?.getItem(studioKey(whom)) ?? null);
    } catch {
      return [];
    }
  };
  const write = (drafts: StudioDraft[]) => {
    const whom = owner();
    const kept = [...drafts].sort(newestEdited).slice(0, max);
    if (storage && !memory.has(whom)) {
      try {
        storage.setItem(studioKey(whom), JSON.stringify({ v: STUDIO_VERSION, decks: kept }));
        return;
      } catch {
        stored = false;
      }
    }
    memory.set(whom, kept);
  };
  return {
    list: () => [...read()].sort(newestEdited),
    get: (id) => read().find((d) => d.id === id),
    create(draft) {
      const at = now();
      const made: StudioDraft = { ...draft, deck: atStudioTier(draft.deck), createdAt: at, updatedAt: at };
      write([made, ...read().filter((d) => d.id !== draft.id)]);
      return made;
    },
    save(id, deck) {
      const drafts = read();
      const was = drafts.find((d) => d.id === id);
      if (!was) return undefined;
      const next: StudioDraft = { ...was, deck, updatedAt: Math.max(now(), was.updatedAt + 1) };
      write(drafts.map((d) => (d.id === id ? next : d)));
      return next;
    },
    mark(id, change) {
      const drafts = read();
      const was = drafts.find((d) => d.id === id);
      if (!was) return undefined;
      const next: StudioDraft = { ...change(was), id: was.id, deck: was.deck, updatedAt: was.updatedAt };
      write(drafts.map((d) => (d.id === id ? next : d)));
      return next;
    },
    remove(id) {
      write(read().filter((d) => d.id !== id));
    },
    stored: () => stored && !memory.has(owner()),
  };
}

let shared: StudioDrafts | null = null;
/** The app's drafts (the device's storage, the current owner). */
export function appStudioDrafts(): StudioDrafts {
  shared ??= createStudioDrafts();
  return shared;
}

/** A new Studio game's id: `s-` and ten letters or digits (a deck id, a game id). */
export function newStudioId(random: () => number = Math.random): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = 's-';
  for (let i = 0; i < 10; i += 1) id += alphabet[Math.floor(random() * alphabet.length) % alphabet.length];
  return id;
}
