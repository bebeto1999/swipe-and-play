import type { CategoryId, MoodId } from '@sap/shared';
import { musicGain, previewTrack } from '@sap/shared/preview';
import { teaserMusicUrl } from '@sap/shared/teasers';
import { useEffect, useId } from 'react';
import type { CatalogEntry } from '../catalog/catalog';
import type { PreviewSound } from './previewSound';

/**
 * 2026-12-22: the added sound under a preview that has none of its own (the house games' clips are recorded without sound,
 * and a Studio game may have no preview video): one of our six songs. The creator's pick (`entry.song`), else one that goes
 * with the game's first mood, else with its category; the same game always has the same song.
 *
 * One `<audio>` for the whole app: only one preview sounds at a time, and a phone that let it play once lets it play again.
 */
const BY_MOOD: Readonly<Record<MoodId, readonly [string, string]>> = {
  chill: ['chill', 'calm'],
  'quick-reflex': ['retro', 'upbeat'],
  aim: ['epic', 'retro'],
  rhythm: ['funky', 'upbeat'],
  brainy: ['calm', 'chill'],
  silly: ['funky', 'upbeat'],
};
const BY_CATEGORY: Readonly<Record<CategoryId, string>> = { timing: 'funky', runner: 'epic', physics: 'upbeat', quiz: 'chill', story: 'calm' };

/** Under the clip, softer than a preview video's own mix. */
export const PREVIEW_SONG_VOLUME = 0.5;

export function previewSongOf(entry: Pick<CatalogEntry, 'id' | 'tags' | 'category' | 'song'>): string {
  if (previewTrack(entry.song)) return entry.song as string;
  const pair = BY_MOOD[entry.tags?.[0] as MoodId] as readonly [string, string] | undefined;
  if (!pair) return (BY_CATEGORY[entry.category as CategoryId] as string | undefined) ?? 'upbeat';
  let sum = 0;
  for (const letter of entry.id) sum = (sum * 31 + letter.charCodeAt(0)) >>> 0;
  return pair[sum % 2] ?? pair[0];
}

let audio: HTMLAudioElement | null = null;
let owner: string | null = null;

function start(id: string, song: string, sound: PreviewSound): void {
  const track = previewTrack(song);
  const url = teaserMusicUrl(song);
  if (!track || !url) return;
  audio ??= new Audio();
  if (owner !== id || audio.dataset.song !== song) {
    if (audio.dataset.song !== song) audio.src = url;
    else audio.currentTime = 0;
    audio.dataset.song = song;
    owner = id;
  } else if (!audio.paused) return;
  audio.loop = true;
  audio.volume = Math.min(1, musicGain(track, PREVIEW_SONG_VOLUME));
  void audio.play()?.catch((reason: unknown) => {
    if ((reason as { name?: unknown } | null)?.name === 'NotAllowedError' && owner === id) sound.refused();
  });
}

/** Plays `song` while `playing` and the previews' sound is on; the same preview goes on where it stopped, another starts over. */
export function usePreviewSong(song: string | null, playing: boolean, sound: PreviewSound): void {
  const id = useId();
  useEffect(() => {
    if (!song || !playing) return;
    const stop = () => {
      if (owner === id) audio?.pause();
    };
    const apply = () => (sound.audible() ? start(id, song, sound) : stop());
    apply();
    const off = sound.subscribe(apply);
    return () => {
      off();
      stop();
    };
  }, [id, song, playing, sound]);
}
