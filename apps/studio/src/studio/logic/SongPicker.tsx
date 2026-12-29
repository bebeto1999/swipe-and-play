/**
 * A compact field for one of our own songs: shows the picked one; tapping opens the list of the Music tab below it, where a tap
 * on a song picks it and plays it. So the list stays open after a pick, until the maker closes it. Used by the Rule editor's
 * song field and by the buttons of a screen ("Change the music").
 */
import { t } from '@sap/shared/i18n';
import { named } from '@/i18n/say';
import { useState } from 'preact/hooks';
import { songInfo } from '@sap/mminer/library/song-info';
import { SongBrowser } from '../screens/Music';
import { project } from '../store';

export function SongPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const song = songInfo(value);
  const p = project.value;
  return (
    // contain: the chip row scrolls sideways instead of widening the rule editor's two-column grid.
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, contain: 'inline-size', width: '100%' }}>
      <button type="button" class="mm-list-row" style={{ minHeight: 44, border: '1px solid var(--line-2)', borderRadius: 12, padding: '0 12px', justifyContent: 'space-between' }} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span style={{ textAlign: 'left', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {song ? <><b>{song.name}</b> <span class="mm-small mm-muted">· {named(song.genre, 'sound')}</span></> : value ? <span>{value} <span class="mm-small mm-muted">{t('(we do not have this song)')}</span></span> : <span class="mm-muted">{t('Choose a song…')}</span>}
        </span>
        <span class="mm-small mm-muted" style={{ flex: 'none' }}>{open ? t('Close') : t('Change')}</span>
      </button>
      {open && p ? (
        // A box of its own to scroll in: Close and the rest of the rule stay near.
        <div class="mm-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '52vh', overflowY: 'auto' }}>
          <SongBrowser value={value} onPick={onChange} project={p} />
        </div>
      ) : null}
    </div>
  );
}
