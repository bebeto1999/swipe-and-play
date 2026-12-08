/**
 * Examples in the "merge" section of the gallery (see SECTIONS in ../types.ts). Each game lives in
 * src/examples/merge/<id>.ts; add it here and it shows up on the Examples screen.
 */
import type { Example } from '../types';
import { fruitDropProject } from '../merge/fruitdrop';
import { tileTrioProject } from '../merge/tiletrio';
import { shelfSortProject } from '../merge/shelfsort';
import { mergeCafeProject } from '../merge/mergecafe';
import { carJamProject } from '../merge/carjam';

export const MERGE_EXAMPLES: Example[] = [
  { id: 'fruitdrop', section: 'merge', name: 'Fruit Drop', blurb: '2D drop and merge: aim fruit over a jar, let them roll and stack, merge twins up to a watermelon before the jar overflows.', mode: '2d', color: '#FF7A45', make: fruitDropProject, category: ['game'], genre: 'Merge' },
  { id: 'tiletrio', section: 'merge', name: 'Tile Trio', blurb: '2D triple tiles: tap uncovered picnic tiles into a seven-slot tray, match three to clear, ten piles with undo, shuffle and back-three boosters.', mode: '2d', color: '#2E8B57', make: tileTrioProject, category: ['game'], genre: 'Triple match' },
  { id: 'shelfsort', section: 'merge', name: 'Shelf Sort', blurb: '2D goods sorting: drag products between little shop shelves, pack away threes, uncover the rows behind and beat closing time over eight shops.', mode: '2d', color: '#C24E7A', make: shelfSortProject, category: ['game'], genre: 'Sort' },
  { id: 'mergecafe', section: 'merge', name: 'Merge Café', blurb: '2D merge and serve: tap generators for café goods, merge twins up their chains, serve animal customers for coins; energy, crates, new chains and a saved café day after day.', mode: '2d', color: '#E76F51', make: mergeCafeProject, category: ['game'], genre: 'Merge' },
  { id: 'carjam', section: 'merge', name: 'Car Jam', blurb: '3D parking puzzle: tap cars to drive them out of a packed car park, but a blocked car bumps and rolls back; ten lots from four cars to two dozen, buses and cones.', mode: '3d', color: '#FF7A1A', make: carJamProject, category: ['game'], genre: 'Puzzle' },
];
