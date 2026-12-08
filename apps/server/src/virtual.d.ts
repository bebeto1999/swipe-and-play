/**
 * Every module of apps/api/functions, made at bundle time by scripts/bundle.mjs (an esbuild plugin): `file` relative to
 * `functions/` with `/`, `module` its exports (`onRequest`, `onRequestGet`, ...).
 */
declare module 'virtual:sap-functions' {
  const files: ReadonlyArray<{ file: string; module: Record<string, unknown> }>;
  export default files;
}
