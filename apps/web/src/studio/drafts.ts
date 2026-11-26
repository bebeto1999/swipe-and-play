import { isDeckJson, type Deck } from '@sap/deck';
import { safeLocalStorage, who as currentWho, type KeyValueStore } from '../identity/guest';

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
  /** Where it started: a starter deck (`starter`, its name) or a Lite game (`lite`, the creation's id). */
  readonly from?: { readonly kind: 'starter' | 'lite'; readonly id: string };
  /** A Lite game's converter notes, in plain words. */
  readonly notes?: readonly string[];
}

export interface StudioDrafts {
  list(): StudioDraft[];
  get(id: string): StudioDraft | undefined;
  create(draft: Omit<StudioDraft, 'createdAt' | 'updatedAt'>): StudioDraft;
  save(id: string, deck: Deck): StudioDraft | undefined;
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
    return json.v === STUDIO_VERSION && Array.isArray(json.decks) ? json.decks.filter(isDraft) : [];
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
      const made: StudioDraft = { ...draft, createdAt: at, updatedAt: at };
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
