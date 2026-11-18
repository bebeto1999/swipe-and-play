import { useEffect, useState } from 'react';
import type { ShareNote } from './share';

/**
 * The card's one share note (step 29's "Link copied", step 31's challenges too): what to say and for
 * how long; a new note replaces the last one, null clears it.
 */
export function useShareNote(): [ShareNote | null, (note: ShareNote | null) => void] {
  const [note, setNote] = useState<ShareNote | null>(null);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), note.ms);
    return () => clearTimeout(timer);
  }, [note]);
  return [note, setNote];
}
