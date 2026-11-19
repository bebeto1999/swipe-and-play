import { SUBMISSION_ZIP_LIMITS } from '@sap/shared';
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

/**
 * A small ZIP reader and writer (step 40; no dependency): the checker takes a developer's build as a
 * zip, the way most engines export a web build and the way step 41's upload will receive one.
 * Store and deflate only; no ZIP64, no encryption. The reader refuses what could hurt the machine that
 * unpacks an upload: paths that climb out (`..`, absolute, drive letters), too many entries, entries or
 * a total over the size caps (checked on the declared size AND while inflating), a bad CRC.
 */
export interface ZipEntry {
  /** The path inside the archive, `/`-separated, never absolute, never with `..`. */
  name: string;
  data: Uint8Array;
}

export interface ZipLimits {
  maxEntries: number;
  /** The largest single file, unpacked. */
  maxEntryBytes: number;
  /** All files together, unpacked. */
  maxTotalBytes: number;
}

/** Step 41: the same limits the upload checks (`@sap/shared` `SUBMISSION_ZIP_LIMITS`, one source). */
export const ZIP_LIMITS: ZipLimits = { ...SUBMISSION_ZIP_LIMITS };

export class ZipError extends Error {}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

/** A safe relative path, or null for a folder entry; throws on a path that could escape. */
export function safeEntryName(raw: string): string | null {
  const name = raw.replace(/\\/g, '/');
  if (name.endsWith('/')) return null;
  if (name.startsWith('/') || /^[a-zA-Z]:/.test(name) || name.split('/').some((part) => part === '..') || name.includes('\0')) throw new ZipError(`unsafe path in the zip: ${raw}`);
  return name.split('/').filter((part) => part !== '' && part !== '.').join('/');
}

/** Reads every file of a zip archive (folders skipped). */
export function readZip(bytes: Uint8Array, limits: ZipLimits = ZIP_LIMITS): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65_535); i -= 1) {
    if (view.getUint32(i, true) === EOCD) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new ZipError('not a zip archive (no end of central directory)');
  const count = view.getUint16(end + 10, true);
  const size = view.getUint32(end + 12, true);
  const offset = view.getUint32(end + 16, true);
  if (count === 0xffff || offset === 0xffffffff) throw new ZipError('ZIP64 archives are not supported: zip the build with a standard zip tool');
  if (count > limits.maxEntries) throw new ZipError(`too many files in the zip (${count}; at most ${limits.maxEntries})`);
  if (offset + size > bytes.length) throw new ZipError('the zip is truncated');
  const entries: ZipEntry[] = [];
  let total = 0;
  let at = offset;
  for (let i = 0; i < count; i += 1) {
    if (view.getUint32(at, true) !== CENTRAL) throw new ZipError('the zip central directory is damaged');
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const packed = view.getUint32(at + 20, true);
    const unpacked = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const raw = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extraLength + commentLength;
    const name = safeEntryName(raw);
    if (name === null || name === '') continue;
    if (flags & 1) throw new ZipError(`${raw} is encrypted`);
    if (unpacked > limits.maxEntryBytes) throw new ZipError(`${raw} is too large unpacked (${unpacked} bytes; at most ${limits.maxEntryBytes})`);
    total += unpacked;
    if (total > limits.maxTotalBytes) throw new ZipError(`the zip unpacks to more than ${limits.maxTotalBytes} bytes`);
    if (view.getUint32(local, true) !== LOCAL) throw new ZipError(`${raw}: the local header is damaged`);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const body = bytes.subarray(start, start + packed);
    let data: Uint8Array;
    if (method === 0) data = body;
    else if (method === 8) {
      try {
        data = inflateRawSync(body, { maxOutputLength: Math.max(1, unpacked) });
      } catch {
        throw new ZipError(`${raw} does not unpack to its declared size`);
      }
    } else throw new ZipError(`${raw} uses compression method ${method}: only stored and deflated files are supported`);
    if (data.length !== unpacked) throw new ZipError(`${raw} does not unpack to its declared size`);
    if ((crc32(data) >>> 0) !== crc) throw new ZipError(`${raw} fails its checksum`);
    entries.push({ name, data: Uint8Array.from(data) });
  }
  return entries;
}

/** Writes a zip (deflated, fixed 1980-01-01 times: the same entries give the same bytes). */
export function writeZip(entries: ReadonlyArray<ZipEntry>): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(safeEntryName(entry.name) ?? entry.name, 'utf8');
    const packed = deflateRawSync(entry.data, { level: 9 });
    const crc = crc32(entry.data) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(33, 12); // 1980-01-01
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(33, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, packed);
    centrals.push(central, name);
    offset += local.length + name.length + packed.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(EOCD, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Uint8Array.from(Buffer.concat([...locals, directory, end]));
}
