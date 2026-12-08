import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../src/runtime/physics';
import { benchLevel } from './helpers/physics-level';

function timeSteps(w: PhysicsWorld, steps: number) {
  for (let i = 0; i < 30; i++) w.step(1 / 60); // warm up
  const t0 = performance.now();
  for (let i = 0; i < steps; i++) w.step(1 / 60);
  return (performance.now() - t0) / steps;
}

describe('physics broadphase', () => {
  it('300 bodies: sort-and-sweep vs every pair (ms per step, printed)', () => {
    const all = new PhysicsWorld(); all.broadphase = false; benchLevel(all);
    const sap = new PhysicsWorld(); benchLevel(sap);
    const msAll = timeSteps(all, 300), msSap = timeSteps(sap, 300);
    console.log(`[bench] 300 bodies: every pair ${msAll.toFixed(3)} ms/step (${all.lastPairChecks} pair checks), sort-and-sweep ${msSap.toFixed(3)} ms/step (${sap.lastPairChecks} pair checks)`);
    expect(sap.lastPairChecks).toBeLessThan(all.lastPairChecks / 20);
  });
});
