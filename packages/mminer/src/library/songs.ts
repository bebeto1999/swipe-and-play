/**
 * The songs of our own a game can play (`settings.music`, the actions Change the music and Stop the music). This is the
 * half the engine carries: which file, and how it loops. A changed line here makes a new engine file that stays for
 * good, so everything only the studio, the exports and the review need is in song-info.ts.
 *
 * A game stores a song's id, never a file or an address. The files lie on the game site for good: a song that was live
 * is never renamed, changed or removed, or the games that play it fall silent.
 */
import type { Project } from '../core/schema';
import list from './songs.json';

/** One line of songs.json. Times are seconds in the file, as ffmpeg decodes it. */
export interface Song {
  /** Stays for good: 'kite-weather'. Small letters, numbers and dashes. */
  id: string;
  /** 'song-<id>-<first 8 hex of the file's sha256>.mp3', in apps/games/public/assets. */
  file: string;
  /** The loop in whole bars of four beats. */
  bars: number;
  /** The loop: `from` is beat 1 of a bar, `to` is beat 1 again. The tempo is what follows from them (songBpm). */
  from: number;
  to: number;
  /**
   * Where the short sharp sound at the start of the file is, as findMark (runtime/loop.ts) finds it: not every phone
   * starts an MP3 at the same place, and this shows how far off it is. Silence before it (0.1 s or more) and after it.
   */
  mark: number;
  /** The bars a run may begin at, counted from 0 at `from`. */
  entries: number[];
  /** Where the second half of a beat falls: 0.5 is straight, 0.66 swings. */
  swing: number;
}

export const SONGS: readonly Song[] = list;

const BY_ID = new Map(SONGS.map((s) => [s.id, s]));

/** The song of that id, or nothing: a game can name one we do not have. */
export function songById(id: unknown): Song | undefined {
  return typeof id === 'string' ? BY_ID.get(id) : undefined;
}

/** Where the song's file is on the game site. */
export function songPath(song: Pick<Song, 'file'>): string { return `/assets/${song.file}`; }

/** Beats a minute, exact. */
export function songBpm(song: Pick<Song, 'bars' | 'from' | 'to'>): number { return (song.bars * 240) / (song.to - song.from); }

const SMALL_WORDS = new Set(['a', 'and', 'for', 'in', 'of', 'on', 'the', 'to']);

/** The song's name made from its id, so the engine carries no names: 'edge-of-the-night' is 'Edge of the Night'. */
export function songTitle(id: string): string {
  return id.split('-').map((w, i) => (i && SMALL_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ').replace('Grandmas', 'Grandma\'s');
}

/** How loud the music of a game can be set. */
export const MUSIC_LEVELS = { soft: 0.25, normal: 0.4, loud: 0.6 } as const;

/** The level to play at: what the game says, kept within 0..1; Normal when it says nothing usable. */
export function musicLevel(volume: unknown): number {
  return typeof volume === 'number' && Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : MUSIC_LEVELS.normal;
}

/**
 * Every song a game names, each once, its own song first: the setting, the rules, the buttons of its screens, the
 * scripts. Names we do not have are in the list too, for the checks to report; songById sorts them out.
 */
export function songsNamedIn(project: Pick<Project, 'settings' | 'scenes' | 'screens' | 'scripts'>): string[] {
  const ids = new Set<string>();
  const add = (id: unknown) => { if (typeof id === 'string' && id) ids.add(id); };
  add(project.settings.music?.song);
  const actions = [
    ...project.scenes.flatMap((s) => s.rules.flatMap((r) => r.then ?? [])),
    ...project.screens.flatMap((s) => s.elements.flatMap((e) => e.actions ?? [])),
  ];
  for (const a of actions) if (a.type === 'playMusic') add(a.params?.song);
  // Scripts say game.music.play('kite-weather'), or keep the id somewhere first, also in a setting of the behaviour. A
  // text that never says `music` plays none, whatever its words are ('redline').
  const sources = project.scripts.map((s) => s.source).filter((text) => /\bmusic\b/.test(text));
  if (!sources.length) return [...ids];
  const objects = project.scenes.flatMap((s) => s.objects);
  for (const text of sources) for (const m of text.matchAll(/(['"`])([a-z0-9-]+)\1/g)) if (songById(m[2])) add(m[2]);
  for (const o of objects) for (const b of o.behaviours ?? []) for (const v of Object.values(b.settings ?? {})) if (songById(v)) add(v);
  // With an object called music, game.music is that object, and play('swing') one of its animations.
  if (!objects.some((o) => o.name === 'music')) {
    for (const text of sources) for (const m of text.matchAll(/\bmusic\s*\??\.\s*play\s*\(\s*(['"`])([^'"`]*)\1/g)) add(m[2]);
  }
  return [...ids];
}
