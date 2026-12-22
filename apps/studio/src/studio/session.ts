/**
 * Remembers the last open game so a reload (or PWA relaunch) lands back in it: the unsaved draft
 * when there is one (store.ts keeps it in the draft slot, out of My projects), else the last saved game.
 */
import { t } from '@sap/shared/i18n';
import { effect } from '@preact/signals';
import type { Project } from '@sap/mminer/core/schema';
import { loadProject, getMeta, setMeta } from '@sap/mminer/storage/db';
import { kept, openProject, project, showToast, type Draft } from './store';
import { route, go } from './router';

let restoring = false;

effect(() => {
  const p = project.value;
  if (!p || !kept.value || restoring) return;
  void setMeta('lastProject', p.id);
});

export async function restoreLastProject(): Promise<void> {
  if (project.value) return;
  restoring = true;
  try {
    const draft = await getMeta<Draft | null>('draft', null);
    let back = false;
    if (draft?.project) {
      openProject(draft.project, { draft: true, worth: true });
      back = true;
    } else {
      const id = await getMeta<string | null>('lastProject', null);
      const p = id ? await loadProject(id) : undefined;
      if (p) openProject(p);
      back = !!p;
    }
    // Only when the app opened on its default page: a link to My games stays on My games.
    if (back && route.value.screen === 'games' && !location.hash.replace(/^#\/?/, '')) go('scene');
    if (draft?.project && project.peek()?.id === draft.project.id) showToast(t`${draft.project.name} is not saved yet. Save it to keep it in My projects.`);
  } finally { restoring = false; }
}

/** A game by id: from My projects, else the unsaved draft. Opens it. */
export async function openGameById(id: string): Promise<Project | undefined> {
  const p = await loadProject(id);
  if (p) { openProject(p); return p; }
  const draft = await getMeta<Draft | null>('draft', null);
  if (draft?.project.id === id) { openProject(draft.project, { draft: true, worth: true }); return draft.project; }
  return undefined;
}
