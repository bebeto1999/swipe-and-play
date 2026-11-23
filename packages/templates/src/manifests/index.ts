import type { TemplateManifest } from '../manifest';
import { flick } from './flick';
import { quiz } from './quiz';
import { runner } from './runner';
import { story } from './story';
import { tapTiming } from './tap-timing';

/** The first-party templates, in catalog order (v1.2 step 2 appended the text templates, quiz and story). */
export const MANIFESTS: ReadonlyArray<TemplateManifest> = [tapTiming, runner, flick, quiz, story];

export function getManifest(id: string): TemplateManifest | undefined {
  return MANIFESTS.find((m) => m.id === id);
}

export { flick, quiz, runner, story, tapTiming };
