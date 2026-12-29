/**
 * Music: our own ready-made songs (@sap/mminer/library/songs), one of them for the whole game (`settings.music`). The Music
 * tab of Assets and the song field of a rule show the same list, where a tap plays the loop as the game will play it.
 * There is no file and no address to give anywhere: a creator chooses from the list and brings no song of their own.
 */
import { t as tr } from '@sap/shared/i18n';
import { bothWords, named } from '@/i18n/say';
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Project } from '@sap/mminer/core/schema';
import { songBase } from '@sap/mminer/library/media';
import { SONG_INFO, SONG_MOODS, songsFor, songWords, tempoWord, type SongInfo, type SongMood } from '@sap/mminer/library/song-info';
import { MUSIC_LEVELS, musicLevel, songById, songPath, songTitle } from '@sap/mminer/library/songs';
import { decodeSong, playLoop, type LoadedSong, type PlayingLoop } from '@sap/mminer/runtime/loop';
import { showToast, toast, update } from '../store';
import { go } from '../router';
import { Button, IconButton, Label } from '../components/ui';
import { Icon } from '../components/icons';
import { track } from '../metrics';

// ---------- listening ----------

/** The song being listened to: one at a time in the whole studio. */
export const listening = signal<{ id: string; state: 'loading' | 'playing' | 'failed' } | null>(null);

let ctx: AudioContext | null = null;
let asked: AbortController | null = null;
let loop: PlayingLoop | null = null;
/** The last song decoded, so that Stop and Play again starts at once. Only one, and only while a list is open: each is about 6 MB. */
let last: { id: string; song: LoadedSong } | null = null;

/** After this long a song that has not come is said to have failed: about 200 KB, so also a slow line has brought it by then. */
export const SONG_WAIT_MS = 30_000;

export function stopListening(): void {
  asked?.abort();
  loop?.stop(0.15);
  asked = null;
  loop = null;
  listening.value = null;
}

/** Plays a song's loop from its beginning, at the level the game has. Call it straight from the tap. */
export async function listen(id: string, volume: number): Promise<void> {
  stopListening();
  const song = songById(id);
  if (!song) return;
  const mine = (asked = new AbortController());
  // The line of this one song: cut when the creator goes on to something else, or when nothing has come of it for too long.
  const line = new AbortController();
  mine.signal.addEventListener('abort', () => line.abort());
  const late = setTimeout(() => line.abort(), SONG_WAIT_MS);
  listening.value = { id, state: 'loading' };
  try {
    // Before anything is waited for: an iPhone lets sound start only from inside the tap.
    ctx ??= new AudioContext();
    if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    if (last?.id !== id) {
      // Fetched, not an <audio>: the studio's page may fetch from the game site but not play media from it.
      const answer = await fetch(new URL(songPath(song), songBase()), { signal: line.signal });
      if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
      const loaded = await decodeSong(ctx, await answer.arrayBuffer(), song);
      if (mine.signal.aborted) return;
      last = { id, song: loaded };
    }
    loop = playLoop(ctx, ctx.destination, last.song, { volume });
    listening.value = { id, state: 'playing' };
  } catch {
    if (!mine.signal.aborted) listening.value = { id, state: 'failed' };
  } finally {
    clearTimeout(late);
  }
}

const isOn = (id: string): boolean => listening.value?.id === id && listening.value.state !== 'failed';
const toggle = (id: string, volume: number): void => { if (isOn(id)) stopListening(); else void listen(id, volume); };

// ---------- searching ----------

/** Small letters without accents and apostrophes (an iPhone writes the curly one), a hyphen as a space: "grandmas" finds Grandma's Radio, "hip-hop" Hip hop. */
const plain = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f'\u2019]/g, '').replace(/[-\u2010\u2011]/g, ' ').toLowerCase();
const MUSIC_WORDS = ['music', 'musique', 'musiques', 'songs', 'chansons'];

/** The songs a search finds, in English and in the words on the screen, accents or not. The words for music find them all. */
export function searchSongs(query: string): SongInfo[] {
  const words = plain(query).split(/\s+/).filter((w) => w && !(w.length > 3 && MUSIC_WORDS.some((m) => m.startsWith(w))));
  return SONG_INFO.filter((s) => {
    const text = plain(songWords(s).map((w) => bothWords(w, 'sound')).join(' '));
    return words.every((w) => text.includes(w));
  });
}

// ---------- the list ----------

type SongChip = 'All' | 'With voice' | SongMood;

const under = (chip: SongChip): readonly SongInfo[] => (
  chip === 'All' ? SONG_INFO
    : chip === 'With voice' ? SONG_INFO.filter((s) => s.voice)
      // The songs that are most of all that come first.
      : SONG_INFO.filter((s) => s.moods.includes(chip)).sort((a, b) => a.moods.indexOf(chip) - b.moods.indexOf(chip))
);

/** A chip is worth a tap when it holds a choice. */
export const songChips = (): SongChip[] => (['All', 'With voice', ...SONG_MOODS] as SongChip[]).filter((c) => under(c).length > 1);

/** "Surf rock · very fast": what tells songs apart at a glance. */
const styleLine = (s: SongInfo): string => [named(s.genre, 'sound'), named(tempoWord(s.bpm), 'sound'), ...(s.voice ? [tr('With voice').toLowerCase()] : [])].join(' · ');

function SongLine({ song, picked, tapped, onTap }: { song: SongInfo; picked: boolean; tapped: boolean; onTap: () => void }) {
  const row = useRef<HTMLDivElement>(null);
  const state = listening.value?.id === song.id ? listening.value.state : null;
  const on = isOn(song.id);
  // The big button and the lines under the song take room: the tapped row stays in sight.
  useEffect(() => { if (tapped) row.current?.scrollIntoView?.({ block: 'nearest' }); }, [tapped, state]);
  const line = styleLine(song);
  const more = `${Math.round(song.bpm)} BPM · ${Math.round(song.seconds)} s · ${tr`Good for ${named(song.goodFor, 'sound')}`}`;
  return (
    <div ref={row} class={`mm-list-row${picked ? ' is-on' : ''}`} style={{ padding: 0, flexDirection: 'column', alignItems: 'stretch', gap: 0 }}>
      <button onClick={onTap} aria-label={[on ? tr`Stop ${song.name}` : tr`Play ${song.name}`, line, ...(picked ? [more] : [])].join('. ')}
        style={{ minHeight: 56, padding: '6px 8px', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left' }}>
        <span style={{ width: 40, height: 40, borderRadius: 20, flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: on ? 'var(--primary)' : 'var(--glass-2)', color: on ? 'var(--on-primary)' : undefined }}>
          {on ? <Icon.stop size={16} /> : <Icon.play size={16} />}
        </span>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <span style={{ fontWeight: 600 }}>{song.name}</span>
          <span class="mm-small mm-muted">{state === 'loading' ? tr('Loading…') : line}</span>
          {picked ? <span class="mm-small mm-muted">{more}</span> : null}
        </span>
        {picked ? <span style={{ color: 'var(--primary)', display: 'inline-flex', flex: 'none' }}><Icon.check size={16} /></span> : null}
      </button>
      {picked && state === 'playing' ? <div class="mm-hint" style={{ padding: '0 8px 8px 58px' }}>{tr('No sound? Check your phone\'s silent switch.')}</div> : null}
      {picked && state === 'failed' ? <Failed style={{ padding: '0 8px 8px 58px' }} /> : null}
    </div>
  );
}

const Failed = ({ style }: { style?: Record<string, string> }) => <div class="mm-small" role="alert" style={{ color: 'var(--red-text)', ...style }}>{tr('This song could not be loaded. Check your connection.')}</div>;

/**
 * The songs: first three that go with the game, then all of them by mood. A tap on a row plays the song, in a loop as in the
 * game, and hands its id to `onPick`; a tap on the one that plays stops it. `query` shows what a search finds instead.
 */
export function SongBrowser({ value, onPick, project, query = '' }: { value: string; onPick: (id: string) => void; project: Project; query?: string }) {
  const [chip, setChip] = useState<SongChip>('All');
  // A song can stand in both lists. Only the row that was tapped opens, or the other one would push it from under the finger.
  const [tappedIn, setTappedIn] = useState<'first' | 'all' | null>(null);
  // Another search, another screen: the row with Stop is gone, so the song goes too. Also when the phone shows something else.
  useEffect(() => stopListening, [query]);
  useEffect(() => {
    const away = () => { if (document.hidden) stopListening(); };
    document.addEventListener('visibilitychange', away);
    return () => { document.removeEventListener('visibilitychange', away); last = null; };
  }, []);

  const searching = query.trim() !== '';
  const first = searching ? [] : songsFor(project);
  const chips = songChips();
  const openIn = first.some((s) => s.id === value) && tappedIn !== 'all' ? 'first' : 'all';
  const rows = (songs: readonly SongInfo[], list: 'first' | 'all') => (
    <div class="mm-card" style={{ gap: 2, padding: 4 }}>
      {songs.map((s) => (
        <SongLine key={s.id} song={s} picked={s.id === value && openIn === list} tapped={s.id === value && tappedIn === list}
          onTap={() => { setTappedIn(list); toggle(s.id, musicLevel(project.settings.music?.volume)); if (s.id !== value) onPick(s.id); }} />
      ))}
    </div>
  );
  const all = searching ? searchSongs(query) : under(chip);
  return (
    <>
      {first.length ? <><Label>{tr('Goes with your game')}</Label>{rows(first, 'first')}</> : null}
      {!searching && chips.length > 1 ? (
        <div class="mm-chips" style={{ flex: 'none' }}>
          {chips.map((c) => <button key={c} class={`mm-chip${chip === c ? ' is-on' : ' is-outline'}`} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center' }} aria-pressed={chip === c} onClick={() => { stopListening(); setChip(c); }}>{named(c, 'sound')}</button>)}
        </div>
      ) : null}
      {all.length ? rows(all, 'all') : null}
    </>
  );
}

// ---------- the Music tab ----------

const LEVELS: Array<{ volume: number; label: string }> = [
  { volume: MUSIC_LEVELS.soft, label: tr('Soft') }, { volume: MUSIC_LEVELS.normal, label: tr('Normal') }, { volume: MUSIC_LEVELS.loud, label: tr('Loud') },
];

/** The music of the game: which song, how loud. */
function MusicCard({ p }: { p: Project }) {
  const id = p.settings.music?.song;
  if (!id) return <div class="mm-card"><Label>{tr('Music in your game')}</Label><div class="mm-muted">{tr('No music yet. Pick a song below.')}</div></div>;
  const name = songTitle(id);
  const volume = musicLevel(p.settings.music?.volume);
  const level = LEVELS.reduce((near, l) => (Math.abs(l.volume - volume) < Math.abs(near.volume - volume) ? l : near));
  const setVolume = (v: number) => { update((d) => { if (d.settings.music) d.settings.music.volume = v; }); if (listening.peek()?.id === id) loop?.setVolume(v); };
  const remove = () => { if (listening.peek()?.id === id) stopListening(); update((d) => { delete d.settings.music; }); };
  return (
    <div class="mm-card" data-testid="music-card">
      <Label>{tr('Music in your game')}</Label>
      <div class="mm-row" style={{ gap: 6 }}>
        <b class="grow">{name}</b>
        {songById(id) ? <Button variant="ghost" icon={isOn(id) ? 'stop' : 'play'} onClick={() => toggle(id, volume)}>{isOn(id) ? tr('Stop') : tr('Listen')}</Button> : null}
        <IconButton icon="trash" label={tr`Remove ${name}`} size={18} onClick={remove} />
      </div>
      {songById(id) ? (
        <>
          {listening.value?.id === id && listening.value.state === 'failed' ? <Failed /> : null}
          <div class="mm-seg" role="group" aria-label={tr('Volume')}>
            {LEVELS.map((l) => <button key={l.volume} class={l === level ? 'is-on' : ''} style={{ height: 44 }} aria-pressed={l === level} onClick={() => setVolume(l.volume)}>{l.label}</button>)}
          </div>
          <div class="mm-hint">{tr('On a phone that saves data, the game may play without music.')}</div>
        </>
      ) : <div class="mm-muted">{tr('We do not have this song. Pick another one below.')}</div>}
    </div>
  );
}

/** Assets › Music. `nothing`: what to say when the search finds no song. */
export function MusicTab({ p, query, nothing }: { p: Project; query: string; nothing: ComponentChildren }) {
  const [picked, setPicked] = useState('');
  const current = p.settings.music?.song ?? '';
  const use = () => {
    update((d) => { d.settings.music = { ...d.settings.music, song: picked }; });
    track('music_chosen', { song: picked });
    showToast(tr`${songTitle(picked)} plays in your game`);
  };
  // The message about the song before would stand over the big button of this one.
  const pick = (id: string) => { toast.value = null; setPicked(id); };
  return (
    <>
      <div class="mm-body">
        {query.trim() ? nothing : <MusicCard p={p} />}
        <SongBrowser value={picked || current} onPick={pick} project={p} query={query} />
      </div>
      {picked && picked !== current ? (
        <div style={{ flex: 'none', padding: '0 16px 12px' }}>
          <Button variant="primary" size="lg" block onClick={use}><span style={{ whiteSpace: 'normal', lineHeight: 1.2 }}>{tr`Use "${songTitle(picked)}"`}</span></Button>
        </div>
      ) : null}
    </>
  );
}

/** A line on another screen that leads to the Music tab. */
export function MusicDoor({ children }: { children: ComponentChildren }) {
  return (
    <button class="mm-list-row" style={{ background: 'var(--glass)', border: '1px solid var(--line-2)', borderRadius: 12, padding: '6px 12px' }} onClick={() => go('assets', 'music')}>
      <span style={{ display: 'inline-flex', flex: 'none' }}><Icon.sound size={18} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>{children}</span>
      <span style={{ color: 'var(--dim)', display: 'inline-flex', flex: 'none' }}><Icon.chevron size={16} /></span>
    </button>
  );
}

/** What the door says beside a single sound: this one is heard once, the music goes on through the game. */
export const musicDoorText = (p: Project): string => (p.settings.music?.song ? tr`Music for the whole game: ${songTitle(p.settings.music.song)}` : tr('Music for the whole game: choose a song'));
