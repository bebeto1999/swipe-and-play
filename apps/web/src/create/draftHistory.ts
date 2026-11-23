import { HISTORY_MAX, type Game } from '@sap/templates';

/**
 * v1.2 step 5 (`credit0`): the editor's ONE undo and redo, over the whole draft, whatever view made the change:
 * the form below, the preview side (a part's sheet, a feel chip, the level chips) and the painter and rule cards
 * of step 4 all go through it, so Undo takes back the last change wherever it was made. The draft the editor
 * shows IS `present` (one source of truth).
 *
 * Typing is not one change per letter: a change with the same `key` as the one before it (a field's path) within
 * `COALESCE_MS` amends that step instead of adding one, so Undo takes back the word, then the change before it.
 * A change without a key (a picked look, a chip, a level moved) is always its own step. At most `HISTORY_MAX`.
 */
export const COALESCE_MS = 1000;

export interface DraftHistory {
  past: Game[];
  present: Game;
  future: Game[];
  /** The key and time of the last change (for coalescing typing). */
  key: string | null;
  at: number;
}

export const draftHistoryOf = (present: Game): DraftHistory => ({ past: [], present, future: [], key: null, at: 0 });

/** `next` as the draft: a new step, or the last step amended (same key within `COALESCE_MS`). Unchanged: the same history. */
export function pushDraft(history: DraftHistory, next: Game, options: { key?: string; at?: number } = {}): DraftHistory {
  if (next === history.present) return history;
  const at = options.at ?? Date.now();
  const key = options.key ?? null;
  if (key !== null && key === history.key && at - history.at <= COALESCE_MS && history.past.length > 0) {
    return { ...history, present: next, future: [], at };
  }
  return { past: [...history.past, history.present].slice(-HISTORY_MAX), present: next, future: [], key, at };
}

export function undoDraft(history: DraftHistory): DraftHistory {
  const previous = history.past.at(-1);
  if (previous === undefined) return history;
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future], key: null, at: 0 };
}

export function redoDraft(history: DraftHistory): DraftHistory {
  const [next, ...rest] = history.future;
  if (next === undefined) return history;
  return { past: [...history.past, history.present], present: next, future: rest, key: null, at: 0 };
}

export const canUndo = (history: DraftHistory): boolean => history.past.length > 0;
export const canRedo = (history: DraftHistory): boolean => history.future.length > 0;
