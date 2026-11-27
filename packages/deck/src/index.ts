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
export * from './names';
export * from './deck';
export * from './random';
// v2.0 step 11: the six trays' feel words, what fits what, the Control swap and a thing's reading (zod-free, also `@sap/deck/trays`).
export * from './trays';
// v2.0 step 12: cards and moments: the feel words of every card word, trigger, goal, dial and spawner word, the rule cards'
// fixed list and fits, the reading of a moment, a card and a deck, and the deck's edits under its caps (zod-free, also `@sap/deck/cards`).
export * from './cards';
// v2.0 step 10: a recorded beat (the reaction recorder's shape, step 17).
export * from './beats';
// v2.0 step 6: the art spec (zod-free, also `@sap/deck/art`). The atlas manifest of a pack is its own entry,
// `@sap/deck/atlas`: its zod schemas are built when the module loads, so it stays out of what the player imports.
export * from './art';
// v2.0 step 14d: a creator's deck as the publish function takes it (the deck branch of the creator check).
export * from './creator';
// v2.0 step 21: the progression stickers (best run, levels, unlocks, a new game every day): their feel words, readings and edits.
export * from './progress';
// v2.0 step 22: remix across games (a remix's copy and its chain of credit, the "no remix" flag, the credit's words).
export * from './remix';
