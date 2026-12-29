/**
 * Chess Club, headless: the move generator matches the standard perft counts, the special rules
 * (castling, en passant, promotion, check, mate, stalemate, repetition, the 50-move rule, bare
 * kings) hold, the search finds mates and grabs loose queens without taking poisoned pawns, and it
 * runs in slices of at most SLICE_NODES nodes a frame. Through the play script: a scripted bot beats
 * the first rival and saves its stars, a player who does nothing never wins, undo, hint and the
 * promotion choice work, and the menu showcase plays on its own.
 */
import { describe, expect, it } from 'vitest';
import { CHESS_LEVELS, CHESS_SOURCE, HINTS, SLICE_NODES, chessClubProject, chessEngine } from '../src/examples/board/chessclub';
import { compileScript } from '../src/runtime/scripts';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

const E = chessEngine();
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** The engine's move for a FEN (run to the end, no frame limits). */
function think(fen: string, depth: number, nodes = 60000) {
  const pos = E.parseFen(fen);
  const S = E.makeSearch(pos, { depth, nodes, noise: 0 });
  while (!E.searchStep(S, 100000, 1e9)) { /* run */ }
  return { S, uci: E.sqName(S.best.from) + E.sqName(S.best.to), san: E.moveSan(pos, S.best, E.legalMoves(pos)) };
}
function uciList(fen: string): string[] {
  return E.legalMoves(E.parseFen(fen)).map((m: { from: number; to: number }) => E.sqName(m.from) + E.sqName(m.to));
}

function start(o: { level?: number; fen?: string; view?: number; seed?: number } = {}) {
  const f = fakeGame({ level: o.level ?? 1, progress: '{}' });
  const me = new FakeActor('Match') as FakeActor & Record<string, () => void>;
  const s = runScript(CHESS_SOURCE, 'Chess match', f, me, { level: 0, view: o.view ?? 0, seed: o.seed ?? 7, fen: o.fen ?? '' });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  for (let i = 0; i < 70; i++) frame();
  return { f, s, st: s.state, frame, me };
}
type G = ReturnType<typeof start>;
function waitForPlayer(g: G, max = 60 * 120) {
  for (let i = 0; i < max && g.st.phase !== 'player' && !g.st.over; i++) g.frame();
}

describe('Chess Club engine', () => {
  it('perft: start position', () => {
    expect(E.perft(E.parseFen(START), 1)).toBe(20);
    expect(E.perft(E.parseFen(START), 2)).toBe(400);
    expect(E.perft(E.parseFen(START), 3)).toBe(8902);
  });

  it('perft: Kiwipete (castling, pins, en passant)', () => {
    const kiwi = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
    expect(E.perft(E.parseFen(kiwi), 1)).toBe(48);
    expect(E.perft(E.parseFen(kiwi), 2)).toBe(2039);
  });

  it('perft: endgame pins and en passant, promotions', () => {
    expect(E.perft(E.parseFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1'), 3)).toBe(2812);
    expect(E.perft(E.parseFen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1'), 3)).toBe(9467);
  });

  it('make and unmake leave the position as it was; FEN round-trips', () => {
    const pos = E.parseFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
    const before = E.toFen(pos);
    for (const m of E.legalMoves(pos)) { E.makeMove(pos, m); E.unmakeMove(pos, m); }
    expect(E.toFen(pos)).toBe(before);
    expect(E.toFen(E.parseFen(START))).toBe(START);
  });

  it('castles both ways, never through check, and moves the rook', () => {
    expect(uciList('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')).toEqual(expect.arrayContaining(['e1g1', 'e1c1']));
    const blocked = uciList('r3kr2/8/8/8/8/8/8/R3K2R w KQq - 0 1');
    expect(blocked).not.toContain('e1g1');
    expect(blocked).toContain('e1c1');
    expect(uciList('4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1')).not.toContain('e1c1');   // in check: no castling
    const pos = E.parseFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    E.makeMove(pos, E.legalMoves(pos).find((m: { flag: number }) => m.flag === 3));
    expect(E.toFen(pos)).toBe('r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1');
  });

  it('takes en passant and promotes to any of four pieces', () => {
    const pos = E.parseFen('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2');
    const ep = E.legalMoves(pos).find((m: { flag: number }) => m.flag === 2);
    expect(ep).toBeTruthy();
    expect(E.moveSan(pos, ep, E.legalMoves(pos))).toBe('exd6');
    E.makeMove(pos, ep);
    expect(E.toFen(pos)).toBe('4k3/8/3P4/8/8/8/8/4K3 b - - 0 2');
    const promos = E.legalMoves(E.parseFen('4k3/1P6/8/8/8/8/8/4K3 w - - 0 1')).filter((m: { promo: number }) => m.promo);
    expect(promos.map((m: { promo: number }) => m.promo & 7).sort()).toEqual([2, 3, 4, 5]);
  });

  it('writes moves in algebraic notation with checks, mates and disambiguation', () => {
    const p = E.parseFen(START);
    const legal = E.legalMoves(p);
    const find = (u: string) => legal.find((m: { from: number; to: number }) => E.sqName(m.from) + E.sqName(m.to) === u);
    expect(E.moveSan(p, find('e2e4'), legal)).toBe('e4');
    expect(E.moveSan(p, find('g1f3'), legal)).toBe('Nf3');
    const q = E.parseFen('4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1');
    const ql = E.legalMoves(q);
    expect(E.moveSan(q, ql.find((m: { from: number; to: number }) => E.sqName(m.from) === 'b1' && E.sqName(m.to) === 'd2'), ql)).toBe('Nbd2');
    const r = E.parseFen('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
    const rl = E.legalMoves(r);
    expect(E.moveSan(r, rl.find((m: { from: number; to: number }) => E.sqName(m.to) === 'a8'), rl)).toBe('Ra8#');
  });

  it('knows checks, bare kings and positions for repetition', () => {
    expect(E.inCheck(E.parseFen('4k3/8/8/8/8/8/8/4R1K1 b - - 0 1'))).toBe(true);
    expect(E.insufficient(E.parseFen('4k3/8/8/8/8/8/8/4KN2 w - - 0 1'))).toBe(true);
    expect(E.insufficient(E.parseFen('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'))).toBe(false);
    // An en passant square nobody can use does not make a new position.
    expect(E.posKey(E.parseFen('4k3/8/8/8/4P3/8/8/4K3 b - e3 0 1'))).toBe(E.posKey(E.parseFen('4k3/8/8/8/4P3/8/8/4K3 b - - 0 1')));
    expect(E.posKey(E.parseFen('4k3/8/8/8/3pP3/8/8/4K3 b - e3 0 1'))).not.toBe(E.posKey(E.parseFen('4k3/8/8/8/3pP3/8/8/4K3 b - - 0 1')));
  });
});

describe('Chess Club search', () => {
  it('finds mate in one for either side', () => {
    const w = think('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 3);
    expect(w.uci).toBe('a1a8');
    expect(w.S.score).toBeGreaterThan(E.MATE - 500);
    expect(think('r5k1/8/8/8/8/8/5PPP/6K1 b - - 0 1', 3).san).toBe('Ra1#');
  });

  it('takes a loose queen and leaves a poisoned pawn alone', () => {
    expect(think('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', 2).uci).toBe('d1d5');
    for (let lv = 2; lv <= 3; lv++) {
      const r = think('4k3/8/8/3q4/3P4/2P5/8/4K3 b - - 0 1', CHESS_LEVELS[lv - 1].depth);
      expect(r.uci).not.toBe('d5d4');
    }
  });

  it('does not hang its queen at the Club level', () => {
    // Black's queen is attacked by the knight; it must step to a square nothing takes for free.
    const fen = 'r1b1kbnr/pppp1ppp/2n5/4p1q1/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 3 3';
    const r = think(fen, CHESS_LEVELS[2].depth, CHESS_LEVELS[2].nodes);
    const pos = E.parseFen(fen);
    E.makeMove(pos, E.legalMoves(pos).find((m: { from: number; to: number }) => m.from === r.S.best.from && m.to === r.S.best.to));
    const queen = pos.b.findIndex((p: number) => p === 13);
    expect(queen).toBeGreaterThanOrEqual(0);
    // No white move takes the queen with something worth less.
    const takers = E.legalMoves(pos).filter((m: { to: number; p: number }) => m.to === queen && (m.p & 7) < 5);
    expect(takers).toEqual([]);
  });

  it('stops after its slice and carries on next time; never more than the frame budget', () => {
    const S = E.makeSearch(E.parseFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'), { depth: 4, nodes: 50000, noise: 0 });
    let steps = 0, most = 0;
    while (!S.done) {
      const before = S.nodes;
      E.searchStep(S, 500, 1e9);
      most = Math.max(most, S.nodes - before);
      steps++;
    }
    expect(steps).toBeGreaterThan(5);
    expect(most).toBeLessThanOrEqual(500);
    expect(S.best).toBeTruthy();
    expect(S.depthDone).toBeGreaterThanOrEqual(3);
  });
});

describe('Chess match script, headless', () => {
  it('a scripted bot (a 3-ply search) beats the first rival and saves the stars', () => {
    const g = start({ level: 1, seed: 11 });
    expect(g.f.vars.get('levelName')).toBe(`${CHESS_LEVELS[0].who} · ${CHESS_LEVELS[0].name}`);
    for (let k = 0; k < 150 && !g.st.over; k++) {
      waitForPlayer(g);
      if (g.st.over) break;
      const pos = E.parseFen(g.st.core.fen());
      const S = E.makeSearch(pos, { depth: 3, nodes: 15000, noise: 0, history: g.st.keys.slice() });
      while (!E.searchStep(S, 100000, 1e9)) { /* run */ }
      expect(g.st.core.tap(S.best.from)).toBe(true);
      expect(g.st.core.marks('select')).toEqual([E.sqName(S.best.from)]);
      g.st.core.tap(S.best.to);
      if (g.st.phase === 'promote') g.me.promoteQueen();
    }
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    const progress = JSON.parse(String(g.f.vars.get('progress')));
    expect(progress.s[0]).toBeGreaterThanOrEqual(2);
    expect(g.f.vars.get('canNext')).toBe(true);
    expect(String(g.f.vars.get('moveList'))).toContain('#');
    g.f.advance(3);
    expect(g.f.screens.has('Results')).toBe(true);
    // The rival thought in slices.
    expect(g.st.maxSlice).toBeLessThanOrEqual(SLICE_NODES);
  }, 60000);

  it('a player who does nothing never wins: the rival waits for a move', () => {
    const g = start({ level: 1 });
    for (let i = 0; i < 60 * 60; i++) g.frame();
    expect(g.st.over).toBe(false);
    expect(g.st.phase).toBe('player');
    expect(g.st.sans.length).toBe(0);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('status')).toBe('Your move');
  });

  it('only lets you pick up your own pieces and move them legally', () => {
    const g = start({ level: 1 });
    expect(g.st.core.tap('e7')).toBe(false);          // the rival's pawn
    expect(g.st.core.tap('e2')).toBe(true);
    expect(g.st.core.marks('move').sort()).toEqual(['e3', 'e4']);
    g.st.core.tap('e5');                               // not a legal square: nothing moves
    expect(g.st.sans.length).toBe(0);
    g.st.core.tap('e2'); g.st.core.tap('e4');
    expect(g.st.sans).toEqual(['e4']);
    expect(g.st.phase).not.toBe('player');
    expect(g.st.core.marks('last').sort()).toEqual(['e2', 'e4']);
    waitForPlayer(g);
    expect(g.st.sans.length).toBe(2);                  // the rival answered
  });

  it('checkmate wins with three stars; the results screen follows', () => {
    const g = start({ level: 2, fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1' });
    g.st.core.tap('a1'); g.st.core.tap('a8');
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('resultStars')).toBe('★★★');
    expect(JSON.parse(String(g.f.vars.get('progress'))).s[1]).toBe(3);
    expect(g.f.texts).toContain('Checkmate!');
    g.f.advance(3);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('stalemate, the 50-move rule and threefold repetition are draws with no star', () => {
    const s = start({ level: 1, fen: '7k/8/8/6Q1/8/8/8/K7 w - - 0 1' });
    s.st.core.tap('g5'); s.st.core.tap('g6');
    expect(s.st.over).toBe(true);
    expect(s.f.vars.get('won')).toBe(false);
    expect(s.f.vars.get('resultLine1')).toBe('Stalemate');

    const fifty = start({ level: 1, fen: '4k3/8/8/8/8/8/8/R3K3 w - - 99 80' });
    fifty.st.core.tap('a1'); fifty.st.core.tap('a2');
    expect(fifty.st.over).toBe(true);
    expect(fifty.f.vars.get('resultLine1')).toBe('50-move rule');

    const rep = start({ level: 1, fen: '4k3/8/8/8/8/8/8/R3K1N1 w - - 0 1' });
    const after = E.parseFen('4k3/8/8/8/8/8/8/R3K1N1 w - - 0 1');
    E.makeMove(after, E.legalMoves(after).find((m: { from: number; to: number }) => E.sqName(m.from) === 'g1' && E.sqName(m.to) === 'f3'));
    rep.st.keys.push(E.posKey(after), E.posKey(after));   // seen twice before
    rep.st.core.tap('g1'); rep.st.core.tap('f3');
    expect(rep.st.over).toBe(true);
    expect(rep.f.vars.get('resultLine1')).toBe('Threefold repetition');
    expect(rep.f.vars.get('progress')).toBe('{}');
  });

  it('a pawn on the last rank asks which piece to become', () => {
    const g = start({ level: 1, fen: '4k3/1P6/8/8/8/8/8/4K3 w - - 0 1' });
    g.st.core.tap('b7'); g.st.core.tap('b8');
    expect(g.st.phase).toBe('promote');
    expect(g.f.screens.has('Promote')).toBe(true);
    g.me.promoteKnight();
    expect(g.f.screens.has('Promote')).toBe(false);
    expect(g.st.core.fen().startsWith('1N2k3/')).toBe(true);
    expect(g.st.sans[0]).toBe('b8=N');
  });

  it('undo takes back your move and the reply; hint lights a good move', () => {
    const g = start({ level: 1 });
    g.st.core.tap('d2'); g.st.core.tap('d4');
    waitForPlayer(g);
    expect(g.st.sans.length).toBe(2);
    g.me.undo();
    expect(g.st.core.fen()).toBe(START);
    expect(g.st.sans.length).toBe(0);
    expect(g.st.undos).toBe(1);
    expect(g.st.phase).toBe('player');
    g.me.undo();
    expect(g.f.texts).toContain('Nothing to undo');

    const h = start({ level: 1, fen: '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1' });
    h.me.hint();
    expect(h.f.vars.get('hintsLeft')).toBe(HINTS - 1);
    for (let i = 0; i < 120 && h.st.hintSearch; i++) h.frame();
    expect(h.st.core.marks('hint').sort()).toEqual(['d1', 'd5']);
    expect(String(h.f.vars.get('status'))).toBe('Hint: Rxd5');
  });

  it('the Master thinks across many frames, each within the slice budget', () => {
    const g = start({ level: 5 });
    g.st.core.tap('e2'); g.st.core.tap('e4');
    let most = 0;
    for (let i = 0; i < 60 * 60 && g.st.sans.length < 2; i++) {
      const t0 = performance.now();
      g.frame();
      most = Math.max(most, performance.now() - t0);
    }
    expect(g.st.sans.length).toBe(2);
    expect(g.st.frames).toBeGreaterThan(3);
    expect(g.st.maxSlice).toBeLessThanOrEqual(SLICE_NODES);
    expect(most).toBeLessThan(60);
  }, 30000);

  it('a tap on a lit square moves there, also where your own piece stands in front of it (2026-12-28)', () => {
    // The finger's square on the board, and the piece drawn over it (a tall piece hides much of the square behind).
    const tapAt = (g: G, square: string, over: string | null) => {
      const sq = E.sqOf(square);
      Object.assign(g.f.game, {
        toPlane: () => [(sq & 7) - 3.5, 0, 3.5 - (sq >> 4)],
        pickAt: () => (over ? { actor: g.st.core.piece(over) } : null),
      });
      g.s.on('pointerDown', { x: 200, y: 400 });
    };
    const fen = '4k3/8/R7/8/8/8/P7/4K3 w - - 0 1';
    const g = start({ level: 1, fen });
    tapAt(g, 'a6', 'a6');
    expect(g.st.core.marks('select')).toEqual(['a6']);
    tapAt(g, 'a7', 'a6');   // the lit square straight ahead, under the rook's top
    expect(g.st.sans[0]).toBe('Ra7');

    // A square that is not lit keeps what is drawn under the finger: your piece in front is picked.
    const h = start({ level: 1, fen });
    tapAt(h, 'a3', 'a2');
    expect(h.st.core.marks('select')).toEqual(['a2']);
    tapAt(h, 'b7', 'a6');
    expect(h.st.core.marks('select')).toEqual(['a6']);

    // An enemy piece you can take is taken wherever the finger touches it.
    const t = start({ level: 1, fen: '7k/8/8/3p4/8/8/3Q4/4K3 w - - 0 1' });
    tapAt(t, 'd2', 'd2');
    tapAt(t, 'd6', 'd5');
    expect(t.st.sans[0]).toBe('Qxd5');
  });

  it('the menu showcase plays a game by itself', () => {
    const g = start({ view: 1 });
    for (let i = 0; i < 60 * 25; i++) g.frame();
    expect(g.st.sans.length).toBeGreaterThan(6);
    expect(g.f.vars.get('won')).toBeUndefined();
  });
});

describe('Chess Club project', () => {
  const p = chessClubProject();
  it('has a menu, a rival picker and a board; the buttons reach the Match script', () => {
    expect(p.name).toBe('Chess Club');
    expect(p.example).toBe('chessclub');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    expect(play.objects.filter((o) => o.name === 'Match').length).toBe(1);
    for (const c of ['White', 'Black']) for (const t of ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king']) {
      const tpl = play.objects.find((o) => o.name === `${c} ${t}`);
      expect(tpl?.visible, `${c} ${t}`).toBe(false);
      expect(play.objects.filter((o) => o.parent === tpl!.id).length).toBeGreaterThan(3);
    }
    const methods = p.screens.flatMap((s) => s.elements.flatMap((e) => (e.actions ?? []).filter((a) => a.type === 'callScript').map((a) => a.params.method)));
    expect(methods).toEqual(['undo', 'hint', 'promoteQueen', 'promoteRook', 'promoteBishop', 'promoteKnight', 'cancelPromote']);
    for (const s of p.scenes) expect(s.objects.filter((o) => o.kind === 'camera' && o.camera?.main).length).toBe(1);
    for (const script of p.scripts) expect(compileScript(script).error).toBeUndefined();
    const levels = p.scenes.find((s) => s.name === 'Levels')!;
    expect(levels.objects.filter((o) => /^Level \d+$/.test(o.name)).length).toBe(CHESS_LEVELS.length);
  });
});

describe('Chess Club in a game feed', () => {
  function startFeed(mode: 'play' | 'preview', o: { fen?: string; view?: number; seed?: number } = {}) {
    const f = fakeGame({ level: 1, progress: '{}' });
    f.feed.mode = mode;
    const me = new FakeActor('Match') as FakeActor & Record<string, () => void>;
    const s = runScript(CHESS_SOURCE, 'Chess match', f, me, { level: 0, view: o.view ?? 0, seed: o.seed ?? 7, fen: o.fen ?? '' });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    return { f, s, st: s.state, frame, me };
  }

  it('the preview card is the title: two rivals play each other from the first second, and touches move nothing', () => {
    const g = startFeed('preview', { view: 1 });
    for (let i = 0; i < 60 * 1.4; i++) g.frame();
    expect(g.st.sans.length).toBeGreaterThanOrEqual(1);   // the first move comes quickly
    g.s.on('pointerDown', { x: 200, y: 400, world: [0, 0, 2.5] });
    expect(g.st.sel).toBe(-1);
    for (let i = 0; i < 60 * 15; i++) g.frame();
    expect(g.st.sans.length).toBeGreaterThan(6);
    expect(g.f.screens.has('Results')).toBe(false);
  });

  it('a run is twenty moves against Pip: the score counts the material you take, and the twentieth move ends it on the results', () => {
    const g = startFeed('play', { seed: 3 });
    expect(g.st.L.who).toBe(CHESS_LEVELS[0].who);
    for (let i = 0; i < 70; i++) g.frame();
    expect(g.f.vars.get('movesLeft')).toBe(20);
    expect(g.f.vars.get('feedClock')).toBe('4:00');
    const points = [0, 1, 3, 3, 5, 9, 0];
    for (let k = 0; k < 40 && !g.st.over; k++) {
      waitForPlayer(g);
      if (g.st.over) break;
      // A greedy player: the biggest capture, else a quiet move that keeps the pieces home.
      const legal = g.st.legal as Array<{ from: number; to: number; cap: number; promo: number }>;
      const best = legal.reduce((a, m) => ((m.cap & 7) > (a.cap & 7) ? m : a), legal[legal.length - 1]);
      g.st.core.tap(best.from); g.st.core.tap(best.to);
      if (g.st.phase === 'promote') g.me.promoteQueen();
      const took = g.st.taken[0].reduce((a: number, p: number) => a + points[p & 7], 0);
      expect(g.f.vars.get('score')).toBe(10 * took + (g.st.mateBonus || 0));
    }
    expect(g.st.over).toBe(true);
    if (!g.f.vars.get('won')) {
      expect(g.st.playerMoves).toBeLessThanOrEqual(20);
      if (g.st.playerMoves === 20) expect(g.f.vars.get('resultTitle')).toBe('20 moves played');
    }
    g.f.advance(3);
    expect(g.f.screens.has('Results')).toBe(true);
  }, 60000);

  it('a checkmate adds the bonus and more for the moves to spare', () => {
    const g = startFeed('play', { fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1' });
    for (let i = 0; i < 70; i++) g.frame();
    g.st.core.tap('a1'); g.st.core.tap('a8');
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('score')).toBe(500 + 25 * 19);
  });

  it('your clock runs only on your move; four minutes of it end the run', () => {
    const g = startFeed('play');
    for (let i = 0; i < 70; i++) g.frame();
    g.st.core.tap('e2'); g.st.core.tap('e4');
    expect(g.f.vars.get('movesLeft')).toBe(19);
    const before = g.st.clockLeft;
    waitForPlayer(g);
    expect(g.st.clockLeft).toBeGreaterThan(before - 0.05); // Pip's thinking is not on your clock
    for (let i = 0; i < 60 * 241 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('Out of time');
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup: Play against the first rival, the title as the preview, menu buttons hidden', () => {
    const p = EXAMPLES.find((e) => e.id === 'chessclub')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Menu', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.palette).toHaveLength(6);
    const menu = p.screens.find((s) => s.name === 'Menu screen')!;
    expect(menu.elements.find((e) => e.type === 'button' && e.text === 'Play')!.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
  });
});
