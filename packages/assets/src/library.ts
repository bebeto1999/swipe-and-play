import {
  LIBRARY_FILE,
  LIBRARY_VERSION,
  MANIFESTS,
  libraryId,
  libraryUrl,
  LIBRARY_URL_BASE,
  type Library,
  type LibraryEntry,
  type LibraryLicense,
  type TemplateManifest,
} from '@sap/templates';
import { imageFor } from './images/index';
import { IMAGE_LOOK_IDS, IMAGE_LOOKS, SOUND_LOOK_IDS, SOUND_LOOKS, libraryLooks } from './looks';
import { soundFor } from './sounds';

/**
 * Builds the library: for every template, every asset slot its manifest declares, every look of the
 * slot's kind, one file; plus `library.json` listing them (schema: `@sap/templates` library.ts).
 * Pure: the same code gives the same files, byte for byte (`writeLibrary` puts them on disk,
 * `checkLibrary` says how the disk differs).
 */
export interface LibraryFile {
  /** Relative to the library folder, posix separators: `tap-timing/hero/neon.svg`. */
  path: string;
  content: string | Uint8Array;
}

export interface BuiltLibrary {
  library: Library;
  files: LibraryFile[];
}

/** Who made the library and on what terms: every file is original work of the project. */
export const LIBRARY_LICENSE: LibraryLicense = {
  kind: 'original',
  holder: 'Swipe And Play',
  terms:
    'Original work of the Swipe And Play project: every picture is drawn from shapes and every sound synthesized by code in packages/assets, with no fonts, samples, traced characters or third-party material. Free to use, change and remix in games made and played on Swipe And Play.',
};

const pathOf = (url: string) => url.slice(LIBRARY_URL_BASE.length + 1);
const bytesOf = (content: string | Uint8Array) => (typeof content === 'string' ? new TextEncoder().encode(content).length : content.length);
/** Tags for an entry: its look's, then the slot and the template, at most 8. */
const tagsFor = (lookTags: ReadonlyArray<string>, slot: string, template: string) => [...new Set([...lookTags, slot, template])].slice(0, 8);

export class LibraryBuildError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LibraryBuildError';
  }
}

export function buildLibrary(manifests: ReadonlyArray<TemplateManifest> = MANIFESTS): BuiltLibrary {
  const files: LibraryFile[] = [];
  const templates: Library['templates'] = {};
  for (const manifest of manifests) {
    const slots: Record<string, LibraryEntry[]> = {};
    for (const slot of manifest.assetSlots) {
      const entries: LibraryEntry[] = [];
      if (slot.kind === 'image') {
        for (const look of IMAGE_LOOK_IDS) {
          const content = imageFor(manifest.id, slot.id, look);
          if (content === null) throw new LibraryBuildError(`no ${look} drawing for ${manifest.id}/${slot.id}`);
          const url = libraryUrl(manifest.id, slot.id, look, 'image');
          files.push({ path: pathOf(url), content });
          entries.push({
            id: libraryId(manifest.id, slot.id, look),
            template: manifest.id,
            slot: slot.id,
            kind: 'image',
            look,
            tags: tagsFor(IMAGE_LOOKS[look].tags, slot.id, manifest.id),
            url,
            width: slot.size?.w ?? 128,
            height: slot.size?.h ?? 128,
            bytes: bytesOf(content),
          });
        }
      } else {
        for (const look of SOUND_LOOK_IDS) {
          const sound = soundFor(manifest.id, slot.id, look);
          if (sound === null) throw new LibraryBuildError(`no ${look} sound for ${manifest.id}/${slot.id}`);
          const url = libraryUrl(manifest.id, slot.id, look, 'sound');
          files.push({ path: pathOf(url), content: sound.bytes });
          entries.push({
            id: libraryId(manifest.id, slot.id, look),
            template: manifest.id,
            slot: slot.id,
            kind: 'sound',
            look,
            tags: tagsFor(SOUND_LOOKS[look].tags, slot.id, manifest.id),
            url,
            seconds: sound.seconds,
            bytes: sound.bytes.length,
          });
        }
      }
      slots[slot.id] = entries;
    }
    templates[manifest.id] = slots;
  }
  const library: Library = { version: LIBRARY_VERSION, license: LIBRARY_LICENSE, looks: libraryLooks(), templates };
  files.push({ path: LIBRARY_FILE, content: `${JSON.stringify(library, null, 2)}\n` });
  return { library, files };
}

let cached: BuiltLibrary | null = null;
/** The library as this code builds it, built once per process (the catalog form asks for it per game). */
export function builtLibrary(): BuiltLibrary {
  cached ??= buildLibrary();
  return cached;
}
