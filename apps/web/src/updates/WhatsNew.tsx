import { t } from '@sap/shared/i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { CloseIcon } from '../feed/icons';
import { updateDay, type UpdateNote } from './updates';

/**
 * The update notice (`updates.ts`; the owner, 2026-12-22): a sheet over the app at its first open after an update, with
 * what changed in a few plain lines. The player reads it or closes it: Got it (the one coral action), the close corner,
 * Escape and the scrim all close it, and the app notes the update as seen. Built like the other sheets: modal (the app
 * makes the rest inert and holds a game under it still), keys stop at it, focus starts on Got it and goes back to where
 * it was.
 */
export const WHATS_NEW_TITLE = t('What’s new');
export const WHATS_NEW_OK = t('Got it');
export const WHATS_NEW_CLOSE = t('Close');

export interface WhatsNewProps {
  /** Newest first; the sheet shows them all (the caller caps the list). */
  updates: readonly UpdateNote[];
  onClose: () => void;
}

export function WhatsNew({ updates, onClose }: WhatsNewProps) {
  const titleId = useId();
  const ok = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));

  useEffect(() => {
    ok.current?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <div
      className="sheet"
      data-testid="whats-new"
      onClick={(event) => {
        if (event.target === event.currentTarget) close.current();
      }}
    >
      <section className="sheet__panel whats-new" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <button type="button" className="corner-icon whats-new__close" aria-label={WHATS_NEW_CLOSE} data-testid="whats-new-close" onClick={() => close.current()}>
          <CloseIcon width={20} height={20} />
        </button>
        <h2 className="sheet__title whats-new__title" id={titleId}>
          {WHATS_NEW_TITLE}
        </h2>
        <div className="whats-new__updates">
          {updates.map((update) => (
            <article key={update.id} className="whats-new__update" data-testid="whats-new-update" data-update={update.id}>
              <time className="whats-new__day" dateTime={update.date}>
                {updateDay(update.date)}
              </time>
              <h3 className="whats-new__head">{update.title}</h3>
              <ul className="whats-new__lines">
                {update.lines.map((line) => (
                  <li key={line} className="whats-new__line">
                    {line}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
        <div className="whats-new__foot">
          <button ref={ok} type="button" className="btn btn--primary whats-new__ok" data-testid="whats-new-ok" onClick={() => close.current()}>
            {WHATS_NEW_OK}
          </button>
        </div>
      </section>
    </div>
  );
}
