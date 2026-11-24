// @sap/deck: Game JSON v2 (v2.0 step 3, `e2onert`). A deck of cards, things with six sticker trays,
// moments, counts, dials, lights, paths and beats; the caps; `validateDeck`; random valid decks for the
// harness. Lite and Studio both write it; one runtime (step 4) plays it; the converter (step 13) fills it
// from every v1 game. The web app's main bundle may import `@sap/deck/vocabulary` alone (plain TS); this
// index carries zod and comes only with the lazy Create and Studio chunks, like `@sap/templates`.
// First: zod without its eval probe (the game origin's CSP forbids eval).
import './jitless';
export * from './vocabulary';
export * from './schema';
export * from './validation';
export * from './validate';
export * from './texts';
export * from './deck';
export * from './random';
