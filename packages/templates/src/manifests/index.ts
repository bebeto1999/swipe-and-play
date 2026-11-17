import type { TemplateManifest } from '../manifest';
import { flick } from './flick';
import { runner } from './runner';
import { tapTiming } from './tap-timing';

/** The first-party templates, in catalog order. Their implementations arrive in step 7. */
export const MANIFESTS: ReadonlyArray<TemplateManifest> = [tapTiming, runner, flick];

export function getManifest(id: string): TemplateManifest | undefined {
  return MANIFESTS.find((m) => m.id === id);
}

export { flick, runner, tapTiming };
