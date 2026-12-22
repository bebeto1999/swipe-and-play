/**
 * The song under a game's preview in the feed (2026-12-22): what players hear before they tap Play when the game has no
 * preview video of its own. One of Swipe & Play's six ready-made songs, by its id (`@sap/shared` preview.ts `PREVIEW_MUSIC`,
 * which this list copies; `apps/studio/src/studio/preview/song.test.ts` holds the two together). It rides in the feed
 * settings (`settings.feed.song`) and in the listing; without one the feed picks a song by the kind of game.
 */
export const FEED_SONGS = ['upbeat', 'chill', 'epic', 'funky', 'retro', 'calm'] as const;
export type FeedSong = (typeof FEED_SONGS)[number];

export const isFeedSong = (value: unknown): value is FeedSong => typeof value === 'string' && (FEED_SONGS as readonly string[]).includes(value);
