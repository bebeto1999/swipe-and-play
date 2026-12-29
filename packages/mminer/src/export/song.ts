/**
 * The song under a game's preview in the feed (2026-12-22): what players hear before they tap Play when the game has no
 * preview video of its own. One of Swipe & Play's six ready-made songs, by its id (`@sap/shared` preview.ts `PREVIEW_MUSIC`,
 * which this list copies; `apps/studio/test/card-song.test.ts` holds the two together). It rides in the feed
 * settings (`settings.feed.song`) and in the listing. Without one, a game with music gets the nearest of the six to its own
 * song (`nearestFeedSong`), and for a game without music the feed picks one by the kind of game.
 */
import type { Project } from '../core/schema';
import { songInfo, type SongMood } from '../library/song-info';

export const FEED_SONGS = ['upbeat', 'chill', 'epic', 'funky', 'retro', 'calm'] as const;
export type FeedSong = (typeof FEED_SONGS)[number];

export const isFeedSong = (value: unknown): value is FeedSong => typeof value === 'string' && (FEED_SONGS as readonly string[]).includes(value);

const NEAREST: Record<SongMood, FeedSong> = {
  Happy: 'upbeat', Dance: 'upbeat', Fast: 'upbeat', Calm: 'chill', Epic: 'epic', Spooky: 'epic', Funky: 'funky', Silly: 'funky', Retro: 'retro',
};

/**
 * The card song nearest to the music of the game: by the song's stronger mood, and of the two calm ones the slower for a
 * slow song. Nothing for a game without music, or with a song we do not have. Worked out anew each time and never stored
 * in the project: a creator who changes the music gets another one, and "Picked for your game" stays what it says.
 */
export function nearestFeedSong(project: Pick<Project, 'settings'>): FeedSong | undefined {
  const song = songInfo(project.settings.music?.song);
  if (!song) return undefined;
  const near = NEAREST[song.moods[0]];
  return near === 'chill' && song.bpm < 80 ? 'calm' : near;
}
