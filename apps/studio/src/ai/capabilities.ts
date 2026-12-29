/**
 * The engine "capability sheet" the game-making AI reads: what it may put in a game plan.
 * Generated from the live catalogues (built-ins, the 500 behaviour presets, rule conditions and
 * actions, the asset pack, procedural props, looks, UI themes), so it never drifts from the engine.
 * Pure and DOM-free: the studio puts it in every game maker request (a cached system block) and tests can print it.
 */
import { BUILTINS } from '@sap/mminer/runtime/builtins';
import { BEHAVIOUR_PRESETS, BEHAVIOUR_CATEGORIES } from '@sap/mminer/runtime/behaviour-presets';
import { CONDITIONS, ACTIONS, CONDITION_TYPES, ACTION_TYPES, SOUND_PRESETS, LOOK_IDS } from '@/studio/logic/catalog';
import { PACK_IMAGES, PACK_MODELS, PACK_SPRITES } from '@sap/mminer/library/pack';
import { MODELS } from '@sap/mminer/library/models';
import { CHARACTERS } from '@sap/mminer/library/characters';
import { EFFECTS } from '@sap/mminer/library/effects';
import { POST_PRESETS } from '@sap/mminer/core/defaults';
import type { UiThemeId } from '@sap/mminer/core/schema';
import { allClips, LOCO_STYLES } from '@sap/mminer/runtime/anim';
import { songLines } from './prompts';
import { BLOCK_GRID_SCRIPT, GENRE_RECIPES, RECIPE_RULES, SNAKE_SCRIPT } from './genre-recipes';

export const UI_THEMES: Array<{ id: UiThemeId; feel: string }> = [
  { id: 'clean', feel: 'plain, modern, neutral' },
  { id: 'arcade', feel: 'bold chunky arcade buttons, high energy' },
  { id: 'neon', feel: 'glowing outlines on dark, synthwave' },
  { id: 'candy', feel: 'soft rounded pastel, cute, for kids' },
  { id: 'retro', feel: 'pixel / 8-bit' },
  { id: 'storybook', feel: 'warm paper and serif, cosy and calm' },
  { id: 'noir', feel: 'dark, moody, minimal' },
  { id: 'sport', feel: 'scoreboard, italic sporty type' },
];

const val = (v: unknown) => (typeof v === 'string' ? JSON.stringify(v) : String(v));

function builtinLines(): string[] {
  return Object.values(BUILTINS).map((b) => {
    const applies = b.applies === 'any' ? '' : ` [${b.applies.join('/')}]`;
    const settings = b.settings.map((s) => `${s.key}=${val(s.value)}${s.options ? `(${s.options.join('|')})` : ''}`).join(' ');
    return `- ${b.id}${applies}: ${b.about.replace(/\s+/g, ' ')}${settings ? ` Settings: ${settings}` : ''}`;
  });
}

function presetLines(): string[] {
  return BEHAVIOUR_CATEGORIES.map((cat) => {
    const items = BEHAVIOUR_PRESETS.filter((p) => p.category === cat).map((p) => `${p.id}(${p.base})`);
    return `- ${cat}: ${items.join(', ')}`;
  });
}

function ruleLines(): string[] {
  const field = (f: { key: string; kind: string; optional?: boolean; options?: Array<{ value: string }> }) => `${f.key}${f.optional ? '?' : ''}${f.options ? `:${f.options.map((o) => o.value).join('|')}` : f.kind === 'object' ? ':object' : f.kind === 'variable' ? ':variable' : ''}`;
  const conds = CONDITION_TYPES.map((t) => { const d = CONDITIONS[t]; return `- ${t} {${d.fields.map(field).join(', ')}} — ${d.label}${d.group === 'Checks' ? ' (check)' : ' (trigger)'}`; });
  const acts = ACTION_TYPES.map((t) => { const d = ACTIONS[t]; return `- ${t} {${d.fields.map(field).join(', ')}} — ${d.label}`; });
  return ['Conditions:', ...conds, 'Actions:', ...acts];
}

/** The animation library, compact: category → clip ids (one-shots marked with *). */
function animationLines(): string[] {
  const cats = new Map<string, string[]>();
  for (const c of allClips()) {
    const list = cats.get(c.category) ?? [];
    list.push(c.loop ? c.id : `${c.id}*`);
    cats.set(c.category, list);
  }
  return [...cats.entries()].map(([cat, ids]) => `- ${cat}: ${ids.join(' ')}`);
}

/** A short guide from what a game needs to the art that fits it. */
const ART_BY_USE: string[] = [
  '- Player 2D: hero (animated: idle/run/jump). Player 3D: model hero-rigged (idle/walk/run) or a character preset.',
  '- Enemies 2D: slime (hop/defeat), bat (fly), bee (fly); space: space-alien-saucer, space-alien-fighter, space-enemy-drone, space-boss-ship, space-red-ship.',
  '- Player ship (space/shooter): space-player-ship. Bullets: space-blue-laser, space-red-laser, space-plasma-ball, space-missile. Rocks: space-small-asteroid, space-big-asteroid.',
  '- Pickups: coin (spinning), gem (twinkling), items-heart, items-star, items-ruby, items-emerald, items-key, items-potion, items-apple, items-mushroom, items-lightning (power-up), items-clock (time), items-magnet, items-crystal, items-small-chest, space-shield-bubble, space-double-shot, space-fuel-can.',
  '- Hazards: tiles-spikes, items-bomb, art-crystal-spikes, explosion (animated, plays once).',
  '- Vehicles (side view, animated drive bob; ids + "-3d" are 3D models): veh-car-red, veh-car-blue, veh-police, veh-taxi, veh-race-car, veh-truck, veh-bus, veh-plane, veh-helicopter, veh-train, farm-tractor.',
  '- Food (pictures; ids + "-3d" are 3D models): food-burger, food-pizza, food-cake, food-icecream, food-donut, food-carrot, food-cookie, food-watermelon (plus items-apple).',
  '- Farm & animals (animated walk/bob sprites; ids + "-3d" models): farm-cow, farm-pig, farm-chicken (pecks), farm-sheep, farm-duck, pet-dog, pet-cat, pet-rabbit, pet-frog; pictures farm-barn, farm-fence, farm-hay, farm-watering-can, crop stages farm-crop-sprout → farm-crop-young → farm-crop-ripe (swap the picture as it grows).',
  '- Sports (balls spin when animated; ids + "-3d" models): sport-football, sport-basketball, sport-tennis-ball, sport-beach-ball; pictures sport-goal, sport-hoop, sport-cone, sport-medal.',
  '- Sea (animated 2D sprites swim/float/walk; the same ids + "-3d" are 3D models): sea-fish-orange, sea-fish-blue, sea-fish-green, sea-fish-purple, sea-fish-red, sea-fish-gold (rare/bonus), sea-shark, sea-jellyfish, sea-octopus, sea-crab, sea-turtle, sea-seaweed; pictures sea-boat, sea-hook (models sea-boat-3d, sea-hook-3d).',
  '- Fruit (pictures; ids + "-3d" are 3D models at real size, so scale them up as pickups): fruit-apple, fruit-orange, fruit-banana, fruit-pear, fruit-strawberry, fruit-lemon, fruit-cherries, fruit-pineapple, fruit-grapes, fruit-kiwi, fruit-watermelon; each has a sliced half fruit-<name>-half (cut face to the front: on a slice spawn two halves, the second turned 180°, and let them fly apart). Juice splats (animated, clip "splash", plays once): fruit-splat-red, fruit-splat-orange, fruit-splat-yellow, fruit-splat-green, fruit-splat-purple. Bomb: items-bomb.',
  '- Shop / supermarket (pictures; ids + "-3d" models): shop-shelf (stocked) and shop-shelf-empty (swap when stock runs out), shop-checkout (counter with till), shop-cart, shop-basket, shop-price-tag, products shop-cereal, shop-can, shop-bottle, shop-milk.',
  '- Racing (ids + "-3d" models; models face +Z): karts kart-red, kart-blue, kart-green, kart-yellow (animated "drive"; player + rivals), track-item-box (animated "spin", a "?" box), track-boost-pad, track-checkpoint (gate arch), track-finish (start/finish arch with chequered line), track-tyre-wall, road pieces track-road (8×8 m straight) and track-road-curve (quarter turn, 8 m wide), plus sport-cone.',
  '- City / lane runner (ids + "-3d" models): city-building-red, city-building-blue, city-building-yellow, city-building-green (line the sides), city-lamp-post, city-bench, city-barrier (low: jump over), city-barrier-high (overhead: slide under), city-rail-track (6 m piece along Z), veh-train / veh-bus / veh-car-* as obstacles.',
  '- Snake (grid pieces, about 0.9 m wide, head and tail face right in 2D / +Z in 3D): snake-head, snake-body, snake-tail (+ "-3d" models); food items-apple or fruit-apple.',
  '- Platforms and blocks (2D): tiles-grass-block, tiles-dirt-block, tiles-stone-block, tiles-brick-block, tiles-plank-block, tiles-ice-block, tiles-lava-block, tiles-cloud-platform, tiles-bridge-plank, tiles-crate, tiles-spring, tiles-ladder, tiles-door, tiles-goal-flag, tiles-sign, art-block-tile (tintable).',
  '- Backgrounds (2D, fill the view): bg-forest, bg-space, bg-underwater, bg-sky, bg-night-blocks.',
  '- 3D props: crate, chest, barrel, boulder, tree, mushroom, cactus, crystals, signpost, trophy (models), plus procedural lib:<prop> pieces.',
  '- Menus and results: interface-trophy-badge, interface-three-stars, interface-empty-star, interface-play-button, interface-lock, art-cloud.',
];

function assetLines(): string[] {
  const imgs = [...new Set(PACK_IMAGES.map((i) => i.set))].map((set) => `- images/${set}: ${PACK_IMAGES.filter((i) => i.set === set).map((i) => `${i.id} (${i.name}, ${(i.width / i.height).toFixed(2)}:1)`).join(', ')}`);
  return [
    'Still images for sprites (kind "sprite", asset = id; width:height ratio given; Backgrounds fill the 2D view automatically):',
    ...imgs,
    `Animated sprites (kind "sprite", asset = id; play(clip) switches): ${PACK_SPRITES.map((s) => `${s.id} (${s.clips.map((c) => c.name).join('/')})`).join(', ')}`,
    `3D models (kind "model", asset = id, size = [h,h,h] scales them; height in m): ${PACK_MODELS.map((m) => `${m.id} (${m.name}, ${m.height} m${m.animated ? ', rigged: idle/walk/run' : ''})`).join(', ')}`,
    `Procedural 3D props (kind "model", asset = "lib:<id>", 0 bytes): ${MODELS.map((m) => `lib:${m.id} (${m.blurb})`).join(' ')}`,
    `Characters (kind "character", asset = preset; color = shirt colour; 11 clips idle walk run swing smash dive cheer jump hit wave sit plus every animation-library id below; they get the Character mover + Animator built-ins): ${CHARACTERS.map((c) => `${c.id} (${c.blurb})`).join(' ')}`,
    `Particle effects (kind "effect", effect = type, color): ${EFFECTS.map((e) => `${e.id} (${e.blurb})`).join(' ')}`,
    `Synth sounds (playSound preset): ${SOUND_PRESETS.join(', ')}`,
  ];
}

/** The capability sheet as compact text (about 10-14k tokens). */
export function capabilitySheet(): string {
  return [
    '# mMiner engine capabilities (generated from the engine catalogues)',
    '',
    '## World',
    '- Portrait phone 390×844, touch only (tap, drag, swipe, hold via pointerDown/pointerUp in scripts). No microphone or tilt.',
    '- +Y is up, metres. 2D scenes: an orthographic camera looking down -Z; x right, y up, z = depth for layering only (background at z -6, play objects at z 0). Default 2D camera: position [0, 0, 10], orthoHeight 6 = it shows y from -6 to 6 and x from about -2.7 to 2.7 (portrait!). Keep everything that must be seen inside x -2.5..2.5.',
    '- 3D scenes: perspective camera (fov 50, vertical). Give camera.position and camera.lookAt. PORTRAIT framing: the visible half-WIDTH is only about 0.22 × the distance from the camera (half-height about 0.47 × distance): [0, 9, 9] looking at [0, 0, 0] (12.7 m away) shows about 5.5 m across. Keep the play area, scenery the player needs and props inside that width. A ground plane (floor) at y = 0 is added when floor = true.',
    '- Action games: scripts get on-screen touch controls: game.joystick("move", { side: "left" }) -> { x, y (up), power, held }, game.lookPad("look") -> { dx, dy } per frame, game.touchButton("fire", { x: 0.84, y: 0.78, label }) -> { held, pressed }; two thumbs work at once. The firstPerson built-in turns the main camera into a first-person view (move stick + drag to look).',
    '- 2D bodies stay on their plane (z locked, no rotation). Gravity in m/s² (default 9.81; 0 for top-down or space).',
    '- Physics bodies: none, static (walls, floors), dynamic (falls, bounces, pushed), kinematic (moved by behaviours/scripts, pushes others), trigger (overlap zone, reports enter/exit; use for pickups, hazards, goals). Colliders: box (from size), sphere, capsule.',
    '- Scripts can hang a dynamic body on a rope (me.ropeTo(point, length), me.cutRope(): swing games, grappling hooks, wrecking balls) and play pitched notes (game.note("C4", 0.2, { wave, delay }): tunes and bass lines synced to the beat).',
    '- Idle and farming games: game.now() is the wall clock in seconds (keeps going while the game is closed), game.secondsAway how long the player was gone since the last save (offline earnings), game.save() saves now. Cleaning, scratch-card and colouring games: me.setMask({ layer, color, cover, noise, areas }) lays a dirt layer over a sprite, me.rubMask(point, radius) rubs it off (returns how much), me.maskLeft() is the share still dirty (a % meter), me.paintMask paints it back.',
    '- Pool, air hockey, curling, marbles, mini golf: game.discs() gives scripts exact table physics for round things on a plane (time-of-impact collisions, spin, cushions, pockets, slopes, moving blockers, table.cast for aim guides, table.clone to try a shot out); the script draws the discs where it says.',
    '- Templates: an object with visible = false is a template: spawner behaviours and the spawn action copy it (copies are visible). Hidden objects do not collide.',
    '- Tags group objects: rules accept "tag:enemy" wherever an object is expected. In collide/enter rules, $a and $b are the two objects; in tap rules $tapped is the tapped object.',
    '',
    '## Placement and size rules (the studio relies on these)',
    '- Library models (kind "model"): position = the FLOOR POINT under the model (y 0 stands it on the ground, never half its height); size = [h, h, h] with h = its height in metres (each model lists its natural height; leave size 0 for the natural size). Models face +Z: vehicles, animals, boats and fish have their nose along +Z; rotation [0, yaw, 0] turns them (yaw 0 = facing +Z, towards a camera placed on +Z; yaw 180 = facing -Z, away from it, as for a runner or kart seen from behind; yaw 90 = facing +X).',
    '- Markers and spawner/spawn points: y = the floor the copies stand on (a spawned model stands on the marker). Spawned copies of a model template stand on their spawn point.',
    '- Characters: size[1] = their HEIGHT in metres: 1.75 for adults, about 1.2 for kids (not a scale; [1, 1, 1] would be a 1 m tall person). Position = their feet.',
    '- Pickups (coins, gems) float at the player\'s MID height (about 0.9 m for an adult in 3D), so running through them collects them; keep their colliders at least as big as they look.',
    '- parent: give every object, attached or not, its WORLD position, rotation and size; the studio converts an attached object into its parent\'s space.',
    '- setSpeedScale MULTIPLIES the current speed by factor (1.1 = 10% faster, compounding each time it runs); with absolute: true it SETS the speed factor (1 = normal, 0 = frozen, 1.6 = boost). Repeating ramps need a cap (a level variable + varCompare); boosts and freezes use absolute.',
    '- 2D: z only decides what is drawn in front (background -6, play 0, front 1); physics ignores z, so things at different z still collide.',
    '- Drop-and-merge piles (fruit in a jar, balls in a tube): use game.circlePile in a script instead of dynamic bodies; it stacks many circles of different sizes stably (see the script API).',
    '- 2D side-view driving (hill climbs, stunt bikes, contraption cars): a script uses game.world2d (sprung wheels, motor, lean, segment ground, seesaws, lifts, loops; see the script API) and moves the car and wheel objects to where it says.',
    '- HUD: each anchor row (top / center / bottom) stacks its elements; give a bar its own row (do not put a bar between big left/right texts), keep 2-3 elements per row.',
    '',
    '## Object kinds and fields (game plan "objects")',
    '- primitive: shape box|sphere|capsule|cylinder|cone|plane|torus, size = scale [x,y,z] in m (2D: z 0.2), color hex. Good for flat 2D shapes too (unlit look "flat").',
    '- sprite: 2D picture; size = [width, height, 0]; asset = image or animated sprite id, or none for a coloured rectangle (color).',
    '- model: 3D model; asset = pack model id or lib:<prop>. character: a rigged person (asset = preset).',
    '- text: world text (text field; {variable} stays live), size[1] = letter height.',
    '- effect: particles (effect type + color). marker: an invisible named point (markerTag) used by spawn/teleport/moveTo "at". light, sound (sound preset in text).',
    '',
    '## Built-in behaviour kinds (behaviours: id = kind, settings override defaults)',
    ...builtinLines(),
    '',
    '## Behaviour library presets (behaviours: id = preset id; tuned settings of the base kind in brackets; settings you give override them)',
    ...presetLines(),
    '',
    '## Rules: "when ... then ..." (params as {key, value} pairs; object params take object names, "tag:x", "*", $a/$b/$tapped)',
    'A rule has ONE trigger condition plus optional checks; a rule with only checks fires when they become true. Variables must be declared.',
    ...ruleLines(),
    '',
    '## HUD screens',
    '- A screen has elements stacked by anchor top|center|bottom: text (may show {variable}), button (actions run on tap; label may show {variable}), bar (bind = number variable, max or maxVar), image (asset id), spacer.',
    '- size small|normal|big|huge, align left|center|right, style primary|ghost (buttons), color hex, showWhen {name, op eq|ne|lt|lte|gt|gte, value}: only shown while that holds.',
    '- kind "hud" overlays the scene while it runs (scene.hud lists screens). kind "overlay" is a dimmed panel shown with showScreen (e.g. Pause) and pausesGame.',
    '- Button actions are rule actions: goToScene, showScreen, hideScreen, setVar, restartScene, resume...',
    '',
    '## Game feed (Swipe & Play: the game is a card in a vertical feed of games)',
    '- The feed starts the game in mode "play" (a real run: straight into level 1, no menus) or "preview" (a silent demo on the card that plays itself). Rules and showWhen read the built-in variable feedMode: "play", "preview", or "" outside a feed (hide Levels/Shop/Menu buttons with showWhen {name: "feedMode", op: "eq", value: ""}). Scripts read game.feed.mode.',
    '- Results screens never show in a feed: a won level with the "next" variable true goes on to the next level, anything else ends the run with the score. Rules can end the run with the endRun action and report a level with levelDone.',
    '- The vertical swipe belongs to the feed: prefer taps and sideways drags. A release the feed took has p.cancelled = true in pointerUp/fingerUp: ignore it (no drop or shot).',
    '- Saved data does not exist in a feed: play must not depend on unlocked levels, bought items or saved coins.',
    '',
    '## Genre recipes (when the idea is, names or misspells one of these, build ITS core loop and fail condition)',
    ...GENRE_RECIPES,
    ...RECIPE_RULES,
    'BlockGrid script (block grid puzzle; adapt the numbers, keep the logic):',
    BLOCK_GRID_SCRIPT,
    'SnakeGame script (snake; adapt the numbers, keep the logic):',
    SNAKE_SCRIPT,
    '',
    '## Songs (the plan\'s music; the playMusic action; game.music.play in scripts)',
    '- The game has ONE song: the plan\'s music field. It loops by itself over all scenes of a run. Use these ids only.',
    '- For things that go with the music: the beat trigger (spawn, pop or change something every beat, or every 4) and the onBeat check (tap + onBeat = tapped in time). Scripts read game.music.beat.',
    ...songLines(),
    '',
    '## Art by use (pick from here first; ids below)',
    ...ART_BY_USE,
    '## Assets',
    ...assetLines(),
    '',
    '## Animation library (characters and the rigged hero model play these ids; use real ids only)',
    '- playAnim rule action: clip = an id below (one-shots marked * return to the loop by themselves; loop clips keep going). Scripts: me.play(id, { layer: "upper" }) plays arm/torso clips over walking; game.animations("words") searches.',
    `- Animator built-in setting style picks the idle/walk/run set: ${LOCO_STYLES.join(', ')}; or settings idleClip / walkClip / runClip = library ids.`,
    ...animationLines(),
    '',
    '## Looks, post effects, UI themes',
    `- Scene look: ${LOOK_IDS.join(', ')} (flat = unlit 2D colours). background = sky colour hex.`,
    `- Post effects (3D and 2D): none, ${Object.keys(POST_PRESETS).join(', ')} (bloom/vignette; neon = strong glow).`,
    `- UI theme for HUD/menus: ${UI_THEMES.map((t) => `${t.id} (${t.feel})`).join(', ')}.`,
  ].join('\n');
}
