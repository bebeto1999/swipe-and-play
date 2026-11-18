import { LIBRARY_FILE, LIBRARY_URL_BASE, LibrarySchema, slotEntries, type Library, type LibraryEntry } from '@sap/templates';

/**
 * The built-in asset library for the editor (step 35): `library.json` on the feed origin (step 19),
 * checked by the same schema the generator and the catalog form use. Pictures and sounds are offered
 * by their library PATH (`/library/<template>/<slot>/<look>.svg|wav`): the draft stores the path, and the
 * page shows it through the media resolver (`mediaUrl`), so a build with a media base loads it from R2.
 */
export const LIBRARY_JSON_URL = `${LIBRARY_URL_BASE}/${LIBRARY_FILE}`;

export async function loadLibrary(fetchImpl: typeof fetch = fetch, signal?: AbortSignal): Promise<Library> {
  const response = await fetchImpl(new URL(LIBRARY_JSON_URL, window.location.href).toString(), { signal });
  if (!response.ok) throw new Error(`library.json answered ${response.status}`);
  const parsed = LibrarySchema.safeParse(await response.json());
  if (!parsed.success) throw new Error('library.json is not a library');
  return parsed.data;
}

/** A look's name as the library labels it ("Night city"), else its id. */
export function lookLabel(library: Library | null, look: string): string {
  return library?.looks.find((l) => l.id === look)?.label ?? look;
}

/** The looks the library offers for one slot of one template. */
export function slotLooks(library: Library | null, template: string, slot: string): LibraryEntry[] {
  return library ? slotEntries(library, template, slot) : [];
}
