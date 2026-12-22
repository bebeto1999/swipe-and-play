/**
 * "Make a preview" on Export's Swipe & Play card (part 5a): optional. Without one, the card plays the game's own
 * preview over the song picked here (2026-12-22, SongRow.tsx); with one, it shows what was made, Edit and Remove. The edit and its recordings stay on this
 * device (preview/keep.ts); Publish sends them only once the server side is live (preview/upload.ts's flag).
 */
import { t } from '@sap/shared/i18n';
import { useEffect, useState } from 'preact/hooks';
import type { Project } from '@sap/mminer/core/schema';
import { go } from '../router';
import { Button } from '../components/ui';
import { showToast } from '../store';
import { loadPreview, saveEdit, type PreviewRecord } from '../preview/keep';
import { clock } from '../preview/timeline';
import { SongRow } from './SongRow';

export function PreviewRow({ p }: { p: Project }) {
  const [r, setR] = useState<PreviewRecord | null>(null);
  useEffect(() => { let alive = true; void loadPreview(p.id).then((x) => { if (alive) setR(x); }); return () => { alive = false; }; }, [p.id]);
  const e = r?.edit ?? null;
  const remove = async () => {
    if (!confirm(t('Remove this preview? Your card goes back to the game\'s own preview. Your takes stay here.'))) return;
    setR(await saveEdit(p.id, null));
    showToast(t('Preview removed'));
  };
  return (<>
    <div class="mm-row" style={{ gap: 8, fontSize: 12, alignItems: 'center' }} data-testid="preview-row">
      <span style={{ width: 84, flex: 'none' }}>{t('Video')}</span>
      {e ? (<>
        <span class="grow" style={{ lineHeight: 1.3 }}>{e.face.length ? t`Your preview · ${clock(e.durationMs)} · with your face` : t`Your preview · ${clock(e.durationMs)}`}</span>
        <Button size="xs" variant="ghost" onClick={() => go('preview')}>{t('Edit')}</Button>
        <Button size="xs" variant="ghost" onClick={() => void remove()}>{t('Remove')}</Button>
      </>) : (<>
        <span class="grow mm-muted" style={{ lineHeight: 1.3 }}>{t('Optional: up to 20 s of your play, with music, your game\'s sound or your voice.')}</span>
        <Button size="xs" variant="accent" onClick={() => go('preview')}>{t('Make a preview')}</Button>
      </>)}
    </div>
    {e ? null : <SongRow p={p} />}
  </>);
}
