/**
 * The songs of a game inside a file somebody downloads (the HTML file, and the store package made of it), so it plays
 * them with no connection. A feed build never carries one: there the engine asks the game site.
 *
 * They go in as `options.songs`, by song id, never among the blobs: those are named by the creator's asset ids, and an
 * imported sound with a forged id could pose as a song of ours. A downloaded file never asks the network for a song
 * (runtime/music.ts): what it does not carry stays silent.
 */
import type { Project } from '../core/schema';
import { songBase } from '../library/media';
import { songById, songPath, songsNamedIn } from '../library/songs';
import { fetchDataUrl } from './assets';

/**
 * Whether a song may leave the app inside a file. Off until the owner says yes (what the music model's licence says about it:
 * scripts/songs/README.md, "The licence"): until then a downloaded game plays without its music, and the export checks say so.
 */
export const SONGS_IN_DOWNLOADS: boolean = false;

export interface SongFiles {
  /** Data URLs by song id. */
  songs: Record<string, string>;
  /** Songs of ours the game names that could not be read. */
  missing: string[];
}

/** The songs a downloaded file carries; null when it carries none, so its file stays as it was. */
export async function collectSongs(project: Project, inside = SONGS_IN_DOWNLOADS): Promise<SongFiles | null> {
  const songs = songsNamedIn(project).flatMap((id) => songById(id) ?? []);
  if (!inside || !songs.length) return null;
  const out: SongFiles = { songs: {}, missing: [] };
  await Promise.all(songs.map(async (song) => {
    const url = await fetchDataUrl(new URL(songPath(song), songBase()).href, 'audio/mpeg');
    if (url) out.songs[song.id] = url;
    else out.missing.push(song.id);
  }));
  return out;
}
