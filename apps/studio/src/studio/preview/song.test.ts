import { describe, expect, it } from 'vitest';
import type { Project } from '@sap/mminer/core/schema';
import { newProject } from '@sap/mminer/core/defaults';
import { sapListing } from '@sap/mminer/export/swipeandplay';
import { FEED_SONGS, isFeedSong } from '@sap/mminer/export/song';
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
});
