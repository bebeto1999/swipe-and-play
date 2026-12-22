/**
 * Arrow Hero: rooms are well formed (enemies on free floor, a way from the start to the gate past
 * every block and pool, bosses in rooms 5 and 10), the room fits the portrait camera, and the run
 * script, played headless through its joystick, behaves: a bot that dodges and stands still to shoot
 * clears chapter 1 and saves its stars, a player who never touches the screen gets nowhere, and the
 * skills (multishot, piercing, ricochet, fire, heal), splitting blobs and hurt cooldowns work.
 */
import { describe, expect, it } from 'vitest';
import { ARROW_RUN_SOURCE, CHAPTERS, HERO, LAYOUTS, ROOM, ROOMS_PER_CHAPTER, ROOM_CAMERA, arrowHeroProject } from '../src/examples/action/arrowhero';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { addControls, findPath, project } from './helpers/action-kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Box = { x: number; z: number; hx: number; hz: number; low: boolean };

function start(chapter: number, vars: Record<string, number | string | boolean> = {}) {
  const f = fakeGame({ level: chapter, progress: '{}', ...vars });
  for (const n of ['Hero', 'Gate', 'Door glow', 'Target ring']) f.named.set(n, new FakeActor(n));
  const c = addControls(f);
  const s = runScript(ARROW_RUN_SOURCE, 'Arrow run', f, new FakeActor('Run'));
  s.start();
  const st = s.state.run;
  const frame = (dt = 1 / 30) => { f.advance(dt); s.update(dt); c.endFrame(); };
  return { f, s, st, c, frame };
}

const AREA = { minX: -ROOM.hw, maxX: ROOM.hw, minZ: ROOM.top - 1, maxZ: ROOM.bottom };
function blockedFor(boxes: Box[], r: number) {
  return (x: number, z: number) => Math.abs(x) > ROOM.hw - r || z > ROOM.bottom - r || (z < ROOM.top + r && Math.abs(x) > ROOM.doorHalf - r) || boxes.some((b) => Math.abs(x - b.x) < b.hx + r && Math.abs(z - b.z) < b.hz + r);
}

/**
 * The bot: dodges orbs, charges and touching enemies; walks to where it can see an enemy; otherwise
 * stands still so the hero shoots; picks skills by a fixed taste; walks through the gate.
 */
function play(chapter: number, seconds = 900) {
  const g = start(chapter);
  const { f, st, c, frame } = g;
  const taste = ['multishot', 'speed', 'ricochet', 'piercing', 'fire', 'power', 'heal', 'vitality'];
  let path: Array<[number, number]> | null = null, pathFor = '';
  for (let i = 0; i < seconds * 30 && !st.over; i++) {
    const h = st.hero;
    if (f.screens.has('Skills')) {
      const keys: string[] = st.choices;
      const want = keys.slice().sort((a, b) => (a === 'heal' && h.hp < h.maxHp * 0.6 ? -1 : taste.indexOf(a)) - (b === 'heal' && h.hp < h.maxHp * 0.6 ? -1 : taste.indexOf(b)))[0];
      f.vars.set('pick', keys.indexOf(want) + 1);
      f.screens.delete('Skills');
    }
    let mx = 0, mz = 0;
    const walkTo = (tx: number, tz: number, tag: string) => {
      if (pathFor !== tag || !path) { path = findPath(h.x, h.z, tx, tz, AREA, blockedFor(st.boxes, HERO.r + 0.08)); pathFor = tag; }
      while (path && path.length > 1 && Math.hypot(path[0][0] - h.x, path[0][1] - h.z) < 0.3) path.shift();
      const p = path && path.length ? path[0] : [tx, tz];
      const d = Math.hypot(p[0] - h.x, p[1] - h.z) || 1;
      mx = (p[0] - h.x) / d; mz = (p[1] - h.z) / d;
    };
    if (st.state === 'door') walkTo(0, ROOM.top - 0.6, 'door' + st.room);
    else if (st.state === 'fight') {
      // How dangerous a spot is: close to enemies (more when they charge), on an orb's way, near walls.
      const blocked = blockedFor(st.boxes, HERO.r + 0.05);
      const danger = (px: number, pz: number) => {
        if (blocked(px, pz)) return 1e9;
        let d = 0;
        for (const e of st.foes) {
          const reach = e.r + HERO.r + (e.mode === 'aim' || e.mode === 'charge' ? 1.6 : e.boss ? 1.4 : 0.9);
          const dd = Math.hypot(px - e.x, pz - e.z);
          if (dd < reach) d += (reach - dd) * 3;
          if (dd < 4) d += 0.6 / Math.max(0.6, dd);
          if (e.mode === 'aim' || e.mode === 'charge') { const off = Math.abs((px - e.x) * e.dz - (pz - e.z) * e.dx), ahead = (px - e.x) * e.dx + (pz - e.z) * e.dz; if (ahead > -0.5 && ahead < 5 && off < e.r + HERO.r + 0.4) d += 4; }
        }
        for (const o of st.orbs) for (let k = 0; k <= 6; k++) { const ox = o.x + o.vx * k * 0.1, oz = o.z + o.vz * k * 0.1; const dd = Math.hypot(px - ox, pz - oz); if (dd < HERO.r + 0.45) d += 2 * (1 - k / 8); }
        d += Math.max(0, 1.2 - (ROOM.hw - Math.abs(px))) * 0.8 + Math.max(0, 1.2 - (ROOM.bottom - pz)) * 0.8 + Math.max(0, 1.2 - (pz - ROOM.top)) * 0.8;
        return d;
      };
      let ax = 0, az = 0;
      const here = danger(h.x, h.z);
      const close = st.foes.some((e: any) => Math.hypot(e.x - h.x, e.z - h.z) < e.r + HERO.r + 1.2 || e.mode === 'charge');
      if (here > 0.3 && (close || st.orbs.length)) {
        let best = here, bx = 0, bz = 0;
        for (let k = 0; k < 16; k++) {
          const a = k / 16 * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
          const v = danger(h.x + dx * 0.7, h.z + dz * 0.7) + danger(h.x + dx * 1.4, h.z + dz * 1.4) * 0.5;
          if (v < best) { best = v; bx = dx; bz = dz; }
        }
        ax = bx; az = bz;
      }
      if (Math.hypot(ax, az) > 0.35) { mx = ax; mz = az; pathFor = ''; }
      else {
        const t = st.foes.slice().sort((a: any, b: any) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0];
        const blocked = t && st.boxes.some((b: Box) => !b.low && segBox(h.x, h.z, t.x, t.z, b));
        if (t && blocked) walkTo(t.x, t.z, 'foe' + t.id + ':' + Math.round(t.x) + ',' + Math.round(t.z));
      }
    }
    const m = Math.hypot(mx, mz);
    if (m > 0.05) c.stick('move', mx / m, -mz / m); else c.release('move');
    frame();
  }
  return g;
}

function segBox(x0: number, z0: number, x1: number, z1: number, b: Box) {
  for (let k = 0; k <= 20; k++) { const x = x0 + (x1 - x0) * k / 20, z = z0 + (z1 - z0) * k / 20; if (Math.abs(x - b.x) < b.hx + 0.1 && Math.abs(z - b.z) < b.hz + 0.1) return true; }
  return false;
}

describe('Arrow Hero rooms', () => {
  it('has three chapters of ten rooms that get tougher', () => {
    expect(CHAPTERS.length).toBe(3);
    expect(ROOMS_PER_CHAPTER).toBe(10);
    for (let i = 1; i < CHAPTERS.length; i++) { expect(CHAPTERS[i].hpK).toBeGreaterThan(CHAPTERS[i - 1].hpK); expect(CHAPTERS[i].dmgK).toBeGreaterThan(CHAPTERS[i - 1].dmgK); }
  });

  it('every layout keeps a way from the start to the gate', () => {
    for (const [i, l] of LAYOUTS.entries()) {
      const boxes = l.map(([x, z, hx, hz, low]) => ({ x, z, hx, hz, low: !!low }));
      expect(findPath(0, ROOM.startZ, 0, ROOM.top - 0.6, AREA, blockedFor(boxes, HERO.r + 0.05)), `layout ${i}`).not.toBeNull();
      for (const b of boxes) { expect(Math.abs(b.x) + b.hx).toBeLessThan(ROOM.hw); expect(b.z - b.hz).toBeGreaterThan(ROOM.top + 0.8); expect(b.z + b.hz).toBeLessThan(ROOM.startZ - 1); }
    }
  });

  it('puts enemies on free floor, away from the start, with bosses in rooms 5 and 10', () => {
    for (let ch = 1; ch <= CHAPTERS.length; ch++) {
      const { st, s } = start(ch);
      void s;
      for (let n = 1; n <= ROOMS_PER_CHAPTER; n++) {
        // Re-enter each room through the script's own state.
        if (n > 1) { st.state = 'door'; st.doorOpen = true; st.foes.length = 0; st.hero.x = 0; st.hero.z = ROOM.top + 0.1; s.update(1 / 30); }
        expect(st.room).toBe(n);
        expect(st.foes.length, `chapter ${ch} room ${n}`).toBeGreaterThan(0);
        expect(st.foes.some((f: any) => f.boss)).toBe(n % 5 === 0);
        for (const f of st.foes) {
          expect(Math.abs(f.x)).toBeLessThan(ROOM.hw);
          expect(f.z).toBeGreaterThan(ROOM.top); expect(f.z).toBeLessThan(ROOM.startZ - 3);
          for (const b of st.boxes) expect(Math.abs(f.x - b.x) < b.hx + f.r && Math.abs(f.z - b.z) < b.hz + f.r, `chapter ${ch} room ${n}: ${f.kind} in a block`).toBe(false);
        }
      }
    }
  });

  it('frames the whole room below the HUD row on a portrait screen', () => {
    const { position, target, fov } = ROOM_CAMERA;
    for (const x of [-ROOM.hw, ROOM.hw]) for (const z of [ROOM.top, ROOM.bottom]) {
      const [sx, sy] = project(position, target, fov, [x, 0, z]);
      expect(sx).toBeGreaterThan(0); expect(sx).toBeLessThan(1);
      expect(sy).toBeGreaterThan(0.12); expect(sy).toBeLessThan(0.9);
    }
    // The gate (2 m tall) is still on screen.
    expect(project(position, target, fov, [0, 2, ROOM.top - 0.3])[1]).toBeGreaterThan(0.08);
  });
});

describe('Arrow run script, headless', { timeout: 20000 }, () => {
  it('a bot that dodges and stands still to shoot clears chapter 1 and saves its stars', () => {
    const { f, st } = play(1);
    expect(st.over).toBe(true);
    expect(st.won, `fell in room ${st.room} with ${st.kills} kills`).toBe(true);
    expect(st.room).toBe(ROOMS_PER_CHAPTER);
    const progress = JSON.parse(String(f.vars.get('progress')));
    expect(progress.s[0]).toBeGreaterThanOrEqual(1);
    expect(f.vars.get('won')).toBe(true);
    expect(f.vars.get('canNext')).toBe(true);
    f.advance(2);
    expect(f.screens.has('Results')).toBe(true);
    expect(f.sounds).toContain('cheer');
  });

  it('the same bot also clears chapters 2 and 3, taking more hits there', () => {
    const hurt: number[] = [play(1).st.hurtTotal];
    for (const ch of [2, 3]) {
      const { st } = play(ch);
      expect(st.won, `chapter ${ch}: fell in room ${st.room}`).toBe(true);
      hurt.push(st.hurtTotal);
    }
    expect(Math.max(hurt[1], hurt[2])).toBeGreaterThan(hurt[0]);
  });

  it('a player who never touches the screen never gets past the first room', () => {
    const { f, st, frame } = start(1);
    for (let i = 0; i < 30 * 90 && !st.over; i++) { frame(); if (f.screens.has('Skills')) break; }
    // Standing still the hero shoots the first slimes, but nobody picks a skill or walks to the gate.
    for (let i = 0; i < 30 * 30; i++) frame();
    expect(st.room).toBe(1);
    const progress = JSON.parse(String(f.vars.get('progress') || '{}'));
    expect(progress.s?.[0] ?? 0).toBe(0);
  });

  it('standing still in front of the chapter 3 golem gets the hero killed; the furthest room is kept', () => {
    const { f, st, s, frame } = start(3);
    for (let n = 2; n <= 5; n++) { st.state = 'door'; st.doorOpen = true; st.foes.length = 0; st.hero.x = 0; st.hero.z = ROOM.top + 0.1; s.update(1 / 30); }
    expect(st.boss?.kind).toBe('golem');
    for (let i = 0; i < 30 * 120 && !st.over; i++) frame();
    expect(st.over).toBe(true);
    expect(st.won).toBe(false);
    expect(f.vars.get('resultTitle')).toBe('Fallen in room 5');
    expect(JSON.parse(String(f.vars.get('progress'))).b[2]).toBe('Best: room 5');
    f.advance(2);
    expect(f.screens.has('Results')).toBe(true);
  });

  it('shoots only while standing still, at the nearest enemy, faster with Quick draw', () => {
    const { st, c, frame } = start(1);
    for (let i = 0; i < 30; i++) frame();
    expect(st.state).toBe('fight');
    for (const fo of st.foes) { fo.hp = fo.maxHp = 1e6; fo.speed = 0; fo.touch = 0; fo.mode = 'walk'; fo.modeT = 1e6; }
    c.stick('move', 1, 0);
    const before = st.shots;
    for (let i = 0; i < 20; i++) frame();
    expect(st.shots).toBe(before);
    c.release('move');
    for (let i = 0; i < 60; i++) frame();
    expect(st.shots).toBeGreaterThanOrEqual(2);
    const slow = st.shots;
    st.skills.speed = 3;
    for (let i = 0; i < 60; i++) frame();
    expect(st.shots - slow).toBeGreaterThan(slow - before);
  });

  it('multishot fires side by side, piercing goes through, ricochet bounces, fire burns', () => {
    const { st, frame } = start(1);
    for (let i = 0; i < 30; i++) frame();
    st.skills.multishot = 2; st.skills.piercing = 1; st.skills.ricochet = 1; st.skills.fire = 1;
    st.hero.cd = 0;
    st.foes.length = 0;
    st.arrows.length = 0;
    // Two slimes in a row in front of the hero, one off to the side.
    const add = (x: number, z: number) => { const fo = { id: 900 + st.foes.length, kind: 'slime', x, z, r: 0.42, hp: 100, maxHp: 100, speed: 0, touch: 0, mode: 'walk', modeT: 99, t: 0, dx: 0, dz: 1, burn: 0, burnDmg: 0, burnT: 0, gx: x, gz: z, act: null, step: 0 }; st.foes.push(fo); return fo; };
    const a = add(0, -1), b = add(0, -3.5), side = add(2.6, -1.5);
    frame();
    expect(st.arrows.length).toBe(3);
    for (let i = 0; i < 12; i++) frame();
    expect(a.hp).toBeLessThan(100);
    expect(b.hp, 'piercing reaches the second slime').toBeLessThan(100);
    expect(side.hp, 'a ricochet or the fan reaches the third').toBeLessThan(100);
    expect(a.burn).toBeGreaterThan(0);
    const hp = a.hp;
    st.hero.cd = 99;
    for (let i = 0; i < 20; i++) frame();
    expect(a.hp, 'burning keeps hurting').toBeLessThan(hp);
  });

  it('blobs split in two and touching hurts once per cooldown', () => {
    const { st, frame } = start(1);
    for (let i = 0; i < 30; i++) frame();
    st.foes.length = 0;
    st.foes.push({ id: 700, kind: 'blob', x: 0, z: -3, r: 0.56, hp: 1, maxHp: 42, speed: 0, touch: 10, mode: 'walk', modeT: 99, t: 0, dx: 0, dz: 1, burn: 0, burnDmg: 0, burnT: 0, gx: 0, gz: -3, act: null, step: 0 });
    st.hero.cd = 0;
    for (let i = 0; i < 15; i++) frame();
    expect(st.foes.filter((x: any) => x.kind === 'blobling').length).toBe(2);
    st.foes.length = 0;
    st.foes.push({ id: 701, kind: 'slime', x: st.hero.x, z: st.hero.z - 0.3, r: 0.42, hp: 999, maxHp: 999, speed: 0, touch: 12, mode: 'aim', modeT: 99, t: 0, dx: 0, dz: 1, burn: 0, burnDmg: 0, burnT: 0, gx: 0, gz: 0, act: null, step: 0 });
    const hp0 = st.hero.hp, slime = st.foes[0];
    frame();
    expect(st.hero.hp).toBe(hp0 - 12);
    expect(Math.hypot(slime.x - st.hero.x, slime.z - st.hero.z), 'it bounces off').toBeGreaterThan(0.9);
    // Back on the hero at once: no more harm until the short cooldown is over.
    slime.x = st.hero.x; slime.z = st.hero.z - 0.3;
    frame();
    expect(st.hero.hp).toBe(hp0 - 12);
    for (let i = 0; i < 30; i++) frame();
    slime.x = st.hero.x; slime.z = st.hero.z - 0.3;
    frame();
    expect(st.hero.hp).toBe(hp0 - 24);
  });

  it('the Skills screen buttons pick a skill and open the gate', () => {
    const { f, st, frame } = start(1);
    for (let i = 0; i < 30; i++) frame();
    st.foes.length = 0;
    for (let i = 0; i < 40; i++) frame();
    expect(st.state).toBe('pick');
    f.advance(0.1);
    expect(f.screens.has('Skills')).toBe(true);
    expect(String(f.vars.get('choice1'))).toContain(' · ');
    st.choices = ['heal', 'power', 'vitality'];
    st.hero.hp = 40;
    f.vars.set('pick', 1);
    f.screens.delete('Skills');
    frame();
    expect(st.hero.hp).toBe(75);
    expect(st.state).toBe('door');
    expect(st.doorOpen).toBe(true);
    expect(f.vars.get('skillsText')).toBe('No skills yet');
    st.hero.x = 0; st.hero.z = ROOM.top + 0.8;
    const { c } = { c: null as any };
    void c;
    for (let i = 0; i < 30 && st.room === 1; i++) { (f.game as any).joystick('move').power = 1; Object.assign((f.game as any).joystick('move'), { x: 0, y: 1, held: true }); frame(); }
    expect(st.room).toBe(2);
  });

  it('is listed in the Action section', () => {
    const ex = EXAMPLES.find((e) => e.id === 'arrowhero')!;
    expect(ex.section).toBe('action');
    expect(ex.mode).toBe('3d');
    const p = arrowHeroProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    expect(p.screens.map((s) => s.name)).toEqual(expect.arrayContaining(['Run HUD', 'Skills', 'Pause', 'Results']));
  });
});

describe('Arrow Hero in a game feed', { timeout: 20000 }, () => {
  it('the preview card plays itself: it dodges, shoots, picks skills and walks through gates, and ignores touches', () => {
    const { f, s, st, c, frame } = start(1);
    f.feed.mode = 'preview';
    s.start();
    const run = s.state.run;
    expect(run.rooms).toBe(5);
    for (let i = 0; i < 30 * 60 && !run.over; i++) {
      // A finger on the card: the stick and taps do nothing in the preview.
      if (i % 20 === 0) { c.stick('move', 0, 1); s.on('pointerDown', { x: 0, y: 0, world: [3, 0, 3] }); s.on('pointerUp', { x: 0, y: 0, world: [3, 0, 3] }); }
      frame();
    }
    void st;
    expect(run.room).toBeGreaterThanOrEqual(3);
    expect(run.kills).toBeGreaterThan(8);
    expect(f.vars.get('kills')).toBe(run.kills);
    expect(f.screens.has('Skills'), 'the preview picks its skills itself').toBe(false);
    expect(Object.values(run.skills as Record<string, number>).some((n) => n > 0)).toBe(true);
  });

  it('feed play: a tap walks the archer there; a touch the feed took (a vertical swipe) walks nowhere', () => {
    const { f, s, frame } = start(1);
    f.feed.mode = 'play';
    s.start();
    const run = s.state.run;
    for (const fo of run.foes) { fo.speed = 0; fo.touch = 0; fo.mode = 'walk'; fo.modeT = 1e6; fo.hp = fo.maxHp = 1e6; }
    for (let i = 0; i < 30; i++) frame();
    const stick = (f.game as any).joystick('move');
    // A swipe the feed took: the touch comes back cancelled (the stick still saw a short touch).
    s.on('pointerDown', { x: 0, y: 0, world: [-3, 0, 1] });
    s.on('pointerUp', { x: 0, y: 0, world: [-3, 0, 1], cancelled: true });
    stick.tapped = true;
    for (let i = 0; i < 30; i++) { frame(); stick.tapped = false; }
    expect(run.hero.x).toBeCloseTo(0, 5);
    // A tap: the archer walks to the spot, then stands still (and shoots).
    s.on('pointerDown', { x: 0, y: 0, world: [2.5, 0, 1.5] });
    s.on('pointerUp', { x: 0, y: 0, world: [2.5, 0, 1.5] });
    stick.tapped = true;
    for (let i = 0; i < 45; i++) { frame(); stick.tapped = false; }
    expect(Math.hypot(run.hero.x - 2.5, run.hero.z - 1.5)).toBeLessThan(0.3);
    const shots = run.shots;
    for (let i = 0; i < 40; i++) frame();
    expect(run.shots).toBeGreaterThan(shots);
  });

  it('feed play: a tap near the open gate walks through it, round the blocks', () => {
    const { f, s, frame } = start(1);
    f.feed.mode = 'play';
    s.start();
    const run = s.state.run;
    for (let i = 0; i < 30; i++) frame();
    run.foes.length = 0;
    for (let i = 0; i < 40; i++) frame();
    f.vars.set('pick', 1);
    frame();
    expect(run.state).toBe('door');
    const stick = (f.game as any).joystick('move');
    s.on('pointerDown', { x: 0, y: 0, world: [0.8, 0, ROOM.top - 0.5] });
    s.on('pointerUp', { x: 0, y: 0, world: [0.8, 0, ROOM.top - 0.5] });
    stick.tapped = true;
    for (let i = 0; i < 30 * 5 && run.room === 1; i++) { frame(); stick.tapped = false; }
    expect(run.room).toBe(2);
  });

  it('a feed run is five rooms: beating the golem shows the results (the feed\'s end of the run)', () => {
    const { f, s, frame } = start(1);
    f.feed.mode = 'play';
    s.start();
    const run = s.state.run;
    expect(f.vars.get('roomCount')).toBe(5);
    for (let n = 2; n <= 5; n++) { run.state = 'door'; run.doorOpen = true; run.foes.length = 0; run.hero.x = 0; run.hero.z = ROOM.top + 0.1; s.update(1 / 30); }
    expect(run.room).toBe(5);
    expect(run.boss?.kind).toBe('golem');
    run.boss.hp = 1;
    run.hero.inv = 99;
    for (let i = 0; i < 30 * 20 && !run.over; i++) frame();
    expect(run.won).toBe(true);
    f.advance(2);
    expect(f.screens.has('Results')).toBe(true);
    expect(f.vars.get('kills')).toBe(run.kills);
  });

  it('the gallery example carries its feed setup: chapter 1 at once, its own demo, the results end the run', () => {
    const p = EXAMPLES.find((e) => e.id === 'arrowhero')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'kills' });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.variables.some((v) => v.name === 'kills')).toBe(true);
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
