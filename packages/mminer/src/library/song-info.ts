/**
 * What people read about our songs (songs.ts), for the studio, the exports and the review. The engine never imports
 * this file: a corrected mood or a better word must not make a new engine.
 *
 * Every text here is English and shown as it stands; the studio has a French line for each mood, genre and "good for".
 */
import type { FeedMood, Project, UiThemeId } from '../core/schema';
import list from './song-info.json';

/** In the order of the chips. Where the studio shows them, each is its own label. */
export const SONG_MOODS = ['Happy', 'Dance', 'Fast', 'Calm', 'Epic', 'Funky', 'Retro', 'Spooky', 'Silly'] as const;
export type SongMood = (typeof SONG_MOODS)[number];

/** One line of song-info.json: the same ids as songs.json, in the order of the list. */
export interface SongInfo {
  id: string;
  /** As people read it; songTitle(id) must give the same. */
  name: string;
  /** One or two, the stronger first. */
  moods: SongMood[];
  /** Two or three words: 'Surf rock'. */
  genre: string;
  /** What follows "Good for": 'races and chases'. */
  goodFor: string;
  /** Somebody sings. */
  voice: boolean;
  /** Beats a minute, two decimals (the exact tempo follows from songs.json; shown without them). */
  bpm: number;
  /** One round of the loop, one decimal. */
  seconds: number;
  /** The MP3's size: what a game's weight counts. */
  bytes: number;
}

export const SONG_INFO: readonly SongInfo[] = list as SongInfo[];

const BY_ID = new Map(SONG_INFO.map((s) => [s.id, s]));

export function songInfo(id: unknown): SongInfo | undefined {
  return typeof id === 'string' ? BY_ID.get(id) : undefined;
}

/** The tempo in a word a child knows: "Surf rock · very fast". */
export type TempoWord = 'slow' | 'easy-going' | 'lively' | 'fast' | 'very fast';
export function tempoWord(bpm: number): TempoWord {
  return bpm < 90 ? 'slow' : bpm < 110 ? 'easy-going' : bpm < 125 ? 'lively' : bpm < 145 ? 'fast' : 'very fast';
}

/** The English texts a song is found by; the studio searches them and their French lines. */
export function songWords(song: SongInfo): string[] {
  return [song.name, ...song.moods, song.genre, song.goodFor, tempoWord(song.bpm), ...(song.voice ? ['With voice'] : [])];
}

/** The first counts twice. */
const THEME_MOODS: Record<UiThemeId, [SongMood, SongMood]> = {
  clean: ['Happy', 'Calm'],
  arcade: ['Fast', 'Retro'],
  neon: ['Dance', 'Fast'],
  candy: ['Happy', 'Silly'],
  retro: ['Retro', 'Funky'],
  storybook: ['Calm', 'Epic'],
  noir: ['Spooky', 'Funky'],
  sport: ['Fast', 'Happy'],
};

const FEED_MOOD_MOODS: Record<FeedMood, SongMood[]> = {
  chill: ['Calm'],
  'quick-reflex': ['Fast', 'Dance'],
  aim: ['Epic', 'Funky'],
  rhythm: ['Dance', 'Funky'],
  brainy: ['Calm', 'Funky'],
  silly: ['Silly', 'Happy'],
};

/** A number from 0 to 1 (never 0) that depends on the text alone. */
function draw(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  // Titles that differ by a letter must not draw alike.
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (((h ^ (h >>> 16)) >>> 0) + 1) / 0x100000001;
}

/**
 * Songs that go with a game, the best first: loops whose moods fit its interface theme and its moods in the feed, never
 * a sung one. Each song draws a number by the game's title, and the better it fits the better its chances, so games
 * that look alike do not all get the same song, and one title always gets the same.
 */
export function songsFor(project: Pick<Project, 'name' | 'settings'>, count = 3): SongInfo[] {
  const { ui, feed } = project.settings;
  // A project can come from outside with a theme or a mood we do not know.
  const look = THEME_MOODS[ui?.theme ?? 'clean'] ?? THEME_MOODS.clean;
  const wanted = [look[0], ...look, ...(feed?.moods ?? []).flatMap((m) => FEED_MOOD_MOODS[m] ?? [])];
  const title = project.name.trim().toLowerCase();
  return SONG_INFO.filter((s) => !s.voice)
    .map((song) => {
      const fit = wanted.filter((m) => song.moods.includes(m)).length;
      const luck = draw(`${title}\n${song.id}`);
      return { song, place: fit ? -Math.log(luck) / fit ** 2 : 1000 + luck };
    })
    .sort((a, b) => a.place - b.place)
    .slice(0, count)
    .map((x) => x.song);
}
