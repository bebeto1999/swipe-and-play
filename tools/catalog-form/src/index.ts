// @sap/catalog-form: the internal form that writes the first-party catalog of outside (third-party) HTML5 builds.
// Definitions in TypeScript (definitions.ts), a pure build (form.ts) validated by entry.ts (the third-party entry
// schema, moved from @sap/templates on 2026-12-07 with the clip manifest schema, clipsSchema.ts), the builds'
// stand-in posters (assets.ts), and a CLI (cli.ts) that writes apps/web/public/catalog.
export * from './assets';
export * from './clipsSchema';
export * from './definitions';
export * from './entry';
export * from './form';
