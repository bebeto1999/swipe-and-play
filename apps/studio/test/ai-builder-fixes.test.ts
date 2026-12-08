/**
 * Builder fixes after the AI game review: settings clamped to the catalogue, booleans coerced,
 * character and model sizes in metres, colours on library models, attached objects keep their world
 * place, round primitives get a fitting collider, setSpeedScale freeze / compounding, helper objects
 * never get art.
 */
import { describe, expect, it } from 'vitest';
import * as pc from 'playcanvas';
import { behaviour, buildProjectFromPlan, planObject, planRule, planScene, step, type GamePlan, type PlanObject, type PlanRule } from '@/ai/game-plan';
import { artFor, isHelperName } from '@/ai/auto-art';
import { PACK_MODELS } from '@sap/mminer/library/pack';
import type { SceneObject } from '@sap/mminer/core/schema';

function plan3d(objects: PlanObject[], rules: PlanRule[] = [], mode: '2d' | '3d' = '3d'): GamePlan {
  return {
    title: 'Fix test', pitch: '', howToPlay: [], mode, ui: { theme: 'clean', primary: null, accent: null },
    variables: [{ name: 'score', value: 0, saved: false }], screens: [],
    scenes: [planScene('Play', 'play', { look: mode === '3d' ? 'sunny' : 'flat', floor: true, objects, rules })],
    scripts: [], notes: [],
  };
}
const build = (objects: PlanObject[], rules: PlanRule[] = [], mode: '2d' | '3d' = '3d') => {
  const r = buildProjectFromPlan(plan3d(objects, rules, mode));
  const scene = r.project.scenes[0];
  return { ...r, scene, obj: (n: string) => scene.objects.find((o) => o.name === n)! };
};

describe('settings and actions stay inside the catalogue', () => {
  it('clamps built-in settings, coerces booleans and reports each repair', () => {
    const { obj, fixes } = build([
      planObject('Maker', 'marker', { behaviours: [behaviour('spawner', { template: 'Rock', every: 0, jitter: 3, max: 5000 })] }),
      planObject('Rock', 'primitive', { visible: false }),
      planObject('Hero', 'primitive', { behaviours: [behaviour('mover', { run: 99, stayOnOwnHalf: 'no' }), behaviour('follow', { lookAt: 'yes' })] }),
    ]);
    const sp = obj('Maker').behaviours.find((b) => b.ref === 'spawner')!.settings;
    expect(sp.every).toBe(0.1);
    expect(sp.jitter).toBe(1);
    expect(sp.max).toBe(200);
    const mv = obj('Hero').behaviours.find((b) => b.ref === 'mover')!.settings;
    expect(mv.run).toBe(20);
    expect(mv.stayOnOwnHalf).toBe(false);
    expect(obj('Hero').behaviours.find((b) => b.ref === 'follow')!.settings.lookAt).toBe(true);
    expect(fixes.filter((f) => /outside/.test(f)).length).toBeGreaterThanOrEqual(4);
  });

  it('clamps rule numbers', () => {
    const { scene } = build([planObject('Hero', 'primitive')], [
      planRule('Tick', [step('every', { seconds: 0 })], [step('vibrate', { ms: 5000 }), step('shake', { strength: -1, seconds: 9 })]),
    ]);
    const r = scene.rules[0];
    expect(r.when[0].params.seconds).toBe(0.05);
    expect(r.then[0].params.ms).toBe(1000);
    expect(r.then[1].params.strength).toBe(0.02);
    expect(r.then[1].params.seconds).toBe(3);
  });

  it('setSpeedScale 0 becomes an absolute freeze; absolute keeps its factor', () => {
    const { scene, fixes } = build([planObject('Hero', 'primitive')], [
      planRule('Freeze', [step('tap', { target: '*' })], [step('setSpeedScale', { target: 'Hero', factor: 0 }), step('setSpeedScale', { target: 'Hero', factor: 2, absolute: 'true' }), step('setSpeedScale', { target: 'Hero', factor: 1.2 })]),
    ]);
    const [a, b, c] = scene.rules[0].then;
    expect(a.params).toMatchObject({ factor: 0, absolute: true });
    expect(b.params).toMatchObject({ factor: 2, absolute: true });
    expect(c.params.absolute).toBeUndefined();
    expect(fixes.some((f) => /freeze/.test(f))).toBe(true);
  });

  it('warns when a repeating rule multiplies the speed without a cap', () => {
    const { issues } = build([planObject('Hero', 'primitive')], [
      planRule('Faster', [step('every', { seconds: 5 })], [step('setSpeedScale', { target: 'Hero', factor: 1.1 })]),
      planRule('Gentle', [step('every', { seconds: 12 })], [step('setSpeedScale', { target: 'Hero', factor: 1.05 })]),
      planRule('Capped', [step('every', { seconds: 5 }), step('varCompare', { name: 'score', op: 'lt', value: 10 })], [step('setSpeedScale', { target: 'Hero', factor: 1.1 })]),
    ]);
    const speed = issues.filter((i) => /setSpeedScale multiplies/.test(i));
    expect(speed.length).toBe(1);
    expect(speed[0]).toMatch(/Faster/);
  });
});

describe('sizes in metres', () => {
  it('character size[1] is the height; a uniform 1 is a scale of 1.75 m', () => {
    const { obj } = build([
      planObject('Adult', 'character', { asset: 'player', size: [1, 1, 1] }),
      planObject('Kid', 'character', { asset: 'player', size: [1.2, 1.2, 1.2] }),
      planObject('Tall', 'character', { asset: 'player', size: [0.5, 1.9, 0.5] }),
      planObject('Plain', 'character', { asset: 'player', size: [0, 0, 0] }),
    ]);
    expect(obj('Adult').character!.height).toBe(1.75);
    expect(obj('Kid').character!.height).toBe(1.2);
    expect(obj('Tall').character!.height).toBe(1.9);
    expect(obj('Plain').character!.height).toBe(1.75);
  });

  it('library models: natural height by default, raw scales become metres, colour reaches the material', () => {
    const train = PACK_MODELS.find((m) => m.id === 'veh-train-3d')!;
    const crate = PACK_MODELS.find((m) => m.id === 'crate')!;
    const { obj, project } = build([
      planObject('Train', 'model', { asset: train.id, size: [0, 0, 0] }),
      planObject('Small train', 'model', { asset: train.id, size: [0.5, 0.5, 0.5] }),
      planObject('Big crate', 'model', { asset: crate.id, size: [2, 2, 2], color: '#FF0000' }),
    ]);
    const heightOf = (o: SceneObject) => {
      const m = PACK_MODELS.find((x) => project.assets.find((a) => a.id === o.render!.asset)?.meta.pack === x.id || project.assets.find((a) => a.id === o.render!.asset)?.name === x.name)!;
      return o.scale[1] * (m.bounds?.size[1] ?? m.height);
    };
    expect(heightOf(obj('Train'))).toBeCloseTo(train.height, 2);
    expect(heightOf(obj('Small train'))).toBeCloseTo(0.5 * train.height, 1);
    expect(heightOf(obj('Big crate'))).toBeCloseTo(2, 2);
    expect(obj('Big crate').render!.material!.color).toBe('#FF0000');
  });

  it('auto art from a coloured shape does not tint the picture', () => {
    const { obj } = build([planObject('Coin', 'primitive', { color: '#F2B33D' })], [], '2d');
    expect(obj('Coin').sprite?.asset).toBeTruthy();
    expect(obj('Coin').sprite!.color).toBe('#FFFFFF');
  });
});

describe('attached objects keep their world place', () => {
  const worldOf = (scene: { objects: SceneObject[] }, o: SceneObject): pc.Mat4 => {
    const m = new pc.Mat4().setTRS(new pc.Vec3(...o.position), new pc.Quat().setFromEulerAngles(...o.rotation), new pc.Vec3(...o.scale));
    const par = o.parent ? scene.objects.find((x) => x.id === o.parent) : null;
    return par ? new pc.Mat4().mul2(worldOf(scene, par), m) : m;
  };

  it('converts a world position under a scaled, turned parent', () => {
    const { scene, obj } = build([
      planObject('Island', 'primitive', { shape: 'cylinder', position: [4, 3, -18], size: [3, 0.6, 3], rotation: [0, 30, 0] }),
      planObject('Rock', 'primitive', { shape: 'cone', position: [4, 1.5, -18], size: [2.6, 2.4, 2.6], rotation: [180, 0, 0], parent: 'Island' }),
      planObject('Flag', 'primitive', { position: [5, 4, -18], size: [0.1, 1, 0.1], parent: 'Rock' }),
    ]);
    const rock = obj('Rock');
    expect(rock.parent).toBe(obj('Island').id);
    const t = worldOf(scene, rock).getTranslation();
    expect([t.x, t.y, t.z].map((v) => Math.round(v * 100) / 100)).toEqual([4, 1.5, -18]);
    const s = worldOf(scene, rock).getScale();
    expect(s.y).toBeCloseTo(2.4, 2);
    const f = worldOf(scene, obj('Flag')).getTranslation();
    expect([f.x, f.y, f.z].map((v) => Math.round(v * 100) / 100)).toEqual([5, 4, -18]);
  });

  it('keeps a small offset next to a far parent as local', () => {
    const { obj } = build([
      planObject('Car', 'primitive', { position: [0, 0, 20] }),
      planObject('Flame', 'primitive', { position: [0, 0.3, -1], size: [0.2, 0.2, 0.2], parent: 'Car' }),
    ]);
    expect(obj('Flame').position).toEqual([0, 0.3, -1]);
  });
});

describe('colliders and helpers', () => {
  it('a flat cylinder coin with a sphere collider gets the disc radius', () => {
    const { obj } = build([planObject('Token', 'primitive', { shape: 'cylinder', size: [0.4, 0.05, 0.4], rotation: [90, 0, 0], physics: 'trigger', collider: 'sphere' })]);
    expect(obj('Token').physics!.radius).toBe(0.2);
  });

  it('helper objects never get art; numbered names still do', () => {
    for (const n of ['Coin spawner', 'BallLauncher', 'Fish spawn point', 'Waypoint3', 'Left lane', 'Danger zone', 'Bomb trigger', 'Camera rig', 'Rival path']) {
      expect(isHelperName(n), n).toBe(true);
      expect(artFor(n), n).toBeNull();
      expect(artFor(n, [], 'model'), n).toBeNull();
    }
    expect(artFor('Coin1')?.id).toBe('coin');
    expect(artFor('Crate2', [], 'model')?.id).toBe('crate');
    expect(isHelperName('Coin')).toBe(false);
  });
});
