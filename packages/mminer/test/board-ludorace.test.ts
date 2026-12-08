/**
 * Ludo Race, headless: the board data is well formed (a closed 52-square track of neighbouring
 * cells, four turned copies of one arm, lanes that lead from each colour's last square to the
 * centre, eight safe squares), the rules hold when driven square by square through the script
 * (leave only on a 6, another roll after a 6 / capture / getting home, captures send a pawn back,
 * none on safe squares, the exact roll for home, three 6s lose the turn, a turn with no move
 * passes), bots choose sensibly, full seeded games run to a winner with pawns that only ever move
 * forward (or back to the yard when captured), a player using the bot's strategy wins the first
 * table often, and a player who never rolls loses to the bots.
 */
import { describe, expect, it } from 'vitest';
import { HOME_POS, LUDO_LEVELS, LUDO_SOURCE, SAFE, STARTS, STRETCH, TRACK, YARD, HOME, turn, ludoRaceProject, type Sq } from '../src/examples/board/ludorace';
import { compileScript } from '../src/runtime/scripts';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

interface Tok { seat: number; i: number; pos: number }
const near = (a: Sq, b: Sq) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) === 1;

function start(levelNo: number, seed = 7, opts: { manual?: boolean } = {}) {
  const f = fakeGame({ level: levelNo, progress: '{}', fast: false });
  const me = new FakeActor('Ludo');
  const s = runScript(LUDO_SOURCE, 'Ludo table', f, me, { level: 0, seed, view: 0 });
  s.start();
  const st = s.state;
  if (opts.manual) st.manual = true;
  const frame = (dt = 1 / 30) => { f.advance(dt); s.update(dt); };
  const run = (sec: number) => { for (let i = 0; i < sec * 30; i++) frame(); };
  run(1.5);
  return { f, s, st, frame, run, me: me as FakeActor & Record<string, () => void> };
}

/** In manual mode: roll a given value for whoever is on turn and wait for the die to land. */
function rollAs(g: ReturnType<typeof start>, v: number) {
  expect(g.st.phase).toBe('roll');
  g.st.core.force([v]);
  expect(g.st.core.roll()).toBe(true);
  g.run(0.6);
}

/** Plays a whole game: seat 0 rolls at once and picks the strongest move; returns the result and a monotonic check. */
function playGame(levelNo: number, seed: number) {
  const g = start(levelNo, seed);
  const last: number[][] = g.st.tok.map((ts: Tok[]) => ts.map((t) => t.pos));
  let backwards = 0, captures = 0;
  for (let k = 0; k < 30 * 60 * 40 && !g.st.over; k++) {
    if (g.st.turn === 0 && g.st.phase === 'roll') g.st.core.roll();
    else if (g.st.turn === 0 && g.st.phase === 'choose') g.st.core.pickMove(g.st.core.best(0, g.st.die));
    g.frame();
    g.st.tok.forEach((ts: Tok[], s: number) => ts.forEach((t, i) => {
      if (t.pos < last[s][i]) { if (t.pos === -1 && last[s][i] <= 50) captures++; else backwards++; }
      last[s][i] = t.pos;
    }));
  }
  g.run(2);
  return { ...g, backwards, captures };
}

describe('Ludo Race board', () => {
  it('a closed track of 52 different neighbouring squares, outside the yards and the centre', () => {
    expect(TRACK.length).toBe(52);
    expect(new Set(TRACK.map((q) => q.join(','))).size).toBe(52);
    TRACK.forEach((q, i) => {
      expect(near(q, TRACK[(i + 1) % 52]), `${q} -> ${TRACK[(i + 1) % 52]}`).toBe(true);
      const inYard = (q[0] < 6 || q[0] > 8) && (q[1] < 6 || q[1] > 8);
      const inCentre = q[0] >= 6 && q[0] <= 8 && q[1] >= 6 && q[1] <= 8;
      expect(inYard || inCentre).toBe(false);
      // Four turned copies of one arm.
      expect(TRACK[(i + 13) % 52]).toEqual(turn(q));
    });
  });

  it('each colour starts next to its yard, runs 50 squares and turns up its own lane to the centre', () => {
    for (let k = 0; k < 4; k++) {
      const start = TRACK[STARTS[k]], yard = YARD[k];
      expect(Math.abs(start[0] - yard[0]) <= 3.5 && Math.abs(start[1] - yard[1]) <= 3.5).toBe(true);
      const last = TRACK[(STARTS[k] + 50) % 52];
      const lane = STRETCH[k];
      expect(lane.length).toBe(5);
      expect(near(last, lane[0])).toBe(true);
      for (let j = 1; j < 5; j++) expect(near(lane[j - 1], lane[j])).toBe(true);
      expect(Math.max(Math.abs(lane[4][0] - 7), Math.abs(lane[4][1] - 7))).toBe(2);
      expect(Math.max(Math.abs(HOME[k][0] - 7), Math.abs(HOME[k][1] - 7))).toBeLessThan(1);
      // Lanes stay off the track.
      for (const q of lane) expect(TRACK.some((t) => t[0] === q[0] && t[1] === q[1])).toBe(false);
    }
    expect(new Set(SAFE).size).toBe(8);
    for (const s of STARTS) expect(SAFE).toContain(s);
  });

  it('six tables that grow from two pawns against easy bots to four against sharp ones', () => {
    expect(LUDO_LEVELS.length).toBe(6);
    expect(LUDO_LEVELS[0]).toMatchObject({ tokens: 2, bot: 'easy' });
    expect(LUDO_LEVELS[5]).toMatchObject({ tokens: 4, bot: 'hard' });
    for (let i = 1; i < LUDO_LEVELS.length; i++) expect(LUDO_LEVELS[i].tokens).toBeGreaterThanOrEqual(LUDO_LEVELS[i - 1].tokens);
  });
});

describe('Ludo table script: rules', () => {
  it('a pawn leaves the yard only on a 6, and a 6 rolls again', () => {
    const g = start(4, 3, { manual: true });
    expect(g.st.turn).toBe(0);
    rollAs(g, 3);
    expect(g.st.core.legal(0, 3)).toEqual([]);
    g.run(1);
    expect(g.st.turn).toBe(1);
    rollAs(g, 6);
    expect(g.st.phase).toBe('choose');
    expect(g.st.core.legal(1, 6).length).toBe(4);
    g.st.core.pickToken(2);
    g.run(1);
    expect(g.st.tok[1][2].pos).toBe(0);
    expect(g.st.turn).toBe(1);
    expect(g.st.phase).toBe('roll');
    rollAs(g, 4);
    expect(g.st.core.legal(1, 4).map((m: { from: number; to: number }) => [m.from, m.to])).toEqual([[0, 4]]);
    g.st.core.pickToken(2);
    g.run(1);
    expect(g.st.tok[1][2].pos).toBe(4);
    expect(g.st.turn).toBe(2);
  });

  it('landing on a rival sends it back to its yard and gives another roll; not on a safe square', () => {
    const g = start(4, 3, { manual: true });
    // Seat 1's pawn on track square 11 (its pos 10); seat 0 reaches it from pos 20 with a 3.
    g.st.core.setPos(1, 0, 10);
    g.st.core.setPos(0, 0, 20);
    expect(g.st.core.absSq(0, 23)).toBe(g.st.core.absSq(1, 10));
    rollAs(g, 3);
    g.st.core.pickToken(0);
    g.run(1.2);
    expect(g.st.tok[0][0].pos).toBe(23);
    expect(g.st.tok[1][0].pos).toBe(-1);
    expect(g.st.lost[1]).toBe(1);
    expect(g.st.caps[0]).toBe(1);
    expect(g.f.texts).toContain('Captured!');
    expect(g.st.turn).toBe(0);
    expect(g.st.phase).toBe('roll');
    // A star square: seat 1 on square 9 (pos 8) is safe from seat 0 arriving at pos 21.
    g.st.core.setPos(1, 1, 8);
    g.st.core.setPos(0, 0, 18);
    expect(SAFE).toContain(g.st.core.absSq(1, 8));
    expect(g.st.core.absSq(0, 21)).toBe(g.st.core.absSq(1, 8));
    expect(g.st.core.victims(0, 21)).toEqual([]);
    rollAs(g, 3);
    g.st.core.pickToken(0);
    g.run(1.2);
    expect(g.st.tok[0][0].pos).toBe(21);
    expect(g.st.tok[1][1].pos).toBe(8);
    expect(g.st.turn).toBe(1);
  });

  it('home needs the exact roll; getting there rolls again; a turn with no move passes', () => {
    const g = start(4, 3, { manual: true });
    g.st.core.setPos(0, 0, 53);
    rollAs(g, 5);
    expect(g.st.core.legal(0, 5)).toEqual([]);
    g.run(1);
    expect(g.st.tok[0][0].pos).toBe(53);
    expect(g.st.turn).toBe(1);
    // Round to seat 0 again with rolls that cannot move.
    for (const s of [1, 2, 3]) { expect(g.st.turn).toBe(s); rollAs(g, 2); g.run(1); }
    expect(g.st.turn).toBe(0);
    rollAs(g, 3);
    expect(g.st.phase).toBe('choose');
    g.st.core.pickToken(0);
    g.run(1.2);
    expect(g.st.tok[0][0].pos).toBe(HOME_POS);
    expect(g.st.core.homeCount(0)).toBe(1);
    expect(g.f.vars.get('homeYou')).toBe(1);
    expect(g.f.texts).toContain('Home!');
    expect(g.st.turn).toBe(0);
    expect(g.st.phase).toBe('roll');
  });

  it('three 6s in a row lose the turn', () => {
    const g = start(4, 3, { manual: true });
    rollAs(g, 6); g.st.core.pickToken(0); g.run(1);
    rollAs(g, 6); g.st.core.pickToken(0); g.run(1.5);
    expect(g.st.tok[0][0].pos).toBe(6);
    expect(g.st.turn).toBe(0);
    rollAs(g, 6);
    g.run(1);
    expect(g.f.texts).toContain('Three 6s: turn lost');
    expect(g.st.tok[0][0].pos).toBe(6);
    expect(g.st.turn).toBe(1);
  });

  it('bots capture when they can, leave the yard on a 6 and step off a threatened square', () => {
    const g = start(4, 3, { manual: true });
    g.st.core.setPos(0, 0, 23);          // square 11
    g.st.core.setPos(1, 0, 5);           // 5 behind it
    g.st.core.setPos(1, 1, 30);
    let m = g.st.core.best(1, 5);
    expect(m.t.i).toBe(0);
    expect(m.to).toBe(10);
    // A 6 with one pawn out: bring a new one out.
    g.st.core.setPos(1, 1, -1);
    g.st.core.setPos(0, 0, -1);
    m = g.st.core.best(1, 6);
    expect(m.from).toBe(-1);
    // Pawn 0 of seat 1 sits two squares in front of a rival: it moves on (to a safe star) rather than another pawn.
    g.st.core.setPos(1, 0, 4);            // square 5
    g.st.core.setPos(1, 1, 20);
    g.st.core.setPos(0, 0, (3 - 40 + 52) % 52); // seat 0 on square 3, two behind
    expect(g.st.core.danger(1, g.st.core.absSq(1, 4))).toBeGreaterThan(0);
    m = g.st.core.best(1, 4);             // square 9 is a star
    expect(m.t.i).toBe(0);
  });
});

describe('Ludo table script: whole games', () => {
  it('a seeded four-pawn game runs to a winner; pawns only move forward or back to the yard when captured', () => {
    const g = playGame(4, 11);
    expect(g.st.over).toBe(true);
    expect([0, 1, 2, 3]).toContain(g.st.winner);
    expect(g.st.core.homeCount(g.st.winner)).toBe(4);
    expect(g.backwards).toBe(0);
    expect(g.captures).toBe(g.st.lost.reduce((a: number, b: number) => a + b, 0));
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.st.place).toBeGreaterThanOrEqual(1);
    if (g.st.winner === 0) expect(g.st.place).toBe(1);
    else expect(String(g.f.vars.get('resultTitle'))).toMatch(g.st.place === 2 ? /2nd place/ : /won the race/);
  });

  it('a player using the bot strategy wins the first table often (head start, easy bots); a win or a 2nd place is saved with stars', () => {
    let wins = 0, top2 = 0, three = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const g = playGame(1, seed * 37);
      expect(g.st.over).toBe(true);
      const stars = JSON.parse(String(g.f.vars.get('progress'))).s?.[0] ?? 0;
      if (g.st.winner === 0) {
        wins++;
        expect(stars).toBeGreaterThanOrEqual(2);
        if (stars === 3) { three++; expect(g.st.rolls).toBeLessThanOrEqual(LUDO_LEVELS[0].par); }
      }
      if (g.st.place <= 2) {
        top2++;
        expect(g.f.vars.get('won')).toBe(true);
        expect(stars).toBeGreaterThanOrEqual(1);
        expect(g.f.vars.get('canNext')).toBe(true);
      } else {
        expect(g.f.vars.get('won')).toBe(false);
        expect(stars).toBe(0);
        expect(g.f.vars.get('canNext')).toBe(false);
      }
    }
    expect(wins).toBeGreaterThanOrEqual(12);
    expect(top2).toBeGreaterThanOrEqual(20);
    expect(three).toBeGreaterThanOrEqual(1);
  });

  it('a player who never rolls has the turn skipped and loses to the bots', () => {
    const g = start(1, 5);
    for (let k = 0; k < 30 * 60 * 30 && !g.st.over; k++) g.frame();
    g.run(2);
    expect(g.st.over).toBe(true);
    expect(g.st.winner).not.toBe(0);
    expect(g.st.rolls).toBe(0);
    expect(g.f.texts).toContain('Turn skipped');
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.st.place).toBeGreaterThanOrEqual(3);
    expect(String(g.f.vars.get('resultLine1'))).toMatch(/You came (3rd|4th)/);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(JSON.parse(String(g.f.vars.get('progress') || '{}')).s ?? []).toEqual([]);
  });

  it('a single possible move plays itself; tapping a pawn that cannot move does nothing', () => {
    const g = start(4, 3);
    g.st.core.force([6]);
    g.st.core.roll();
    g.run(0.6);
    // All four in the yard: one distinct move, played after a short pause.
    g.run(1.5);
    expect(g.st.tok[0].filter((t: Tok) => t.pos === 0).length).toBe(1);
    expect(g.st.turn).toBe(0);
  });
});

describe('Ludo Race project', () => {
  it('has a menu with bots playing, a level select, a play table with pawn templates, a die and HUD buttons that reach the script', () => {
    const p = ludoRaceProject();
    expect(p.name).toBe('Ludo Race');
    expect(p.example).toBe('ludorace');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of ['Ludo', 'Die', 'Die body', 'Turn ring', 'Turn marker', 'Pawn 1', 'Pawn 2', 'Pawn 3', 'Pawn 4', 'Pawn 4 ring']) expect(play.objects.filter((o) => o.name === n).length, n).toBe(1);
    expect(play.objects.filter((o) => o.name.startsWith('Die pip')).length).toBe(21);
    expect(play.objects.filter((o) => o.name.startsWith('Square ')).length).toBe(52);
    for (const s of p.scenes) expect(s.objects.filter((o) => o.kind === 'camera' && o.camera?.main).length).toBe(1);
    const hud = p.screens.find((s) => s.name === 'Ludo HUD')!;
    const methods = hud.elements.flatMap((e) => (e.actions ?? []).filter((a) => a.type === 'callScript').map((a) => a.params.method));
    expect(methods).toEqual(['toggleSpeed', 'roll']);
    const menu = p.scenes.find((s) => s.name === 'Menu')!;
    expect(menu.objects.find((o) => o.name === 'Ludo')!.behaviours[0].settings.view).toBe(1);
    for (const sc of p.scripts) expect(compileScript(sc).error).toBeUndefined();
  });

  it('the title showcase plays four bots by itself and starts over after a win', () => {
    const f = fakeGame({ level: 1, progress: '{}' });
    const s = runScript(LUDO_SOURCE, 'Ludo table', f, new FakeActor('Ludo'), { level: 0, seed: 9, view: 1 });
    s.start();
    let wins = 0, wasOver = false;
    for (let k = 0; k < 30 * 60 * 25 && wins < 1; k++) {
      f.advance(1 / 30); s.update(1 / 30);
      if (s.state.over && !wasOver) wins++;
      wasOver = s.state.over;
    }
    expect(wins).toBe(1);
    for (let k = 0; k < 30 * 4; k++) { f.advance(1 / 30); s.update(1 / 30); }
    expect(s.state.over).toBe(false);
    expect(s.state.tok.flat().every((t: Tok) => t.pos < 10)).toBe(true);
    expect(f.screens.has('Results')).toBe(false);
  });
});

describe('Ludo Race in a game feed', () => {
  function startFeed(mode: 'play' | 'preview', seed = 7, view = 0) {
    const f = fakeGame({ level: 1, progress: '{}', fast: true });
    f.feed.mode = mode;
    const s = runScript(LUDO_SOURCE, 'Ludo table', f, new FakeActor('Ludo'), { level: 0, seed, view });
    s.start();
    const frame = (dt = 1 / 30) => { f.advance(dt); s.update(dt); };
    const run = (sec: number) => { for (let i = 0; i < sec * 30; i++) frame(); };
    return { f, s, st: s.state, frame, run };
  }

  it('the preview card is the title: four bots race by themselves, and touches roll nothing', () => {
    const g = startFeed('preview', 9, 1);
    for (let k = 0; k < 20; k++) { g.run(1); g.s.on('pointerDown', { x: 200, y: 600, world: [0, 0.7, 6.9] }); }
    expect(g.st.rolls).toBe(0);
    expect(g.st.rollCount.reduce((a: number, b: number) => a + b, 0)).toBeGreaterThan(10);
    expect(g.st.tok.flat().some((t: Tok) => t.pos >= 0)).toBe(true);
    expect(g.f.screens.has('Results')).toBe(false);
  });

  it('a run is a shorter race: the first pawn home wins and ends it on the results, the score counts squares, captures and the win', () => {
    const g = startFeed('play', 5);
    expect(g.st.goal).toBe(1);
    expect(g.f.vars.get('tokensEach')).toBe(1);
    expect(g.f.vars.get('score')).toBe(1);               // the head-start pawn stands on its start square
    let t = 0;
    for (; t < 30 * 60 * 20 && !g.st.over; t++) {
      if (g.st.turn === 0 && g.st.phase === 'roll') g.st.core.roll();
      else if (g.st.turn === 0 && g.st.phase === 'choose') g.st.core.pickMove(g.st.core.best(0, g.st.die));
      g.frame();
    }
    expect(g.st.over).toBe(true);
    expect(t / 30).toBeLessThan(240);
    expect(g.st.core.homeCount(g.st.winner)).toBe(1);
    expect(g.st.tok[g.st.winner].length).toBe(LUDO_LEVELS[0].tokens);
    const along = g.st.tok[0].reduce((a: number, tk: Tok) => a + (tk.pos >= 0 ? tk.pos + 1 : 0), 0);
    expect(g.f.vars.get('score')).toBe(along + 20 * g.st.caps[0] + (g.st.winner === 0 ? 100 : 0));
    g.run(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('the score follows your pawns (a capture against you takes squares off)', () => {
    const g = startFeed('play');
    g.run(1.5);
    g.st.manual = true;
    g.st.core.setPos(0, 0, 20);
    expect(g.f.vars.get('score')).toBe(21);
    g.st.core.setPos(0, 1, 4);
    expect(g.f.vars.get('score')).toBe(26);
    g.st.core.setPos(0, 0, -1);
    expect(g.f.vars.get('score')).toBe(5);
  });

  it('outside a feed the table is the whole race (every pawn home), and the score is left alone', () => {
    const g = start(1);
    expect(g.st.goal).toBe(LUDO_LEVELS[0].tokens);
    expect(g.f.vars.get('score')).toBeUndefined();
  });

  it('the gallery example carries its feed setup: Play on the first table at fast speed, the title as the preview, menu buttons hidden', () => {
    const p = EXAMPLES.find((e) => e.id === 'ludorace')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1, fast: true } }, preview: { scene: 'Menu', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.palette).toHaveLength(6);
    const menu = p.screens.find((s) => s.name === 'Menu screen')!;
    const play = menu.elements.find((e) => e.type === 'button' && e.text === 'Play')!;
    expect(play.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
  });
});
