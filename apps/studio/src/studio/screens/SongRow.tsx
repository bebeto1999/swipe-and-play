/**
 * "Sound" on Export's Swipe & Play card (2026-12-22, the owner: "the sound is added by the creator before published, we
 * also propose some default sounds"): the song players hear under the game's card until they tap Play. Six ready-made
 * songs, each with a listen button; left alone, the feed picks one that goes with the game. Only for a game without a
 * preview video: a preview made in the editor has its own sound (a song, the game's own sound, a voice-over).
 */
import { t } from '@sap/shared/i18n';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Project } from '@sap/mminer/core/schema';
import { isFeedSong } from '@sap/mminer/export/song';
import { PREVIEW_MUSIC, previewTrack } from '@sap/shared/preview';
import { Icon } from '../components/icons';
import { Button } from '../components/ui';
import { musicUrl } from '../preview/player';
import { update } from '../store';

export function SongRow({ p }: { p: Project }) {
  const saved = p.settings.feed?.song;
  const song = isFeedSong(saved) ? saved : '';
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const stop = () => { audio.current?.pause(); audio.current = null; setPlaying(false); };
  // Another game, another song or leaving the screen: what was playing stops.
  useEffect(() => stop, [p.id, song]);
  const listen = () => {
    if (playing) return stop();
    const track = previewTrack(song);
    if (!track) return;
    const el = new Audio(musicUrl(track.file));
    el.onended = stop;
    audio.current = el;
    setPlaying(true);
    void el.play()?.catch(() => { if (audio.current === el) stop(); });
  };
  const pick = (id: string) => update((d) => {
    const feed = (d.settings.feed ??= {});
    if (isFeedSong(id)) feed.song = id; else delete feed.song;
  });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }} data-testid="song-row">
      <div class="mm-row" style={{ gap: 8, fontSize: 12, alignItems: 'center' }}>
        <label for="sap-song" style={{ width: 84, flex: 'none' }}>{t('Sound')}</label>
        <select id="sap-song" style={{ minHeight: 32, padding: '0 8px', fontSize: 12, flex: 1, minWidth: 0 }} value={song} onChange={(e) => pick((e.currentTarget as HTMLSelectElement).value)}>
          <option value="">{t('Picked for your game')}</option>
          {PREVIEW_MUSIC.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <Button size="xs" variant="ghost" disabled={!song} onClick={listen}>{playing ? <Icon.pause size={14} /> : <Icon.play size={14} />}{playing ? t('Stop') : t('Listen')}</Button>
      </div>
      <span class="mm-muted" style={{ fontSize: 11, lineHeight: 1.4 }}>{t('Players hear this song on your card until they tap Play. For your game\'s own sound or your voice, make a preview video.')}</span>
    </div>
  );
}
