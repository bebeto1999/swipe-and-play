# The converter (v2.0 step 13, `e2conv0`)

Every v1 game JSON (`@sap/templates` `GameSchema`) as a JSON v2 deck (`@sap/deck` `DeckSchema`) under the SAME
game id. A separate entry, `@sap/deck/convert` (its own `tsconfig.json`): the one part of the deck package that reads
`@sap/templates`; the deck index and `src/` never import it (a test holds that). The record, the per-template table,
every choice and the diff's results per game are in `docs/engine-v2/README.md` "What step 13 built".

| File | What it is |
|---|---|
| `index.ts` | `convertGame(json, {play?})` → `{ok, deck, notes}` or `{ok: false, issues, notes}`: the v1 game checked by its template (`validateGame`, the manifest's defaults filled in), converted, the deck checked by `validateDeck` (`play: true`: `validateDeckForPlay`, as the player loads it); `isConvertible(json)` (an engine game of a v1 template: never a deck, never a third-party build such as Pop Parade); `CONVERTED_TEMPLATES` |
| `common.ts` | the header (id, title, creator, moods, length, preview, `seed` from the first level, `lite: {template, version}`, `source: 'engine'`), the pack (the hero's library look: the eight looks are packs), the levels on the clock (`levelClocks`, `levelRandom`: the engine's numbers and seeds), `joinLevels`, `beatOf`, `ruleMoments` (v1 rule cards as moments), `RUNTIME` (the v2 runtime's numbers the converter lays things by, mirrored: `tools/convert` holds them equal to `@sap/runtime`'s), `ConvertNote` |
| `runner.ts` | `v1Track` (the v1 track rebuilt from the pattern and seed as the engine builds it, read on the clock), `fitJumps`, `runner`: one Run card on one clock, everything laid by beats |
| `tapTiming.ts` | `v1Notes` (the notes as the engine schedules them in play), `windowWord`, `tapTiming`: a Beat card per level |
| `flick.ts` | `v1Table` (each level's table as the engine lays it), `v1Rise`, `V2_RISE`, `flick`: an Aim card per level |
| `quiz.ts` | `dealQuiz` (the questions and answers in the order a v1 play deals them), `timerWord`, `quiz`: one Ask card, `pass: 0` |
| `story.ts` | `story`: one Tell card, a page per scene |
| `*.test.ts` | the catalog and 40 random games per template (creator games as a code path) valid and read in plain words; each template's rules |

A conversion is pure (the same game, the same deck), so the game origin converts a v1 game as it loads it when the v2
switch is on (`apps/games/src/runtimeSwitch.ts`, OFF in a production build) and nothing stored changes. The notes say
in plain words what did not carry across exactly ("The hills are flat ground: a Run card has no slopes.").

The checks that need both runtimes live in `tools/convert` (`@sap/convert`): the dual-runtime diff over every catalog
game, the converted catalog's v2 golden (`converted-golden.json`), the mirror of the runtime's numbers, and
`npm run convert:check [-- <files> | --dev] [--verbose]` (a dry run over the catalog, saved game files, or the dev
project's published creator games, read-only).
