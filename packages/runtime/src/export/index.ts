// @sap/runtime/export (v2.0 step 21, `e2progr`): HTML5 export of a Studio game, the browser-safe part: the files of the
// exported folder (`files.ts`). The page script the zip carries is `standalone.ts` (bundled by `build.ts`, node only); neither
// is imported here, so Studio's chunk never runs or carries them.
export * from './files';
export type { ExportedGame } from './standalone';
