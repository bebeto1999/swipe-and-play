import type { Body, PhysicsWorld } from '../../src/runtime/physics';

export function body(id: string, partial: Partial<Body>): Body {
  return {
    id, type: 'dynamic', shape: 'sphere', pos: [0, 0, 0], half: [0.5, 0.5, 0.5], radius: 0.5, height: 1, vel: [0, 0, 0],
    mass: 1, bounce: 0.3, friction: 0.5, drag: 0, gravityScale: 1, lockZ: false, enabled: true, kinematicVel: [0, 0, 0],
    grounded: false, touching: new Set(), ...partial,
  };
}

/** A level like the one in the report: 260 coin/spike triggers on a 2D plane, 40 movers falling through. */
export function benchLevel(w: PhysicsWorld) {
  w.floorY = 0;
  for (let i = 0; i < 260; i++) {
    const x = (i % 26) * 1.5, y = 1 + Math.floor(i / 26) * 1.5;
    w.add(body(`t${i}`, { type: 'trigger', shape: 'box', pos: [x, y, 0], half: [0.3, 0.3, 0.3] }));
  }
  for (let i = 0; i < 40; i++) {
    w.add(body(`d${i}`, { pos: [(i % 20) * 2 + 0.4, 18 + Math.floor(i / 20) * 2, 0], radius: 0.25, vel: [((i * 7) % 5) - 2, 0, 0], bounce: 0.6, lockZ: true }));
  }
}
