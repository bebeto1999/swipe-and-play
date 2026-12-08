/**
 * @sap/mminer, the mMiner game engine. This entry carries the project model and the two exports;
 * everything else is a subpath: '@sap/mminer/<folder>/<file>' (core, runtime, examples, library,
 * export, storage, play), see package.json "exports".
 */
export * from './core/schema';
export * from './core/defaults';
export { uid } from './core/ids';
export { buildHtml, MMINER_VERSION } from './export/bundle';
export { packSap, projectForFeed, sapChecks, sapListing, sharedRuntimeName, SAP_MAX_BYTES, SAP_SDK_VERSION } from './export/swipeandplay';
export { mediaBase } from './library/media';
