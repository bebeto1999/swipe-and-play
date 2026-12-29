import { describe, expect, it } from 'vitest';
import type { Project } from '@sap/mminer/core/schema';
import { newProject } from '@sap/mminer/core/defaults';
import { sapListing } from '@sap/mminer/export/swipeandplay';
import { FEED_SONGS, isFeedSong, nearestFeedSong } from '@sap/mminer/export/song';
import { SONG_INFO, SONG_MOODS, type SongInfo } from '@sap/mminer/library/song-info';
import { PREVIEW_MUSIC } from '@sap/shared/preview';

describe('the song under a game’s card (2026-12-22)', () => {
  it('is one of the preview editor’s own songs, the engine’s list and the library the same', () => {
    expect([...FEED_SONGS]).toEqual(PREVIEW_MUSIC.map((track) => track.id));
    expect(isFeedSong('epic')).toBe(true);
    expect(isFeedSong('my-own.mp3')).toBe(false);
  });

  it('rides in the listing when picked; without one, or with one we do not have, the build is the one of before', () => {
    const project: Project = newProject('Sky Hop');
    const before = sapListing(project);
    expect(before).not.toHaveProperty('song');
    const feed = (project.settings.feed ??= {});
    feed.song = 'funky';
    expect(sapListing(project)).toEqual({ ...before, song: 'funky' });
    feed.song = 'my-own.mp3' as never;
    expect(sapListing(project)).toEqual(before);
  });

  it('is the nearest to the music of the game when none is picked, and never stored in the project', () => {
    const project: Project = newProject('Sky Hop');
    const before = sapListing(project);
    const [song] = SONG_INFO;
    project.settings.music = { song: song.id };
    const kept = structuredClone(project);
    expect(sapListing(project)).toEqual({ ...before, song: nearestFeedSong(project) });
    expect(project).toEqual(kept);
    project.settings.feed = { song: 'calm' };
    expect(sapListing(project).song).toBe('calm');
    // A song we do not have plays nothing: the listing of a game without music.
    project.settings.feed = {};
    project.settings.music = { song: 'no-such-song' };
    expect(sapListing(project)).toEqual(before);
  });

  it('goes by the stronger mood of the song, for every mood there is', () => {
    const song = SONG_INFO[0] as SongInfo;
    const { moods, bpm } = song;
    const project: Project = newProject('Sky Hop');
    project.settings.music = { song: song.id };
    const near = (first: SongInfo['moods'][number], tempo = 120) => { Object.assign(song, { moods: [first, first === 'Epic' ? 'Funky' : 'Epic'], bpm: tempo }); return nearestFeedSong(project); };
    try {
      expect(SONG_MOODS.map((mood) => near(mood))).toEqual(['upbeat', 'upbeat', 'upbeat', 'chill', 'epic', 'funky', 'retro', 'epic', 'funky']);
      expect(near('Calm', 72)).toBe('calm');
      expect(near('Funky', 72)).toBe('funky');
    } finally { Object.assign(song, { moods, bpm }); }
  });
});
