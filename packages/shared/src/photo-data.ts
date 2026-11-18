import { PHOTO_MAX_BYTES, PHOTO_TYPES, type PhotoType } from './photo';

/**
 * Step 36: a creator's picture as data, checked (the game frame does it again for every picture that comes
 * with an inline game) and the ids new pictures get. Its own module, apart from the path helpers of
 * `photo.ts`, so the feed's bundle (which only needs the paths) never carries it.
 */
const dataPrefix = (type: PhotoType): string => `data:${type};base64,`;
/** The longest data URL a picture can be (the WebP prefix plus `PHOTO_MAX_BYTES` in base64). */
export const PHOTO_DATA_MAX_CHARS = dataPrefix('image/webp').length + Math.ceil(PHOTO_MAX_BYTES / 3) * 4;

function defaultRandom(): number {
  const bytes = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
    return (bytes[0] ?? 0) / 2 ** 32;
  }
  return Math.random();
}

/** A fresh picture id: `p-` and ten random lower-case letters and digits. */
export function newPhotoId(random: () => number = defaultRandom): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = 'p-';
  for (let i = 0; i < 10; i += 1) id += alphabet[Math.floor(random() * alphabet.length) % alphabet.length];
  return id;
}

/** How many bytes a base64 body decodes to. */
export function base64Bytes(body: string): number {
  const pad = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0;
  return Math.floor((body.length * 3) / 4) - pad;
}

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const PNG_SIGNATURE = '\x89PNG\r\n\x1a\n';
const SIGNATURE_OK: Readonly<Record<PhotoType, (head: string) => boolean>> = {
  'image/png': (head) => head.startsWith(PNG_SIGNATURE),
  'image/webp': (head) => head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP',
};
const TYPE_NAMES: Readonly<Record<PhotoType, string>> = { 'image/png': 'PNG', 'image/webp': 'WebP' };

export interface PhotoData {
  type: PhotoType;
  /** The decoded size. */
  bytes: number;
}

/**
 * A picture handed over as a data URL, checked: a `data:image/webp|png;base64,` URL whose body is base64,
 * decodes to at most `PHOTO_MAX_BYTES` and starts with its type's signature (a PNG's eight bytes, a WebP's
 * `RIFF....WEBP`). Returns its type and size, or what is wrong in a few words. Never throws.
 */
export function readPhotoData(data: unknown): PhotoData | { problem: string } {
  if (typeof data !== 'string') return { problem: 'not a picture' };
  if (data.length > PHOTO_DATA_MAX_CHARS) return { problem: `larger than ${PHOTO_MAX_BYTES} bytes` };
  const type = PHOTO_TYPES.find((t) => data.startsWith(dataPrefix(t)));
  if (!type) return { problem: 'not a PNG or WebP picture (a data: URL)' };
  const body = data.slice(dataPrefix(type).length);
  if (body.length < 16 || body.length % 4 !== 0 || !BASE64.test(body)) return { problem: 'not base64' };
  const bytes = base64Bytes(body);
  if (bytes > PHOTO_MAX_BYTES) return { problem: `${bytes} bytes, at most ${PHOTO_MAX_BYTES}` };
  let head: string;
  try {
    head = atob(body.slice(0, 16));
  } catch {
    return { problem: 'not base64' };
  }
  if (!SIGNATURE_OK[type](head)) return { problem: `not a ${TYPE_NAMES[type]} file` };
  return { type, bytes };
}

/** What is wrong with a picture handed over as a data URL, or null when it is fine (`readPhotoData`). */
export function photoDataProblem(data: unknown): string | null {
  const read = readPhotoData(data);
  return 'problem' in read ? read.problem : null;
}
