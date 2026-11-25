import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOUND_MAX_BYTES } from '@sap/deck/art';
import { soundToWav } from './webp';

/**
 * CC0 sources (v2.0 step 8): files from well-known public-domain libraries, kept in `packages/packs/cc0/<library>/`
 * exactly as downloaded, each listed in `cc0/sources.json` with the page it came from and the license line that
 * page gives. A pack's manifest names the page and the line in the asset's `source` (the atlas schema wants a CC0
 * asset's source to start with its https page). Sounds are converted to the packs' WAV (16 kHz mono 8-bit), cut to
 * the art spec's caps: a sound at most 3 seconds (48 KB), the loop at most 25 seconds (400 KB).
 */
export const CC0_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'cc0');
export const CC0_SOURCES_FILE = 'sources.json';
/** The longest a converted sound may run (16 kHz mono 8-bit: 16 KB a second, under the 48 KB and 400 KB caps). */
export const CC0_SECONDS = { sound: 3, loop: 25 } as const;

export interface Cc0Source {
  /** The file under `cc0/`, `<library>/<name>`. */
  file: string;
  /** The https page the file (or its pack) was downloaded from. */
  page: string;
  /** The license line the page gives, word for word. */
  license: string;
  /** The archive or file URL it came in, and the date. */
  from: string;
  date: string;
}

export function readCc0Sources(dir = CC0_DIR): Cc0Source[] {
  const file = join(dir, CC0_SOURCES_FILE);
  if (!existsSync(file)) return [];
  return (JSON.parse(readFileSync(file, 'utf8')) as { files: Cc0Source[] }).files;
}

/** The manifest's `source` of a CC0 file: its page, then the license line (200 characters at most). */
export const cc0SourceLine = (entry: Cc0Source): string => `${entry.page} ${entry.license}`.slice(0, 200);

/** A CC0 sound as the pack's WAV, with its manifest source; a throw when the file or its record is missing. */
export function cc0Sound(file: string, kind: 'sound' | 'loop', dir = CC0_DIR): { bytes: Uint8Array; source: string } {
  const entry = readCc0Sources(dir).find((s) => s.file === file);
  if (!entry) throw new Error(`cc0/${file} is not in cc0/${CC0_SOURCES_FILE}`);
  const path = join(dir, file);
  if (!existsSync(path)) throw new Error(`cc0/${file} is missing`);
  const bytes = soundToWav(new Uint8Array(readFileSync(path)), CC0_SECONDS[kind]);
  if (bytes.length > SOUND_MAX_BYTES[kind]) throw new Error(`cc0/${file} converts to ${bytes.length} bytes, over the ${kind} cap`);
  return { bytes, source: cc0SourceLine(entry) };
}
