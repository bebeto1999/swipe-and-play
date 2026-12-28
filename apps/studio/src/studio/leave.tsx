/**
 * Leaving a draft (the owner, 2026-12-09: a game reaches My projects only when the creator saves it,
 * with a save prompt on the way out). Before the open game is left, for My games, another game or the
 * AI maker, readyToLeave() asks about a draft worth keeping: Save, Don't save or Keep editing.
 * Closing or reloading the tab gets the browser's own "Leave site?" warning; the draft slot (store.ts)
 * brings the draft back after a reload either way.
 */
import { t } from '@sap/shared/i18n';
import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { closeProject, discardDraft, draftWorth, keepProject, kept, project, saveNow } from './store';
import { Button } from './components/ui';
import { APP_CREATE_URL } from './account';

type Choice = 'save' | 'discard' | 'stay';

/** The open question, while the sheet is up. */
export const savePrompt = signal<{ name: string; answer: (c: Choice) => void } | null>(null);

/** Whether the open game needs the question: an unsaved draft that was changed or made by the AI. */
export function needsSavePrompt(): boolean {
  return !!project.peek() && !kept.peek() && draftWorth.peek();
}

/**
 * Settles the open game before it is left. A saved game saves its last changes, and asks when the device would not take
 * them (a full phone: the back arrow must still lead somewhere); an untouched draft goes quietly; a draft worth keeping
 * asks. True when leaving may go on, false for Keep editing.
 */
export async function readyToLeave(): Promise<boolean> {
  const p = project.peek();
  if (!p) return true;
  if (kept.peek()) {
    if (await saveNow()) return true;
    if (!confirm(t('Your last changes could not be saved on this device. Leave without them?'))) return false;
    // Closed, or it would go on trying to save, and ask the same again at the next game opened.
    closeProject();
    return true;
  }
  if (!draftWorth.peek()) { await discardDraft(); return true; }
  const choice = await new Promise<Choice>((answer) => { savePrompt.value = { name: p.name, answer }; });
  savePrompt.value = null;
  if (choice === 'stay') return false;
  if (choice === 'save') return keepProject();
  await discardDraft();
  return true;
}

/**
 * The back arrow on the studio's home (the owner, 2026-12-09): settles the open game first (readyToLeave:
 * Keep editing stays here), then loads Swipe & Play's Create tab. True when the page is on its way.
 */
export async function leaveStudio(open: (url: string) => void = (url) => window.location.assign(url)): Promise<boolean> {
  if (!(await readyToLeave())) return false;
  open(APP_CREATE_URL);
  return true;
}

export function SavePrompt() {
  const q = savePrompt.value;
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!q) return;
    // The question takes the focus (a screen reader stays on the page behind it otherwise) and gives it back after.
    const before = document.activeElement as HTMLElement | null;
    sheet.current?.querySelector('button')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') q.answer('stay'); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); before?.focus?.(); };
  }, [q]);
  if (!q) return null;
  return (
    <div class="mm-modal" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) q.answer('stay'); }}>
      <div ref={sheet} class="mm-sheet mm-modal-sheet mm-fade-in" role="dialog" aria-modal="true" aria-labelledby="mm-save-title" aria-describedby="mm-save-text">
        <div class="mm-handle" />
        <div class="mm-sheet-title" id="mm-save-title">{t`Save “${q.name}”?`}</div>
        <div class="mm-sheet-sub" id="mm-save-text">{t('It is not in My projects yet. Save it to keep it on this device and come back to it later.')}</div>
        <Button variant="primary" block onClick={() => q.answer('save')}>{t('Save to My projects')}</Button>
        <Button variant="ghost" block onClick={() => q.answer('discard')}>{t('Don’t save')}</Button>
        <Button variant="ghost" block onClick={() => q.answer('stay')}>{t('Keep editing')}</Button>
      </div>
    </div>
  );
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (!needsSavePrompt()) return;
    e.preventDefault();
    e.returnValue = '';
  });
}
