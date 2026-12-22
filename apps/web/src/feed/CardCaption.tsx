import { t } from '@sap/shared/i18n';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { descriptionOf } from '@sap/shared';

/**
 * Game descriptions (the owner, 2026-12-09: "a game has a description of one or two lines, shown with the game, like an
 * Instagram caption"): the caption under the title at the card's foot. Two lines at most on screen; a longer one is clipped
 * with "… more", and a tap on the caption opens it in place (and a tap again closes it). That tap never starts the game:
 * the caption's button catches it, while a vertical swipe on it stays the feed's scroll. A caption that fits takes no tap,
 * like the title (a tap there plays). Nothing when the game has no description, or one that does not read
 * (`descriptionOf`: a bad value is dropped, the card kept).
 */
export function CardCaption({ text }: { text: unknown }) {
  const caption = descriptionOf(text);
  const id = useId();
  const box = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(false);

  // Another game in this card closes it again.
  useEffect(() => setOpen(false), [caption]);

  // Clipped: the text runs past its two lines. Measured shut, again when the card or the fonts change size.
  const measure = useCallback(() => {
    const node = box.current;
    if (!node || open) return;
    setClipped(node.scrollHeight > node.clientHeight + 1);
  }, [open]);
  useLayoutEffect(measure, [measure, caption]);
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => measure()) : null;
    observer?.observe(node);
    let live = true;
    void document.fonts?.ready.then(() => { if (live) measure(); });
    return () => { live = false; observer?.disconnect(); };
  }, [measure, caption]);

  const toggle = useCallback((event: MouseEvent) => {
    event.stopPropagation();
    setOpen((was) => !was);
  }, []);

  if (!caption) return null;
  return (
    <div className="card__caption" data-open={open || undefined} data-testid="card-caption">
      <p ref={box} className="card__caption-text" id={id}>
        {caption}
      </p>
      {clipped || open ? (
        <button type="button" className="card__caption-more" aria-expanded={open} aria-controls={id} onClick={toggle} data-testid="card-caption-more">
          {open ? <span className="visually-hidden">{t('Less')}</span> : <span className="card__caption-word">{t('… more')}</span>}
        </button>
      ) : null}
    </div>
  );
}
