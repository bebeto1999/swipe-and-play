import { appMediaConfig } from '../media/media';
import { bioOf, isAvatar, isHandle, isScreenedPhotoPath, parsePlayerTrophies, profileNameOf, type PlayerTrophies } from '@sap/shared';
import { appCloud } from '../supabase/cloud';

/**
 * The Instagram-style profile (the owner's requests of 2026-12-09): what the app reads about the signed-in player's own page
 * (`public.my_profile`, `supabase/migrations/20261210050000_profiles_social.sql`), and the one seam the profile and the Edit
 * profile sheet write through (`ProfileSource`): the name and bio through the profile function (`POST /api/profile`: the word
 * list and the model), the photo through the photo check (`POST /api/photos/check`) and then `set_profile_photo`.
 *
 * `appProfile()`: the cloud's source when Supabase is configured; in dev builds the stand-in `window.__sapProfile` the e2e
 * and the visual check seed by init script; else null (tests, the lint, production without Supabase): then the profile is
 * the device's alone (the handle and the drawn avatar, as before).
 */
export interface ProfileGame {
  id: string;
  title: string;
  source?: string;
  template?: string;
}

export interface MyProfile {
  handle: string | null;
  avatar: string | null;
  /** 16 and over: a photo, a name and the counts; else none of them (the bio shows for both). */
  adult: boolean;
  /** The key of the screened picture (`photos/<id>/<sha256>.<ext>`). */
  photo: string | null;
  displayName: string | null;
  bio: string | null;
  verified: boolean;
  /** The published games, newest first. */
  games: ProfileGame[];
  gamesCount: number;
  followerCount: number | null;
  followingCount: number | null;
  /** Whether the public page shows (a handle and a published game). */
  page: boolean;
  trophies: PlayerTrophies | null;
}

export type SaveTextProblem = 'refused' | 'limit' | 'not-allowed' | 'fields' | 'session' | 'unavailable' | 'offline';
export type SaveTextResult = { ok: true; name: string | null; bio: string | null } | { ok: false; problem: SaveTextProblem; field?: 'name' | 'bio'; message?: string };

export type PhotoProblem = 'refused' | 'too-big' | 'not-a-picture' | 'limit' | 'not-allowed' | 'session' | 'unavailable' | 'offline';
export type PhotoResult = { ok: true; key: string } | { ok: false; problem: PhotoProblem };

export interface ProfileSource {
  /** The signed-in player's own page; null: none (a deleted account, an older server). */
  mine(): Promise<MyProfile | null>;
  /** The name (16 and over) and the bio, through the filter. */
  saveText(name: string | null, bio: string | null): Promise<SaveTextResult>;
  /** The picture through the photo check, then made the profile photo. */
  setPhoto(picture: Blob): Promise<PhotoResult>;
  /** Removes the profile photo. */
  clearPhoto(): Promise<boolean>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null);

/** Published games as the server lists them (the ones that read). */
export function parseProfileGames(value: unknown): ProfileGame[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((game): ProfileGame[] =>
    isRecord(game) && typeof game.id === 'string' && typeof game.title === 'string'
      ? [{ id: game.id, title: game.title, ...(typeof game.source === 'string' ? { source: game.source } : {}), ...(typeof game.template === 'string' ? { template: game.template } : {}) }]
      : [],
  );
}

/** `public.my_profile`'s answer, or null when it does not read. A photo or a name is never read for a player under 16. */
export function parseMyProfile(json: unknown): MyProfile | null {
  if (!isRecord(json)) return null;
  const adult = json.adult === true;
  const games = parseProfileGames(json.games);
  return {
    handle: isHandle(json.handle) ? json.handle : null,
    avatar: isAvatar(json.avatar) ? json.avatar : null,
    adult,
    photo: adult && isScreenedPhotoPath(json.photo) ? json.photo : null,
    displayName: adult ? profileNameOf(json.display_name) : null,
    bio: bioOf(json.bio),
    verified: json.verified === true,
    games,
    gamesCount: count(json.games_count) ?? games.length,
    followerCount: adult ? count(json.follower_count) : null,
    followingCount: adult ? count(json.following_count) : null,
    page: json.page === true,
    trophies: parsePlayerTrophies(json.trophies),
  };
}

/**
 * Where a screened picture loads from: `<media base>/<key>`; in a dev build without a media base, the key on the page's own
 * origin (the e2e and the visual check answer it); null without either (the drawn avatar shows).
 */
export function profilePhotoUrl(key: string | null | undefined): string | null {
  if (!key || !isScreenedPhotoPath(key)) return null;
  const base = appMediaConfig()?.base;
  if (base) return `${base}/${key}`;
  return import.meta.env.DEV ? `/${key}` : null;
}

declare global {
  interface Window {
    /** Dev builds only: the e2e's stand-in for the profile's server calls (2026-12-09). */
    __sapProfile?: ProfileSource;
  }
}

/** The app's profile source: the cloud's, else the dev stand-in, else null. */
export function appProfile(): ProfileSource | null {
  const cloud = appCloud();
  if (cloud) return cloud.profile;
  if (import.meta.env.DEV && typeof window !== 'undefined' && window.__sapProfile) return window.__sapProfile;
  return null;
}

const listeners = new Set<() => void>();

/** Says the player's own page changed (a save in the Edit profile sheet): every `useMyProfile` reads it again. */
export function profileChanged(): void {
  for (const listener of [...listeners]) listener();
}

/** Listens for `profileChanged`; returns the stop. */
export function onProfileChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
