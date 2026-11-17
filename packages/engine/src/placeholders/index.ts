import type { Template } from '../template';
import { flickPlaceholder } from './flick';
import { runnerPlaceholder } from './runner';
import { tapTimingPlaceholder } from './tap-timing';

/** One implementation per manifest id. Placeholders until the first-party catalog (step 7). */
export const TEMPLATES: ReadonlyArray<Template> = [tapTimingPlaceholder, runnerPlaceholder, flickPlaceholder];

export function getTemplate(id: string): Template | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
