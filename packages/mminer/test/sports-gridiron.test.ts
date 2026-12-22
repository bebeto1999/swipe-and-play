/**
 * Gridiron Drive: the season's teams get tougher and the plays are well formed; a pass leads its
 * receiver to where he will be; downs, first downs, turnovers on downs, touchdowns, sacks,
 * interceptions, field goals, punts and the play clock all follow the rules; a steady bot wins
 * week 1 and a player who never touches the screen loses it; and the play script runs headless
 * with a tapped play card and a touch-and-release throw.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { GRID_CORE, GRID_PLAYS, GRID_PLAY_SOURCE, GRID_TEAMS, gridironProject } from '../src/examples/sports/gridiron';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

/* eslint-disable @typescript-eslint/no-explicit-any */
const core = new Function(`${GRID_CORE}; return { DT, HALF, PLAY_CLOCK, TEAMS, PLAYS, OFF, DEF, newGame, pickPlay, stepGame, throwAt, endPlay, kickTap, kickWindow, botStep, rngOf, starsFor, routePos, leadFor, receivers, canThrow, steer, juke };`)() as any;

/** Steps until `done` says so (or the time runs out); returns the events seen. */
function until(g: any, done: () => boolean, seconds = 30) {
  const ev: any[] = [];
  for (let i = 0; i < seconds * 60 && !done(); i++) { core.stepGame(g); ev.push(...g.events); g.events.length = 0; }
  return ev;
}
/** Picks a play and runs to the snap. */
function snapPlay(g: any, i: number) {
  expect(core.pickPlay(g, i)).toBe(true);
  until(g, () => g.phase === 'live', 2);
  expect(g.phase).toBe('live');
}
/** Moves every defender far down the field so nobody covers or tackles. */
function clearDefence(g: any) { for (const k of core.DEF) { g.P.d[k].x = 0; g.P.d[k].y = g.los + 200; g.P.d[k].stun = 99; } }
function game(level: number, seed: number, bot: boolean) {
  const g = core.newGame(level, seed);
  const rng = core.rngOf(seed * 3 + 1);
  for (let i = 0; i < 60 * 60 * 40 && !g.over; i++) { if (bot) core.botStep(g, rng, 0.5); core.stepGame(g); g.events.length = 0; }
  return g;
}

describe('Gridiron teams and plays', () => {
  it('has a six-week season of teams that get tougher', () => {
    expect(GRID_TEAMS.length).toBe(6);
    for (let i = 1; i < GRID_TEAMS.length; i++) {
      const a = GRID_TEAMS[i - 1], b = GRID_TEAMS[i];
      expect(b.spd).toBeGreaterThan(a.spd);
      expect(b.react).toBeLessThan(a.react);
      expect(b.hold).toBeLessThan(a.hold);
      expect(b.rush).toBeGreaterThan(a.rush);
      expect(b.tackle).toBeGreaterThan(a.tackle);
      expect(b.td).toBeGreaterThan(a.td);
    }
    expect(new Set(GRID_TEAMS.map((t) => t.short)).size).toBe(6);
  });

  it('has three pass plays and a run, with routes that stay on the field', () => {
    expect(GRID_PLAYS.length).toBe(4);
    expect(GRID_PLAYS.filter((p) => p.kind === 'pass').length).toBe(3);
    expect(GRID_PLAYS[3].kind).toBe('run');
    const g = core.newGame(1, 1);
    for (let i = 0; i < GRID_PLAYS.length; i++) {
      core.pickPlay(g, i);
      for (const k of ['WR1', 'WR2', 'TE', 'RB']) for (let t = 0; t < 6; t += 0.25) {
        const r = core.routePos(g.P, k, t, g.los);
        expect(Math.abs(r[0])).toBeLessThanOrEqual(core.HALF);
      }
      if (GRID_PLAYS[i].kind === 'pass') expect(core.receivers(g.P).length).toBeGreaterThanOrEqual(3);
      g.phase = 'huddle';
    }
  });
});

describe('Gridiron rules', () => {
  it('a pass leads the receiver to where he will be, and with nobody near it is caught and run in', () => {
    const g = core.newGame(1, 3);
    snapPlay(g, 0);
    until(g, () => g.P.t >= 1.0);
    clearDefence(g);
    const wr = g.P.o.WR2;
    const L = core.leadFor(g, g.P, 'WR2');
    expect(core.throwAt(g, wr.x, wr.y)).toBe(true);
    expect(g.P.ball.to).toBe('WR2');
    const ev = until(g, () => !!g.P.carrier);
    const c = ev.find((e) => e.e === 'catch');
    expect(c).toBeTruthy();
    expect(Math.hypot(c.x - L.x, c.y - L.y)).toBeLessThan(0.4);
    expect(Math.hypot(wr.x - c.x, wr.y - c.y)).toBeLessThan(0.4);
    const ev2 = until(g, () => g.phase !== 'live');
    expect(ev2.some((e) => e.e === 'td')).toBe(true);
    until(g, () => g.phase !== 'dead');
    expect(g.you).toBe(7);
    expect(g.phase).toBe('theirs');
    until(g, () => g.phase === 'huddle');
    expect(g.quarter).toBe(2);
    expect(g.los).toBe(25);
  });

  it('an incomplete pass costs a down, ten yards earn a first down, four downs short hand the ball over', () => {
    const g = core.newGame(1, 4);
    snapPlay(g, 0);
    until(g, () => g.P.t >= 0.9);
    clearDefence(g);
    expect(core.throwAt(g, -core.HALF + 0.5, g.los + 30)).toBe(true);    // nobody there
    until(g, () => g.phase === 'huddle');
    expect(g.down).toBe(2);
    expect(g.los).toBe(25);
    snapPlay(g, 3);
    core.endPlay(g, 'tackle', 37);
    const ev = until(g, () => g.phase === 'huddle');
    expect(ev.some((e) => e.e === 'first')).toBe(true);
    expect([g.down, g.los, g.fd]).toEqual([1, 37, 47]);
    g.down = 4;
    snapPlay(g, 3);
    core.endPlay(g, 'tackle', 40);
    const ev2 = until(g, () => g.phase !== 'dead');
    expect(ev2.some((e) => e.e === 'downs')).toBe(true);
    expect(g.phase).toBe('theirs');
  });

  it('holding the ball gets the QB sacked, sooner against a better line', () => {
    const when = (lv: number) => {
      let t = 0;
      for (let s = 1; s <= 4; s++) { const g = core.newGame(lv, s); snapPlay(g, 0); const ev = until(g, () => g.phase !== 'live', 12); expect(ev.some((e) => e.e === 'sack')).toBe(true); t += g.P.t; }
      return t / 4;
    };
    const easy = when(1), hard = when(6);
    expect(easy).toBeLessThan(8);
    expect(hard).toBeLessThan(easy - 0.8);
    const g = core.newGame(1, 9);
    snapPlay(g, 1);
    until(g, () => g.phase !== 'live', 12);
    until(g, () => g.phase === 'huddle');
    expect(g.los).toBeLessThan(25);
    expect(g.down).toBe(2);
  });

  it('a throw into a defender standing on the spot is never caught: broken up or intercepted', () => {
    let ints = 0, catches = 0;
    for (let s = 1; s <= 30; s++) {
      const g = core.newGame(3, s);
      snapPlay(g, 2);
      until(g, () => g.P.t >= 1.2);
      const wr = g.P.o.WR1;
      core.throwAt(g, wr.x, wr.y);
      const ev = until(g, () => { const b = g.P.ball; if (b.state === 'air') { g.P.d.CB1.x = b.tx; g.P.d.CB1.y = b.ty; } return g.phase !== 'live' || !!g.P.carrier; }, 5);
      if (ev.some((e) => e.e === 'int')) ints++;
      if (ev.some((e) => e.e === 'catch')) catches++;
    }
    expect(ints).toBeGreaterThan(3);
    expect(catches).toBeLessThan(18);
  });

  it('kicks a field goal through the posts when you tap in time, misses wide when you do not, punts out of range', () => {
    const g = core.newGame(1, 5);
    g.los = 80; g.fd = 90; g.down = 4;
    expect(core.pickPlay(g, 4)).toBe(true);
    expect(g.phase).toBe('kick');
    expect(g.kick.dist).toBe(37);
    g.kick.a = 0; g.kick.t = 0;
    g.kick.a = 0;
    // Tap at the centre: the swing is at 0 at t = 0, so tap before any step.
    expect(core.kickTap(g)).toBe(true);
    const ev = until(g, () => g.phase !== 'kick', 5);
    expect(ev.find((e) => e.e === 'fg').good).toBe(true);
    expect(g.you).toBe(3);
    const h = core.newGame(1, 6);
    h.los = 70; h.fd = 80; h.down = 4;
    core.pickPlay(h, 4);
    until(h, () => Math.abs(h.kick.a) > 25, 5);
    core.kickTap(h);
    const ev2 = until(h, () => h.phase !== 'kick', 5);
    expect(ev2.find((e) => e.e === 'fg').good).toBe(false);
    expect(h.you).toBe(0);
    const k = core.newGame(1, 7);
    k.los = 30; k.down = 4;
    core.pickPlay(k, 4);
    expect(k.phase).toBe('punt');
    until(k, () => k.phase !== 'punt', 5);
    expect(k.phase).toBe('theirs');
    expect(core.pickPlay(core.newGame(1, 1), 4)).toBe(false);   // no kick card before 4th down
  });

  it('the play clock runs a play for you when you wait too long', () => {
    const g = core.newGame(1, 8);
    const ev = until(g, () => g.phase !== 'huddle', core.PLAY_CLOCK + 1);
    expect(ev.some((e) => e.e === 'clock')).toBe(true);
    expect(g.phase).toBe('pre');
  });
});

describe('Gridiron season', () => {
  it('a steady bot wins week 1 every time; a player who never touches the screen never wins', () => {
    for (const s of [1, 2, 3]) {
      const g = game(1, s, true);
      expect(g.over).toBe(true);
      expect(g.you, `seed ${s}: ${g.you}-${g.them}`).toBeGreaterThan(g.them);
      expect(core.starsFor(g)).toBeGreaterThanOrEqual(1);
      const idle = game(1, s, false);
      expect(idle.over).toBe(true);
      expect(idle.you).toBe(0);
      expect(core.starsFor(idle)).toBe(0);
    }
  });
});

const NAMES = ['Ball', 'Ball shadow', 'Scrimmage line', 'First down line', 'Aim line', 'Lead ring', 'Target ring', 'Carrier ring', 'Card 1', 'Card 2', 'Card 3', 'Card 4', 'Card 5', 'Card 5 title', 'Card 5 sub', 'Kick arrow', 'Kick edge L', 'Kick edge R', 'Banner', 'Banner title', 'Banner sub', 'End zone top', 'End zone top text'];
const PLAYER_KEYS = ['Off QB', 'Off C', 'Off G', 'Off RB', 'Off WR1', 'Off WR2', 'Off TE', 'Def DL1', 'Def DL2', 'Def LB', 'Def CB1', 'Def CB2', 'Def NB', 'Def S'];

function field(level: number, demo = false, feed: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level, progress: '{}', won: false, canNext: false, resultTitle: '', resultStars: '', resultLine1: '', resultLine2: '', youScore: 0, themScore: 0, oppName: '', oppShort: '', quarterLine: '', downLine: '', huddle: true, playClock: 25, hint: '', totalStars: 0, maxStars: 0 });
  for (const n of [...NAMES, ...PLAYER_KEYS]) f.named.set(n, new FakeActor(n));
  f.feed.mode = feed;
  const s = runScript(GRID_PLAY_SOURCE, 'Gridiron', f, new FakeActor('Coach'), { demo });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame };
}

describe('Gridiron script, headless', () => {
  it('runs a tapped play, throws on touch and release, and paints the other team', () => {
    const h = field(2);
    expect(h.f.vars.get('oppName')).toBe('Harbor Hawks');
    expect(h.f.named.get('Def CB1 body')).toBeUndefined();
    for (let i = 0; i < 30; i++) h.frame();
    expect(h.f.vars.get('downLine')).toContain('1st & 10');
    expect(h.f.named.get('Card 1')!.visible).toBe(true);
    expect(h.f.named.get('Card 5')!.visible).toBe(false);
    // Tap the first card (Slants) where it is drawn.
    const card = h.f.named.get('Card 1')!;
    h.s.on('pointerDown', { x: 100, y: 700, world: [card.x, card.y, 0] });
    h.s.on('pointerUp', { x: 100, y: 700, world: [card.x, card.y, 0] });
    expect(h.st.g.phase).toBe('pre');
    for (let i = 0; i < 60 * 1.6; i++) h.frame();
    expect(h.st.g.phase).toBe('live');
    // Touch the right receiver and let go.
    const wr = h.st.g.P.o.WR2;
    h.s.on('pointerDown', { x: 300, y: 300, world: [wr.x, wr.y, 0] });
    h.frame();
    expect(h.f.named.get('Aim line')!.visible).toBe(true);
    expect(h.f.named.get('Target ring')!.visible).toBe(true);
    h.s.on('pointerUp', { x: 300, y: 300, world: [wr.x, wr.y, 0] });
    h.frame();
    expect(h.f.sounds).toContain('whoosh');
    expect(h.st.g.stats.att).toBe(1);
    for (let i = 0; i < 60 * 12 && h.st.g.phase !== 'huddle' && h.st.g.phase !== 'theirs'; i++) {
      if (h.st.g.P && h.st.g.P.carrier) { h.s.on('pointerDown', { x: 300, y: 600, world: [8, 0, 0] }); h.frame(); h.s.on('pointerUp', { x: 300, y: 600, world: [8, 0, 0] }); }
      h.frame();
    }
    expect(['huddle', 'theirs']).toContain(h.st.g.phase);
  });

  it('shows the results and saves the stars when the game is won', () => {
    const h = field(1);
    const g = h.st.g;
    g.you = 35; g.them = 3; g.quarter = 4; g.phase = 'theirs'; g.timer = 0.05; g.theirs = { pts: 0, text: 'PUNT', line: '' };
    for (let i = 0; i < 60 * 3; i++) h.frame();
    expect(h.f.screens.has('Results')).toBe(true);
    expect(h.f.vars.get('won')).toBe(true);
    expect(h.f.vars.get('canNext')).toBe(true);
    expect(JSON.parse(String(h.f.vars.get('progress'))).s[0]).toBe(3);
  });

  it('the title demo plays by itself and never shows results', () => {
    const h = field(1, true);
    for (let i = 0; i < 60 * 60; i++) h.frame();
    expect(h.st.g.plays).toBeGreaterThan(3);
    expect(h.f.screens.has('Results')).toBe(false);
  });
});

describe('Gridiron Drive project', () => {
  const p = gridironProject();
  it('is a valid 2D project with a menu, the season and the field', () => {
    expect(projectProblems(p)).toEqual([]);
    expect(p.example).toBe('gridiron');
    expect(p.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
  it('has every object the play script looks for in the menu and the field', () => {
    for (const sc of p.scenes.filter((s) => s.name !== 'Levels')) {
      for (const n of [...NAMES, ...PLAYER_KEYS]) expect(sc.objects.filter((o) => o.name === n).length, `${sc.name}: ${n}`).toBe(1);
      for (const k of PLAYER_KEYS.filter((n) => n.startsWith('Def'))) for (const part of ['body', 'helmet', 'stripe']) expect(sc.objects.some((o) => o.name === `${k} ${part}`)).toBe(true);
    }
  });
});

describe('Gridiron Drive in a game feed', () => {
  it('the preview is the title game: it plays by itself and ignores touches', () => {
    const h = field(1, true, 'preview');
    for (let i = 0; i < 30; i++) h.frame();
    h.s.on('pointerDown', { x: 100, y: 700, world: [-6, h.st.g.los - 6, 0] });
    h.s.on('pointerUp', { x: 100, y: 700, world: [-6, h.st.g.los - 6, 0] });
    expect(h.st.touch).toBeNull();
    for (let i = 0; i < 60 * 40; i++) h.frame();
    expect(h.st.g.plays).toBeGreaterThan(2);
    expect(h.f.screens.has('Results')).toBe(false);
  }, 60_000);

  it('a touch on a receiver the feed took back never throws', () => {
    const h = field(1, false, 'play');
    for (let i = 0; i < 30; i++) h.frame();
    const card = h.f.named.get('Card 1')!;
    h.s.on('pointerDown', { x: 100, y: 700, world: [card.x, card.y, 0] });
    h.s.on('pointerUp', { x: 100, y: 700, world: [card.x, card.y, 0] });
    for (let i = 0; i < 60 * 1.6; i++) h.frame();
    expect(h.st.g.phase).toBe('live');
    const wr = h.st.g.P.o.WR2;
    h.s.on('pointerDown', { x: 300, y: 300, world: [wr.x, wr.y, 0] });
    h.frame();
    h.s.on('pointerUp', { x: 300, y: 200, world: [wr.x, wr.y + 4, 0], cancelled: true });
    h.frame();
    expect(h.st.g.stats.att).toBe(0);
    expect(h.st.aim).toBeNull();
    // Touch and let go still throws.
    const wr2 = h.st.g.P.o.WR2;
    h.s.on('pointerDown', { x: 300, y: 300, world: [wr2.x, wr2.y, 0] });
    h.s.on('pointerUp', { x: 300, y: 300, world: [wr2.x, wr2.y, 0] });
    expect(h.st.g.stats.att).toBe(1);
  }, 60_000);

  it('one game is the run: the results screen comes with your points, won or lost', () => {
    const h = field(1, false, 'play');
    const g = h.st.g;
    g.you = 14; g.them = 21; g.quarter = 4; g.phase = 'theirs'; g.timer = 0.05; g.theirs = { pts: 0, text: 'PUNT', line: '' };
    for (let i = 0; i < 60 * 3; i++) h.frame();
    expect(h.f.screens.has('Results')).toBe(true);
    expect(h.f.vars.get('won')).toBe(false);
    expect(h.f.vars.get('youScore')).toBe(14);
  });

  it('the gallery example carries its feed setup: week 1 at once, one game, the title demo as preview', () => {
    const p = EXAMPLES.find((e) => e.id === 'gridiron')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Menu', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'youScore' });
    expect(p.settings.feed!.results!.next).toBeUndefined();
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    const menu = p.screens.find((s) => s.name === 'Menu screen')!;
    const hidden = menu.elements.filter((e) => e.showWhen);
    expect(hidden.map((e) => e.text)).toEqual(['Play season', '★ {totalStars} / {maxStars}']);
    for (const e of hidden) expect(e.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
  });
});
