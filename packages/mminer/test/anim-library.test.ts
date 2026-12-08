/**
 * The animation clip library: 500 clips, valid channels and values, seamless loops, and a few
 * readability checks (walks alternate legs with arms in opposition, jumps go up and land, sits
 * bend the knees and lower the hips).
 */
import { describe, expect, it } from 'vitest';
import { CHANNELS, CHANNEL_RANGE, samplePose, type AnimCategory, type AnimClip, type Channel } from '../src/runtime/anim/clip';
import { ANIM_CATEGORIES, ANIM_CATEGORY_ORDER, ANIM_DEFAULTS, ANIM_LIBRARY, animById } from '../src/runtime/anim/library';

const CH = new Set<string>(CHANNELS);
const ENGINE_BUILTINS = ['idle', 'walk', 'run', 'swing', 'smash', 'dive', 'cheer', 'jump', 'hit', 'wave', 'sit', 'rise', 'fall', 'land', 'look-around', 'stretch'];
const TARGETS: Record<AnimCategory, number> = {
  Idle: 40, Walk: 35, Run: 25, 'Jump & fall': 30, Moves: 35, Emotes: 50, Dance: 50, Sports: 45, Fight: 40, 'Work & tools': 25,
  Everyday: 25, Music: 15, Magic: 20, 'Sit & lie': 20, Reactions: 25, 'Swim & fly': 15, Vehicles: 10, Poses: 10,
};

/** Pose at a fraction of the clip (loops: 0..1 exclusive of the end). */
const at = (c: AnimClip, u: number) => samplePose(c, u * c.duration);
const v = (c: AnimClip, u: number, ch: Channel) => at(c, u)[ch] ?? 0;
const samples = (c: AnimClip, n = 30) => Array.from({ length: n }, (_, i) => (c.loop ? i / n : i / (n - 1)));

describe('animation library', () => {
  it('has exactly 500 clips with unique ids and names', () => {
    expect(ANIM_LIBRARY.length).toBe(500);
    expect(new Set(ANIM_LIBRARY.map((c) => c.id)).size).toBe(500);
    expect(new Set(ANIM_LIBRARY.map((c) => c.name.toLowerCase())).size).toBe(500);
  });

  it('never reuses an engine built-in clip name as an id', () => {
    for (const id of ENGINE_BUILTINS) expect(animById(id), id).toBeUndefined();
  });

  it('describes every clip properly', () => {
    for (const c of ANIM_LIBRARY) {
      expect(c.id, c.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(c.name.length, c.id).toBeGreaterThan(2);
      expect(c.about.length, c.id).toBeGreaterThan(20);
      expect(c.about.trim().endsWith('.') || c.about.trim().endsWith('!') || c.about.trim().endsWith('?'), c.id).toBe(true);
      expect(c.tags.length, c.id).toBeGreaterThan(0);
      expect(ANIM_CATEGORY_ORDER, c.id).toContain(c.category);
      expect(c.duration, c.id).toBeGreaterThanOrEqual(0.2);
      expect(c.duration, c.id).toBeLessThanOrEqual(8);
      expect(c.keys.length, c.id).toBeGreaterThan(0);
      if (c.speed !== undefined) expect(c.speed, c.id).toBeGreaterThan(0);
    }
  });

  it('uses only real channels and keeps keys sorted from 0 to 1', () => {
    for (const c of ANIM_LIBRARY) {
      expect(c.keys[0].t, c.id).toBe(0);
      expect(c.keys[c.keys.length - 1].t, c.id).toBe(1);
      for (let i = 1; i < c.keys.length; i++) expect(c.keys[i].t, `${c.id} key ${i}`).toBeGreaterThanOrEqual(c.keys[i - 1].t);
      for (const k of c.keys) for (const ch of Object.keys(k.pose)) expect(CH.has(ch), `${c.id}: ${ch}`).toBe(true);
      for (const w of c.waves ?? []) {
        expect(CH.has(w.ch), `${c.id}: wave ${w.ch}`).toBe(true);
        expect(Number.isFinite(w.amp) && Number.isFinite(w.cycles), c.id).toBe(true);
      }
    }
  });

  it('keeps every sampled value (keys plus waves) finite and inside CHANNEL_RANGE', () => {
    const bad: string[] = [];
    for (const c of ANIM_LIBRARY) {
      const worst = new Map<string, number>();
      for (const u of samples(c, 30)) {
        for (const [ch, val] of Object.entries(at(c, u)) as Array<[Channel, number]>) {
          const [lo, hi] = CHANNEL_RANGE[ch];
          if (!Number.isFinite(val)) bad.push(`${c.id} ${ch} not finite`);
          else if (val < lo - 1e-6 || val > hi + 1e-6) {
            const prev = worst.get(ch);
            if (prev === undefined || Math.abs(val) > Math.abs(prev)) worst.set(ch, val);
          }
        }
      }
      for (const [ch, val] of worst) bad.push(`${c.id} ${ch}=${val.toFixed(2)}`);
      // Wave peaks can fall between the samples: check the bound of key range + |amp| as well.
      for (const ch of new Set((c.waves ?? []).map((w) => w.ch))) {
        const ks = c.keys.map((k) => k.pose[ch] ?? 0);
        let down = 0, up = 0;
        for (const w of (c.waves ?? []).filter((o) => o.ch === ch)) {
          if (!w.abs) { down += Math.abs(w.amp); up += Math.abs(w.amp); } else if (w.amp > 0) up += w.amp; else down -= w.amp;
        }
        const [lo, hi] = CHANNEL_RANGE[ch];
        // Key values between keys stay inside the keys' range unless 'back' overshoots (caught by sampling).
        if (Math.min(...ks) - down < lo - 0.5 || Math.max(...ks) + up > hi + 0.5) bad.push(`${c.id} waves on ${ch} can reach out of range`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('makes loops seamless', () => {
    for (const c of ANIM_LIBRARY.filter((x) => x.loop)) {
      const first = c.keys[0].pose, last = c.keys[c.keys.length - 1].pose;
      for (const ch of new Set([...Object.keys(first), ...Object.keys(last)]) as Set<Channel>) {
        const tol = ch === 'hipsY' || ch === 'hipsX' ? 0.005 : 0.5;
        expect(Math.abs((first[ch] ?? 0) - (last[ch] ?? 0)), `${c.id} ${ch}`).toBeLessThanOrEqual(tol);
      }
      for (const w of c.waves ?? []) {
        const whole = w.abs ? Math.abs(w.cycles * 2 - Math.round(w.cycles * 2)) : Math.abs(w.cycles - Math.round(w.cycles));
        expect(whole, `${c.id} wave ${w.ch} cycles ${w.cycles}`).toBeLessThan(1e-9);
      }
      // And the sampled pose just before the wrap matches the start (a full turn counts as no turn;
      // a last key with 'step' ease is a deliberate beat hit on the loop point, like the robot dance).
      if (c.keys[c.keys.length - 1].ease === 'step') continue;
      const a = at(c, 0), b = at(c, 0.9999);
      for (const ch of Object.keys(a) as Channel[]) {
        const tol = ch === 'hipsY' || ch === 'hipsX' ? 0.01 : 1.5;
        let d = Math.abs((a[ch] ?? 0) - (b[ch] ?? 0));
        if (ch === 'hipsTurn') d = Math.min(d % 360, 360 - (d % 360));
        expect(d, `${c.id} ${ch} wrap`).toBeLessThanOrEqual(tol);
      }
    }
  });

  it('fills every category near its target', () => {
    for (const cat of ANIM_CATEGORY_ORDER) {
      const n = ANIM_CATEGORIES[cat].length;
      expect(n, cat).toBeGreaterThanOrEqual(Math.floor(TARGETS[cat] * 0.75));
      expect(n, cat).toBeLessThanOrEqual(Math.ceil(TARGETS[cat] * 1.25));
    }
    expect(Object.values(ANIM_CATEGORIES).reduce((s, ids) => s + ids.length, 0)).toBe(500);
  });

  it('maps every default to a real clip', () => {
    for (const [k, id] of Object.entries(ANIM_DEFAULTS)) expect(animById(id), `${k} -> ${id}`).toBeDefined();
    expect(animById(ANIM_DEFAULTS.idle)!.loop).toBe(true);
    expect(animById(ANIM_DEFAULTS.walk)!.speed).toBeGreaterThan(0.6);
    expect(animById(ANIM_DEFAULTS.run)!.speed).toBeGreaterThan(animById(ANIM_DEFAULTS.walk)!.speed!);
  });

  it('gives locomotion loops a ground speed', () => {
    for (const c of [...ANIM_CATEGORIES.Walk, ...ANIM_CATEGORIES.Run].map((id) => animById(id)!)) {
      expect(c.loop, c.id).toBe(true);
      expect(c.speed, c.id).toBeGreaterThan(0);
    }
  });

  it('walks and runs alternate the legs and swing the arms in opposition', () => {
    const gaits = ANIM_LIBRARY.filter((c) => (c.category === 'Walk' || c.category === 'Run') && !c.tags.includes('sideways') && !c.tags.includes('strafe'));
    expect(gaits.length).toBeGreaterThan(50);
    for (const c of gaits) {
      const d0 = v(c, 0, 'legL') - v(c, 0, 'legR');
      const d5 = v(c, 0.5, 'legL') - v(c, 0.5, 'legR');
      // Find the most split moment if the clip starts mid-step (skips, high knees).
      expect(Math.sign(d0) * Math.sign(d5), `${c.id} legs alternate`).toBe(-1);
      const a0 = v(c, 0, 'armL') - v(c, 0, 'armR');
      const bothArmsSwing = (c.waves ?? []).some((w) => w.ch === 'armL') && (c.waves ?? []).some((w) => w.ch === 'armR');
      const keyedArms = !c.waves?.some((w) => w.ch === 'armL' || w.ch === 'armR');
      if ((bothArmsSwing || keyedArms) && Math.abs(a0) > 3) expect(Math.sign(a0), `${c.id} arms oppose legs`).toBe(-Math.sign(d0));
    }
    // The everyday walk really moves: legs split at least 25 deg, arms swing.
    const walk = animById('walk-normal')!;
    expect(Math.abs(v(walk, 0, 'legL') - v(walk, 0, 'legR'))).toBeGreaterThan(25);
    expect(Math.abs(v(walk, 0, 'armL') - v(walk, 0, 'armR'))).toBeGreaterThan(15);
  });

  it('jumps go up and come back down to land', () => {
    const jumps = ANIM_LIBRARY.filter((c) => c.category === 'Jump & fall' && !c.loop && c.tags.includes('jump') && !c.tags.includes('phase') && !c.tags.includes('ends in air'));
    expect(jumps.length).toBeGreaterThan(12);
    for (const c of jumps) {
      const ys = samples(c, 40).map((u) => v(c, u, 'hipsY'));
      const peak = Math.max(...ys);
      const iPeak = ys.indexOf(peak);
      expect(peak, `${c.id} rises`).toBeGreaterThan(0.2);
      expect(iPeak, `${c.id} peak in the middle`).toBeGreaterThan(2);
      expect(iPeak, `${c.id} peak in the middle`).toBeLessThan(37);
      expect(Math.abs(ys[ys.length - 1]), `${c.id} lands`).toBeLessThan(0.08);
    }
  });

  it('sitting and kneeling clips bend the knees and lower the hips', () => {
    const sits = ANIM_LIBRARY.filter((c) => c.tags.includes('sit') || c.tags.includes('kneel'));
    expect(sits.length).toBeGreaterThan(10);
    for (const c of sits) {
      const ok = samples(c, 30).some((u) => {
        const p = at(c, u);
        const knees = Math.max(p.kneeL ?? 0, p.kneeR ?? 0) > 60 || Math.min(p.legL ?? 0, p.legR ?? 0) < -60;
        return knees && (p.hipsY ?? 0) < -0.3;
      });
      expect(ok, c.id).toBe(true);
    }
  });

  it('one-shots end in a pose close to standing so they blend back to idle', () => {
    const allowed = new Set(['knockdown', 'defeat', 'lie-down', 'sit-down', 'sit-down-floor', 'crouch', 'kneel-down', 'pick-up', 'jump-start', 'fly-takeoff', 'dive-water',
      'jump-cannonball', 'jump-wall', 'turn-left', 'turn-right', 'turn-around', 'lose', 'lift-box', 'fish-cast']);
    for (const c of ANIM_LIBRARY.filter((x) => !x.loop && !allowed.has(x.id))) {
      const p = c.keys[c.keys.length - 1].pose;
      expect(Math.abs(p.hipsY ?? 0), `${c.id} hipsY at end`).toBeLessThan(0.12);
      expect(Math.abs(p.hipsPitch ?? 0), `${c.id} hipsPitch at end`).toBeLessThan(25);
    }
  });
});
