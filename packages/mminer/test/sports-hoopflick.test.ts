/**
 * Hoop Flick: the flick maps to a throw and back; a ball aimed at the rim's centre swishes for 3,
 * one that clips the rim and drops scores 2, one that hits the board and drops is a bank; three in
 * a row light the fire and double the points until a miss; the buzzer ends the stage once nothing
 * is in the air; a steady bot passes every stage (the moving hoops included) and a player who never
 * swipes scores nothing; and the play script runs headless with real swipes.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { HOOP_CORE, HOOP_PLAY_SOURCE, HOOP_STAGES, hoopFlickProject } from '../src/examples/sports/hoopflick';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

/* eslint-disable @typescript-eslint/no-explicit-any */
const core = new Function(`${HOOP_CORE}; return { DT, REST, RIM_Y, RIM_R, BALL_R, BOARD_GAP, MAX_FLYING, STAGES, newRound, hoopAt, flickToLaunch, launchToFlick, launchTo, landing, throwBall, stepRound, botFlick, starsFor };`)() as any;

/** Plays a stage: the bot flicks every `every` seconds with a random error of `err` in speed. */
function playStage(n: number, bot: boolean, err = 0, every = 1.1, seed = 1) {
  const st = core.newRound(n);
  let r = seed * 9301 + 49297;
  const rnd = () => { r = (r * 9301 + 49297) % 233280; return r / 233280; };
  let next = 0.6;
  const events: any[] = [];
  for (let i = 0; i < 240 * 80 && !st.over; i++) {
    if (bot && st.t >= next && st.timeLeft > 0) {
      const f = core.botFlick(st, (rnd() - 0.5) * 2 * err);
      if (f && core.throwBall(st, f)) next = st.t + every;
    }
    core.stepRound(st);
    events.push(...st.events);
    st.events.length = 0;
  }
  return { st, events };
}

/** Throws one ball with a flick and runs until it has come down. */
function one(st: any, flick: any) {
  const b = core.throwBall(st, flick);
  expect(b).toBeTruthy();
  const events: any[] = [];
  for (let i = 0; i < 240 * 5 && b.flying; i++) { core.stepRound(st); events.push(...st.events); st.events.length = 0; }
  return { b, events };
}

describe('Hoop Flick throws', () => {
  it('turns a swipe into a throw and back, and an upward swipe only', () => {
    const L = core.flickToLaunch({ dx: 0.2, dy: -1, speed: 2 });
    const f = core.launchToFlick(L.v, L.yaw);
    const L2 = core.flickToLaunch(f);
    expect(L2.v).toBeCloseTo(L.v, 6);
    expect(L2.yaw).toBeCloseTo(L.yaw, 6);
    expect(L.yaw).toBeGreaterThan(0);
    expect(core.flickToLaunch({ dx: 1, dy: 0.1, speed: 3 })).toBeNull();
    expect(core.flickToLaunch({ dx: 0, dy: 1, speed: 3 })).toBeNull();
    // Faster swipes throw further.
    const a = core.landing(core.flickToLaunch({ dx: 0, dy: -1, speed: 1.5 }).v, 0, core.RIM_Y);
    const b = core.landing(core.flickToLaunch({ dx: 0, dy: -1, speed: 2.5 }).v, 0, core.RIM_Y);
    expect(b.z).toBeLessThan(a.z);
  });

  it('a throw at the rim centre swishes for 3, a rattle-in scores 2, a board shot that drops is a bank', () => {
    const st = core.newRound(1);
    const H = core.hoopAt(st, 0);
    const L = core.launchTo(H);
    const s = one(st, core.launchToFlick(L.v, L.yaw));
    const sc = s.events.find((e) => e.e === 'score');
    expect(sc).toBeTruthy();
    expect(sc.swish).toBe(true);
    expect(sc.pts).toBe(3);
    // A little short with the assist off: off the front of the rim and in, or out (never a swish).
    const st2 = core.newRound(1);
    st2.S = { ...st2.S, assist: 0 };
    let rattled = false;
    for (const off of [0.16, 0.18, 0.2, 0.22, 0.24, 0.26, 0.28, -0.16, -0.18, -0.2, -0.22]) {
      st2.reload = 0;
      const t = core.launchTo([H[0], H[1], H[2] + off]);
      const r = one(st2, core.launchToFlick(t.v, t.yaw));
      expect(r.b.touched).toBe(true);
      const e = r.events.find((x) => x.e === 'score');
      if (e) { expect(e.swish).toBe(false); expect([2, 4]).toContain(e.pts); rattled = true; }
    }
    expect(rattled).toBe(true);
    // Off the glass: aimed long at the board, it comes back down and in.
    const st3 = core.newRound(1);
    st3.S = { ...st3.S, assist: 0 };
    let banked = false;
    for (let off = -0.3; off >= -0.5 && !banked; off -= 0.01) {
      st3.reload = 0;
      const t = core.launchTo([H[0], H[1], H[2] + off]);
      const r = one(st3, core.launchToFlick(t.v, t.yaw));
      const e = r.events.find((x) => x.e === 'score');
      if (e && r.b.board) { banked = true; expect(e.swish).toBe(false); }
    }
    expect(banked).toBe(true);
  });

  it('a wild throw misses, resets the streak and puts out the fire; three in a row light it and double the points', () => {
    const st = core.newRound(1);
    for (let k = 0; k < 3; k++) {
      st.reload = 0;
      const f = core.botFlick(st, 0);
      one(st, f);
    }
    expect(st.makes).toBe(3);
    expect(st.streak).toBe(3);
    expect(st.fire).toBe(true);
    const before = st.score;
    st.reload = 0;
    const r = one(st, core.botFlick(st, 0));
    const e = r.events.find((x) => x.e === 'score');
    expect(e.fire).toBe(true);
    expect(st.score - before).toBe(e.swish ? 6 : 4);
    st.reload = 0;
    const w = one(st, { dx: 0.6, dy: -1, speed: 0.2 });
    expect(w.events.some((x) => x.e === 'miss')).toBe(true);
    expect(st.streak).toBe(0);
    expect(st.fire).toBe(false);
  });

  it('limits the balls in the air and waits a moment between throws', () => {
    const st = core.newRound(1);
    const f = core.botFlick(st, 0);
    expect(core.throwBall(st, f)).toBeTruthy();
    expect(core.throwBall(st, f)).toBeNull();
    for (let k = 0; k < 4; k++) { for (let i = 0; i < 240 * 0.4; i++) core.stepRound(st); core.throwBall(st, f); }
    expect(st.balls.filter((b: any) => b.flying).length).toBeLessThanOrEqual(core.MAX_FLYING);
  });

  it('the buzzer ends the stage once nothing is in the air', () => {
    const st = core.newRound(1);
    st.timeLeft = 0.05;
    core.throwBall(st, core.botFlick(st, 0));
    const ev: string[] = [];
    for (let i = 0; i < 240 * 6 && !st.over; i++) { core.stepRound(st); ev.push(...st.events.map((e: any) => e.e)); st.events.length = 0; }
    expect(st.over).toBe(true);
    expect(ev.indexOf('buzzer')).toBeLessThan(ev.indexOf('score'));
    expect(ev[ev.length - 1]).toBe('over');
    expect(st.score).toBeGreaterThan(0);
    expect(core.throwBall(st, core.botFlick(st, 0))).toBeNull();
  });
});

describe('Hoop Flick stages', () => {
  it('has six stages that get harder, all well formed', () => {
    expect(HOOP_STAGES.length).toBe(6);
    for (const s of HOOP_STAGES) {
      expect(s.time).toBeGreaterThanOrEqual(30);
      expect(s.target).toBeGreaterThan(0);
      expect(s.z).toBeLessThan(-4);
      expect(Math.abs(s.ax) + 1.8 / 2).toBeLessThan(2.1);
    }
    for (let i = 1; i < HOOP_STAGES.length; i++) expect(HOOP_STAGES[i].assist).toBeLessThanOrEqual(HOOP_STAGES[i - 1].assist);
    expect(HOOP_STAGES.slice(2).some((s) => s.ax > 0)).toBe(true);
    expect(HOOP_STAGES.slice(4).some((s) => s.ay > 0)).toBe(true);
  });

  it('a steady bot passes every stage; an idle player scores nothing', () => {
    for (let n = 1; n <= HOOP_STAGES.length; n++) {
      const { st } = playStage(n, true, 0.01, 1.1, n);
      expect(core.starsFor(st.S, st.score), `${st.S.name}: ${st.score} (${st.makes}/${st.shots})`).toBeGreaterThanOrEqual(1);
      const idle = playStage(n, false);
      expect(idle.st.over).toBe(true);
      expect(idle.st.score).toBe(0);
      expect(core.starsFor(idle.st.S, 0)).toBe(0);
    }
  });

  it('a sloppy player still clears stage 1 with the assist, but misses plenty on the last stage', () => {
    const easy = playStage(1, true, 0.06, 1.2, 3);
    expect(core.starsFor(easy.st.S, easy.st.score)).toBeGreaterThanOrEqual(1);
    const hard = playStage(6, true, 0.06, 1.2, 3);
    expect(hard.st.makes / hard.st.shots).toBeLessThan(easy.st.makes / easy.st.shots);
  });
});

function court(level: number, demo = false, feed: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level, progress: '{}', won: false, canNext: false, resultTitle: '', resultStars: '', resultLine1: '', resultLine2: '', stageName: '', score: 0, timeLeft: 0, target: 0, streak: 0, fire: false, totalStars: 0, maxStars: 0 });
  for (const n of ['Ball 1', 'Ball 2', 'Ball 3', 'Ball 4', 'Ready ball', 'Hoop', 'Rim', 'Backboard', 'Net', 'Fire ring']) f.named.set(n, new FakeActor(n));
  f.feed.mode = feed;
  const s = runScript(HOOP_PLAY_SOURCE, 'Hoop flick', f, new FakeActor('Shooter'), { demo });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame };
}

/** A swipe up the screen from (x, 760) lasting `sec`, ending `len` pixels higher and `dx` to the side. */
function swipe(g: ReturnType<typeof court>, len: number, dx: number, sec: number) {
  const steps = Math.max(2, Math.round(sec * 60));
  g.s.on('pointerDown', { x: 195, y: 760 });
  for (let i = 1; i <= steps; i++) { g.frame(); g.s.on('pointerMove', { x: 195 + dx * i / steps, y: 760 - len * i / steps }); }
  g.s.on('pointerUp', { x: 195 + dx, y: 760 - len });
}

describe('Hoop flick script, headless', () => {
  it('throws on a swipe up, scores with a well judged one, and ends with the results', () => {
    const g = court(1);
    for (let i = 0; i < 40; i++) g.frame();
    expect(g.f.vars.get('stageName')).toContain('Warm Up');
    // The right swipe speed for this hoop, from the bot's own throw.
    const want = core.botFlick(g.st.st, 0);
    const speedPx = want.speed * 844;               // pixels per second
    swipe(g, speedPx * 0.25, 0, 0.25);
    expect(g.st.st.shots).toBe(1);
    g.frame();
    expect(g.f.sounds).toContain('whoosh');
    for (let i = 0; i < 60 * 3; i++) g.frame();
    expect(g.st.st.makes).toBe(1);
    expect(Number(g.f.vars.get('score'))).toBeGreaterThanOrEqual(2);
    // A tiny tap does nothing; a swipe on the top half does nothing.
    g.s.on('pointerDown', { x: 195, y: 760 }); g.s.on('pointerUp', { x: 197, y: 758 });
    g.s.on('pointerDown', { x: 195, y: 200 }); g.s.on('pointerUp', { x: 195, y: 20 });
    expect(g.st.st.shots).toBe(1);
    // Score enough, then run the clock out.
    g.st.st.score = Math.ceil(HOOP_STAGES[0].target * 2.4);
    for (let i = 0; i < 60 * 45 && !g.f.screens.has('Results'); i++) g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('canNext')).toBe(true);
    expect(JSON.parse(String(g.f.vars.get('progress'))).s[0]).toBe(3);
  });

  it('an idle stage ends with no stars and no progress', () => {
    const g = court(2);
    for (let i = 0; i < 60 * 44 && !g.f.screens.has('Results'); i++) g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('progress')).toBe('{}');
  });

  it('the title demo shoots and scores by itself and never ends', () => {
    const g = court(1, true);
    for (let i = 0; i < 60 * 50; i++) g.frame();
    expect(g.st.st.shots).toBeGreaterThan(10);
    expect(g.st.st.makes).toBeGreaterThan(5);
    expect(g.f.screens.has('Results')).toBe(false);
  });
});

describe('Hoop Flick project', () => {
  const p = hoopFlickProject();
  it('is a valid 3D project with a menu, stages and the court', () => {
    expect(projectProblems(p)).toEqual([]);
    expect(p.example).toBe('hoopflick');
    expect(p.mode).toBe('3d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
  it('has every object the play script looks for in the menu and the court', () => {
    const found = [...HOOP_PLAY_SOURCE.matchAll(/game\.find\("([^"]+)"\)/g)].map((x) => x[1]);
    expect(found).toContain('Ready ball');
    for (const sc of p.scenes.filter((s) => s.name !== 'Levels')) {
      for (const n of found) expect(sc.objects.some((o) => o.name === n), `${sc.name}: ${n}`).toBe(true);
      for (let k = 1; k <= 4; k++) expect(sc.objects.some((o) => o.name === `Ball ${k}`)).toBe(true);
    }
  });
});

describe('Hoop Flick in a game feed', () => {
  it('the preview is the title shooter: it scores by itself, never ends and ignores touches', () => {
    const g = court(1, true, 'preview');
    swipe(g, 200, 0, 0.2);
    expect(g.st.drag).toBeNull();
    for (let i = 0; i < 60 * 30; i++) g.frame();
    expect(g.st.st.shots).toBeGreaterThan(8);
    expect(g.st.st.makes).toBeGreaterThan(3);
    expect(g.f.screens.has('Results')).toBe(false);
  }, 60_000);

  it('a swipe the feed took back never throws', () => {
    const g = court(1, false, 'play');
    for (let i = 0; i < 40; i++) g.frame();
    const want = core.botFlick(g.st.st, 0);
    const len = want.speed * 844 * 0.25;
    g.s.on('pointerDown', { x: 195, y: 760 });
    for (let i = 1; i <= 15; i++) { g.frame(); g.s.on('pointerMove', { x: 195, y: 760 - len * i / 15 }); }
    g.s.on('pointerUp', { x: 195, y: 760 - len, cancelled: true });
    expect(g.st.st.shots).toBe(0);
    swipe(g, len, 0, 0.25);
    expect(g.st.st.shots).toBe(1);
  });

  it('a passed stage chains to the next, the last stage or a missed target ends the run', () => {
    const pass = court(1, false, 'play');
    pass.st.st.score = HOOP_STAGES[0].target;
    for (let i = 0; i < 60 * 45 && !pass.f.screens.has('Results'); i++) pass.frame();
    expect(pass.f.screens.has('Results')).toBe(true);
    expect(pass.f.vars.get('canNext')).toBe(true);
    const last = court(HOOP_STAGES.length, false, 'play');
    last.st.st.score = HOOP_STAGES[HOOP_STAGES.length - 1].target * 3;
    for (let i = 0; i < 60 * 50 && !last.f.screens.has('Results'); i++) last.frame();
    expect(last.f.vars.get('won')).toBe(true);
    expect(last.f.vars.get('canNext')).toBe(false);
    const miss = court(2, false, 'play');
    for (let i = 0; i < 60 * 45 && !miss.f.screens.has('Results'); i++) miss.frame();
    expect(miss.f.screens.has('Results')).toBe(true);
    expect(miss.f.vars.get('canNext')).toBe(false);
  }, 60_000);

  it('the gallery example carries its feed setup: stage 1 at once, stages add up, the flick keeps vertical input', () => {
    const p = EXAMPLES.find((e) => e.id === 'hoopflick')!.make();
    expect(p.settings.feed).toMatchObject({
      play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Menu', autoplay: 'none' },
      results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'score', verticalInput: true,
    });
    expect(p.settings.feed!.palette).toHaveLength(6);
    const menu = p.screens.find((s) => s.name === 'Menu screen')!;
    const hidden = menu.elements.filter((e) => e.showWhen);
    expect(hidden.map((e) => e.text)).toEqual(['Play', '★ {totalStars} / {maxStars}']);
    for (const e of hidden) expect(e.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
  });
});
