// Short, readable ids: 7 base-36 chars. Good enough for a project document; not for security.
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
export function uid(prefix = ''): string {
  let s = '';
  const bytes = new Uint8Array(7);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 7; i++) bytes[i] = Math.floor(Math.random() * 256);
  for (let i = 0; i < 7; i++) s += ALPHABET[bytes[i] % 36];
  return prefix ? `${prefix}_${s}` : s;
}
