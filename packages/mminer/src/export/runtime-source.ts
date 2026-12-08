/** Loads the self-contained runtime bundle text once; it is inlined into play tests and exports. */
let cached: Promise<string> | null = null;

export function runtimeSource(): Promise<string> {
  if (import.meta.env.DEV) cached = null;
  if (!cached) {
    cached = fetch(`${import.meta.env.BASE_URL}runtime/mminer-runtime.js`, { cache: 'no-cache' }).then(async (r) => {
      if (!r.ok) throw new Error('The runtime bundle is missing. Run `npm run build:runtime` (npm run dev does it for you).');
      return r.text();
    }).catch((e) => { cached = null; throw e; });
  }
  return cached;
}

export async function runtimeSize(): Promise<number> {
  try { return new Blob([await runtimeSource()]).size; } catch { return 0; }
}
