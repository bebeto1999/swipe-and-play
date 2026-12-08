/**
 * Auto art: when a plan leaves a visible object without a picture, give it library art whose name
 * fits ("Coin" → spinning coin, "Bat" → flapping bat, "Heart" → heart icon), and give 2D play scenes
 * a background that suits the game's words (sea → underwater, space → stars). The AI is asked to
 * pick art itself; this catches what it misses and makes the offline templates look finished.
 */

/** Fruit (Blender): name words → fruit id; "<fruit> half / slice", "sliced <fruit>" pick the cut half. */
const FRUIT_NAMES: Array<[string, string]> = [
  ['watermelon|watermelons', 'watermelon'], ['orange|oranges|tangerine|mandarin', 'orange'], ['banana|bananas', 'banana'],
  ['pear|pears', 'pear'], ['strawberry|strawberries|berry|berries', 'strawberry'], ['lemon|lemons|lime|limes', 'lemon'],
  ['cherry|cherries', 'cherries'], ['pineapple|pineapples', 'pineapple'], ['grape|grapes', 'grapes'], ['kiwi|kiwis', 'kiwi'],
  ['apple|apples', 'apple'],
];
/** A fruit word used as a colour ("orange fish", "lime cube") is not the fruit. */
const NOT_FRUIT = '(?! ?(fish|car|cars|ball|balls|cube|cubes|block|blocks|kart|building|house|splat|splash|juice|button|bar|team|player|enemy|light|gem|star|square|circle|wall|platform|tile|panel|shape|box|bottle|can|paint|color|colour|bird|tree)\\b)';
const FRUIT_WORDS: Array<[RegExp, { sprite?: string; image?: string; model?: string }]> = [
  // Juice splats (animated, play once): colour words pick the splat; "splat" alone is red.
  [/\b(orange|tangerine) (splat|splash|juice)\b/, { sprite: 'fruit-splat-orange' }],
  [/\b(yellow|lemon|banana|pineapple) (splat|splash|juice)\b/, { sprite: 'fruit-splat-yellow' }],
  [/\b(green|kiwi|lime|pear) (splat|splash|juice)\b/, { sprite: 'fruit-splat-green' }],
  [/\b(purple|grape|blue) (splat|splash|juice)\b/, { sprite: 'fruit-splat-purple' }],
  [/\b(splat|splats|splash|splatter|juice)\b/, { sprite: 'fruit-splat-red' }],
  ...FRUIT_NAMES.map(([w, id]): [RegExp, { image: string; model: string }] => [
    new RegExp(`\\b(${w}) (half|halves|slice|slices|sliced|piece|pieces|cut)\\b|\\b(sliced|cut|half|halved|split) (${w})\\b`),
    { image: `fruit-${id}-half`, model: `fruit-${id}-half-3d` }]),
  ...FRUIT_NAMES.filter(([, id]) => id !== 'apple').map(([w, id]): [RegExp, { image: string; model: string }] => [new RegExp(`\\b(${w})\\b${NOT_FRUIT}`), { image: `fruit-${id}`, model: `fruit-${id}-3d` }]),
];

/** Shop, racing, city and snake pieces (Blender). */
const GAME_WORDS: Array<[RegExp, { sprite?: string; image?: string; model?: string }]> = [
  // Shop / supermarket
  [/\b(empty shelf|empty shelves|sold out)\b/, { image: 'shop-shelf-empty', model: 'shop-shelf-empty-3d' }],
  [/\b(shelf|shelves|shelving|aisle)\b/, { image: 'shop-shelf', model: 'shop-shelf-3d' }],
  [/\b(checkout|till|cash register|register|cashier|checkout counter|shop counter)\b/, { image: 'shop-checkout', model: 'shop-checkout-3d' }],
  [/\b(shopping cart|cart|carts|trolley|trolleys)\b/, { image: 'shop-cart', model: 'shop-cart-3d' }],
  [/\b(shopping basket|shop basket|grocery basket|shopping baskets)\b/, { image: 'shop-basket', model: 'shop-basket-3d' }],
  [/\b(price tag|price tags|price label|price|sale tag)\b/, { image: 'shop-price-tag', model: 'shop-price-tag-3d' }],
  [/\b(cereal|cereal box|product box|groceries|grocery|product|products)\b/, { image: 'shop-cereal', model: 'shop-cereal-3d' }],
  [/(?<!watering )\b(can|cans|soda|cola|drink|tin can)\b/, { image: 'shop-can', model: 'shop-can-3d' }],
  [/\b(bottle|bottles|juice bottle)\b/, { image: 'shop-bottle', model: 'shop-bottle-3d' }],
  [/\b(milk|milk carton|carton)\b/, { image: 'shop-milk', model: 'shop-milk-3d' }],
  // Racing / track
  [/\b(item box|mystery box|question box|lucky box|power box)\b/, { sprite: 'track-item-box', model: 'track-item-box-3d' }],
  [/\b(boost pad|speed pad|booster|speed boost|dash pad|turbo pad)\b/, { image: 'track-boost-pad', model: 'track-boost-pad-3d' }],
  [/\b(checkpoint|checkpoints|checkpoint gate|race gate)\b/, { image: 'track-checkpoint', model: 'track-checkpoint-3d' }],
  [/\b(finish line|finish arch|start line|start gate|finish gate|start finish|starting line)\b/, { image: 'track-finish', model: 'track-finish-3d' }],
  [/\b(tyre|tyres|tire|tires|tyre wall|tire wall)\b/, { image: 'track-tyre-wall', model: 'track-tyre-wall-3d' }],
  [/\b(blue) (kart|go kart|gokart)\b/, { sprite: 'kart-blue', model: 'kart-blue-3d' }],
  [/\b(green) (kart|go kart|gokart)\b/, { sprite: 'kart-green', model: 'kart-green-3d' }],
  [/\b(yellow) (kart|go kart|gokart)\b/, { sprite: 'kart-yellow', model: 'kart-yellow-3d' }],
  [/\b(kart|karts|go kart|gokart)\b/, { sprite: 'kart-red', model: 'kart-red-3d' }],
  // City (lane runners)
  [/\b(blue) (building|house|tower)\b/, { image: 'city-building-blue', model: 'city-building-blue-3d' }],
  [/\b(yellow) (building|house|tower)\b/, { image: 'city-building-yellow', model: 'city-building-yellow-3d' }],
  [/\b(green) (building|house|tower)\b/, { image: 'city-building-green', model: 'city-building-green-3d' }],
  [/\b(building|buildings|house|houses|skyscraper|apartment|apartments|tower block|shop front)\b/, { image: 'city-building-red', model: 'city-building-red-3d' }],
  [/\b(lamp post|lamppost|street light|streetlight|street lamp|lamp|lamps)\b/, { image: 'city-lamp-post', model: 'city-lamp-post-3d' }],
  [/\b(bench|benches)\b/, { image: 'city-bench', model: 'city-bench-3d' }],
  [/\b(high barrier|overhead barrier|overhead|slide under|duck under|low bridge|high obstacle)\b/, { image: 'city-barrier-high', model: 'city-barrier-high-3d' }],
  [/\b(barrier|barriers|roadblock|road block|hurdle|hurdles|low obstacle|jump over)\b/, { image: 'city-barrier', model: 'city-barrier-3d' }],
  [/\b(rail|rails|railway|railroad|train tracks)\b/, { image: 'city-rail-track', model: 'city-rail-track-3d' }],
  // Snake (grid pieces; the head and tail face +X in sprites, +Z as models)
  [/\b(snake tail|tail segment|tail end)\b/, { image: 'snake-tail', model: 'snake-tail-3d' }],
  [/\b(snake body|snake segment|snake segments|body segment|body segments|snake part)\b/, { image: 'snake-body', model: 'snake-body-3d' }],
  [/\b(snake|snakes|snake head|serpent)\b/, { image: 'snake-head', model: 'snake-head-3d' }],
];

/** Keyword (whole word, lower case, singular) → library id (animated sprite, image, or 3D model). */
const ART_WORDS: Array<[RegExp, { sprite?: string; image?: string; model?: string }]> = [
  ...FRUIT_WORDS,
  ...GAME_WORDS,
  // Sea pack (Blender): colour words pick the matching fish.
  [/\b(gold|golden)\s*fish\b|\bgoldfish\b/, { sprite: 'sea-fish-gold', model: 'sea-fish-gold-3d' }],
  [/\b(blue)\s*fish\b/, { sprite: 'sea-fish-blue', model: 'sea-fish-blue-3d' }],
  [/\b(green)\s*fish\b/, { sprite: 'sea-fish-green', model: 'sea-fish-green-3d' }],
  [/\b(purple|pink)\s*fish\b/, { sprite: 'sea-fish-purple', model: 'sea-fish-purple-3d' }],
  [/\b(red)\s*fish\b/, { sprite: 'sea-fish-red', model: 'sea-fish-red-3d' }],
  [/\b(shark|sharks)\b/, { sprite: 'sea-shark', model: 'sea-shark-3d' }],
  [/\b(jellyfish|jelly fish|jellies)\b/, { sprite: 'sea-jellyfish', model: 'sea-jellyfish-3d' }],
  [/\b(octopus|squid)\b/, { sprite: 'sea-octopus', model: 'sea-octopus-3d' }],
  [/\b(crab|crabs|lobster)\b/, { sprite: 'sea-crab', model: 'sea-crab-3d' }],
  [/\b(turtle|turtles|tortoise)\b/, { sprite: 'sea-turtle', model: 'sea-turtle-3d' }],
  [/\b(fish|fishes|minnow|guppy|catch)\b/, { sprite: 'sea-fish-orange', model: 'sea-fish-orange-3d' }],
  [/\b(boat|rowboat|canoe|dinghy)\b/, { image: 'sea-boat', model: 'sea-boat-3d' }],
  [/\b(hook|lure)\b/, { image: 'sea-hook', model: 'sea-hook-3d' }],
  [/\b(seaweed|kelp|algae)\b/, { sprite: 'sea-seaweed', model: 'sea-seaweed-3d' }],
  // Vehicles (Blender)
  [/\b(police|cop car|patrol car)\b/, { sprite: 'veh-police', model: 'veh-police-3d' }],
  [/\b(taxi|cab)\b/, { sprite: 'veh-taxi', model: 'veh-taxi-3d' }],
  [/\b(race car|racecar|racer|formula)\b/, { sprite: 'veh-race-car', model: 'veh-race-car-3d' }],
  [/\b(blue car)\b/, { sprite: 'veh-car-blue', model: 'veh-car-blue-3d' }],
  [/\b(car|cars|automobile|traffic)\b/, { sprite: 'veh-car-red', model: 'veh-car-red-3d' }],
  [/\b(truck|lorry|van)\b/, { sprite: 'veh-truck', model: 'veh-truck-3d' }],
  [/\b(bus|school bus)\b/, { sprite: 'veh-bus', model: 'veh-bus-3d' }],
  [/\b(airplane|aeroplane|aircraft|jet|airliner)\b/, { sprite: 'veh-plane', model: 'veh-plane-3d' }],
  [/\b(helicopter|chopper)\b/, { sprite: 'veh-helicopter', model: 'veh-helicopter-3d' }],
  [/\b(train|locomotive)\b/, { sprite: 'veh-train', model: 'veh-train-3d' }],
  [/\b(tractor)\b/, { sprite: 'farm-tractor', model: 'farm-tractor-3d' }],
  // Food (Blender)
  [/\b(burger|hamburger|cheeseburger)\b/, { image: 'food-burger', model: 'food-burger-3d' }],
  [/\b(pizza)\b/, { image: 'food-pizza', model: 'food-pizza-3d' }],
  [/\b(cake|birthday cake)\b/, { image: 'food-cake', model: 'food-cake-3d' }],
  [/\b(ice ?cream|gelato|sundae)\b/, { image: 'food-icecream', model: 'food-icecream-3d' }],
  [/\b(donut|doughnut)\b/, { image: 'food-donut', model: 'food-donut-3d' }],
  [/\b(carrot|carrots)\b/, { image: 'food-carrot', model: 'food-carrot-3d' }],
  [/\b(cookie|cookies|biscuit)\b/, { image: 'food-cookie', model: 'food-cookie-3d' }],
  [/\b(watermelon|melon)\b/, { image: 'food-watermelon', model: 'food-watermelon-3d' }],
  // Farm & animals (Blender)
  [/\b(cow|cows|cattle|bull)\b/, { sprite: 'farm-cow', model: 'farm-cow-3d' }],
  [/\b(pig|pigs|piglet|hog)\b/, { sprite: 'farm-pig', model: 'farm-pig-3d' }],
  [/\b(chicken|chickens|hen|hens|rooster|chick)\b/, { sprite: 'farm-chicken', model: 'farm-chicken-3d' }],
  [/\b(sheep|lamb|lambs)\b/, { sprite: 'farm-sheep', model: 'farm-sheep-3d' }],
  [/\b(dog|dogs|puppy|pup)\b/, { sprite: 'pet-dog', model: 'pet-dog-3d' }],
  [/\b(cat|cats|kitten|kitty)\b/, { sprite: 'pet-cat', model: 'pet-cat-3d' }],
  [/\b(rabbit|rabbits|bunny|bunnies|hare)\b/, { sprite: 'pet-rabbit', model: 'pet-rabbit-3d' }],
  [/\b(duck|ducks|duckling|goose)\b/, { sprite: 'farm-duck', model: 'farm-duck-3d' }],
  [/\b(frog|frogs|toad)\b/, { sprite: 'pet-frog', model: 'pet-frog-3d' }],
  [/\b(barn|stable|farmhouse)\b/, { image: 'farm-barn', model: 'farm-barn-3d' }],
  [/\b(fence|fences)\b/, { image: 'farm-fence', model: 'farm-fence-3d' }],
  [/\b(hay|haystack|hay bale|straw)\b/, { image: 'farm-hay', model: 'farm-hay-3d' }],
  [/\b(sprout|seedling|seed|seeds)\b/, { image: 'farm-crop-sprout', model: 'farm-crop-sprout-3d' }],
  [/\b(ripe|harvest|tomato plant|fruit plant)\b/, { image: 'farm-crop-ripe', model: 'farm-crop-ripe-3d' }],
  [/\b(crop|crops|plant|plants|veggie plant)\b/, { image: 'farm-crop-young', model: 'farm-crop-young-3d' }],
  [/\b(watering can)\b/, { image: 'farm-watering-can', model: 'farm-watering-can-3d' }],
  // Sports (Blender)
  [/\b(football|soccer ball|soccer)\b/, { sprite: 'sport-football', model: 'sport-football-3d' }],
  [/\b(basketball)\b/, { sprite: 'sport-basketball', model: 'sport-basketball-3d' }],
  [/\b(tennis ball)\b/, { sprite: 'sport-tennis-ball', model: 'sport-tennis-ball-3d' }],
  [/\b(ball|balls|beach ball|bouncy ball)\b/, { sprite: 'sport-beach-ball', model: 'sport-beach-ball-3d' }],
  [/\b(goal|goalpost|goal post|net)\b/, { image: 'sport-goal', model: 'sport-goal-3d' }],
  [/\b(hoop|basketball hoop)\b/, { image: 'sport-hoop', model: 'sport-hoop-3d' }],
  [/\b(traffic cone|cones|pylon)\b/, { image: 'sport-cone', model: 'sport-cone-3d' }],
  [/\b(medal|medals)\b/, { image: 'sport-medal', model: 'sport-medal-3d' }],
  [/\b(coin|coins|money|gold coin)\b/, { sprite: 'coin', model: 'lib:coin' }],
  [/\b(gem|gems|diamond|jewel|crystal)\b/, { sprite: 'gem', image: 'items-crystal', model: 'crystals' }],
  [/\b(ruby)\b/, { image: 'items-ruby' }],
  [/\b(emerald)\b/, { image: 'items-emerald' }],
  [/\b(heart|hearts|life|lives)\b/, { image: 'items-heart' }],
  [/\b(star|stars)\b/, { image: 'items-star' }],
  [/\b(key|keys)\b/, { image: 'items-key' }],
  [/\b(potion|elixir)\b/, { image: 'items-potion' }],
  [/\b(shield)\b/, { image: 'items-shield' }],
  [/\b(sword|blade)\b/, { image: 'items-sword' }],
  [/\b(bomb|bombs|mine)\b/, { image: 'items-bomb' }],
  [/\b(chest|treasure)\b/, { image: 'items-small-chest', model: 'chest' }],
  [/\b(apple|apples|fruit|fruits|tomato|tomatoes|veggie|vegetable)\b/, { image: 'items-apple', model: 'fruit-apple-3d' }],
  [/\b(mushroom|mushrooms|toadstool)\b/, { image: 'items-mushroom', model: 'mushroom' }],
  [/\b(lightning|bolt|thunder|power ?up|powerup|boost)\b/, { image: 'items-lightning' }],
  [/\b(clock|timer|hourglass)\b/, { image: 'items-clock' }],
  [/\b(magnet)\b/, { image: 'items-magnet' }],
  [/\b(slime|blob enemy|jelly)\b/, { sprite: 'slime' }],
  [/\b(bat|bats)\b/, { sprite: 'bat' }],
  [/\b(bee|bees|wasp|insect|bug|bugs)\b/, { sprite: 'bee' }],
  [/\b(explosion|boom|blast)\b/, { sprite: 'explosion' }],
  [/\b(hero|player|runner|kid|adventurer)\b/, { sprite: 'hero', model: 'hero-rigged' }],
  [/\b(spaceship|ship|rocket|starship)\b/, { image: 'space-player-ship' }],
  [/\b(ufo|saucer|alien)\b/, { image: 'space-alien-saucer' }],
  [/\b(drone)\b/, { image: 'space-enemy-drone' }],
  [/\b(boss ship|mothership)\b/, { image: 'space-boss-ship' }],
  [/\b(asteroid|meteor|rock|rocks|boulder)\b/, { image: 'space-big-asteroid', model: 'boulder' }],
  [/\b(laser|bullet|shot)\b/, { image: 'space-blue-laser' }],
  [/\b(missile)\b/, { image: 'space-missile' }],
  [/\b(fuel)\b/, { image: 'space-fuel-can' }],
  [/\b(spike|spikes|thorn|thorns)\b/, { image: 'tiles-spikes' }],
  [/\b(crate|box|boxes)\b/, { image: 'tiles-crate', model: 'crate' }],
  [/\b(tile|tiles|block|blocks|piece|pieces)\b/, { image: 'art-block-tile' }],
  [/\b(barrel|barrels)\b/, { model: 'barrel' }],
  [/\b(spring|trampoline|bouncer)\b/, { image: 'tiles-spring' }],
  [/\b(ladder)\b/, { image: 'tiles-ladder' }],
  [/\b(door|exit)\b/, { image: 'tiles-door' }],
  [/\b(flag|goal|finish)\b/, { image: 'tiles-goal-flag' }],
  [/\b(sign|signpost)\b/, { image: 'tiles-sign', model: 'signpost' }],
  [/\b(cloud|clouds)\b/, { image: 'art-cloud' }],
  [/\b(trophy|cup)\b/, { image: 'interface-trophy-badge', model: 'trophy' }],
  [/\b(tree|trees)\b/, { model: 'tree' }],
  [/\b(cactus)\b/, { model: 'cactus' }],
  [/\b(lock|padlock)\b/, { image: 'interface-lock' }],
];

/** Words that mark a plain shape (walls, floors, UI blocks) — never replaced with art. */
const KEEP_SHAPE = /\b(floor|ground|wall|walls|platform|ceiling|border|edge|lane|road|track|net|line|bar|panel|frame|backdrop|sky|sea|water|ocean|zone|area|trigger|marker|spawn|point|camera|light|shadow|hitbox|collider|board|grid|cell|tile row)\b/;

/**
 * Helper objects by name (a spawner, a launch point, a lane marker, a waypoint, a trigger zone): they hold
 * behaviours or mark places, so they never get art even when the name also says what they make
 * ("Coin spawner", "Ball launcher", "Fish spawn point").
 */
const HELPER = /\b(launcher|launchers|spawner|spawners|spawn|spawns|spawnpoint|point|points|marker|markers|zone|zones|trigger|triggers|area|areas|path|paths|waypoint|waypoints|lane|lanes|camera|cam|emitter|generator|anchor|pivot|holder|controller|manager|director)\b/;

function words(...texts: Array<string | undefined>): string {
  // FishGold / goldFish → fish gold / gold fish; Coin1 → coin 1
  return texts.filter(Boolean).join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([a-zA-Z])(\d)/g, '$1 $2').toLowerCase().replace(/[_-]+/g, ' ').replace(/[^a-z0-9 ]+/g, ' ');
}

/** True for a helper object's name (spawner, launcher, marker, zone, waypoint, lane, camera...). */
export function isHelperName(name: string): boolean { return HELPER.test(words(name)); }

/** Pieces of a thing built from shapes (a fish's tail, a bird's wing): never art on their own. */
export const PART_WORDS = /\b(tail|tails|eye|eyes|pupil|fin|fins|mouth|wing|wings|leg|legs|arm|arms|head|beak|nose|ear|ears|shadow|part|piece of|tentacle|tentacles|stripe|stripes|spot|spots|shine|highlight|outline|wheel|wheels|window|windows)\b/;

/** Library art that fits an object's name and tags, or null. */
export function artFor(name: string, tags: string[] = [], prefer: 'sprite' | 'model' = 'sprite'): { kind: 'anim' | 'image' | 'model'; id: string } | null {
  const w = words(name, ...tags);
  // A snake's head / tail are whole grid pieces with their own art, not parts of a shape-built thing.
  if (!w.trim() || KEEP_SHAPE.test(w) || (PART_WORDS.test(w) && !/\bsnake\b/.test(w)) || isHelperName(name)) return null;
  for (const [re, art] of ART_WORDS) {
    if (!re.test(w)) continue;
    if (prefer === 'model') { if (art.model && !art.model.startsWith('lib:')) return { kind: 'model', id: art.model }; continue; }
    if (art.sprite) return { kind: 'anim', id: art.sprite };
    if (art.image) return { kind: 'image', id: art.image };
  }
  return null;
}

/** A background picture that suits the game (by its title, description and scene words), or null. */
export function backgroundFor(text: string): string | null {
  const w = words(text);
  if (/\b(sea|ocean|underwater|fish|fishing|reef|diver|diving|submarine|shark|coral|aquarium)\b/.test(w)) return 'bg-underwater';
  if (/\b(space|star ?ship|galaxy|planet|alien|asteroid|rocket|cosmic|orbit|ufo)\b/.test(w)) return 'bg-space';
  if (/\b(forest|jungle|woods|farm|farming|garden|nature|camp|tree|animal|bunny|rabbit|fox|plant|harvest|crop|crops|field|sprout|seed|patch|meadow)\b/.test(w)) return 'bg-forest';
  if (/\b(neon|night|city|disco|party|club|cyber|arcade)\b/.test(w)) return 'bg-night-blocks';
  if (/\b(sky|cloud|fly|flying|bird|balloon|jump|runner|platform)\b/.test(w)) return 'bg-sky';
  return null;
}
