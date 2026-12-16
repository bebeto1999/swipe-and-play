/**
 * At start: the preview data (takes up to 24 MB each since 2026-12-15) of projects that are gone is let go. Kept: every saved game,
 * the draft slot's game and the open game. A draft closed without saving, or an unchanged example dropped by a
 * reload, leaves nothing behind.
 */
import { getMeta, listProjects } from '@sap/mminer/storage/db';
import { project, type Draft } from '../store';
import { sweepPreviews } from './keep';

export async function sweepPreviewsAtStart(): Promise<number> {
  try {
    const [list, draft] = await Promise.all([listProjects(), getMeta<Draft | null>('draft', null)]);
    const saved = new Set(list.map((p) => p.id));
    if (draft?.project?.id) saved.add(draft.project.id);
    return await sweepPreviews((id) => saved.has(id) || project.peek()?.id === id);
  } catch { return 0; }
}
