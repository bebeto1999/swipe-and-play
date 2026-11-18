import type { SapEvent } from '@sap/shared';

/**
 * The event queue (step 16): where tracked events wait, in order, until a sink takes them. It lives in
 * IndexedDB so a reload, a crash or a closed tab loses nothing; where IndexedDB is missing or refuses
 * to open (some private modes, blocked site data) the queue is kept in memory for the page's life,
 * and an IndexedDB failure later in the page (a full disk) switches to memory the same way: the
 * events already in IndexedDB wait there for the next page. Beyond `EVENT_QUEUE_MAX` events the
 * oldest are dropped: a device that stays offline for weeks keeps its newest signals.
 */
export const EVENT_DB_NAME = 'sap-events';
export const EVENT_DB_STORE = 'queue';
export const EVENT_QUEUE_MAX = 2000;
/** An IndexedDB that has not opened by then counts as unavailable (some browsers never answer). */
export const IDB_OPEN_TIMEOUT_MS = 3000;

export type StoreKind = 'indexeddb' | 'memory';

/** A queued event and its place in the queue (rising, oldest first). */
export interface QueuedEvent {
  key: number;
  event: SapEvent;
}

export interface EventStore {
  readonly kind: StoreKind;
  /** Appends in order; the oldest beyond the cap are dropped. Resolves with the queue length after it and how many were dropped. */
  append(events: readonly SapEvent[]): Promise<{ count: number; dropped: number }>;
  /** The oldest `limit` events, oldest first. */
  read(limit: number): Promise<QueuedEvent[]>;
  /** Removes these events (sent). Unknown keys are ignored. */
  remove(keys: readonly number[]): Promise<void>;
  count(): Promise<number>;
  close(): void;
}

/** The queue in memory: the fallback, and the store for tests. */
export function createMemoryStore(max: number = EVENT_QUEUE_MAX): EventStore {
  let next = 1;
  const rows: QueuedEvent[] = [];
  return {
    kind: 'memory',
    async append(events) {
      for (const event of events) rows.push({ key: next++, event });
      const dropped = Math.max(0, rows.length - max);
      if (dropped) rows.splice(0, dropped);
      return { count: rows.length, dropped };
    },
    async read(limit) {
      return rows.slice(0, Math.max(0, limit));
    },
    async remove(keys) {
      const gone = new Set(keys);
      for (let i = rows.length - 1; i >= 0; i -= 1) if (gone.has(rows[i]?.key ?? -1)) rows.splice(i, 1);
    },
    async count() {
      return rows.length;
    },
    close() {},
  };
}

const finished = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });

function idbStore(db: IDBDatabase, max: number): EventStore {
  // Another tab upgrading the database: let it (this page falls back to memory on its next write).
  db.onversionchange = () => db.close();
  const begin = (mode: IDBTransactionMode) => {
    const tx = db.transaction(EVENT_DB_STORE, mode);
    return { tx, store: tx.objectStore(EVENT_DB_STORE) };
  };
  return {
    kind: 'indexeddb',
    async append(events) {
      const { tx, store } = begin('readwrite');
      for (const event of events) store.add(event);
      let count = 0;
      let dropped = 0;
      const counted = store.count();
      counted.onsuccess = () => {
        count = counted.result;
        let excess = count - max;
        if (excess <= 0) return;
        // Oldest first: drop from the front in the same transaction.
        const cursor = store.openCursor();
        cursor.onsuccess = () => {
          const at = cursor.result;
          if (!at || excess <= 0) return;
          at.delete();
          excess -= 1;
          dropped += 1;
          if (excess > 0) at.continue();
        };
      };
      await finished(tx);
      return { count: count - dropped, dropped };
    },
    async read(limit) {
      const rows: QueuedEvent[] = [];
      if (limit <= 0) return rows;
      const { tx, store } = begin('readonly');
      const cursor = store.openCursor();
      cursor.onsuccess = () => {
        const at = cursor.result;
        if (!at) return;
        rows.push({ key: at.key as number, event: at.value as SapEvent });
        if (rows.length < limit) at.continue();
      };
      await finished(tx);
      return rows;
    },
    async remove(keys) {
      if (!keys.length) return;
      const { tx, store } = begin('readwrite');
      for (const key of keys) store.delete(key);
      await finished(tx);
    },
    async count() {
      const { tx, store } = begin('readonly');
      const counted = store.count();
      await finished(tx);
      return counted.result;
    },
    close() {
      db.close();
    },
  };
}

export interface IdbStoreOptions {
  /** The factory to open; the page's `indexedDB` by default (tests pass fake-indexeddb's). */
  indexedDB?: IDBFactory;
  name?: string;
  max?: number;
  timeoutMs?: number;
}

/** Opens the queue in IndexedDB. Rejects where IndexedDB is missing, refuses, or does not answer in time. */
export function openIdbStore(options: IdbStoreOptions = {}): Promise<EventStore> {
  const factory = options.indexedDB ?? (typeof indexedDB === 'undefined' ? undefined : indexedDB);
  const max = options.max ?? EVENT_QUEUE_MAX;
  return new Promise((resolve, reject) => {
    if (!factory) {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('IndexedDB did not open in time'));
    }, options.timeoutMs ?? IDB_OPEN_TIMEOUT_MS);
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(options.name ?? EVENT_DB_NAME, 1);
    } catch (error) {
      clearTimeout(timer);
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(EVENT_DB_STORE)) db.createObjectStore(EVENT_DB_STORE, { autoIncrement: true });
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      resolve(idbStore(request.result, max));
    };
    request.onerror = () => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      reject(request.error ?? new Error('IndexedDB could not open'));
    };
  });
}

export interface QueueStore extends EventStore {
  /** Settles once the store is chosen: IndexedDB, or memory. */
  readonly ready: Promise<StoreKind>;
}

export interface QueueStoreOptions {
  /** Opens the durable store; IndexedDB by default. */
  open?: () => Promise<EventStore>;
  max?: number;
  /** Told once when the queue falls back to memory, with the reason. */
  onFallback?: (reason: unknown) => void;
}

/**
 * The app's queue: IndexedDB when it opens, else memory; a failing IndexedDB operation moves the
 * queue to memory for the rest of the page (the operation is retried there).
 */
export function createQueueStore(options: QueueStoreOptions = {}): QueueStore {
  const max = options.max ?? EVENT_QUEUE_MAX;
  const memory = createMemoryStore(max);
  let current: EventStore | null = null;
  const fallBack = (reason: unknown) => {
    if (current === memory) return;
    current = memory;
    options.onFallback?.(reason);
  };
  const ready = (options.open ?? (() => openIdbStore({ max })))().then(
    (store) => {
      current = store;
      return store.kind;
    },
    (reason: unknown) => {
      fallBack(reason);
      return memory.kind;
    },
  );
  const run = async <T>(op: (store: EventStore) => Promise<T>): Promise<T> => {
    await ready;
    const store = current ?? memory;
    try {
      return await op(store);
    } catch (reason) {
      if (store === memory) throw reason;
      fallBack(reason);
      return op(memory);
    }
  };
  return {
    get kind() {
      return current?.kind ?? 'memory';
    },
    ready,
    append: (events) => run((store) => store.append(events)),
    read: (limit) => run((store) => store.read(limit)),
    remove: (keys) => run((store) => store.remove(keys)),
    count: () => run((store) => store.count()),
    close() {
      current?.close();
    },
  };
}
