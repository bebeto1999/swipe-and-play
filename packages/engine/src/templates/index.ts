import type { Template } from '../template';
import { flick } from './flick';
import { runner } from './runner';
import { tapTiming } from './tap-timing';

/** The first-party templates: one implementation per manifest id, in catalog order. */
export const TEMPLATES: ReadonlyArray<Template> = [tapTiming, runner, flick];

export function getTemplate(id: string): Template | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

export { flick, runner, tapTiming };
