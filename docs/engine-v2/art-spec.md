# The art spec: lighting-ready, instant-load art

v2.0 step 6 (board box `e2artsp`, written 2026-11-24). The rules every picture of a v2 game follows: the asset packs
(step 7), the Higgsfield sheets of the pipeline (step 8) and a creator's own upload into a pack slot. The numbers live
in code, `@sap/deck/art` (`packages/deck/src/art/`: `spec.ts` the slots and caps, `image.ts` the baked-light
heuristic, `frame.ts` every rule on one frame, `png.ts` the PNG reader, `weight.ts` a game's weight, `prompt.ts` the
sheet prompt) and `@sap/deck/atlas` (`packages/deck/src/atlas.ts`, the atlas manifest); change a number there and here together.

Why, in the owner's words: dynamic lights fight sprites that carry their own shadows, so the rule goes into the
generation prompt and the checker on day one, before a thousand sprites exist. Poki's own numbers set the weight bar:
a 6 MB game converted 72 percent of players to play, a 40 MB game 50 percent. Atlases and fixed sizes keep draw calls
flat under the 60-things cap.

## The rules in plain words

For creators and for the pipeline alike.

1. **Flat or cel.** A material is one flat colour, with at most one shade tone, hard-edged, where the form turns away
   (an underside, a fold), the same on every pose. No gradient, no airbrush, no texture, no noise, no rendered 3D look.
2. **No baked light.** The lights of step 5 are the only light: a glow is drawn by the halo, a lit side by the light
   map, a shadow by the Studio tier's soft shadows. So no art carries a shadow of its own (cast, drop or contact), a
   highlight placed by a light (a shine spot, a rim light, a specular glint), a glow, or a lit side and a dark side.
3. **Outlines as the Sticker look draws them.** An even outline all round, the same thickness on every side, in the
   pack's darkest colour (ink, `#141413` in the house packs), about 2 to 4 percent of the frame's side. Never thicker on
   one side: that reads as a drop shadow. The Sticker look's hard offset shadow belongs to the app's buttons and
   sheets (`design.md`), never to game art.
4. **Readable in the dark.** The body sits well apart from its outline in brightness, so a silhouette still shows
   under Darkness dark (the light map's floor 0.28) and a lamp brings the colour back; no body of pure black.
5. **One fixed size per slot.** Things are square in the runtime (`SIZE_UNITS`), so every slot kind has one square
   frame size, a power of two; the art is centred and fills about 80 to 95 percent of it:

   | Slot kind | Frame (px) | Frames | Edge | One frame as a file |
   |---|---|---|---|---|
   | `hero` (the player's thing: idle, move, jump, hurt) | 256 × 256 | 1 to 4 | clear | 48 KB |
   | `enemy` (chases, patrols, hurts) | 256 × 256 | 1 to 4 | clear | 48 KB |
   | `prop` (a coin, a pickup, an obstacle, a sign) | 128 × 128 | 1 to 4 | clear | 24 KB |
   | `tile` (a block, a platform, the ground) | 128 × 128 | 1 to 4 | may run to its edges | 24 KB |
   | `fx` (a spark, a puff, a splash: flat shapes, never a glow) | 128 × 128 | 1 to 8 | clear | 24 KB |
   | `ui` (a heart, a star, a key: the counts' icons) | 64 × 64 | 1 to 2 | clear | 12 KB |
   | `layer` (parallax scenery: far, middle, near; repeats sideways) | 512 × 1024 | 1 | may run to its edges | 192 KB |

   A slot's id is its kind, alone or with a dash and a short name (`hero`, `enemy-2`, `prop-coin`, `layer-far`): the
   kind is read from the id (`slotKindOf`). A hero cell gives a medium thing (64 units) 4 pixels a unit and a big one (96)
   2.7; a 3x phone draws the stage at about 3.25 device pixels a unit, so a medium hero is sharp and a big one a little soft.
6. **Transparent backgrounds, hard alpha.** A sprite keeps a clear pixel all round its frame; every pixel is opaque,
   clear, or on the one-pixel anti-aliased edge. A flat see-through layer passes the checker, but packs should not use
   one (the library's translucent auras are the exception the checker tolerates). Tiles and layers may run to their
   edges so they join.
7. **A palette per pack.** 4 to 32 colours, `#rrggbb`; every flat patch of every frame is a palette colour (at most 2
   percent of a frame's flat patches off it, for the stray pixels of a keyed edge).
8. **WebP atlases with a JSON frame map.** Frames are packed into lossless WebP atlases, one per cell size, each side a
   power of two from 64 to 2048 pixels, frames on the atlas's grid of their kind's size, at most 1 MB an atlas and 8
   atlases a pack. The pack's manifest (`@sap/deck/atlas` `AtlasManifestSchema`) names the palette, the atlases with their
   bytes, every slot with its frames (`pose`, `atlas`, `x`, `y`) and every sound, each asset with a **license tag**
   (`own`, `generated`, `cc0`, `cc-by-4.0`, `creator`) and its `source` (a CC0 or CC BY asset names its https page; CC BY
   carries its `credit` line too). An example is at the top of `atlas.ts`.
9. **The byte caps.** One frame as its own file: the table above. A sound 48 KB, the music loop 400 KB (`mp3`, or `wav`
   for the library's own), at most 16 sounds and one loop. **A pack: at most 1.5 MB** (its manifest, atlases and sounds:
   it loads whole). **A game: at most 6 MB** (its deck JSON, its pack and its own pictures, each picture counted once;
   the feed's clip and poster are not the game's).

## The packs (step 7)

A pack fills a FIXED manifest (`@sap/deck/art` `packs.ts`): `hero` with `idle`, `move`, `jump` and `hurt`; `enemy-1` to
`enemy-3`; `tile` and `tile-2`; `prop-1` to `prop-3`; `fx` (a puff, four frames young to old); `ui-heart` and `ui-star`;
`layer-far`, `layer-mid` and `layer-near` (see-through scenery over the runtime's sky, repeating sideways); the sounds
`jump`, `pickup`, `hurt`, `pop`, `win`, `lose` and the music `loop`. `packIssues` names what a valid atlas manifest still
lacks. The packs are served at `/packs/<id>/pack.json` with their files beside them and the browse index at
`/packs/packs.json` (every pack with its theme, palette, slots as source rectangles on served URLs, and sounds;
`slotChoices` filters by slot kind with "match my pack" on by default). A layer's frame records its first row with
art (`top` in the manifest, checked against the pixels): the runtime draws a layer from there, since the sky above is
see-through and the full frames cost a CPU canvas half its frames. The eight library packs are built by
`npm run packs` (`docs/engine-v2/README.md` "What step 7 built").

## Where each rule is enforced

| Rule | Code | The upload check (`POST /api/photos/check?slot=<kind>`) | The pack pipeline (node, steps 7 and 8) | Publish of a deck (step 13) | The device (Studio, step 14 on) |
|---|---|---|---|---|---|
| Fixed size, byte cap of a frame, clear edge, something there | `checkFrame` | yes, before the screening opens | yes, per frame of every atlas (`checkAtlasFiles`) | the pictures are already checked keys | before an upload |
| Flat or cel, no glow, no soft or drop shadow | `bakedLight` in `checkFrame` | yes | yes | (same) | before an upload |
| The pack's palette | `checkFrame` with `palette` | no (an upload is not in a pack) | yes | no | no |
| Atlas grid, overlaps, licenses, sounds, the 1.5 MB pack | `validateAtlasManifest`, `checkAtlasFiles` | no | yes | no | no |
| A deck names only its pack's slots | `validateDeck({packSlots})` (step 3's option) | no | the catalog's decks | yes | yes |
| The 6 MB game | `checkDeckWeight`, `validateDeck({weights})` | no | the catalog's decks (step 10 on) | yes (its deck branch weighs the pack's manifest and the bucket's objects) | before publish |
| The deck JSON itself under 6 MB | `validateDeck` (since step 3) | no | yes | yes | yes |

The upload check is the v2 path only: a request without `slot` (every v1 photo and drawing) reads no pixel and meets no
art rule. With a slot (every kind but `layer`) it must be a PNG of the slot's size (the checker reads a PNG's pixels
with the platform's `DecompressionStream`; there is no WebP decoder on the server: atlases are checked in node, where
ffmpeg decodes the WebP), from an account of 16 and over (as a photo), and the art is checked AFTER the caller is known and BEFORE
`record_photo_check` opens the screening, so a refused frame spends no daily limit and calls no model. Refusal: 422
`{error: 'art', issues: [{code, message}]}`; codes `size`, `bytes`, `empty`, `edge`, `soft-shading`, `stepped-light`,
`glow`, `soft-shadow`, `drop-shadow`. No client sends a slot yet (Studio's upload is step 16), so the change is not
deployed in step 6. The third-party builds of `sap:check` and submissions keep their own 15 MB budget (v1): the 6 MB
cap is our engine's games.

## What the checker measures

`measureArt(image)` on raw RGBA, no model, deterministic; `bakedLight(image, {shading})` turns the measures into
problems with the thresholds of `LIGHT_RULES`:

| Measure | What it counts | Refused above | Problem |
|---|---|---|---|
| `soft` | share of neighbouring pixel pairs inside the art (opaque with eight opaque neighbours) that differ by a small step, 1 to 16 on the most changed channel | 0.25 | `soft-shading` |
| `tones` | flat tones: colours of 3 by 3 patches of one exact colour, each covering at least 0.25 percent of the inside | 16 | `stepped-light` |
| `glow` | see-through pixels off the rim (no opaque or clear neighbour) whose alpha strictly rises or falls along seven pixels in a row, down the slope (not along a shallow edge), per pixel of the silhouette's edge | 0.5 | `glow` (bright), `soft-shadow` (dark, brightness at most 64) |
| `shade` | dark see-through pixels off the rim (brightness at most 64), per edge pixel | 0.5 | `soft-shadow` |
| `shadow` | for each diagonal and three rim depths (1/32, 1/16 and 1/10 of the frame's side), the dark share of the rim facing that way minus the opposite rim's | 0.5 | `drop-shadow` |
| `trend`, `trendSpan` | how much of the inside's brightness one straight ramp explains (R²) and how far it runs | reported, never refused | (the light direction as a number) |

The shading rules skip a frame whose inside is under 64 pixels (too small to judge) and a `layer` (`shading: false`: a
parallax layer may carry a sky gradient; it is scenery under the light map, not a thing the lights fall on). The
frame's own edge is not a silhouette edge (a tile runs on past it), so a tile's dark bottom row is no drop shadow.

Measured (the tests hold these: `image.test.ts` on synthetic sprites, `library.test.ts` on the library rasterized by the
headless shell at each picture's own size and on the drawings):

| Art | `soft` | `tones` | `glow` | `shade` | `shadow` | Verdict |
|---|---|---|---|---|---|---|
| The library's 96 sprites, grounds and walls (worst of each) | 0.151 (night-city puck) | 7 | 0.027 | 0.062 | 0.361 (jungle goal) | all pass |
| The library's 40 backdrops (as layers) | up to 0.655 (skipped) | up to 23 (skipped) | 0 | 0 | 0 | all pass |
| Pixel Pup (a 32 px drawing); drawn blobs and palette noise at 32 and 64 pass too | 0.000 | 2 | 0 | 0 | 0.075 | all pass |
| Synthetic flat and cel creatures, 64 to 256 px | 0.007 to 0.034 | 2 to 4 | 0 | 0 | at most 0.009 | pass |
| A smooth gradient, a lit sphere (64 to 256) | 0.626 to 0.784 | | | | | `soft-shading` |
| A gradient cut into 30 bands | 0.344 (128), 0.176 with 26 tones (256) | | | | | `soft-shading`, `stepped-light` |
| A blurred drop shadow | | | 1.9 to 17.4 (dark) | 5.4 to 26.2 | | `soft-shadow` |
| A glow | | | 3.5 to 34 (bright) | 0 | | `glow` |
| A translucent contact shadow | | | 0 | 2.5 to 11.4 | | `soft-shadow` |
| A hard drop shadow (an opaque dark copy offset down right) | | | | | 0.639 to 0.717 | `drop-shadow` |

So the margins are about 0.1 on `soft` (library 0.151, refusals from 0.344), 9 tones, at least 18 times on `glow` and 8
times on `shade`, and 0.14 on either side of `shadow` (library 0.361, refusals from 0.639): the drop-shadow rule has the
thinnest margin.

What it cannot see, and the false-positive risk, honestly:

- **Passes that should not:** a flat highlight spot or a flat cel band placed by a light (the checker cannot tell a
  shine from an eye's white: the night-city puck carries exactly such a flat highlight arc and passes); a shadow painted
  inside the body in the body's own tones; a flat see-through aura or contact shadow in a light colour (the library's
  quiz hosts and tap-timing targets have flat translucent auras); a gradient gentler than about 0.2 of a level a pixel
  with fewer than 17 bands; a glow narrower than about 7 pixels (it is anti-aliasing to the checker: at 32 px a glow is
  missed; every slot is 64 px or more); a drop shadow straight down (only the diagonals are measured; a straight one is
  usually soft and caught as a soft shadow). The prompt rules and the contact sheet (step 8: every sheet is looked at)
  are the net for these.
- **Refusals that should not be:** a dark pedestal or dark boots on one diagonal side read as a drop shadow (the
  night-city obstacle's dark base plate scores 0.340; a darker, wider one would cross 0.5); a deliberately dithered or
  textured style reads as soft shading; detailed art of many low-contrast colours next to each other (soft steps of at
  most 16) can climb toward 0.25 at small sizes (the library's busiest sprite is at 0.151). A creator's refusal names the
  rule in words, so a false one is visible and a threshold can move; step 9's review path for names is the model for a
  review of art refusals if they come.
- **The cost:** in node on this PC, after warm-up, measuring a 256 by 256 frame takes about 6 ms (a picture with a large
  see-through aura about 19 ms) and reading its PNG about 6 ms; a 720 by 1280 layer about 90 ms. A cold Pages Function
  runs slower. The Pages free plan allows 10 ms of CPU a request, so before Studio's upload goes live (step 16) its CPU
  is measured on the platform; if it is over, the frame is checked on the device first and the server keeps only the
  size, bytes and edge rules, or the Workers paid plan lifts the limit (the owner's call). The server takes no `layer`
  upload: `?slot=layer` is 422 `slot` (a layer is pack art, 512 by 1024, checked in node; `UPLOAD_SLOT_KINDS`).

## The v1 assets against the new rules (recorded, never refused)

The v1 photo and drawing flow keeps its behaviour: nothing above applies to it. What the v1 art would score:

- **The library (136 pictures):** every picture passes the baked-light heuristic (the backdrops as layers). 13 sprites
  touch their picture's edge (the 8 quiz hosts' auras, 3 obstacles, the 2 beach heroes) and would fail the clear-edge
  rule as they are; the 16 walls and grounds are tiles and may. None is a slot size as drawn (the library draws at 64
  to 256 px and the backdrops at 720 by 1280). 53 of the 96 sprites, walls and grounds have more than 2 percent of their flat colour off
  their look's own 11 colours (their translucent overlays blend), but each look's sprites use 11 to 20 flat colours, so
  a pack made from a look fits a 32-colour palette that lists the blends. Step 7 (`@sap/packs`) renders the library's
  SVGs at the slot sizes with a margin, lists each look's palette with its blends (17 to 25 colours a pack), drops the
  translucent auras (hard alpha: every see-through pixel off the one-pixel rim goes) and snaps every opaque pixel to
  the palette; the eight packs pass every rule here from the WebP that ships (`npm run packs:check`).
- **Drawings:** Pixel Pup and drawings in the tool's terms pass every light rule. A drawing is 32 or 64 px, not a slot
  size: drawings keep the v1 path (a `photos/...` key, scaled crisp at play time) and are not slot uploads.
- **Photos:** a photo fails `soft-shading` by its nature (light and texture). Photos keep the v1 path and are never
  refused by the art spec; a v2 slot does not take one.
- **Every published creator game on dev** is a v1 game: `validateCreatorGame` is untouched and passes them as before.

## Prompt rules for step 8

The pipeline's sheets (Higgsfield, a 4 by 4 grid, one style-anchor sheet per pack, then a fixed seed and the anchor as
the reference for the rest of the pack). `prompt.ts` `sheetPrompt({theme, palette, subjects, kind})` writes the prompt;
the pieces it carries word for word:

- **The fixed style string (`SHEET_STYLE`):** "flat 2D game sprites, cel-shaded vector illustration, bold even dark
  outline of the same thickness all round, solid flat fills, at most one hard-edged shade tone per material, no
  gradients, no highlights, no shadows, evenly lit from the front with no light direction, crisp clean edges, each
  sprite centred in its cell with a clear margin, nothing touching or crossing the grid lines, a 4 by 4 grid of 16
  separate sprites". Then the theme, the view (side view facing right for things, front view for UI bits, square blocks
  that join edge to edge for tiles), "Use only these colours:" and the pack's palette, the key background, and the
  sixteen cells in reading order.
- **The negative terms (`SHEET_NEGATIVE`):** gradient, soft shading, airbrush, 3D render, realistic lighting, light
  direction, specular highlight, shine, glossy, reflection, rim light, glow, bloom, lens flare, drop shadow, cast
  shadow, contact shadow, ground shadow, ambient occlusion, vignette, texture, noise, grain, painterly, watercolor,
  background scenery, text, letters, watermark, logo, signature, border, frame.
- **The key colour:** a solid flat background of `#ff00ff`, else `#00ff00`, else `#00ffff`: the first at least 96 (on
  the most different channel) from every palette colour (`keyColourFor`); a palette near all three is changed, not keyed.

How a sheet becomes an atlas (node, step 8; ffmpeg-static, already a dev dependency, decodes and encodes WebP and PNG):

1. Look at it (a contact sheet): every sheet is looked at, never trusted.
2. Cut the grid into 16 cells by the sheet's size (a 2048 sheet gives 512 px cells); drop the empty ones.
3. Key: alpha from each pixel's distance to the key colour, hard (opaque beyond a threshold, clear within one), the
   anti-aliased pixel ring kept by keying at twice the size and scaling down; nothing see-through survives elsewhere.
4. Trim to the art, centre it in the slot's square with a margin (art 80 to 95 percent of the frame), scale to the
   slot's size (area averaging down, never up).
5. Quantize every opaque pixel to the nearest palette colour (no dithering), so flat patches are exact.
6. `checkFrame(frame, kind, {palette})`: a refused frame goes back to the sheet (a new generation or a hand fix), never
   into the pack.
7. Pack the frames into lossless WebP atlases per cell size on the kind's grid, write the manifest with a license tag
   and a source per slot, then `validateAtlasManifest` and `checkAtlasFiles` (the atlases decoded back from the WebP:
   the bytes and the pixels that ship are the ones checked).

What the checker will refuse, so the prompt avoids it: a smooth or banded gradient on a body, a glow or a blurred,
translucent or contact shadow around it, a dark offset copy of the silhouette on one diagonal side, art touching the
cell's edge, a frame of another size, more than 2 percent of the flat colour off the palette, and a pack over 1.5 MB.

## The sheets (step 8)

Built 2026-11-25 (box `e2pipe0`; the code's record is `docs/engine-v2/README.md` "What step 8 built"). Ten generated
packs (`reef`, `moon-camp`, `sunny-farm`, `creaky-manor`, `fern-valley`, `sky-islands`, `hill-road`, `stone-keep`,
`bug-garden`, `snack-kitchen`) from twenty Higgsfield sheets (`gpt_image_2_6`, 27.5 credits), every one looked at on a
contact sheet. What the prompt rules gained, and what the sheets taught:

- **The prompt** (`sheetPrompt`, `sheetPromptText`): a pack's anchor sheet is `kind: 'mixed'` (the hero's four poses,
  three enemies, a second character, three props, two tiles and three scenery pieces on one sheet, with `MIXED_VIEW`);
  every sheet says the grid is invisible (`SHEET_GRID_WORDS`: a model asked for "a 4 by 4 grid" may draw it); a sheet
  made with the anchor as its reference image says so (`SHEET_REFERENCE_WORDS`); the model takes no negative field, so
  the negative terms follow the prompt as "Do not draw: ..." word for word.
- **The background**: every sheet came back see-through (PNG with alpha) although the prompt names the key colour, so
  the cutter keys by the sheet's own alpha when its outer ring is see-through (at or over 128 is art), else by the key
  colour measured from the ring (refused when it drifts over 72 from the asked key). Both paths are tested.
- **The lighting-ready prompt holds**: of the ten packs' 290 sprite cells (30 more are scenery), 288 passed
  `checkFrame` with their palettes; the two refused are extra tiles (`tile-3` of Creaky Manor and Hill Road:
  `drop-shadow`, a dark rim along one side of a block), left out.
  What the eye saw that the checker passes: a faint dithered texture on a few metal and stone tiles (Moon Camp's panel,
  the Creaky Manor bat), within the soft-shading margin; lit windows and a lantern drawn as flat yellow.
- **The cut**: hard key at the sheet's resolution, the key's spill on a 2-pixel edge band replaced by the colour further
  in, area averaging down (premultiplied) to the slot at the margin (`SPRITE_FILL` 0.88), never up (a 1k sheet's 256
  cells are too small for a 256 hero: anchors are 2k, the rest 1k); one scale for a slot's poses; a tile stretched to
  its edges; the palette by median cut over every frame (at most 32, colours within 16 folded: 18 to 25 a pack); hard
  alpha; every opaque pixel snapped; lone pixels folded into their neighbours (`despeckle`); then `checkFrame`.
- **The layers** are laid out by the builder from a scenery cell: two or three copies across 512 (every other one
  mirrored, nothing crossing an edge) standing on the far, middle or near base line, the far one on a flat band of
  the pack's colour: periodic by construction, which a generated wide scene is not.
- **SVG** (one 0.75-credit test, `sheets/tests/`): `gpt_image_2_6` writes real SVG (paths, the prompt's fills exactly,
  one even stroke, 1.8 KB); rasterized at 128 and 256 it passes `checkFrame`, and a fill swap recolours it. SVG takes no
  reference image, so it suits single stickers (the Dress card), not a pack's consistent sheet.
