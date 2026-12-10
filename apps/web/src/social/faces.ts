import { useEffect, useSyncExternalStore } from 'react';
import { HOUSE_AVATAR, HOUSE_HANDLE, isAvatar, isHandle, isScreenedPhotoPath } from '@sap/shared';
import { appCloud } from '../supabase/cloud';

/**
 * Faces everywhere (part 4b, "fame Phase 1", the owner's decisions of 2026-12-09): a creator's face where their games show,
 * the feed card's creator chip and the "Made by" cards first. The card knows a game's creator by handle and library avatar
 * only (the catalog and the Studio games' rows), so the face (the screened photo, 16 and over only, and the owner's badge)
 * is read apart, a few handles at a time, from the public creator fields: `public.creators`
 * (`20261210050000_profiles_social.sql`: photo for adults only, verified), the view every player may read. A server without
 * those columns, an outage or no server: no face is known and the drawn avatar shows, as before.
 *
 * One store for the app (`appFacesStore()`): a card asks for its creator's handle when it shows (`useCreatorFace`); the asks
 * of one moment go in one read (at most 50 handles); an answer is kept for the visit, a handle is asked once. The house
 * account's face is the app's mark, never asked for.
 */
export interface PersonFace {
  handle: string;
  /** A library avatar id (the house mark for the house account). */
  avatar?: string;
  /** The screened photo's key (`photos/<id>/<sha256>.<ext>`); the server sends one for 16 and over only. */
  photo?: string;
  /** The owner's verified badge. */
  verified: boolean;
}

export interface FacesSource {
  /** The faces of up to 50 handles (a handle nobody visible holds is left out). */
  faces(handles: readonly string[]): Promise<PersonFace[]>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Rows of `public.creators` (handle, avatar, photo, verified), the ones that read; a photo only when it is a screened picture's key. */
export function parseFaces(rows: unknown): PersonFace[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row): PersonFace[] => {
    if (!isRecord(row) || !isHandle(row.handle)) return [];
    return [
      {
        handle: row.handle,
        ...(isAvatar(row.avatar) ? { avatar: row.avatar } : {}),
        ...(isScreenedPhotoPath(row.photo) ? { photo: row.photo } : {}),
        verified: row.verified === true,
      },
    ];
  });
}

/** The house account's face: the app's mark, no photo, no badge. */
export const HOUSE_FACE: PersonFace = { handle: HOUSE_HANDLE, avatar: HOUSE_AVATAR, verified: false };

/** The most handles one read carries. */
export const FACES_BATCH = 50;

export interface FacesStore {
  /** The face known for a handle (undefined: not known yet, or never). */
  get(handle: string): PersonFace | undefined;
  /** Asks for a handle's face (once a visit; the asks of one moment go in one read). */
  want(handle: string): void;
  subscribe(listener: () => void): () => void;
  version(): number;
}

export interface FacesStoreOptions {
  /** How long the store gathers asks before it reads (ms; tests pass 0). */
  delay?: number;
}

export function createFacesStore(source: FacesSource | null, options: FacesStoreOptions = {}): FacesStore {
  const delay = options.delay ?? 30;
  const known = new Map<string, PersonFace>([[HOUSE_HANDLE, HOUSE_FACE]]);
  const asked = new Set<string>([HOUSE_HANDLE]);
  const waiting = new Set<string>();
  const listeners = new Set<() => void>();
  let version = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const changed = () => {
    version += 1;
    for (const listener of [...listeners]) listener();
  };

  const read = () => {
    timer = null;
    if (!source) return;
    const handles = [...waiting].slice(0, FACES_BATCH);
    for (const handle of handles) waiting.delete(handle);
    if (waiting.size) timer = setTimeout(read, delay);
    if (!handles.length) return;
    source
      .faces(handles)
      .then((faces) => {
        let any = false;
        for (const face of faces) {
          if (!handles.includes(face.handle)) continue;
          known.set(face.handle, face);
          any = true;
        }
        if (any) changed();
      })
      // An outage: the drawn avatars stay; these handles are not asked again this visit.
      .catch(() => undefined);
  };

  return {
    get: (handle) => known.get(handle),
    want(handle) {
      if (!source || !isHandle(handle) || asked.has(handle)) return;
      asked.add(handle);
      waiting.add(handle);
      timer ??= setTimeout(read, delay);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    version: () => version,
  };
}

declare global {
  interface Window {
    /** Dev builds only: the e2e's and the visual check's stand-in for the faces read (part 4b). */
    __sapFaces?: FacesSource;
  }
}

/** The faces read over Supabase: `public.creators`' public fields for the given handles. */
export function supabaseFaces(read: (handles: readonly string[]) => Promise<unknown>): FacesSource {
  return {
    faces: async (handles) => (handles.length ? parseFaces(await read(handles)) : []),
  };
}

function appFacesSource(): FacesSource | null {
  const cloud = appCloud();
  if (cloud) {
    return supabaseFaces(async (handles) => {
      await cloud.session.ready();
      const client = await cloud.client();
      const { data, error } = await client.from('creators').select('handle, avatar, photo, verified').in('handle', [...handles]);
      if (error) throw new Error(error.message);
      return data as unknown;
    });
  }
  if (import.meta.env.DEV && typeof window !== 'undefined' && window.__sapFaces) return window.__sapFaces;
  return null;
}

let appStore: FacesStore | null = null;

/** The app's one store (made on first use; null source: the drawn avatars only). */
export function appFacesStore(): FacesStore {
  appStore ??= createFacesStore(appFacesSource());
  return appStore;
}

/** Tests: forget the app's store. */
export function resetAppFacesStore(): void {
  appStore = null;
}

const none = () => () => undefined;
const zero = () => 0;

/**
 * A creator's face for a card (asked for once it shows): the face the store knows, else what the card itself carries
 * (`fallback`: the game's handle and library avatar), else null without a handle.
 */
export function useCreatorFace(handle: string | null | undefined, fallbackAvatar?: string, store?: FacesStore | null): PersonFace | null {
  const faces = store === undefined ? appFacesStore() : store;
  useSyncExternalStore(faces ? faces.subscribe : none, faces ? faces.version : zero, faces ? faces.version : zero);
  useEffect(() => {
    if (handle) faces?.want(handle);
  }, [faces, handle]);
  if (!handle) return null;
  const known = faces?.get(handle);
  if (known) return { ...known, ...(known.avatar ? {} : fallbackAvatar ? { avatar: fallbackAvatar } : {}) };
  return { handle, ...(handle === HOUSE_HANDLE ? { avatar: HOUSE_AVATAR } : fallbackAvatar ? { avatar: fallbackAvatar } : {}), verified: false };
}
