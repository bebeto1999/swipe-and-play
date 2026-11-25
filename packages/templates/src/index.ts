// @sap/templates: what a template declares (manifest), how a game JSON is checked against
// it (validateGame), and random valid games for the harness (randomGame). The editor, the
// AI draft agent and the runtime all read the same manifests.
// First: zod without its eval probe (step 42; the game origin's CSP forbids eval).
import './jitless';
export * from './manifest';
export * from './validation';
export * from './game';
export * from './random';
export * from './manifests/index';
export * from './library';
export * from './vocabulary';
export * from './entry';
export * from './clips';
export * from './editor';
export * from './content';
export * from './contentEdit';
export * from './variant';
export * from './paint';
export * from './cards';
export * from './paintEdit';
export * from './feel';
export * from './parts';
export * from './levelEdit';
export * from './names';
