/**
 * Examples in the "sim" section of the gallery (see SECTIONS in ../types.ts). Each game lives in
 * src/examples/sim/<id>.ts; add it here and it shows up on the Examples screen.
 */
import type { Example } from '../types';
import { burgerStackProject } from '../sim/burgerstack';
import { cleanShineProject } from '../sim/cleanshine';
import { idleMineProject } from '../sim/idlemine';
import { pizzaRushProject } from '../sim/pizzarush';
import { sunnyFarmProject } from '../sim/sunnyfarm';

export const SIM_EXAMPLES: Example[] = [
  {
    id: 'pizzarush', section: 'sim', name: 'Pizza Rush', mode: '3d', color: '#FF5A36', make: pizzaRushProject, category: ['game'], genre: 'Shop tycoon',
    blurb: '3D pizza shop: drag to walk the chef, carry pizza boxes from the oven to the counter, serve the queue and scoop up the cash, then stand on pads to buy ovens, tables, a helper, a drive-thru and more.',
  },
  {
    id: 'idlemine', section: 'sim', name: 'Idle Mine', mode: '2d', color: '#FFB627', make: idleMineProject, category: ['game'], genre: 'Idle tycoon',
    blurb: '2D idle mine: tap shafts to dig, the lift to haul ore up and the carrier to sell it; upgrade, hire managers, dig five shafts deep and sell the mine for a richer one. Managers earn while you are away.',
  },
  {
    id: 'sunnyfarm', section: 'sim', name: 'Sunny Farm', mode: '2d', color: '#5DBB3F', make: sunnyFarmProject, category: ['game'], genre: 'Farming',
    blurb: '2D real-time farm: swipe seeds over the field and harvest when ripe, feed hens and cows, bake bread to cake and ship orders by truck for coins and XP; crops keep growing while you are away.',
  },
  {
    id: 'burgerstack', section: 'sim', name: 'Burger Stack', mode: '2d', color: '#FF7A3D', make: burgerStackProject, category: ['game'], genre: 'Cooking',
    blurb: '2D burger counter: read the order, tap bins to stack bun, patty, cheese and more, grill patties till brown and serve before patience runs out; tips for speed, ten days and kitchen upgrades.',
  },
  {
    id: 'cleanshine', section: 'sim', name: 'Clean & Shine', mode: '2d', color: '#3FB8E8', make: cleanShineProject, category: ['game'], genre: 'Satisfying',
    blurb: '2D cleaning: rub away mud, grease, rust and grime layer by layer with the hose, sponge, cloth and brush to make cars, boats and trucks shine; twelve jobs against the clock.',
  },
];
