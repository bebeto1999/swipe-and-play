/**
 * Studio's undo as JSON patches (v2.0 step 14, `e2studi`; the canvas's "undo as JSON patches"). Every edit is the
 * difference between the deck before and after it, written as RFC 6902 operations (`add`, `remove`, `replace` with
 * JSON Pointer paths), both ways: Undo applies a step's `back`, Redo its `forward`. A step weighs what changed, not
 * the deck, so a long session keeps a short history. Plain TS, no dependency: the history never needs the schema.
 */
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export type PatchOp = { op: 'add'; path: string; value: JsonValue } | { op: 'remove'; path: string } | { op: 'replace'; path: string; value: JsonValue };

/** One edit: the operations that make it and the ones that take it back. */
export interface PatchStep {
  readonly forward: readonly PatchOp[];
  readonly back: readonly PatchOp[];
  /** Edits of the same key in a row are one step (a creator trying the dial's words is one undo). */
  readonly key?: string;
}

export interface PatchHistory {
  readonly past: readonly PatchStep[];
  readonly future: readonly PatchStep[];
}

/** The most steps kept; the oldest go first. */
export const HISTORY_MAX = 100;
export const emptyHistory = (): PatchHistory => ({ past: [], future: [] });

const isObject = (value: unknown): value is { [key: string]: JsonValue } => typeof value === 'object' && value !== null && !Array.isArray(value);
/** A JSON Pointer token: `~` and `/` escaped (RFC 6901). */
const token = (key: string | number) => String(key).replace(/~/g, '~0').replace(/\//g, '~1');
const untoken = (part: string) => part.replace(/~1/g, '/').replace(/~0/g, '~');
const clone = <T>(value: T): T => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T));

function equal(a: JsonValue, b: JsonValue): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => equal(v, b[i] as JsonValue));
  if (isObject(a)) {
    if (!isObject(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => k in b && equal(a[k] as JsonValue, b[k] as JsonValue));
  }
  return false;
}

/**
 * The operations that turn `a` into `b`. Objects key by key; arrays index by index (the common part recursed, then
 * the tail added or removed from the end, so every path is valid when its operation runs); anything else replaced.
 */
export function diff(a: JsonValue, b: JsonValue, path = ''): PatchOp[] {
  if (equal(a, b)) return [];
  if (Array.isArray(a) && Array.isArray(b)) {
    const ops: PatchOp[] = [];
    const common = Math.min(a.length, b.length);
    for (let i = 0; i < common; i += 1) ops.push(...diff(a[i] as JsonValue, b[i] as JsonValue, `${path}/${i}`));
    for (let i = common; i < b.length; i += 1) ops.push({ op: 'add', path: `${path}/${i}`, value: clone(b[i] as JsonValue) });
    for (let i = a.length - 1; i >= common; i -= 1) ops.push({ op: 'remove', path: `${path}/${i}` });
    return ops;
  }
  if (isObject(a) && isObject(b)) {
    const ops: PatchOp[] = [];
    for (const key of Object.keys(a)) if (!(key in b)) ops.push({ op: 'remove', path: `${path}/${token(key)}` });
    for (const [key, value] of Object.entries(b)) {
      const at = `${path}/${token(key)}`;
      if (key in a) ops.push(...diff(a[key] as JsonValue, value, at));
      else ops.push({ op: 'add', path: at, value: clone(value) });
    }
    return ops;
  }
  return [{ op: 'replace', path, value: clone(b) }];
}

/** `doc` with `ops` applied, in a copy (the input is never changed). Throws on a path that does not exist. */
export function applyPatch<T>(doc: T, ops: readonly PatchOp[]): T {
  let root = clone(doc) as unknown as JsonValue;
  for (const op of ops) {
    if (op.path === '') {
      if (op.op === 'remove') throw new Error('cannot remove the whole document');
      root = clone(op.value);
      continue;
    }
    const parts = op.path.split('/').slice(1).map(untoken);
    const last = parts.pop() as string;
    let parent: JsonValue = root;
    for (const part of parts) {
      const next: JsonValue | undefined = Array.isArray(parent) ? parent[Number(part)] : isObject(parent) ? parent[part] : undefined;
      if (next === undefined) throw new Error(`no ${op.path} in the document`);
      parent = next;
    }
    if (Array.isArray(parent)) {
      const at = last === '-' ? parent.length : Number(last);
      if (!Number.isInteger(at) || at < 0 || at > parent.length) throw new Error(`no ${op.path} in the document`);
      if (op.op === 'add') parent.splice(at, 0, clone(op.value));
      else if (op.op === 'remove') parent.splice(at, 1);
      else parent[at] = clone(op.value);
    } else if (isObject(parent)) {
      if (op.op === 'remove') delete parent[last];
      else parent[last] = clone(op.value);
    } else throw new Error(`no ${op.path} in the document`);
  }
  return root as unknown as T;
}

/** The step from `before` to `after` (null: nothing changed). */
export function stepOf(before: unknown, after: unknown, key?: string): PatchStep | null {
  const forward = diff(before as JsonValue, after as JsonValue);
  if (!forward.length) return null;
  return { forward, back: diff(after as JsonValue, before as JsonValue), ...(key ? { key } : {}) };
}

/**
 * The history after an edit from `before` to `after`: a new step (the redo list dropped), or, when `key` matches the
 * last step's, that step widened to cover both (its `back` still reaches the deck before the first of them).
 */
export function record(history: PatchHistory, before: unknown, after: unknown, key?: string): PatchHistory {
  const step = stepOf(before, after, key);
  if (!step) return history;
  const last = history.past.at(-1);
  if (key && last?.key === key) {
    const start = applyPatch(before, last.back);
    const merged = stepOf(start, after, key);
    const past = history.past.slice(0, -1);
    return { past: merged ? [...past, merged] : past, future: [] };
  }
  return { past: [...history.past, step].slice(-HISTORY_MAX), future: [] };
}

export const canUndo = (history: PatchHistory) => history.past.length > 0;
export const canRedo = (history: PatchHistory) => history.future.length > 0;

/** The document one step back and the history after it; null with nothing to undo. */
export function undo<T>(history: PatchHistory, doc: T): { doc: T; history: PatchHistory } | null {
  const step = history.past.at(-1);
  if (!step) return null;
  return { doc: applyPatch(doc, step.back), history: { past: history.past.slice(0, -1), future: [step, ...history.future] } };
}

/** The document one step forward again and the history after it; null with nothing to redo. */
export function redo<T>(history: PatchHistory, doc: T): { doc: T; history: PatchHistory } | null {
  const step = history.future[0];
  if (!step) return null;
  return { doc: applyPatch(doc, step.forward), history: { past: [...history.past, step], future: history.future.slice(1) } };
}
