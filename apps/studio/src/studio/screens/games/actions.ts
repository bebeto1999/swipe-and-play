import { t } from '@sap/shared/i18n';
import type { Example } from '@sap/mminer/examples/types';
import { newProject } from '@sap/mminer/core/defaults';
import { addMissingPolish } from '@sap/mminer/library/polish';
import type { Project } from '@sap/mminer/core/schema';
import { getThumb, listProjects, loadProject, type ProjectSummary } from '@sap/mminer/storage/db';
import { openProject, showToast } from '../../store';
import { readyToLeave } from '../../leave';
import { go } from '../../router';
import { track } from '../../metrics';
import { EXAMPLE_LIST, loadExamples } from './examples';
import { publicUrl } from './Picture';

export interface ProjectCardData extends ProjectSummary { thumb?: string; color: string; }

const FALLBACK_COLORS = ['#5B7CFA', '#58A77D', '#E27D34', '#8B6FE8', '#22B8F0', '#C98D55', '#FF3DCB', '#3D8BFF'];

/** Saved projects with their picture: the saved thumbnail, else the example's picture, else none (initials tile). */
export async function loadProjectCards(): Promise<ProjectCardData[]> {
  const list = await listProjects();
  return Promise.all(list.map(async (s, i) => {
    const ex = s.example ? EXAMPLE_LIST.find((e) => e.id === s.example) : undefined;
    let thumb: string | undefined;
    try { thumb = await getThumb(s.id); } catch { /* no thumbnail */ }
    let h = 0; for (const c of s.id) h = (h * 31 + c.charCodeAt(0)) | 0;
    return { ...s, thumb: thumb ?? publicUrl(ex?.image), color: ex?.color ?? FALLBACK_COLORS[Math.abs(h || i) % FALLBACK_COLORS.length] };
  }));
}

/**
 * A game the creator starts here (empty, an example or AI-made): developer mode on (the owner,
 * 2026-12-09), and a draft, in My projects only once they save it. `worth`: ask before leaving it
 * even unchanged.
 */
export function openDraft(p: Project, worth = false) {
  p.settings.developer = true;
  openProject(p, { draft: true, worth });
}

export async function openSaved(id: string) {
  if (!(await readyToLeave())) return;
  const p = await loadProject(id);
  if (!p) { showToast(t('That game is gone'), true); return; }
  openProject(p);
  go('scene');
}

export const EXAMPLES_FAILED = t('The examples did not load. Check your connection and try again.');

export async function openExample(id: string) {
  // The games come first: on a line that breaks here, the open game is still open.
  let examples: Example[];
  try { examples = await loadExamples(); } catch { showToast(EXAMPLES_FAILED, true); return; }
  const ex = examples.find((e) => e.id === id) ?? examples[0]!;
  if (!(await readyToLeave())) return;
  const p = ex.make();
  p.example ??= ex.id;
  track('project_created', { example: id });
  openDraft(p);
  go('scene');
}

export async function createEmpty(mode: '3d' | '2d') {
  if (!(await readyToLeave())) return;
  const p = newProject(mode === '2d' ? 'My 2D game' : 'My game', mode);
  // A new game starts polished: a soft "Go!" start now; Logic › Polish offers the rest as the game grows.
  addMissingPolish(p);
  track('project_created', { example: null });
  openDraft(p);
  go('scene');
}

/** The "Make a game with AI" flow lives at #/create (CreateWithAI screen). Its game replaces the open one, so that one is settled first. */
export async function goCreateWithAI() {
  if (!(await readyToLeave())) return;
  location.hash = '#/create';
}
