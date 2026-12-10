/**
 * A game's description in the feed (2026-12-09: one or two lines under the title, like an Instagram caption). It rides in
 * the feed settings (`settings.feed.description`), so it is saved, drafted and exported with the game. A game the AI maker
 * made starts with the AI's pitch, fitted to the rule (`@sap/mminer/export/description`), once: the creator can change it or
 * clear it, and a cleared one ('') is never filled again.
 */
import type { Project } from '@sap/mminer/core/schema';
import { fitDescription, tidyDescription } from '@sap/mminer/export/description';
import { loadAiRecord, versionFor } from '@/ai/plan-record';
import { project, update } from './store';

/** The AI maker's pitch for the version the game comes from, fitted as a description; '' when there is none. */
export async function pitchDescription(p: Project): Promise<string> {
  const record = await loadAiRecord(p.id);
  if (!record) return '';
  return fitDescription(String(versionFor(record, p).version.pitch ?? ''));
}

/** Stores the description as typed, tidied ('' when cleared); typing in a row is one undo step. */
export function setDescription(typed: string): void {
  const text = tidyDescription(typed);
  const now = project.peek();
  if (!now || now.settings.feed?.description === text) return;
  update((d) => { (d.settings.feed ??= {}).description = text; }, 'feed-description');
}

/**
 * Fills a description never set from the AI's pitch, when the game has one. Answers whether it filled it. Nothing changes
 * when the creator set or cleared one, or opened another game meanwhile.
 */
export async function prefillDescription(p: Project): Promise<boolean> {
  if (p.settings.feed?.description !== undefined) return false;
  const text = await pitchDescription(p);
  const now = project.peek();
  if (!text || !now || now.id !== p.id || now.settings.feed?.description !== undefined) return false;
  update((d) => { (d.settings.feed ??= {}).description = text; }, 'feed-description');
  return true;
}
