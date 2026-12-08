/**
 * Examples in the "strategy" section of the gallery (see SECTIONS in ../types.ts). Each game lives in
 * src/examples/strategy/<id>.ts; add it here and it shows up on the Examples screen.
 */
import type { Example } from '../types';
import { cardClashProject } from '../strategy/cardclash';
import { kingdomGuardProject } from '../strategy/kingdomguard';
import { popDefenceProject } from '../strategy/popdefence';
import { snowOutpostProject } from '../strategy/snowoutpost';
import { armyMergeProject } from '../strategy/armymerge';

export const STRATEGY_EXAMPLES: Example[] = [
  { id: 'cardclash', section: 'strategy', name: 'Card Clash', blurb: '3D card battler: drag troop and spell cards onto your half, spend elixir, push down both lanes and take the enemy towers in three minutes; six arenas against a smarter bot each time.', mode: '3d', color: '#4C6FFF', make: cardClashProject, category: ['game'], genre: 'Card battle' },
  { id: 'kingdomguard', section: 'strategy', name: 'Kingdom Guard', blurb: '2D tower defence: build and upgrade archer, cannon, mage and barracks towers on a winding road; fast, armoured and flying waves, call waves early for gold, three stars by lives left over eight maps.', mode: '2d', color: '#3FA34D', make: kingdomGuardProject, category: ['game'], genre: 'Tower defence' },
  { id: 'popdefence', section: 'strategy', name: 'Pop Defence', blurb: '2D balloon defence: hedgehogs, cacti, frogs and snowmen pop layered balloons along a track; every pop pays, upgrades make them fiercer, rounds get wilder.', mode: '2d', color: '#FF5C8A', make: popDefenceProject, category: ['game'], genre: 'Tower defence' },
  { id: 'snowoutpost', section: 'strategy', name: 'Snow Outpost', blurb: '2D frozen survival camp: keep the furnace burning, send workers for wood, food and coal, build huts, a sawmill, a coal mine and a fishing lodge, and be warm enough when the cold front hits; survive the days on six maps.', mode: '2d', color: '#5FB7E8', make: snowOutpostProject, category: ['game'], genre: 'Survival' },
  { id: 'armymerge', section: 'strategy', name: 'Army Merge', blurb: '3D merge army: buy soldiers and archers, drag twins together to rank them up, then press Fight and watch both armies clash; win coins and face a stronger army each level.', mode: '3d', color: '#E0533D', make: armyMergeProject, category: ['game'], genre: 'Merge battle' },
];
