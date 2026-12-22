import { useEffect, useRef, useState } from 'react';
import { musicGain, previewTrack } from '@sap/shared/preview';
import { teaserMusicUrl } from '@sap/shared/teasers';
import { PauseIcon, PlayIcon } from '../feed/icons';
import { PREVIEW_SONG_VOLUME } from '../media/previewSong';
import { SUBMIT_COPY } from './submissions';

/**
 * Submit a game, the song for the card (2026-12-22): hear the picked song before sending, as loud as on the card. The
 * player asked for it, so it plays with the previews' sound off too. Another song, none, or leaving the page stops it.
 */
export function SongListen({ song }: { song: string }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const track = previewTrack(song);
  const url = teaserMusicUrl(song);

  const stop = () => {
    audio.current?.pause();
    audio.current = null;
    setPlaying(false);
  };
  useEffect(() => stop, [song]);

  if (!track || !url) return null;
  const listen = () => {
    if (playing) return stop();
    const el = new Audio(url);
    el.volume = Math.min(1, musicGain(track, PREVIEW_SONG_VOLUME));
    el.onended = stop;
    audio.current = el;
    setPlaying(true);
    void el.play()?.catch(() => {
      if (audio.current === el) stop();
    });
  };
  return (
    <button type="button" className="btn btn--ghost submit__pick submit__listen" data-testid="submit-song-listen" onClick={listen}>
      {playing ? <PauseIcon width={20} height={20} /> : <PlayIcon width={20} height={20} />}
      {playing ? SUBMIT_COPY.songStop : SUBMIT_COPY.songListen(track.name)}
    </button>
  );
}
