/**
 * Studio state: the open project (immutable updates with undo), selection, tool and scene.
 * Everything is signals so screens re-render on change.
 *
 * Saving (the owner, 2026-12-09): a game reaches My projects only when the creator saves it by hand.
 * A new game, an opened example or an AI-made game is a draft until then: `kept` is false, and its
 * changes go to one draft slot (meta `draft`), so a reload or a closed tab does not lose it, but it
 * is not listed. Once saved, the game autosaves to IndexedDB as before.
 */
import { t } from '@sap/shared/i18n';
import { signal, computed, batch, effect } from '@preact/signals';
import type { Project, Scene, SceneObject, Script, BehaviourRef, Rule, Asset } from '@sap/mminer/core/schema';
import { findScene } from '@sap/mminer/core/schema';
import { clone } from '@sap/mminer/core/defaults';
import { deleteProject, saveProject, setMeta } from '@sap/mminer/storage/db';
import { cloudSync } from '@sap/mminer/storage/sync';
import { forgetAiRecord } from '@/ai/plan-record';
import { forgetPreview } from './preview/keep';
import { track } from './metrics';

export type Tool = 'move' | 'rotate' | 'scale' | 'orbit';

export const project = signal<Project | null>(null);
export const sceneId = signal<string>('');
export const selectedId = signal<string | null>(null);
export const tool = signal<Tool>('move');
export const snap = signal<boolean>(true);
export const saved = signal<'saved' | 'saving' | 'unsaved'>('saved');
/** The open game is in My projects. False for a draft: a new game, an example or an AI-made game not saved yet. */
export const kept = signal(true);
/** A draft worth asking about before it is left: changed since it opened, or made by the AI. */
export const draftWorth = signal(false);
/** What the draft slot holds (meta `draft`). */
export interface Draft { project: Project; worth: boolean; }
export const toast = signal<{ text: string; bad?: boolean; at: number } | null>(null);
export const developer = computed(() => project.value?.settings.developer ?? false);
export const aiMode = signal<'unknown' | 'claude' | 'offline'>('unknown');
export const quotaLeft = signal<number | null>(null);
/** The account's AI tokens left today (UTC), as Swipe & Play's /api/ai says (x-ai-left); null where nobody counts. */
export const aiTokensLeft = signal<number | null>(null);

export const scene = computed<Scene | null>(() => {
  const p = project.value;
  if (!p) return null;
  return findScene(p, sceneId.value) ?? p.scenes[0] ?? null;
});

export const selected = computed<SceneObject | null>(() => {
  const s = scene.value;
  const id = selectedId.value;
  if (!s || !id) return null;
  return s.objects.find((o) => o.id === id) ?? null;
});

export const canUndo = signal(false);
export const canRedo = signal(false);

// ---- undo stack ----
const past: Project[] = [];
const future: Project[] = [];
let lastLabel = '';
let lastLabelAt = 0;
const MAX_UNDO = 80;

function refreshUndoFlags() { canUndo.value = past.length > 0; canRedo.value = future.length > 0; }

export function showToast(text: string, bad = false) {
  toast.value = { text, bad, at: Date.now() };
  setTimeout(() => { if (toast.value && Date.now() - toast.value.at >= 2400) toast.value = null; }, 2500);
}

/**
 * Opens a project in the studio. `draft`: not in My projects until the creator saves it (keepProject);
 * `worth`: ask before leaving it even if it is not changed (an AI-made game).
 */
export function openProject(p: Project, opts: { draft?: boolean; worth?: boolean } = {}) {
  const draft = !!opts.draft;
  batch(() => {
    kept.value = !draft;
    draftWorth.value = draft && !!opts.worth;
    project.value = p;
    sceneId.value = p.scenes.some((s) => s.id === p.start) ? p.start : p.scenes[0]?.id ?? '';
    // Prefer a scene with gameplay (the one with most objects) for editing.
    const richest = [...p.scenes].sort((a, b) => b.objects.length - a.objects.length)[0];
    if (richest) sceneId.value = richest.id;
    selectedId.value = null;
    past.length = 0; future.length = 0;
    refreshUndoFlags();
    saved.value = 'saved';
  });
  // One draft at a time: opening a game replaces the slot, opening a saved game empties it.
  void writeDraftSlot(draft && draftWorth.peek() ? p : null);
}

export function closeProject() {
  // A save still to come is of the game that goes: on time it would write that one back, or keep the next one unasked.
  if (saveTimer) clearTimeout(saveTimer);
  batch(() => {
    project.value = null;
    selectedId.value = null;
    kept.value = true;
    draftWorth.value = false;
  });
  void writeDraftSlot(null);
}

async function writeDraftSlot(p: Project | null) {
  try { await setMeta<Draft | null>('draft', p ? { project: p, worth: true } : null); } catch { /* storage full: the draft lives in memory only */ }
}

/** Asks the browser not to clear this site's files when the device runs short of room. It answers by itself; a no changes nothing. */
function keepForGood(): void {
  try { void navigator.storage?.persist?.().catch(() => false); } catch { /* an old browser */ }
}

/** Saves the open game to My projects (the creator's Save). A draft becomes a saved game that autosaves from then on. */
export async function keepProject(): Promise<boolean> {
  const p = project.peek();
  if (!p) return false;
  const first = !kept.peek();
  if (saveTimer) clearTimeout(saveTimer);
  saved.value = 'saving';
  try { await saveProject(p); }
  catch { saved.value = 'unsaved'; showToast(t('Could not save on this device'), true); return false; }
  batch(() => { kept.value = true; draftWorth.value = false; saved.value = 'saved'; });
  if (first) keepForGood();
  void writeDraftSlot(null);
  if (cloudSync.enabled) void cloudSync.push(p);
  if (first) { track('project_saved', { example: p.example ?? null }); showToast(t('Saved to My projects')); }
  return true;
}

/** Drops the open draft: never listed, and any files imported into it (and the AI's plan for it) are deleted. A saved game is left alone. */
export async function discardDraft(): Promise<void> {
  const p = project.peek();
  if (!p || kept.peek()) return;
  closeProject();
  try { await deleteProject(p.id); } catch { /* nothing stored under it */ }
  await forgetAiRecord(p.id);
  await forgetPreview(p.id);
}

/**
 * Applies a change to the project. `fn` mutates a draft copy. `label` groups fast repeated edits
 * (drags, slider moves) into one undo step when they share a label within 800 ms.
 */
export function update(fn: (draft: Project) => void, label = ''): void {
  const cur = project.value;
  if (!cur) return;
  const draft = clone(cur);
  fn(draft);
  draft.updatedAt = Date.now();
  const now = Date.now();
  const coalesce = label && label === lastLabel && now - lastLabelAt < 800;
  if (!coalesce) {
    past.push(cur);
    if (past.length > MAX_UNDO) past.shift();
    future.length = 0;
  }
  lastLabel = label; lastLabelAt = now;
  project.value = draft;
  saved.value = 'unsaved';
  if (!kept.peek()) draftWorth.value = true;
  refreshUndoFlags();
}

export function undo() {
  const cur = project.value;
  const prev = past.pop();
  if (!cur || !prev) return;
  future.push(cur);
  project.value = prev;
  lastLabel = '';
  saved.value = 'unsaved';
  if (!kept.peek()) draftWorth.value = true;
  refreshUndoFlags();
  showToast(t('Undone'));
}

export function redo() {
  const cur = project.value;
  const next = future.pop();
  if (!cur || !next) return;
  past.push(cur);
  project.value = next;
  lastLabel = '';
  saved.value = 'unsaved';
  if (!kept.peek()) draftWorth.value = true;
  refreshUndoFlags();
}

// ---- autosave: a saved game to My projects, a draft to the draft slot only ----
let saveTimer: ReturnType<typeof setTimeout> | null = null;
effect(() => {
  const p = project.value;
  if (!p || saved.value !== 'unsaved') return;
  if (saveTimer) clearTimeout(saveTimer);
  if (!kept.value) {
    saveTimer = setTimeout(() => { if (!kept.peek() && draftWorth.peek()) void writeDraftSlot(project.peek() ?? p); }, 600);
    return;
  }
  saveTimer = setTimeout(async () => {
    saved.value = 'saving';
    try {
      const current = project.value ?? p;
      await saveProject(current);
      saved.value = 'saved';
      if (cloudSync.enabled) void cloudSync.push(current);
    }
    catch { saved.value = 'unsaved'; showToast(t('Could not save locally'), true); }
  }, 600);
});

/**
 * Saves a saved game's last changes now. A draft stays a draft: only the creator's Save lists it. False when the device
 * would not take them (its storage is full): the game stays open with its changes, and the creator is told.
 */
export async function saveNow(): Promise<boolean> {
  const p = project.value;
  if (!p || !kept.peek()) return true;
  if (saveTimer) clearTimeout(saveTimer);
  saved.value = 'saving';
  try { await saveProject(p); }
  catch { saved.value = 'unsaved'; showToast(t('Could not save on this device'), true); return false; }
  saved.value = 'saved';
  return true;
}

// ---- convenience edits ----

export function currentScene(draft: Project): Scene {
  return findScene(draft, sceneId.value) ?? draft.scenes[0];
}

export function setScene(id: string) { batch(() => { sceneId.value = id; selectedId.value = null; }); }

export function select(id: string | null) { selectedId.value = id; }

export function updateObject(id: string, patch: (o: SceneObject) => void, label = '') {
  update((d) => { const s = currentScene(d); const o = s.objects.find((x) => x.id === id); if (o) patch(o); }, label);
}

export function addObject(o: SceneObject, selectIt = true) {
  update((d) => { currentScene(d).objects.push(o); });
  if (selectIt) selectedId.value = o.id;
  track('object_added', { kind: o.kind });
}

export function removeObject(id: string) {
  update((d) => {
    const s = currentScene(d);
    const doomed = new Set<string>([id]);
    let grew = true;
    while (grew) { grew = false; for (const o of s.objects) if (o.parent && doomed.has(o.parent) && !doomed.has(o.id)) { doomed.add(o.id); grew = true; } }
    s.objects = s.objects.filter((o) => !doomed.has(o.id));
  });
  if (selectedId.value === id) selectedId.value = null;
}

export function duplicateObject(id: string): SceneObject | null {
  const s = scene.value; const src = s?.objects.find((o) => o.id === id);
  if (!src) return null;
  const copy = clone(src);
  copy.id = `o_${Math.random().toString(36).slice(2, 9)}`;
  copy.name = `${src.name} copy`;
  copy.position = [src.position[0] + 0.5, src.position[1], src.position[2] + 0.5];
  copy.behaviours = copy.behaviours.map((b) => ({ ...b, id: `b_${Math.random().toString(36).slice(2, 9)}` }));
  addObject(copy);
  return copy;
}

export function upsertScript(script: Script) {
  update((d) => { const i = d.scripts.findIndex((s) => s.id === script.id); if (i >= 0) d.scripts[i] = script; else d.scripts.push(script); });
}

export function attachBehaviour(objectId: string, ref: BehaviourRef) {
  updateObject(objectId, (o) => { o.behaviours.push(ref); });
}

export function updateBehaviour(objectId: string, behaviourId: string, patch: (b: BehaviourRef) => void, label = '') {
  updateObject(objectId, (o) => { const b = o.behaviours.find((x) => x.id === behaviourId); if (b) patch(b); }, label);
}

export function removeBehaviour(objectId: string, behaviourId: string) {
  updateObject(objectId, (o) => { o.behaviours = o.behaviours.filter((b) => b.id !== behaviourId); });
}

export function upsertRule(rule: Rule) {
  update((d) => { const s = currentScene(d); const i = s.rules.findIndex((r) => r.id === rule.id); if (i >= 0) s.rules[i] = rule; else s.rules.push(rule); });
}

export function removeRule(id: string) {
  update((d) => { const s = currentScene(d); s.rules = s.rules.filter((r) => r.id !== id); });
}

export function upsertAsset(asset: Asset) {
  update((d) => { const i = d.assets.findIndex((a) => a.id === asset.id); if (i >= 0) d.assets[i] = asset; else d.assets.push(asset); });
}

export function objectName(id: string | undefined | null): string {
  if (!id) return '';
  const s = scene.value;
  const o = s?.objects.find((x) => x.id === id);
  if (o) return o.name;
  const p = project.value;
  const sc = p?.scenes.find((x) => x.id === id); if (sc) return sc.name;
  const scr = p?.screens.find((x) => x.id === id); if (scr) return scr.name;
  return id;
}
