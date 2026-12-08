/** Remembers the last open project so a reload (or PWA relaunch) lands back in it. */
import { effect } from '@preact/signals';
import { loadProject, getMeta, setMeta } from '@sap/mminer/storage/db';
import { openProject, project } from './store';
import { route, go } from './router';

let restoring = false;

effect(() => {
  const p = project.value;
  if (!p || restoring) return;
  void setMeta('lastProject', p.id);
});

export async function restoreLastProject(): Promise<void> {
  if (project.value) return;
  const id = await getMeta<string | null>('lastProject', null);
  if (!id) return;
  restoring = true;
  try {
    const p = await loadProject(id);
    if (p) {
      openProject(p);
      // Only when the app opened on its default page: a link to My games stays on My games.
      if (route.value.screen === 'games' && !location.hash.replace(/^#\/?/, '')) go('scene');
    }
  } finally { restoring = false; }
}
