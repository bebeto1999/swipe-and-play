// @sap/deck/art (v2.0 step 6, `e2artsp`): the art spec as code, zod-free. The slot table and the byte caps
// (`spec.ts`), the baked-light heuristic on raw RGBA (`image.ts`), every rule on one frame (`frame.ts`), a PNG
// reader on the platform's DecompressionStream (`png.ts`), a game's weight (`weight.ts`) and the prompt rules of
// step 8's sheets (`prompt.ts`: the fixed style string, the negative terms, the key colour). The server's upload
// check, node scripts (the pack pipeline) and Studio import this door; the atlas manifest's zod schema lives in
// `@sap/deck/atlas`. The words are `docs/engine-v2/art-spec.md`.
export * from './spec';
export * from './image';
export * from './frame';
export * from './png';
export * from './weight';
export * from './prompt';
// v2.0 step 7: the fixed manifest of a pack and the browse model (`packs.json`), plain data.
export * from './packs';
