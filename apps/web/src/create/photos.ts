import { DRAWING_MAX_SIDE_PX, PHOTO_ID_PATTERN, PHOTO_MAX_BYTES, isScreenedPhotoPath, photoIdOf, photoPath, readPhotoData, screenedPhotoParts, type PhotoType } from '@sap/shared';
import { PHOTOS_DB_NAME } from './photoRefs';

/**
 * The device's photo store (step 36): the creator's own pictures, ready for a game, in IndexedDB (a
 * picture is up to 200 KB: `localStorage`, where the drafts live, is too small). One record per picture:
 * its id, the draft (creation) and slot it was made for, its type, its data URL, its size and its pixel
 * size; nothing else (no file name, no date, no location: the editor re-draws the picture, which drops the
 * camera's metadata). A draft names a picture by its local path (`photo:<id>`); the store is how the
 * editor, Test on this phone and this device's feed find the picture again. Nothing here leaves the device.
 *
 * Where IndexedDB is missing or refuses to open (some private modes) the pictures live in memory for the
 * page's life. Deleting a draft deletes its pictures; the editor drops the ones its draft no longer names
 * when it closes (`prune`); Clear everything deletes the whole database (`PHOTOS_DB_NAME`).
 */
export const PHOTOS_STORE = 'photos';
export const PHOTOS_BY_CREATION = 'creation';
/** Step 37: a checked picture is found again by its bucket key too. */
export const PHOTOS_BY_KEY = 'key';
/** 2 since step 37 (the `key` index; version 1's records stay as they are). */
export const PHOTOS_DB_VERSION = 2;
export const PHOTO_RECORD_VERSION = 1;
/** An IndexedDB that has not opened by then counts as unavailable (some browsers never answer). */
export const PHOTOS_OPEN_TIMEOUT_MS = 3000;

export interface PhotoRecord {
  v: typeof PHOTO_RECORD_VERSION;
  /** `p-` and ten letters or digits; the game names it `photo:<id>`. */
  id: string;
  /** The draft it was made for (its creation id). */
  creation: string;
  /** The asset slot it was cropped for. */
  slot: string;
  type: PhotoType;
  /** The picture: a PNG or WebP data URL, at most `PHOTO_MAX_BYTES`. */
  data: string;
  bytes: number;
  width: number;
  height: number;
  /**
   * Step 37: the picture passed the screening and is stored in the media bucket under this key
   * (`photos/<user>/<sha256>.<ext>`); the draft names the key, and this copy still plays it on this device.
   */
  key?: string;
  /**
   * v1.2 step 6: a DRAWING from the pixel tool (a PNG of at most 64 by 64, every pixel a library colour or see-through:
   * `@sap/shared` `drawingProblem`), which a creator of 13 and over may use; its slot opens the tool on it again.
   */
  drawing?: true;
}

/** The path a draft names a picture by: its checked key, else its local `photo:` path. */
export const pictureRef = (record: Pick<PhotoRecord, 'id' | 'key'>): string => record.key ?? photoPath(record.id);

/** Whether a record is the picture one of `paths` names (by its local path or its checked key). */
const namedIn = (record: Pick<PhotoRecord, 'id' | 'key'>, paths: readonly string[]): boolean => paths.includes(photoPath(record.id)) || (record.key !== undefined && paths.includes(record.key));

export interface PhotoStore {
  readonly kind: 'indexeddb' | 'memory';
  /** Keeps a picture (false when it is not a valid record). */
  put(record: PhotoRecord): Promise<boolean>;
  get(id: string): Promise<PhotoRecord | null>;
  /** The pictures these paths name (`photo:` paths, step 37 checked keys too): `{path: data URL}` for those kept here. */
  dataUrls(paths: readonly string[]): Promise<Record<string, string>>;
  /** Every picture made for a draft. */
  ofCreation(creation: string): Promise<PhotoRecord[]>;
  /** Deletes a draft's pictures except those named in `keep` (`photo:` paths or checked keys). Resolves with how many went. */
  prune(creation: string, keep: readonly string[]): Promise<number>;
  /** Every picture goes. */
  clear(): Promise<void>;
}

const isText = (value: unknown, max = 64): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;
const isSize = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 4096;

/** A stored record that is whole and whose picture still passes the frame's check. */
export function isPhotoRecord(value: unknown): value is PhotoRecord {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  if (v.v !== PHOTO_RECORD_VERSION || !isText(v.id) || !PHOTO_ID_PATTERN.test(v.id) || !isText(v.creation) || !isText(v.slot) || !isSize(v.width) || !isSize(v.height)) return false;
  const read = readPhotoData(v.data);
  if ('problem' in read || read.type !== v.type || read.bytes !== v.bytes || read.bytes > PHOTO_MAX_BYTES) return false;
  // Step 37: a checked picture's key is a key of the same type.
  if (v.key !== undefined && screenedPhotoParts(v.key)?.type !== v.type) return false;
  // v1.2 step 6: a drawing is a PNG of at most 64 pixels a side.
  return v.drawing === undefined || (v.drawing === true && v.type === 'image/png' && (v.width as number) <= DRAWING_MAX_SIDE_PX && (v.height as number) <= DRAWING_MAX_SIDE_PX);
}

/** The pictures in memory: the fallback, and the store for tests. */
export function createMemoryPhotoStore(): PhotoStore {
  const rows = new Map<string, PhotoRecord>();
  return {
    kind: 'memory',
    async put(record) {
      if (!isPhotoRecord(record)) return false;
      rows.set(record.id, { ...record });
      return true;
    },
    async get(id) {
      return rows.get(id) ?? null;
    },
    async dataUrls(paths) {
      const out: Record<string, string> = {};
      for (const path of paths) {
        const id = photoIdOf(path);
        const row = id ? rows.get(id) : isScreenedPhotoPath(path) ? [...rows.values()].find((r) => r.key === path) : undefined;
        if (row) out[path] = row.data;
      }
      return out;
    },
    async ofCreation(creation) {
      return [...rows.values()].filter((row) => row.creation === creation);
    },
    async prune(creation, keep) {
      let gone = 0;
      for (const row of [...rows.values()]) {
        if (row.creation !== creation || namedIn(row, keep)) continue;
        rows.delete(row.id);
        gone += 1;
      }
      return gone;
    },
    async clear() {
      rows.clear();
    },
  };
}

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });

const finished = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });

function idbPhotoStore(db: IDBDatabase): PhotoStore {
  const store = (mode: IDBTransactionMode) => {
    const tx = db.transaction(PHOTOS_STORE, mode);
    return { tx, photos: tx.objectStore(PHOTOS_STORE) };
  };
  const ofCreation = async (creation: string): Promise<PhotoRecord[]> => {
    const { photos } = store('readonly');
    const rows = await done(photos.index(PHOTOS_BY_CREATION).getAll(creation));
    return (rows as unknown[]).filter(isPhotoRecord);
  };
  return {
    kind: 'indexeddb',
    async put(record) {
      if (!isPhotoRecord(record)) return false;
      const { tx, photos } = store('readwrite');
      photos.put({ ...record });
      await finished(tx);
      return true;
    },
    async get(id) {
      const { photos } = store('readonly');
      const row: unknown = await done(photos.get(id));
      return isPhotoRecord(row) ? row : null;
    },
    async dataUrls(paths) {
      const out: Record<string, string> = {};
      const { photos } = store('readonly');
      const lookup = (path: string): Promise<unknown> => {
        const id = photoIdOf(path);
        if (id) return done(photos.get(id));
        // Step 37: a checked picture by its key.
        return isScreenedPhotoPath(path) ? done(photos.index(PHOTOS_BY_KEY).get(path)) : Promise.resolve(undefined);
      };
      const rows = await Promise.all(paths.map(lookup));
      paths.forEach((path, i) => {
        const row: unknown = rows[i];
        if (isPhotoRecord(row)) out[path] = row.data;
      });
      return out;
    },
    ofCreation,
    async prune(creation, keep) {
      const rows = await ofCreation(creation);
      const gone = rows.filter((row) => !namedIn(row, keep));
      if (!gone.length) return 0;
      const { tx, photos } = store('readwrite');
      for (const row of gone) photos.delete(row.id);
      await finished(tx);
      return gone.length;
    },
    async clear() {
      const { tx, photos } = store('readwrite');
      photos.clear();
      await finished(tx);
    },
  };
}

export interface PhotoStoreOptions {
  indexedDB?: IDBFactory;
  name?: string;
  timeoutMs?: number;
}

/** Opens the store in IndexedDB; rejects where it is missing or will not open. */
export function openPhotoStore(options: PhotoStoreOptions = {}): Promise<PhotoStore> {
  const factory = options.indexedDB ?? (typeof indexedDB === 'undefined' ? undefined : indexedDB);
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
    }, options.timeoutMs ?? PHOTOS_OPEN_TIMEOUT_MS);
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(options.name ?? PHOTOS_DB_NAME, PHOTOS_DB_VERSION);
    } catch (error) {
      clearTimeout(timer);
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      const photos = db.objectStoreNames.contains(PHOTOS_STORE) ? request.transaction?.objectStore(PHOTOS_STORE) : db.createObjectStore(PHOTOS_STORE, { keyPath: 'id' });
      if (!photos) return;
      if (!photos.indexNames.contains(PHOTOS_BY_CREATION)) photos.createIndex(PHOTOS_BY_CREATION, 'creation');
      // Step 37 (version 2): checked pictures by their key (records without one are simply not in it).
      if (!photos.indexNames.contains(PHOTOS_BY_KEY)) photos.createIndex(PHOTOS_BY_KEY, 'key');
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      if (settled) {
        db.close();
        return;
      }
      settled = true;
      // Clear everything deletes the database: let it, and open again on the next use.
      db.onversionchange = () => db.close();
      resolve(idbPhotoStore(db));
    };
    request.onerror = () => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      reject(request.error ?? new Error('IndexedDB could not open'));
    };
  });
}

/**
 * The store the app uses: IndexedDB when it opens, else memory for the page's life; an IndexedDB
 * operation that fails moves to memory too (the operation is tried again there).
 */
export function createPhotoStore(options: PhotoStoreOptions & { open?: () => Promise<PhotoStore> } = {}): PhotoStore & { ready: Promise<'indexeddb' | 'memory'> } {
  const memory = createMemoryPhotoStore();
  let current: PhotoStore | null = null;
  const ready = (options.open ?? (() => openPhotoStore(options)))().then(
    (store) => (current = store),
    () => (current = memory),
  );
  const run = async <T>(work: (store: PhotoStore) => Promise<T>): Promise<T> => {
    const store = await ready;
    try {
      return await work(store);
    } catch {
      current = memory;
      return work(memory);
    }
  };
  return {
    get kind() {
      return current?.kind ?? 'memory';
    },
    ready: ready.then((store) => store.kind),
    put: (record) => run((store) => store.put(record)),
    get: (id) => run((store) => store.get(id)),
    dataUrls: (paths) => run((store) => store.dataUrls(paths)),
    ofCreation: (creation) => run((store) => store.ofCreation(creation)),
    prune: (creation, keep) => run((store) => store.prune(creation, keep)),
    clear: () => run((store) => store.clear()),
  };
}

let app: PhotoStore | null = null;

/** The app's photo store, made on first use (the Create screens and GameHost, through `loadDevicePhotos`). */
export function appPhotos(): PhotoStore {
  app ??= createPhotoStore();
  return app;
}

/** Tests only: forget the app's store. */
export function resetAppPhotos(): void {
  app = null;
}
