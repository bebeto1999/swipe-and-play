import { t } from '@sap/shared/i18n';
import { useEffect, useState } from 'react';

/**
 * A story or a moment on its way to the server (2026-12-28). A clip of 10 MB takes minutes on a weak line, and the upload is
 * the page's, not the sheet's: the sheet can be closed meanwhile and the upload goes on. So the page must not load itself
 * again under it (`shell/quietUpdate.ts` asks `sending`), and the sheet says so once the wait is long.
 */
let underWay = 0;

/** An upload is under way, whether its sheet is still open or not. */
export const sending = (): boolean => underWay > 0;

/** Counts `work` as under way until it ends. */
export async function whileSending<T>(work: Promise<T>): Promise<T> {
  underWay += 1;
  try {
    return await work;
  } finally {
    underWay -= 1;
  }
}

/** A wait longer than this says what the player may do meanwhile. */
export const SLOW_SEND_MS = 8000;
export const SLOW_SEND_LINE = t('Still sending. You can close this; keep the app open.');

/** Whether this upload has been going on for a while (`on`: the sheet is sending). */
export function useSlowSend(on: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!on) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), SLOW_SEND_MS);
    return () => clearTimeout(timer);
  }, [on]);
  return slow;
}
