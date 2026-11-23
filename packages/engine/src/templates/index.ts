import type { Template } from '../template';
import { flick } from './flick';
import { quiz } from './quiz';
import { runner } from './runner';
import { story } from './story';
import { tapTiming } from './tap-timing';

/** The first-party templates: one implementation per manifest id, in catalog order (v1.2 step 2 appended quiz and story). */
export const TEMPLATES: ReadonlyArray<Template> = [tapTiming, runner, flick, quiz, story];

export function getTemplate(id: string): Template | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

export { flick, quiz, runner, story, tapTiming };
