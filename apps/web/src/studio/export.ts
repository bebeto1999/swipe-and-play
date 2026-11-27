import { artKind, isPackManifestData, packDir, packManifestUrl, type Deck, type PackManifestData } from '@sap/deck';
import { inspectZip, storedZip } from '@sap/shared';
import { EXPORT_PLAYER_URL, exportFiles, exportPictureRefs, exportZipName } from '@sap/runtime/export';

/**
 * HTML5 export of a Studio game (v2.0 step 21, `e2progr`): a zipped, self-contained copy that plays in any browser, offline,
 * and follows the submission rules (`docs/sdk.md`; the e2e runs `sap:check` on it). Studio gathers the files on the phone
 * (the player the web app serves at `/export/sap-player.js`, the pack's manifest, atlases and sounds from `/packs/<id>/`, the
 * game's pictures from this device's photo store or the library), lays them out (`@sap/runtime/export` `exportFiles`) and zips
 * them (`@sap/shared` `storedZip`); nothing is sent anywhere and nothing is published.
 */
export const EXPORT_COPY = {
  open: 'Export as HTML5',
  title: 'Export as HTML5',
  line: 'A copy of this game that plays in any web browser, even offline.',
  inIt: 'In the zip',
  page: 'index.html and the player',
  cards: (n: number) => `The game: ${n === 1 ? 'one card' : `${n} cards`}`,
  pack: (name: string) => `The ${name} pack’s art and sounds`,
  noPack: 'No pack: shapes and blips',
  pictures: (n: number) => `${n === 1 ? 'One picture' : `${n} pictures`} drawn by you`,
  credits: 'Credits (CREDITS.txt)',
  rules: 'It follows Swipe And Play’s rules for uploaded games: nothing from other sites, no tracking, no sound before Play.',
  make: 'Make the zip',
  making: 'Making the zip…',
  made: (name: string, size: string) => `${name} · ${size}`,
  save: 'Save the zip',
  howTo: 'Unzip it and open index.html to play.',
  left: (n: number) => `${n === 1 ? 'One picture isn’t' : `${n} pictures aren’t`} on this device, so ${n === 1 ? 'it shows' : 'they show'} as a shape.`,
  failed: 'The zip couldn’t be made. Check the connection and try again.',
  done: 'Done',
  close: 'Close',
} as const;

/** Where export reads its files (the web app's own origin: the player, the packs, the library; this device's photos). */
export interface ExportSources {
  fetchBytes(url: string): Promise<Uint8Array>;
  fetchText(url: string): Promise<string>;
  /** Own pictures on this device (`photo:` paths, checked keys with a copy) as data URLs; the missing ones absent. */
  devicePhotos(refs: string[]): Promise<Record<string, string>>;
  /** Today, YYYY-MM-DD. */
  day(): string;
}

export interface ExportResult {
  name: string;
  zip: Uint8Array;
  files: number;
  /** Pictures the device does not have (drawn as stand-ins in the copy). */
  left: string[];
}

const dataBytes = (url: string): { bytes: Uint8Array; type: 'png' | 'webp' } | null => {
  const m = /^data:image\/(png|webp);base64,(.+)$/.exec(url);
  if (!m) return null;
  const text = atob(m[2] as string);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i);
  return { bytes, type: m[1] as 'png' | 'webp' };
};
const typeOf = (url: string): 'png' | 'webp' | 'svg' => (/\.webp$/i.test(url) ? 'webp' : /\.svg$/i.test(url) ? 'svg' : 'png');

/** The game as a zip: its files gathered, laid out and zipped; refused (thrown) when the player or the pack cannot be read. */
export async function makeExport(deck: Deck, sources: ExportSources): Promise<ExportResult> {
  const player = await sources.fetchText(EXPORT_PLAYER_URL);
  let pack: PackManifestData | null = null;
  const packFiles: Record<string, Uint8Array> = {};
  if (deck.pack) {
    const json: unknown = JSON.parse(await sources.fetchText(`/${packManifestUrl(deck.pack).replace(/^\//, '')}`));
    if (!isPackManifestData(json) || json.pack !== deck.pack) throw new Error('not a pack manifest');
    pack = json;
    const dir = `/${packDir(deck.pack).replace(/^\//, '')}`;
    const names = [...json.atlases.map((a) => a.file), ...(json.sounds ?? []).map((s) => s.file)];
    const read = await Promise.all(names.map(async (name) => [name, await sources.fetchBytes(`${dir}${name}`)] as const));
    for (const [name, bytes] of read) packFiles[name] = bytes;
  }
  const refs = exportPictureRefs(deck);
  const own = refs.filter((ref) => artKind(ref) === 'local' || artKind(ref) === 'screened');
  const device = own.length ? await sources.devicePhotos(own) : {};
  const pictures: Record<string, { bytes: Uint8Array; type: 'png' | 'webp' | 'svg' }> = {};
  const left: string[] = [];
  for (const ref of refs) {
    if (own.includes(ref)) {
      const data = device[ref];
      const read = data ? dataBytes(data) : null;
      if (read) pictures[ref] = read;
      else left.push(ref);
      continue;
    }
    try {
      pictures[ref] = { bytes: await sources.fetchBytes(`/${ref.replace(/^\//, '')}`), type: typeOf(ref) };
    } catch {
      left.push(ref);
    }
  }
  const files = exportFiles({ deck, player, pack, packFiles, pictures, day: sources.day(), site: 'https://swipeandplay.pages.dev' });
  const zip = storedZip(files);
  const check = inspectZip(zip);
  if (!check.ok) throw new Error(`the zip does not follow the rules (${check.problem})`);
  return { name: exportZipName(deck), zip, files: files.length, left };
}

/** "412 KB", "1.2 MB". */
export function sizeWords(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The app's sources: same-origin fetches and the device's photo store. */
export function appExportSources(devicePhotos: (refs: string[]) => Promise<Record<string, string>>): ExportSources {
  const get = async (url: string) => {
    const response = await fetch(url, { credentials: 'omit' });
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
    return response;
  };
  return {
    fetchBytes: async (url) => new Uint8Array(await (await get(url)).arrayBuffer()),
    fetchText: async (url) => (await get(url)).text(),
    devicePhotos,
    day: () => new Date().toISOString().slice(0, 10),
  };
}
