import { hitKey, type HitTarget } from '@sap/shared';
import type { Game } from './game';
import type { TemplateManifest } from './manifest';
import { TITLE_TEXT_SLOT } from './editor';

/**
 * v1.2 step 5 (`credit0`), the preview is the editor: the PARTS of a game a creator can tap in the editor's live
 * preview (the engine's hit test answers one of these, `@sap/shared` `HitTarget`) and that the editor's Parts row
 * lists for the keyboard and screen readers. All of them come from the manifest, so no template is wired by hand:
 *
 * - every IMAGE slot (`assetSlots`, kind image): the runner, the obstacle, the backdrop, a goal...;
 * - every scene part (`parts`): a choice param drawn as a part of the scene (the runner's sky, flick's table);
 * - the start card's title (the `title` text slot, when the template has one): its card is tappable in every template;
 * - a text template's items (`content`): each quiz question (its words and its answers) or story scene (its
 *   words and its choices), as many as the draft has.
 *
 * Sound slots are not parts (nothing to tap); they stay on the form.
 */
export type EditorPart =
  | { kind: 'slot'; key: string; id: string; label: string; target: HitTarget }
  | { kind: 'part'; key: string; id: string; label: string; param: string; target: HitTarget }
  | { kind: 'text'; key: string; id: string; label: string; target: HitTarget }
  | { kind: 'question'; key: string; index: number; label: string; target: HitTarget }
  | { kind: 'scene'; key: string; index: number; label: string; target: HitTarget };

/** The word a Parts chip and the sheet's head use for the start card's title. */
export const TITLE_PART_LABEL = 'Title';

/** Every tappable part of `game` (a draft of `manifest`), in the Parts row's order. */
export function editorParts(manifest: TemplateManifest, game?: Pick<Game, 'content'>): EditorPart[] {
  const parts: EditorPart[] = [];
  for (const slot of manifest.assetSlots) {
    if (slot.kind !== 'image') continue;
    const target: HitTarget = { kind: 'slot', id: slot.id };
    parts.push({ kind: 'slot', key: hitKey(target), id: slot.id, label: slot.label, target });
  }
  for (const part of manifest.parts ?? []) {
    const target: HitTarget = { kind: 'part', id: part.id };
    parts.push({ kind: 'part', key: hitKey(target), id: part.id, label: part.label, param: part.param, target });
  }
  if (manifest.textSlots.some((t) => t.id === TITLE_TEXT_SLOT)) {
    const target: HitTarget = { kind: 'text', id: TITLE_TEXT_SLOT };
    parts.push({ kind: 'text', key: hitKey(target), id: TITLE_TEXT_SLOT, label: TITLE_PART_LABEL, target });
  }
  const content = game?.content;
  if (manifest.content?.kind === 'quiz' && content?.kind === 'quiz') {
    content.questions.forEach((_, index) => {
      const target: HitTarget = { kind: 'question', index };
      parts.push({ kind: 'question', key: hitKey(target), index, label: `Question ${index + 1}`, target });
    });
  }
  if (manifest.content?.kind === 'story' && content?.kind === 'story') {
    content.scenes.forEach((_, index) => {
      const target: HitTarget = { kind: 'scene', index };
      parts.push({ kind: 'scene', key: hitKey(target), index, label: `Scene ${index + 1}`, target });
    });
  }
  return parts;
}

/**
 * The part a hit target names in this manifest and draft, or null when the target names nothing the editor
 * knows (a slot or part the manifest lacks, a sound slot, a question past the draft's): the editor then opens
 * nothing. Answers and choices open their question or scene.
 */
export function partOf(manifest: TemplateManifest, game: Pick<Game, 'content'> | undefined, target: HitTarget): EditorPart | null {
  const key = hitKey(target);
  return editorParts(manifest, game).find((part) => part.key === key) ?? null;
}
