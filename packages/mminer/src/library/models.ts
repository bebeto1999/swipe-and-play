/**
 * Procedural props: built from primitives with newObject, so they add 0 bytes to an export.
 * `make(at)` returns the objects to add: the first is the root (a group or the single primitive),
 * children carry `parent = root.id` and local positions. `at` is the floor contact point.
 */
import type { BodyType, ColliderShape, PrimitiveShape, SceneObject, Vec3 } from '../core/schema';
import { defaultPhysics, newBehaviour, newObject } from '../core/defaults';

export interface LibraryModel {
  id: string;
  name: string;
  /** Set label: Nature, Props, Build, Play. */
  set: string;
  blurb: string;
  make(at?: Vec3): SceneObject[];
}

interface PrimOpts {
  body?: BodyType; collider?: ColliderShape; radius?: number; rotation?: Vec3;
  gloss?: number; metalness?: number; emissive?: string; opacity?: number; castShadows?: boolean;
  tags?: string[]; about?: string;
}

function prim(name: string, shape: PrimitiveShape, pos: Vec3, scale: Vec3, color: string, o: PrimOpts = {}): SceneObject {
  const p = newObject('primitive', name, pos);
  p.scale = scale;
  if (o.rotation) p.rotation = o.rotation;
  p.render = {
    primitive: shape,
    material: {
      color,
      ...(o.gloss !== undefined ? { gloss: o.gloss } : {}),
      ...(o.metalness !== undefined ? { metalness: o.metalness } : {}),
      ...(o.emissive ? { emissive: o.emissive } : {}),
      ...(o.opacity !== undefined ? { opacity: o.opacity } : {}),
    },
    castShadows: o.castShadows ?? shape !== 'plane',
    receiveShadows: true,
  };
  p.physics = defaultPhysics(o.body ?? 'none', o.collider ?? (shape === 'sphere' ? 'sphere' : 'box'));
  if (o.radius !== undefined) p.physics.radius = o.radius;
  if (o.tags) p.tags = o.tags;
  if (o.about) p.about = o.about;
  return p;
}

function group(name: string, at: Vec3, about: string, children: SceneObject[], tags: string[] = []): SceneObject[] {
  const g = newObject('group', name, at);
  g.about = about;
  g.tags = tags;
  for (const c of children) c.parent = g.id;
  return [g, ...children];
}

const up = (at: Vec3, dy: number): Vec3 => [at[0], at[1] + dy, at[2]];

const WOOD = '#8A5A2B', DARK_WOOD = '#5E3A1E', LEAF = '#3E8E5A', LEAF_LIGHT = '#58A77D', STONE = '#7C8491', METAL = '#3A3F4A', LIGHT_METAL = '#A6ACB8', AMBER = '#F2B33D';

export const MODELS: LibraryModel[] = [
  {
    id: 'tree', name: 'Tree', set: 'Nature', blurb: 'A trunk and two leafy balls. The trunk blocks.',
    make: (at = [0, 0, 0]) => group('Tree', at, 'a tree', [
      prim('Trunk', 'cylinder', [0, 0.9, 0], [0.36, 1.8, 0.36], WOOD, { body: 'static', gloss: 0.2 }),
      prim('Leaves', 'sphere', [0, 2.3, 0], [2.0, 1.8, 2.0], LEAF, { gloss: 0.15 }),
      prim('Top leaves', 'sphere', [0.2, 3.2, -0.1], [1.3, 1.2, 1.3], LEAF_LIGHT, { gloss: 0.15 }),
    ]),
  },
  {
    id: 'bush', name: 'Bush', set: 'Nature', blurb: 'A round bush. Blocks the way.',
    make: (at = [0, 0, 0]) => group('Bush', at, 'a bush', [
      prim('Bush body', 'sphere', [0, 0.45, 0], [1.3, 0.9, 1.2], LEAF, { body: 'static', collider: 'box', gloss: 0.15 }),
      prim('Bush side', 'sphere', [0.5, 0.35, 0.3], [0.8, 0.7, 0.8], LEAF_LIGHT, { gloss: 0.15 }),
    ]),
  },
  {
    id: 'rock', name: 'Rock', set: 'Nature', blurb: 'A grey rock. Solid.',
    make: (at = [0, 0, 0]) => [prim('Rock', 'sphere', up(at, 0.32), [1.1, 0.75, 0.95], STONE, { body: 'static', collider: 'box', gloss: 0.1, rotation: [0, 25, 0] })],
  },
  {
    id: 'crate', name: 'Crate', set: 'Props', blurb: 'A one-metre wooden box.',
    make: (at = [0, 0, 0]) => [prim('Crate', 'box', up(at, 0.5), [1, 1, 1], '#B07A3F', { body: 'static', tags: ['crate'], gloss: 0.25 })],
  },
  {
    id: 'barrel', name: 'Barrel', set: 'Props', blurb: 'A wooden barrel with metal bands.',
    make: (at = [0, 0, 0]) => group('Barrel', at, 'a barrel', [
      prim('Barrel body', 'cylinder', [0, 0.5, 0], [0.8, 1.0, 0.8], WOOD, { body: 'static', gloss: 0.3 }),
      prim('Band top', 'cylinder', [0, 0.82, 0], [0.84, 0.08, 0.84], METAL, { metalness: 0.6, gloss: 0.6 }),
      prim('Band bottom', 'cylinder', [0, 0.18, 0], [0.84, 0.08, 0.84], METAL, { metalness: 0.6, gloss: 0.6 }),
    ]),
  },
  {
    id: 'wall', name: 'Wall segment', set: 'Build', blurb: 'Four metres of wall, two high. Blocks.',
    make: (at = [0, 0, 0]) => [prim('Wall', 'box', up(at, 1), [4, 2, 0.3], '#9AA3AF', { body: 'static', gloss: 0.2 })],
  },
  {
    id: 'ramp', name: 'Ramp', set: 'Build', blurb: 'A tilted slab to run up.',
    make: (at = [0, 0, 0]) => [prim('Ramp', 'box', up(at, 0.5), [3, 0.2, 4], '#8E8E8E', { body: 'static', rotation: [-15, 0, 0], gloss: 0.2, about: 'a ramp sloping up towards -z' })],
  },
  {
    id: 'platform', name: 'Platform', set: 'Build', blurb: 'A floating slab to stand on.',
    make: (at = [0, 0, 0]) => [prim('Platform', 'box', up(at, 1.5), [3, 0.3, 1.4], LEAF_LIGHT, { body: 'static', tags: ['platform'], gloss: 0.2 })],
  },
  {
    id: 'fence', name: 'Fence', set: 'Build', blurb: 'Three posts and two rails.',
    make: (at = [0, 0, 0]) => group('Fence', at, 'a fence', [
      prim('Post left', 'box', [-1.5, 0.55, 0], [0.12, 1.1, 0.12], DARK_WOOD, { body: 'static' }),
      prim('Post middle', 'box', [0, 0.55, 0], [0.12, 1.1, 0.12], DARK_WOOD, { body: 'static' }),
      prim('Post right', 'box', [1.5, 0.55, 0], [0.12, 1.1, 0.12], DARK_WOOD, { body: 'static' }),
      prim('Rail top', 'box', [0, 0.9, 0], [3.2, 0.1, 0.06], WOOD, { body: 'static' }),
      prim('Rail low', 'box', [0, 0.45, 0], [3.2, 0.1, 0.06], WOOD),
    ]),
  },
  {
    id: 'coin', name: 'Coin', set: 'Play', blurb: 'Spins on the spot. A trigger tagged coin: rules can collect it.',
    make: (at = [0, 0, 0]) => {
      const c = prim('Coin', 'cylinder', up(at, 0.9), [0.6, 0.08, 0.6], AMBER, { body: 'trigger', collider: 'sphere', radius: 0.35, rotation: [90, 0, 0], metalness: 0.8, gloss: 0.8, emissive: '#5C4310', tags: ['coin'], about: 'a coin the player collects' });
      c.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 120, axis: 'y' }), newBehaviour('builtin', 'bob', 'Hover', { height: 0.12, speed: 1.2 })];
      return [c];
    },
  },
  {
    id: 'flag', name: 'Flag', set: 'Props', blurb: 'A pole with a red flag. Good as a goal or a checkpoint.',
    make: (at = [0, 0, 0]) => group('Flag', at, 'a flag on a pole', [
      prim('Pole', 'cylinder', [0, 1.5, 0], [0.08, 3.0, 0.08], LIGHT_METAL, { body: 'static', metalness: 0.7, gloss: 0.7 }),
      prim('Cloth', 'box', [0.62, 2.6, 0], [1.2, 0.7, 0.03], '#E05A5A', { gloss: 0.2 }),
      prim('Pole top', 'sphere', [0, 3.08, 0], [0.16, 0.16, 0.16], AMBER, { metalness: 0.8, gloss: 0.8 }),
    ], ['flag']),
  },
  {
    id: 'lamp', name: 'Lamp post', set: 'Props', blurb: 'A street lamp with its own light.',
    make: (at = [0, 0, 0]) => {
      const light = newObject('light', 'Lamp light', [0, 0, 0]);
      light.position = [0, 3.05, 0];
      light.light = { type: 'point', color: '#FFD27A', intensity: 2.5, shadows: false, range: 9 };
      return group('Lamp post', at, 'a lamp post', [
        prim('Lamp pole', 'cylinder', [0, 1.6, 0], [0.12, 3.2, 0.12], METAL, { body: 'static', metalness: 0.5, gloss: 0.5 }),
        prim('Lamp head', 'box', [0, 3.35, 0], [0.5, 0.25, 0.5], METAL, { metalness: 0.5, gloss: 0.5 }),
        prim('Lamp glass', 'box', [0, 3.2, 0], [0.4, 0.12, 0.4], '#FFF4D6', { emissive: '#FFD27A', gloss: 0.9, castShadows: false }),
        light,
      ]);
    },
  },
  {
    id: 'bench', name: 'Bench', set: 'Props', blurb: 'A park bench. Characters can sit on it.',
    make: (at = [0, 0, 0]) => group('Bench', at, 'a bench', [
      prim('Seat', 'box', [0, 0.45, 0], [1.8, 0.1, 0.5], '#A5703C', { body: 'static', gloss: 0.3 }),
      prim('Back rest', 'box', [0, 0.78, -0.22], [1.8, 0.5, 0.08], '#A5703C', { body: 'static', gloss: 0.3 }),
      prim('Leg left', 'box', [-0.8, 0.22, 0], [0.1, 0.45, 0.5], METAL, { metalness: 0.5 }),
      prim('Leg right', 'box', [0.8, 0.22, 0], [0.1, 0.45, 0.5], METAL, { metalness: 0.5 }),
    ], ['bench']),
  },
  {
    id: 'hoop', name: 'Hoop', set: 'Play', blurb: 'A ring on a pole with a trigger zone tagged goal.',
    make: (at = [0, 0, 0]) => group('Hoop', at, 'a hoop to throw through', [
      prim('Hoop pole', 'cylinder', [0, 1.25, -0.75], [0.1, 2.5, 0.1], METAL, { body: 'static', metalness: 0.5, gloss: 0.5 }),
      prim('Ring', 'torus', [0, 2.5, 0], [1.3, 1.3, 1.3], AMBER, { rotation: [90, 0, 0], metalness: 0.8, gloss: 0.8 }),
      prim('Goal zone', 'box', [0, 2.5, 0], [0.9, 0.9, 0.3], LEAF_LIGHT, { body: 'trigger', opacity: 0.18, castShadows: false, tags: ['goal'], about: 'the zone inside the hoop' }),
    ], ['hoop']),
  },
  {
    id: 'goal', name: 'Goal', set: 'Play', blurb: 'Two posts, a crossbar and a trigger zone tagged goal.',
    make: (at = [0, 0, 0]) => group('Goal', at, 'a football goal', [
      prim('Post left', 'cylinder', [-1.5, 1.0, 0], [0.1, 2.0, 0.1], '#F2F3F5', { body: 'static', gloss: 0.5 }),
      prim('Post right', 'cylinder', [1.5, 1.0, 0], [0.1, 2.0, 0.1], '#F2F3F5', { body: 'static', gloss: 0.5 }),
      prim('Crossbar', 'box', [0, 2.0, 0], [3.1, 0.1, 0.1], '#F2F3F5', { body: 'static', gloss: 0.5 }),
      prim('Goal zone', 'box', [0, 1.0, -0.4], [2.9, 1.9, 0.7], LEAF_LIGHT, { body: 'trigger', opacity: 0.18, castShadows: false, tags: ['goal'], about: 'the inside of the goal' }),
    ], ['goal']),
  },
];

export function libraryModel(id: string): LibraryModel | undefined {
  return MODELS.find((m) => m.id === id);
}
