/**
 * Big Head Soccer: the cup's rivals get quicker and surer; the ball bounces off the grass, heads and
 * crossbars; a boot mid-swing kicks it toward the other goal; a full power bar makes a power shot
 * that knocks the keeper back; a ball over the line is a goal; level at full time means a golden
 * goal; a steady bot wins the first round and a player who never touches the pads loses it; and
 * the play script runs headless from the thumb pads.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { BHS_CORE, BHS_OPPONENTS, BHS_PLAY_SOURCE, bigHeadSoccerProject } from '../src/examples/sports/bigheadsoccer';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

/* eslint-disable @typescript-eslint/no-explicit-any */
const core = new Function(`${BHS_CORE}; return { DT, BALL_R, HEAD_Y, GOAL_X, BAR_Y, MATCH, STRONG, OPPONENTS, newMatch, stepMatch, aiInput, starsFor, kickoff };`)() as any;
const still = { left: false, right: false, jump: false, kick: false };

/** A match in play with both players parked out of the way (they stand still unless told). */
function quiet() {
  const m = core.newMatch(1, 1);
  m.phase = 'play'; m.events.length = 0;
  m.P[0].x = -7.5; m.P[1].x = 7.5;
  return m;
}
function run(m: any, seconds: number, inp0: any = still, inp1: any = still, stop?: () => boolean) {
  const ev: any[] = [];
  for (let i = 0; i < seconds / core.DT && !m.over && !(stop && stop()); i++) { core.stepMatch(m, inp0, inp1); ev.push(...m.events); m.events.length = 0; }
  return ev;
}
function match(level: number, seed: number, mine: any | null) {
  const m = core.newMatch(level, seed);
  for (let i = 0; i < 120 * 200 && !m.over; i++) { core.stepMatch(m, mine ? core.aiInput(m, m.P[0], mine) : still, null); m.events.length = 0; }
  return m;
}

describe('Big Head Soccer cup', () => {
  it('has six rivals from the group games to the final, each quicker, sharper and surer', () => {
    expect(BHS_OPPONENTS.length).toBe(6);
    expect(BHS_OPPONENTS[5].round).toBe('Final');
    for (let i = 1; i < 6; i++) {
      const a = BHS_OPPONENTS[i - 1], b = BHS_OPPONENTS[i];
      expect(b.spd).toBeGreaterThan(a.spd);
      expect(b.think).toBeLessThan(a.think);
      expect(b.err).toBeLessThan(a.err);
      expect(b.kickRate).toBeGreaterThanOrEqual(a.kickRate);
    }
  });
});

describe('Big Head Soccer physics and rules', () => {
  it('the ball bounces lower and lower on the grass, and bounces up off a head', () => {
    const m = quiet();
    m.ball = { x: 0, y: 5, vx: 0, vy: 0, spin: 0, rot: 0, power: 0, last: -1, ignore: null };
    const peaks: number[] = [];
    let up = false, top = 0;
    for (let i = 0; i < 120 * 6; i++) {
      run(m, core.DT);
      if (m.ball.vy > 0) { up = true; top = Math.max(top, m.ball.y); } else if (up) { peaks.push(top); up = false; top = 0; }
    }
    expect(peaks.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < peaks.length; i++) expect(peaks[i]).toBeLessThan(peaks[i - 1]);
    expect(m.ball.y).toBeCloseTo(core.BALL_R, 2);
    const h = quiet();
    h.P[0].x = 0;
    h.ball = { x: 0.1, y: 6, vx: 0, vy: 0, spin: 0, rot: 0, power: 0, last: -1, ignore: null };
    const ev = run(h, 1.2, still, still, () => h.ball.vy > 0 && h.ball.y > 3);
    expect(ev.some((e) => e.e === 'header')).toBe(true);
    expect(h.ball.vy).toBeGreaterThan(0);
  });

  it('the crossbar bounces a ball back up and a ball over the line is a goal', () => {
    const m = quiet();
    m.ball = { x: -7.7, y: 6, vx: 0, vy: 0, spin: 0, rot: 0, power: 0, last: -1, ignore: null };
    const ev = run(m, 3, still, still, () => m.phase !== 'play');
    expect(ev.some((e) => e.e === 'bar')).toBe(true);
    expect(m.them).toBe(0);
    const g = quiet();
    g.ball = { x: 0, y: 1.2, vx: 12, vy: 0, spin: 0, rot: 0, power: 0, last: 0, ignore: null };
    g.P[1].x = 0; g.P[1].y = 10;   // out of the way, up in the air
    const ev2 = run(g, 2, still, still, () => g.phase !== 'play');
    expect(ev2.some((e) => e.e === 'goal' && e.who === 0)).toBe(true);
    expect(g.you).toBe(1);
    run(g, 4);
    expect(g.phase).toBe('play');
    expect(g.ball.x).toBeCloseTo(0, 0);
  });

  it('a kick mid-swing sends the ball toward the other goal; a full power bar fires a power shot that blasts the keeper', () => {
    const m = quiet();
    m.P[0].x = -2;
    m.ball = { x: -1.2, y: core.BALL_R, vx: 0, vy: 0, spin: 0, rot: 0, power: 0, last: -1, ignore: null };
    const ev = run(m, 0.3, { ...still, kick: true });
    const k = ev.find((e) => e.e === 'kick');
    expect(k).toBeTruthy();
    expect(k.power).toBe(false);
    expect(m.ball.vx).toBeGreaterThan(8);
    expect(m.ball.vy).toBeGreaterThan(0);
    const p = quiet();
    p.P[0].x = -2; p.P[0].power = 1;
    p.P[1].x = 2;
    p.ball = { x: -1.2, y: 1.0, vx: 0, vy: 0, spin: 0, rot: 0, power: 0, last: -1, ignore: null };
    const ev2 = run(p, 1.0, { ...still, kick: true });
    expect(ev2.find((e) => e.e === 'kick').power).toBe(true);
    expect(p.P[0].power).toBeLessThan(0.2);
    expect(ev2.some((e) => e.e === 'blasted' && e.who === 1)).toBe(true);
    expect(p.P[1].x).toBeGreaterThan(2.5);
  });

  it('ninety seconds level means a golden goal, and the golden goal ends it', () => {
    const m = core.newMatch(1, 2);
    m.phase = 'play'; m.clock = 0.01;
    const ev = run(m, 0.1);
    expect(ev.some((e) => e.e === 'golden')).toBe(true);
    expect(m.golden).toBe(true);
    expect(m.over).toBe(false);
    m.phase = 'play';
    m.P[1].y = 10;
    m.ball = { x: 5, y: 1.2, vx: 12, vy: 0, spin: 0, rot: 0, power: 0, last: 0, ignore: null };
    run(m, 5);
    expect(m.over).toBe(true);
    expect(core.starsFor(m)).toBe(1);
    const w = core.newMatch(1, 3);
    w.phase = 'play'; w.clock = 0.01; w.you = 3; w.them = 0;
    run(w, 0.1);
    expect(w.over).toBe(true);
    expect(core.starsFor(w)).toBe(3);
  });
});

describe('Big Head Soccer matches', () => {
  it('a steady bot wins the first round; a player who never touches the pads loses it', () => {
    for (const s of [1, 2, 3]) {
      const m = match(1, s, core.STRONG);
      expect(m.over).toBe(true);
      expect(m.you, `seed ${s}: ${m.you}-${m.them}`).toBeGreaterThan(m.them);
      const idle = match(1, s, null);
      expect(idle.them, `idle seed ${s}: ${idle.you}-${idle.them}`).toBeGreaterThan(idle.you);
      expect(core.starsFor(idle)).toBe(0);
    }
  });
});

const NAMES = ['You', 'Rival', 'You shadow', 'Rival shadow', 'You pupil 1', 'You pupil 2', 'Rival pupil 1', 'Rival pupil 2', 'You kick leg', 'You kick boot', 'Rival kick leg', 'Rival kick boot', 'Ball', 'Ball shadow', 'Ball fire', 'Net left', 'Net right', 'Pad band', 'Pad left', 'Pad right', 'Pad jump', 'Pad kick', 'Pad kick face', 'Pad kick label', 'Power fill you', 'Power fill rival', 'Power track you', 'Rival shirt', 'Rival head'];

function pitch(level: number, demo = false, feed: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level, progress: '{}', won: false, canNext: false, resultTitle: '', resultStars: '', resultLine1: '', resultLine2: '', youScore: 0, themScore: 0, clock: '90', golden: false, themName: '', roundName: '', totalStars: 0, maxStars: 0 });
  for (const n of NAMES) f.named.set(n, new FakeActor(n));
  f.feed.mode = feed;
  f.named.set('Hair afro', new FakeActor('Hair afro', [0, 0, 0], ['rivalhair', 'rivalhair-afro']));
  f.named.set('Hair flat', new FakeActor('Hair flat', [0, 0, 0], ['rivalhair', 'rivalhair-flat']));
  const s = runScript(BHS_PLAY_SOURCE, 'Big head match', f, new FakeActor('Referee'), { demo });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame };
}

describe('Big head match script, headless', () => {
  it('runs on the thumb pads, kicks off the KICK pad and dresses the rival', () => {
    const h = pitch(1);
    expect(h.f.vars.get('themName')).toBe('Pip Puddle');
    expect(h.f.named.get('Hair flat')!.visible).toBe(true);
    expect(h.f.named.get('Hair afro')!.visible).toBe(false);
    expect(h.f.named.get('Rival shirt')!.color).toBe(BHS_OPPONENTS[0].kit);
    for (let i = 0; i < 90; i++) h.frame();
    expect(h.st.m.phase).toBe('play');
    const x0 = h.st.m.P[0].x;
    // Hold ▶ (second quarter of the bottom band).
    h.s.on('fingerDown', { x: 150, y: 800, finger: 1 });
    for (let i = 0; i < 30; i++) h.frame();
    expect(h.st.m.P[0].x).toBeGreaterThan(x0 + 1);
    h.s.on('fingerUp', { x: 150, y: 800, finger: 1, fingers: 0 });
    // KICK (last quarter).
    h.s.on('fingerDown', { x: 360, y: 800, finger: 2 });
    h.frame();
    expect(h.st.m.P[0].kickT).toBeGreaterThanOrEqual(0);
    h.s.on('fingerUp', { x: 360, y: 800, finger: 2, fingers: 0 });
    expect(h.f.sounds).toContain('whoosh');
    // A touch up on the pitch is not a pad.
    h.s.on('fingerDown', { x: 150, y: 300, finger: 3 });
    expect(Object.keys(h.st.fingers).length).toBe(0);
    expect(h.f.named.get('Pad kick')!.y).toBeLessThan(-5);
  });

  it('shows the results with stars after a win', () => {
    const h = pitch(1);
    for (let i = 0; i < 90; i++) h.frame();
    h.st.m.you = 4; h.st.m.them = 1; h.st.m.clock = 0.02;
    for (let i = 0; i < 60 * 3; i++) h.frame();
    expect(h.f.screens.has('Results')).toBe(true);
    expect(h.f.vars.get('won')).toBe(true);
    expect(JSON.parse(String(h.f.vars.get('progress'))).s[0]).toBe(3);
  });

  it('the title demo plays by itself', () => {
    const h = pitch(1, true);
    for (let i = 0; i < 60 * 30; i++) h.frame();
    expect(h.st.m.shots[0] + h.st.m.shots[1]).toBeGreaterThanOrEqual(2);
    expect(h.f.sounds.filter((x) => x === 'pop' || x === 'hit').length).toBeGreaterThan(5);
    expect(h.f.screens.has('Results')).toBe(false);
  });
});

describe('Big Head Soccer project', () => {
  const p = bigHeadSoccerProject();
  it('is a valid 2D project with a menu, the cup and the pitch', () => {
    expect(projectProblems(p)).toEqual([]);
    expect(p.example).toBe('bigheadsoccer');
    expect(p.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
  it('has the players, ball, nets and pads the play script moves, and every rival hair style', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of NAMES) expect(play.objects.filter((o) => o.name === n).length, n).toBe(1);
    for (const st of ['flat', 'bald', 'pony', 'mohawk', 'afro', 'band', 'spiky']) expect(play.objects.some((o) => o.tags?.includes(`rivalhair-${st}`)), st).toBe(true);
    const menu = p.scenes.find((s) => s.name === 'Menu')!;
    for (const n of NAMES.filter((x) => !x.startsWith('Pad') && !x.startsWith('Power track'))) expect(menu.objects.some((o) => o.name === n), `menu: ${n}`).toBe(true);
  });
});

describe('Big Head Soccer in a game feed', () => {
  /** Plays round `level` in a feed to a win and returns canNext. */
  function winRound(level: number, feed: 'play' | null) {
    const h = pitch(level, false, feed);
    for (let i = 0; i < 90; i++) h.frame();
    h.st.m.you = 3; h.st.m.them = 0; h.st.m.clock = 0.02;
    for (let i = 0; i < 60 * 3; i++) h.frame();
    expect(h.f.screens.has('Results')).toBe(true);
    expect(h.f.vars.get('youScore')).toBe(3);
    return h.f.vars.get('canNext');
  }

  it('the preview is the title match: it plays by itself and ignores the pads', () => {
    const h = pitch(1, true, 'preview');
    h.s.on('fingerDown', { x: 150, y: 800, finger: 1 });
    expect(Object.keys(h.st.fingers).length).toBe(0);
    for (let i = 0; i < 60 * 30; i++) h.frame();
    expect(h.st.m.shots[0] + h.st.m.shots[1]).toBeGreaterThanOrEqual(2);
    expect(h.f.screens.has('Results')).toBe(false);
  }, 60_000);

  it('a held pad the feed took back lets go', () => {
    const h = pitch(1, false, 'play');
    for (let i = 0; i < 90; i++) h.frame();
    h.s.on('fingerDown', { x: 150, y: 800, finger: 1 });
    expect(Object.keys(h.st.fingers).length).toBe(1);
    h.s.on('fingerUp', { x: 150, y: 780, finger: 1, fingers: 0, cancelled: true });
    expect(Object.keys(h.st.fingers).length).toBe(0);
  });

  it('the run is the three group games: wins chain to the next round until the third', () => {
    expect(winRound(1, 'play')).toBe(true);
    expect(winRound(2, 'play')).toBe(true);
    expect(winRound(3, 'play')).toBe(false);
    // Outside a feed the cup goes on to the quarter-final.
    expect(winRound(3, null)).toBe(true);
  }, 60_000);

  it('the gallery example carries its feed setup: round 1 at once, goals add up over the rounds', () => {
    const p = EXAMPLES.find((e) => e.id === 'bigheadsoccer')!.make();
    expect(p.settings.feed).toMatchObject({
      play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Menu', autoplay: 'none' },
      results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'youScore',
    });
    expect(p.settings.feed!.verticalInput).toBeFalsy();
    const menu = p.screens.find((s) => s.name === 'Menu screen')!;
    const hidden = menu.elements.filter((e) => e.showWhen);
    expect(hidden.map((e) => e.text)).toEqual(['Play the cup', '★ {totalStars} / {maxStars}']);
    for (const e of hidden) expect(e.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
  });
});
