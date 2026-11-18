// @sap/assets: the built-in asset library (step 19). Looks (looks.ts), shape-built SVG drawings per
// template slot (images/), synthesized sounds (sounds.ts), the pure library build with its manifest
// (library.ts) and the disk writer and checker (disk.ts) behind `npm run library`. The manifest's
// schema lives in @sap/templates (library.ts) so every reader validates the same way.
export * from './looks';
export * from './svg';
export * from './images/index';
export type { Draw } from './images/kit';
export * from './sounds';
export * from './library';
export * from './disk';
