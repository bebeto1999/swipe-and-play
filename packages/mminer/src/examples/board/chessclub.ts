/**
 * Chess Club: 3D chess in portrait against five club rivals, from Pip (a beginner who blunders)
 * to The Count (a deeper search). Full rules: castling, en passant, promotion (pick the piece),
 * check, checkmate, stalemate, draws by threefold repetition, the 50-move rule and bare kings.
 *
 * Tap one of your (ivory) pieces to lift it and light its legal squares (green dots, red rings on
 * captures), tap a lit square to move. The last move and a king in check are lit on the board, the
 * move list runs along the bottom, Undo takes back your move and the reply, Hint (three a game)
 * shows a good move. Win to unlock the next rival; stars for winning, winning without undo or
 * hints, and winning inside the rival's par number of moves.
 *
 * The engine (ENGINE_JS) is plain JavaScript pasted into the play script: a 0x88 board, pseudo-legal
 * move generation filtered by a king-safety test, and an alpha-beta search with piece-square tables,
 * quiescence, MVV-LVA and killer ordering, check extensions and iterative deepening. The search keeps
 * its own explicit stack instead of recursing, so it can stop after any node and carry on next frame:
 * each update() runs at most SLICE_NODES nodes and stops early after SLICE_MS milliseconds, so the
 * phone never freezes while a rival thinks. Tests load the same source with chessEngine().
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, PrimitiveShape, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';
import { RNG_JS, shape } from '../merge/common';

// ---------- rivals ----------

export interface ChessLevel { name: string; who: string; depth: number; nodes: number; noise: number; blunder: number; par: number }

/** The five rivals: search depth, node budget, score noise (centipawns) and a chance of a random move. */
export const CHESS_LEVELS: ChessLevel[] = [
  { name: 'Beginner', who: 'Pip', depth: 1, nodes: 3000, noise: 140, blunder: 0.3, par: 30 },
  { name: 'Casual', who: 'Rosa', depth: 2, nodes: 10000, noise: 45, blunder: 0.08, par: 35 },
  { name: 'Club player', who: 'Viktor', depth: 3, nodes: 30000, noise: 12, blunder: 0, par: 40 },
  { name: 'Expert', who: 'Mira', depth: 4, nodes: 70000, noise: 0, blunder: 0, par: 50 },
  { name: 'Master', who: 'The Count', depth: 5, nodes: 140000, noise: 0, blunder: 0, par: 60 },
];

/**
 * A run in a game feed (Swipe & Play): a game against the first rival with twenty moves and four
 * minutes on your clock. The score: 10 per point of material you take (pawn 1, knight and bishop 3,
 * rook 5, queen 9); a checkmate adds a bonus and more for every move to spare.
 */
export const CHESS_FEED_RUN = { moves: 20, secs: 240, take: 10, mate: 500, spare: 25, points: [0, 1, 3, 3, 5, 9, 0] };

/** Search nodes per frame and the time cap per frame (ms). */
export const SLICE_NODES = 1200;
export const SLICE_MS = 6;
export const HINTS = 3;

// ---------- the engine (plain JS, pasted into the script) ----------

export const ENGINE_JS = `// ---- chess engine: 0x88 board, pieces = type | colour << 3 ----
const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const VALUE = [0, 100, 320, 330, 500, 900, 0];
const PHASE = [0, 0, 1, 1, 2, 4, 0];
const INF = 1000000, MATE = 100000;
const N_DIRS = [33, 31, 18, 14, -33, -31, -18, -14];
const K_DIRS = [1, -1, 16, -16, 15, 17, -15, -17];
const B_DIRS = [15, 17, -15, -17];
const R_DIRS = [1, -1, 16, -16];
const CASTLE_MASK = (function () { const m = new Array(128).fill(15); m[0] = 13; m[7] = 14; m[4] = 12; m[112] = 7; m[119] = 11; m[116] = 3; return m; })();
// Piece-square tables (a8 first, from white's side).
const PST = [null,
  [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
];
const KING_MID = [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20];
const KING_END = [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];

function sqName(sq) { return "abcdefgh"[sq & 7] + ((sq >> 4) + 1); }
function sqOf(name) { return (name.charCodeAt(1) - 49) * 16 + (name.charCodeAt(0) - 97); }

function parseFen(fen) {
  const parts = String(fen).trim().split(" ").filter(function (x) { return x; });
  const b = new Array(128).fill(0), kings = [-1, -1];
  const rows = parts[0].split("/");
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r] || "") {
      if (ch >= "1" && ch <= "8") { f += Number(ch); continue; }
      const lower = ch.toLowerCase(), type = "pnbrqk".indexOf(lower) + 1, color = ch === lower ? 1 : 0;
      const sq = (7 - r) * 16 + f;
      b[sq] = type | (color << 3);
      if (type === KING) kings[color] = sq;
      f++;
    }
  }
  const c = parts[2] || "-";
  let castle = 0;
  if (c.indexOf("K") >= 0) castle |= 1; if (c.indexOf("Q") >= 0) castle |= 2;
  if (c.indexOf("k") >= 0) castle |= 4; if (c.indexOf("q") >= 0) castle |= 8;
  return { b, side: parts[1] === "b" ? 1 : 0, castle, ep: parts[3] && parts[3] !== "-" ? sqOf(parts[3]) : -1, half: Number(parts[4] || 0), full: Number(parts[5] || 1), kings };
}
function toFen(pos) {
  const rows = [];
  for (let r = 7; r >= 0; r--) {
    let row = "", empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = pos.b[r * 16 + f];
      if (!p) { empty++; continue; }
      if (empty) { row += empty; empty = 0; }
      const ch = "pnbrqk"[(p & 7) - 1];
      row += p >> 3 ? ch : ch.toUpperCase();
    }
    rows.push(row + (empty ? empty : ""));
  }
  let c = (pos.castle & 1 ? "K" : "") + (pos.castle & 2 ? "Q" : "") + (pos.castle & 4 ? "k" : "") + (pos.castle & 8 ? "q" : "");
  return rows.join("/") + " " + (pos.side ? "b" : "w") + " " + (c || "-") + " " + (pos.ep >= 0 ? sqName(pos.ep) : "-") + " " + pos.half + " " + pos.full;
}
function clonePos(pos) { return { b: pos.b.slice(), side: pos.side, castle: pos.castle, ep: pos.ep, half: pos.half, full: pos.full, kings: pos.kings.slice() }; }

/** Whether square sq is attacked by colour by. */
function attacked(pos, sq, by) {
  const b = pos.b;
  if (by === 0) { if (!((sq - 15) & 0x88) && b[sq - 15] === 1) return true; if (!((sq - 17) & 0x88) && b[sq - 17] === 1) return true; }
  else { if (!((sq + 15) & 0x88) && b[sq + 15] === 9) return true; if (!((sq + 17) & 0x88) && b[sq + 17] === 9) return true; }
  const kn = KNIGHT | (by << 3), kg = KING | (by << 3), bi = BISHOP | (by << 3), ro = ROOK | (by << 3), qu = QUEEN | (by << 3);
  for (let i = 0; i < 8; i++) { const t = sq + N_DIRS[i]; if (!(t & 0x88) && b[t] === kn) return true; }
  for (let i = 0; i < 8; i++) { const t = sq + K_DIRS[i]; if (!(t & 0x88) && b[t] === kg) return true; }
  for (let i = 0; i < 4; i++) { const d = B_DIRS[i]; let t = sq + d; while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === bi || p === qu) return true; break; } t += d; } }
  for (let i = 0; i < 4; i++) { const d = R_DIRS[i]; let t = sq + d; while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === ro || p === qu) return true; break; } t += d; } }
  return false;
}
function inCheck(pos) { return attacked(pos, pos.kings[pos.side], pos.side ^ 1); }

function mv(from, to, p, cap, promo, flag) { return { from, to, p, cap, promo, flag, s: 0, uc: 0, ue: -1, uh: 0 }; }
function addPromos(list, from, to, p, cap, us, queenOnly) {
  const types = queenOnly ? [QUEEN] : [QUEEN, ROOK, BISHOP, KNIGHT];
  for (const t of types) list.push(mv(from, to, p, cap, t | (us << 3), 0));
}
/** Pseudo-legal moves (captures and queen promotions only when capsOnly). flag: 1 double push, 2 en passant, 3 O-O, 4 O-O-O. */
function genMoves(pos, capsOnly) {
  const list = [], b = pos.b, us = pos.side, them = us ^ 1;
  for (let sq = 0; sq < 120; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = b[sq];
    if (!p || (p >> 3) !== us) continue;
    const type = p & 7;
    if (type === PAWN) {
      const dir = us === 0 ? 16 : -16, last = us === 0 ? 7 : 0, start = us === 0 ? 1 : 6, one = sq + dir;
      if (one & 0x88) continue;
      if (!b[one]) {
        if ((one >> 4) === last) addPromos(list, sq, one, p, 0, us, capsOnly);
        else if (!capsOnly) {
          list.push(mv(sq, one, p, 0, 0, 0));
          if ((sq >> 4) === start && !b[one + dir]) list.push(mv(sq, one + dir, p, 0, 0, 1));
        }
      }
      for (let k = -1; k <= 1; k += 2) {
        const t = one + k;
        if (t & 0x88) continue;
        const q = b[t];
        if (q && (q >> 3) === them) { if ((t >> 4) === last) addPromos(list, sq, t, p, q, us, false); else list.push(mv(sq, t, p, q, 0, 0)); }
        else if (!q && t === pos.ep) list.push(mv(sq, t, p, PAWN | (them << 3), 0, 2));
      }
    } else if (type === KNIGHT || type === KING) {
      const dirs = type === KNIGHT ? N_DIRS : K_DIRS;
      for (let i = 0; i < 8; i++) {
        const t = sq + dirs[i];
        if (t & 0x88) continue;
        const q = b[t];
        if (!q) { if (!capsOnly) list.push(mv(sq, t, p, 0, 0, 0)); }
        else if ((q >> 3) === them) list.push(mv(sq, t, p, q, 0, 0));
      }
      if (type === KING && !capsOnly) {
        const home = us === 0 ? 4 : 116, kBit = us === 0 ? 1 : 4, qBit = us === 0 ? 2 : 8, rook = ROOK | (us << 3);
        if (sq === home && (pos.castle & (kBit | qBit)) && !attacked(pos, home, them)) {
          if ((pos.castle & kBit) && !b[home + 1] && !b[home + 2] && b[home + 3] === rook && !attacked(pos, home + 1, them) && !attacked(pos, home + 2, them)) list.push(mv(home, home + 2, p, 0, 0, 3));
          if ((pos.castle & qBit) && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] === rook && !attacked(pos, home - 1, them) && !attacked(pos, home - 2, them)) list.push(mv(home, home - 2, p, 0, 0, 4));
        }
      }
    } else {
      const dirs = type === BISHOP ? B_DIRS : type === ROOK ? R_DIRS : K_DIRS;
      for (let i = 0; i < dirs.length; i++) {
        const d = dirs[i];
        let t = sq + d;
        while (!(t & 0x88)) {
          const q = b[t];
          if (!q) { if (!capsOnly) list.push(mv(sq, t, p, 0, 0, 0)); }
          else { if ((q >> 3) === them) list.push(mv(sq, t, p, q, 0, 0)); break; }
          t += d;
        }
      }
    }
  }
  return list;
}

function makeMove(pos, m) {
  const b = pos.b, us = pos.side;
  m.uc = pos.castle; m.ue = pos.ep; m.uh = pos.half;
  b[m.from] = 0;
  if (m.flag === 2) b[m.to + (us === 0 ? -16 : 16)] = 0;
  b[m.to] = m.promo || m.p;
  if (m.flag === 3) { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = 0; }
  else if (m.flag === 4) { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = 0; }
  if ((m.p & 7) === KING) pos.kings[us] = m.to;
  pos.castle &= CASTLE_MASK[m.from] & CASTLE_MASK[m.to];
  pos.ep = m.flag === 1 ? (m.from + m.to) >> 1 : -1;
  pos.half = (m.p & 7) === PAWN || m.cap ? 0 : pos.half + 1;
  if (us === 1) pos.full++;
  pos.side = us ^ 1;
}
function unmakeMove(pos, m) {
  const b = pos.b;
  pos.side ^= 1;
  const us = pos.side;
  if (us === 1) pos.full--;
  pos.castle = m.uc; pos.ep = m.ue; pos.half = m.uh;
  b[m.from] = m.p;
  if (m.flag === 2) { b[m.to] = 0; b[m.to + (us === 0 ? -16 : 16)] = m.cap; }
  else b[m.to] = m.cap;
  if (m.flag === 3) { b[m.to + 1] = b[m.to - 1]; b[m.to - 1] = 0; }
  else if (m.flag === 4) { b[m.to - 2] = b[m.to + 1]; b[m.to + 1] = 0; }
  if ((m.p & 7) === KING) pos.kings[us] = m.from;
}
function legalMoves(pos) {
  const out = [];
  for (const m of genMoves(pos, false)) {
    makeMove(pos, m);
    if (!attacked(pos, pos.kings[pos.side ^ 1], pos.side)) out.push(m);
    unmakeMove(pos, m);
  }
  return out;
}
function perft(pos, depth) {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of genMoves(pos, false)) {
    makeMove(pos, m);
    if (!attacked(pos, pos.kings[pos.side ^ 1], pos.side)) n += depth === 1 ? 1 : perft(pos, depth - 1);
    unmakeMove(pos, m);
  }
  return n;
}
/** The position for repetition: pieces, side, castling, and en passant only when it can be taken. */
function posKey(pos) {
  const chars = ".PNBRQK??pnbrqk";
  let s = "";
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) s += chars[pos.b[r * 16 + f]];
  let ep = "-";
  if (pos.ep >= 0) {
    const own = PAWN | (pos.side << 3), from = pos.ep + (pos.side === 0 ? -16 : 16);
    if ((!((from - 1) & 0x88) && pos.b[from - 1] === own) || (!((from + 1) & 0x88) && pos.b[from + 1] === own)) ep = String(pos.ep);
  }
  return s + pos.side + pos.castle + ep;
}
/** Neither side can mate: bare kings, or one minor piece in all. */
function insufficient(pos) {
  let minors = 0;
  for (let sq = 0; sq < 120; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const t = pos.b[sq] & 7;
    if (t === PAWN || t === ROOK || t === QUEEN) return false;
    if (t === KNIGHT || t === BISHOP) minors++;
  }
  return minors <= 1;
}
function moveSan(pos, m, legal) {
  let s;
  if (m.flag === 3) s = "O-O";
  else if (m.flag === 4) s = "O-O-O";
  else {
    const t = m.p & 7;
    s = "";
    if (t !== PAWN) {
      s = " PNBRQK"[t];
      const rivals = legal.filter(function (x) { return x.to === m.to && x.p === m.p && x.from !== m.from; });
      if (rivals.length) {
        const sameFile = rivals.some(function (x) { return (x.from & 7) === (m.from & 7); });
        const sameRank = rivals.some(function (x) { return (x.from >> 4) === (m.from >> 4); });
        s += !sameFile ? "abcdefgh"[m.from & 7] : !sameRank ? String((m.from >> 4) + 1) : sqName(m.from);
      }
    }
    if (m.cap) s += (t === PAWN ? "abcdefgh"[m.from & 7] : "") + "x";
    s += sqName(m.to);
    if (m.promo) s += "=" + " PNBRQK"[m.promo & 7];
  }
  makeMove(pos, m);
  const chk = inCheck(pos), mate = chk && legalMoves(pos).length === 0;
  unmakeMove(pos, m);
  return s + (mate ? "#" : chk ? "+" : "");
}

/** Score for the side to move (centipawns). */
function evaluate(pos) {
  const b = pos.b;
  let score = 0, phase = 0;
  const mat = [0, 0], bishops = [0, 0];
  for (let sq = 0; sq < 120; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = b[sq];
    if (!p) continue;
    const t = p & 7, c = p >> 3;
    if (t === KING) continue;
    const idx = c === 0 ? (7 - (sq >> 4)) * 8 + (sq & 7) : (sq >> 4) * 8 + (sq & 7);
    const v = VALUE[t] + PST[t][idx];
    score += c === 0 ? v : -v;
    mat[c] += VALUE[t];
    phase += PHASE[t];
    if (t === BISHOP) bishops[c]++;
  }
  if (bishops[0] >= 2) score += 30;
  if (bishops[1] >= 2) score -= 30;
  phase = Math.min(24, phase);
  for (let c = 0; c < 2; c++) {
    const k = pos.kings[c];
    if (k < 0) continue;
    const idx = c === 0 ? (7 - (k >> 4)) * 8 + (k & 7) : (k >> 4) * 8 + (k & 7);
    const kv = (KING_MID[idx] * phase + KING_END[idx] * (24 - phase)) / 24;
    score += c === 0 ? kv : -kv;
  }
  // Mop-up: the side well ahead in a thin endgame drives the other king to the edge and walks its own up.
  const diff = mat[0] - mat[1];
  if (phase <= 10 && Math.abs(diff) >= 300 && pos.kings[0] >= 0 && pos.kings[1] >= 0) {
    const strong = diff > 0 ? 0 : 1, weakK = pos.kings[strong ^ 1], strongK = pos.kings[strong];
    const f = weakK & 7, r = weakK >> 4;
    const centre = (f < 4 ? 3 - f : f - 4) + (r < 4 ? 3 - r : r - 4);
    const near = Math.abs((weakK & 7) - (strongK & 7)) + Math.abs((weakK >> 4) - (strongK >> 4));
    const bonus = centre * 12 + (14 - near) * 5;
    score += strong === 0 ? bonus : -bonus;
  }
  return pos.side === 0 ? score : -score;
}

// ---- search: alpha-beta on an explicit stack, so it can pause after any node ----
function mkey(m) { return m.from * 1024 + m.to * 8 + (m.promo & 7); }
function sFrame(d, a, b, ply, q, qply) { return { d, a, b, ply, q, qply, moves: null, i: 0, best: -INF, legal: 0, made: null, chk: false }; }
/**
 * A search that runs in slices: makeSearch(pos, { depth, nodes, noise, blunder, rnd, history }), then
 * searchStep(S, nodesThisFrame, msThisFrame) every frame until S.done; the move is S.best.
 */
function makeSearch(pos, o) {
  const S = { pos: clonePos(pos), o, done: false, best: null, score: 0, depthDone: 0, nodes: 0, d: 0, stack: [], killers: [], iterBest: null, iterScore: -INF, noise: new Map() };
  const root = legalMoves(S.pos);
  if (!root.length) { S.done = true; return S; }
  S.best = root[0];
  if (root.length === 1) { S.done = true; return S; }
  const rnd = o.rnd || Math.random;
  if (o.blunder && rnd() < o.blunder) { S.best = root[Math.floor(rnd() * root.length)]; S.done = true; return S; }
  if (o.noise) for (const m of root) S.noise.set(mkey(m), Math.round((rnd() * 2 - 1) * o.noise));
  nextIteration(S);
  return S;
}
function nextIteration(S) { S.d++; S.iterBest = null; S.iterScore = -INF; S.stack = [sFrame(S.d, -INF, INF, 0, false, 0)]; }
function orderMoves(S, moves, ply) {
  const k = S.killers[ply] || [];
  const pv = ply === 0 ? S.best : null;
  for (const m of moves) {
    let s = 0;
    if (pv && m.from === pv.from && m.to === pv.to && m.promo === pv.promo) s = 1e7;
    else if (m.cap) s = 1e6 + (m.cap & 7) * 100 - (m.p & 7) + (m.promo ? 50 : 0);
    else if (m.promo) s = 9e5 + (m.promo & 7);
    else if (k[0] && k[0].from === m.from && k[0].to === m.to) s = 8e5;
    else if (k[1] && k[1].from === m.from && k[1].to === m.to) s = 7e5;
    m.s = s;
  }
  moves.sort(function (a, b) { return b.s - a.s; });
  return moves;
}
function enterNode(S, f) {
  const pos = S.pos;
  if (!f.q) {
    if (f.ply > 0) {
      if (pos.half >= 100) return 0;
      if (f.ply <= 2 && S.o.history && S.o.history.indexOf(posKey(pos)) >= 0) return 0;
    }
    f.chk = inCheck(pos);
    if (f.chk && f.ply > 0 && f.ply < S.d * 2 + 2) f.d++;
    if (f.d <= 0) f.q = true;
  }
  if (f.q) {
    const sp = evaluate(pos);
    if (sp >= f.b || f.qply >= 6) return sp;
    if (sp > f.a) f.a = sp;
    f.best = sp;
    f.moves = orderMoves(S, genMoves(pos, true), f.ply);
  } else f.moves = orderMoves(S, genMoves(pos, false), f.ply);
  return undefined;
}
function finishSearch(S) {
  if (S.iterBest) { S.best = S.iterBest; S.score = S.iterScore; }
  S.done = true;
  S.stack = [];
}
/** A finished node hands its score to its parent; returns true when the whole search is done. */
function returnScore(S, r) {
  S.stack.pop();
  const p = S.stack[S.stack.length - 1];
  if (!p) {
    S.depthDone = S.d;
    if (S.iterBest) { S.best = S.iterBest; S.score = S.iterScore; }
    if (S.d >= S.o.depth || Math.abs(S.score) > MATE - 500) { S.done = true; return true; }
    nextIteration(S);
    return false;
  }
  const m = p.made;
  unmakeMove(S.pos, m);
  const score = -r;
  if (p.ply === 0) {
    const noisy = score + (S.noise.get(mkey(m)) || 0);
    if (noisy > S.iterScore) { S.iterScore = noisy; S.iterBest = m; }
    if (noisy > p.best) p.best = noisy;
    if (!S.noise.size && score > p.a) p.a = score;
    return false;
  }
  if (score > p.best) p.best = score;
  if (score > p.a) {
    p.a = score;
    if (p.a >= p.b && !p.q && !m.cap && !m.promo) {
      const k = S.killers[p.ply] || (S.killers[p.ply] = []);
      if (!k[0] || k[0].from !== m.from || k[0].to !== m.to) { k[1] = k[0]; k[0] = m; }
    }
  }
  return false;
}
function nowMs() { return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now(); }
/** Runs up to maxWork nodes (stopping early after maxMs); returns true when the search is done. */
function searchStep(S, maxWork, maxMs) {
  if (S.done) return true;
  const pos = S.pos, t0 = nowMs();
  let work = 0;
  while (work < maxWork) {
    if ((work & 31) === 31 && nowMs() - t0 > maxMs) break;
    if (S.nodes >= S.o.nodes) { finishSearch(S); return true; }
    const f = S.stack[S.stack.length - 1];
    if (f.moves === null) {
      work++; S.nodes++;
      const r = enterNode(S, f);
      if (r !== undefined) { if (returnScore(S, r)) return true; continue; }
    }
    if (f.i < f.moves.length && f.a < f.b) {
      const m = f.moves[f.i++];
      makeMove(pos, m);
      if (attacked(pos, pos.kings[pos.side ^ 1], pos.side)) { unmakeMove(pos, m); continue; }
      f.legal++;
      f.made = m;
      S.stack.push(sFrame(f.d - 1, -f.b, -f.a, f.ply + 1, f.q, f.q ? f.qply + 1 : 0));
      continue;
    }
    const r = !f.q && f.legal === 0 ? (f.chk ? -MATE + f.ply : 0) : f.best;
    if (returnScore(S, r)) return true;
  }
  return S.done;
}
`;

/** The engine's functions, for tests and tools (the same source the play script runs). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function chessEngine(): any {
  return new Function(`${ENGINE_JS}\nreturn { parseFen, toFen, clonePos, genMoves, legalMoves, makeMove, unmakeMove, perft, attacked, inCheck, posKey, insufficient, moveSan, evaluate, makeSearch, searchStep, sqName, sqOf, START_FEN, MATE };`)();
}

// ---------- the play script ----------

export const CHESS_SOURCE = `// Chess match: you play the ivory pieces against the level's rival (or, on the menu, two rivals
// play each other). Tap a piece, then a lit square. HUD buttons call me.undo(), me.hint() and the
// Promote screen me.promoteQueen() / promoteRook() / promoteBishop() / promoteKnight() / cancelPromote().
const LEVELS = __LEVELS__;
const SLICE_NODES = ${SLICE_NODES}, SLICE_MS = ${SLICE_MS}, HINTS = ${HINTS};
const SQ = 1, TRAY_Y = -0.37, MIN_THINK = 0.55;
const FEED = ${JSON.stringify(CHESS_FEED_RUN)};
${ENGINE_JS}
${PROGRESS_JS}
${RNG_JS}
const NAMES = ["", "pawn", "knight", "bishop", "rook", "queen", "king"];
function tplName(p) { return (p >> 3 ? "Black " : "White ") + NAMES[p & 7]; }
function sqPos(sq, y) { return [((sq & 7) - 3.5) * SQ, y === undefined ? 0 : y, (3.5 - (sq >> 4)) * SQ]; }
function sameMove(a, b) { return !!a && !!b && a.from === b.from && a.to === b.to && (a.promo || 0) === (b.promo || 0); }
function trayPos(color, i) { return color === 0 ? [-4.3 + i * 0.6, TRAY_Y, 5.2] : [4.3 - i * 0.6, TRAY_Y, -5.2]; }

// ---- pieces on the board ----
function spawnPiece(st, game, sq, p) {
  const a = game.spawn(tplName(p), sqPos(sq));
  st.act[sq] = a;
  return a;
}
function pieceAt(st, actor) {
  if (!actor) return -1;
  const up = actor.parent;
  for (let sq = 0; sq < 120; sq++) if (st.act[sq] && (st.act[sq] === actor || (up && st.act[sq] === up))) return sq;
  return -1;
}
function rebuild(st, game) {
  for (let sq = 0; sq < 128; sq++) { if (st.act[sq]) st.act[sq].destroy(); st.act[sq] = null; }
  for (let c = 0; c < 2; c++) { for (const a of st.trophies[c]) if (a) a.destroy(); st.trophies[c] = []; }
  for (let sq = 0; sq < 120; sq++) if (!(sq & 0x88) && st.pos.b[sq]) spawnPiece(st, game, sq, st.pos.b[sq]);
  for (let c = 0; c < 2; c++) st.taken[c].forEach((p, i) => {
    const a = game.spawn(tplName(p), trayPos(c, i));
    if (a) { a.setScale(0.6); st.trophies[c].push(a); }
  });
}
function slide(game, a, to, hop) {
  if (!a) return;
  const end = sqPos(to), p = a.position;
  if (hop) game.tween(a, { position: [(p[0] + end[0]) / 2, 0.9, (p[2] + end[2]) / 2] }, 0.15, { ease: "out", then: () => game.tween(a, { position: end }, 0.15, { ease: "in" }) });
  else game.tween(a, { position: end }, 0.28, { ease: "inOut" });
}
function toTray(st, game, a, color) {
  const i = st.trophies[color].length;
  st.trophies[color].push(a);
  const end = trayPos(color, i), p = a.position;
  game.tween(a, { position: [(p[0] + end[0]) / 2, 1.6, (p[2] + end[2]) / 2], scale: 0.8 }, 0.22, { ease: "out", then: () => game.tween(a, { position: end, scale: 0.6 }, 0.24, { ease: "in" }) });
}

// ---- lit squares: pooled copies of the Mark templates ----
function mark(st, game, kind, sq) {
  const pool = st.pool[kind] || (st.pool[kind] = []);
  let it = pool.find((x) => !x.used);
  if (!it) { const a = game.spawn("Mark " + kind, [0, -20, 0]); if (!a) return null; it = { a, used: false, sq: -1 }; pool.push(it); }
  it.used = true; it.sq = sq;
  const y = kind === "move" || kind === "capture" ? 0.03 : kind === "last" ? 0.008 : 0.016;
  const at = sqPos(sq, y);
  it.a.setPosition(at[0], at[1], at[2]);
  it.a.show();
  return it;
}
function clearMarks(st, kinds) {
  for (const k of kinds) for (const it of st.pool[k] || []) if (it.used) { it.used = false; it.sq = -1; it.a.hide(); it.a.setPosition(0, -20, 0); }
}
function marked(st, kind) { return (st.pool[kind] || []).filter((x) => x.used).map((x) => x.sq); }
function boardMarks(st, game) {
  clearMarks(st, ["last", "check"]);
  if (st.last) { mark(st, game, "last", st.last.from); mark(st, game, "last", st.last.to); }
  if (inCheck(st.pos)) mark(st, game, "check", st.pos.kings[st.pos.side]);
}

// ---- selecting ----
function deselect(st, game) {
  if (st.sel >= 0 && st.act[st.sel]) game.tween(st.act[st.sel], { position: sqPos(st.sel) }, 0.12, { ease: "out" });
  st.sel = -1;
  clearMarks(st, ["select", "move", "capture"]);
}
function select(st, game, sq) {
  deselect(st, game);
  st.sel = sq;
  const moves = st.legal.filter((m) => m.from === sq);
  mark(st, game, "select", sq);
  const seen = {};
  for (const m of moves) { if (seen[m.to]) continue; seen[m.to] = 1; mark(st, game, m.cap ? "capture" : "move", m.to); }
  if (st.act[sq]) game.tween(st.act[sq], { position: sqPos(sq, 0.22) }, 0.12, { ease: "out" });
  game.sound("click", 0.5);
  game.vibrate(8);
  if (!moves.length) game.popText("No moves", sqPos(sq, 1.7), { color: "#FFFFFF", size: 0.45 });
}
function tapSquare(st, game, sq) {
  if (st.over || st.phase !== "player" || sq < 0 || (sq & 0x88)) return false;
  const p = st.pos.b[sq];
  if (st.sel >= 0) {
    const ms = st.legal.filter((m) => m.from === st.sel && m.to === sq);
    if (ms.length > 1) {
      st.pendingPromo = ms; st.phase = "promote";
      game.set("promoting", true); game.set("status", "Promote to…");
      game.showScreen("Promote");
      game.sound("select", 0.5);
      return true;
    }
    if (ms.length === 1) { playMove(st, game, ms[0]); return true; }
  }
  if (p && (p >> 3) === st.pos.side) { select(st, game, sq); return true; }
  if (st.sel >= 0) { deselect(st, game); game.sound("pop", 0.25); }
  return false;
}
function promote(st, game, type) {
  if (st.phase !== "promote" || !st.pendingPromo) return;
  const m = st.pendingPromo.find((x) => (x.promo & 7) === type) || st.pendingPromo[0];
  st.pendingPromo = null; st.phase = "player";
  game.set("promoting", false);
  game.hideScreen("Promote");
  playMove(st, game, m);
}
function cancelPromote(st, game) {
  if (st.phase !== "promote") return;
  st.pendingPromo = null; st.phase = "player";
  game.set("promoting", false); game.set("status", "Your move");
  game.hideScreen("Promote");
  deselect(st, game);
}

// ---- moves ----
function moveListText(st) {
  const items = [];
  let n = st.startFull, side = st.startSide;
  for (let i = 0; i < st.sans.length; i++) {
    if (side === 0) items.push(n + ". " + st.sans[i]);
    else { if (!items.length) items.push(n + "… " + st.sans[i]); else items[items.length - 1] += " " + st.sans[i]; n++; }
    side ^= 1;
  }
  return items.length ? items.slice(-3).join("   ") : (st.view ? "" : "Tap a piece, then a lit square");
}
function outcome(st, chk) {
  const pos = st.pos;
  if (!st.legal.length) return chk ? { kind: "mate", winner: pos.side ^ 1, reason: "Checkmate" } : { kind: "draw", winner: -1, reason: "Stalemate" };
  if (pos.half >= 100) return { kind: "draw", winner: -1, reason: "50-move rule" };
  const key = st.keys[st.keys.length - 1];
  let n = 0;
  for (const k of st.keys) if (k === key) n++;
  if (n >= 3) return { kind: "draw", winner: -1, reason: "Threefold repetition" };
  if (insufficient(pos)) return { kind: "draw", winner: -1, reason: "Not enough pieces to mate" };
  return null;
}
function playMove(st, game, m) {
  const pos = st.pos, mover = pos.side;
  const san = moveSan(pos, m, st.legal);
  st.snaps.push({ pos: clonePos(pos), taken: [st.taken[0].slice(), st.taken[1].slice()], last: st.last, sans: st.sans.length, keys: st.keys.length, playerMoves: st.playerMoves });
  st.search = null; st.hintSearch = null;
  st.sel = -1;
  clearMarks(st, ["select", "move", "capture", "hint", "last", "check"]);
  // Pieces on the board.
  const a = st.act[m.from];
  st.act[m.from] = null;
  const capSq = m.flag === 2 ? m.to + (mover === 0 ? -16 : 16) : m.to;
  if (m.cap) {
    const v = st.act[capSq];
    st.act[capSq] = null;
    st.taken[mover].push(m.cap);
    if (v) toTray(st, game, v, mover);
    game.burst(sqPos(capSq, 0.6), { color: mover === 0 ? "#3A302B" : "#F1E4C8", color2: "#FFD36B", count: 22, speed: 3.2, shape: "star", gravity: 4 });
    game.sound("hit", 0.6);
    game.vibrate(18);
  } else game.sound("place", 0.55);
  st.act[m.to] = a;
  slide(game, a, m.to, (m.p & 7) === KNIGHT);
  if (m.flag === 3 || m.flag === 4) {
    const rf = m.flag === 3 ? m.to + 1 : m.to - 2, rt = m.flag === 3 ? m.to - 1 : m.to + 1;
    const r = st.act[rf];
    st.act[rf] = null; st.act[rt] = r;
    game.wait(0.12, () => slide(game, r, rt, false));
    game.popText(m.flag === 3 ? "Castled!" : "Castled long!", sqPos(m.to, 1.8), { color: "#FFE08A", size: 0.5 });
  }
  if (m.promo) game.wait(0.3, () => {
    if (st.act[m.to] !== a) return;
    if (a) a.destroy();
    spawnPiece(st, game, m.to, m.promo);
    game.burst(sqPos(m.to, 0.8), { color: "#FFD36B", color2: "#FFFFFF", count: 30, speed: 3.5, shape: "star" });
    game.popText(NAMES[m.promo & 7][0].toUpperCase() + NAMES[m.promo & 7].slice(1) + "!", sqPos(m.to, 1.9), { color: "#FFD36B", size: 0.6 });
    game.sound("coin", 0.7);
  });
  // The position.
  makeMove(pos, m);
  st.last = { from: m.from, to: m.to };
  st.legal = legalMoves(pos);
  const chk = inCheck(pos);
  st.sans.push(san);
  st.keys.push(posKey(pos));
  if (mover === st.human) st.playerMoves++;
  boardMarks(st, game);
  game.set("moveList", moveListText(st));
  feedVars(st, game);
  const end = outcome(st, chk);
  if (end) { finish(st, game, end); return; }
  if (st.feedRun && mover === st.human && st.playerMoves >= FEED.moves) { feedEnd(st, game, FEED.moves + " moves played"); return; }
  if (chk) {
    game.popText("Check!", sqPos(pos.kings[pos.side], 2.0), { color: "#FF6B5E", size: 0.7 });
    game.sound("whoosh", 0.5);
    game.note("E5", 0.12, { wave: "triangle", volume: 0.25 });
  }
  st.phase = "anim";
  game.wait(st.view ? 0.6 : 0.4, () => nextTurn(st, game));
}

// ---- turns ----
function nextTurn(st, game) {
  if (st.over) return;
  if (st.view || st.pos.side !== st.human) startAI(st, game);
  else { st.phase = "player"; game.set("thinking", false); game.set("status", inCheck(st.pos) ? "Check! Your move" : "Your move"); }
}
function rivalFor(st, side) { return st.view ? LEVELS[side === 0 ? 1 : 0] : st.L; }
function startAI(st, game) {
  const L = rivalFor(st, st.pos.side);
  st.search = makeSearch(st.pos, { depth: L.depth, nodes: L.nodes, noise: L.noise, blunder: L.blunder, rnd: st.rnd, history: st.keys.slice() });
  st.think = 0;
  st.phase = "ai";
  game.set("thinking", true);
  if (!st.view) game.set("status", L.who + " is thinking…");
}
function undo(st, game) {
  if (st.view || st.over) return;
  if (st.phase === "promote") cancelPromote(st, game);
  if (st.phase !== "player" && st.phase !== "ai") return;
  let n = 0;
  while (st.snaps.length) {
    const s = st.snaps.pop();
    st.pos = clonePos(s.pos); st.taken = [s.taken[0].slice(), s.taken[1].slice()]; st.last = s.last;
    st.sans.length = s.sans; st.keys.length = s.keys; st.playerMoves = s.playerMoves;
    n++;
    if (st.pos.side === st.human) break;
  }
  if (!n) { game.popText("Nothing to undo", [0, 1.5, 0], { color: "#FFFFFF", size: 0.5 }); game.sound("fail", 0.3); return; }
  st.search = null; st.hintSearch = null; st.sel = -1;
  st.undos++;
  st.legal = legalMoves(st.pos);
  clearMarks(st, ["select", "move", "capture", "hint"]);
  rebuild(st, game);
  boardMarks(st, game);
  game.set("moveList", moveListText(st));
  feedVars(st, game);
  game.sound("whoosh", 0.5);
  st.phase = "player";
  game.set("thinking", false);
  game.set("status", "Move taken back");
}
function hint(st, game) {
  if (st.view || st.over || st.phase !== "player" || st.hintSearch) return;
  if (st.hintsLeft <= 0) { game.popText("No hints left", [0, 1.5, 0], { color: "#FFFFFF", size: 0.5 }); game.sound("fail", 0.3); return; }
  st.hintsLeft--; st.hintsUsed++;
  game.set("hintsLeft", st.hintsLeft);
  st.hintSearch = makeSearch(st.pos, { depth: 3, nodes: 20000, noise: 0, rnd: st.rnd, history: st.keys.slice() });
  game.set("status", "Looking for a good move…");
  game.sound("select", 0.4);
}
function showHint(st, game, m) {
  if (!m) return;
  clearMarks(st, ["hint"]);
  mark(st, game, "hint", m.from); mark(st, game, "hint", m.to);
  game.popText("Try this", sqPos(m.to, 1.8), { color: "#7FD3FF", size: 0.55 });
  game.set("status", "Hint: " + moveSan(st.pos, m, st.legal));
  game.sound("coin", 0.4);
}
function finish(st, game, end) {
  st.over = true; st.phase = "over"; st.search = null; st.hintSearch = null;
  game.set("thinking", false);
  const pos = st.pos;
  if (end.kind === "mate") {
    const ka = st.act[pos.kings[pos.side]];
    if (ka) game.wait(0.45, () => game.tween(ka, { rotation: [0, 0, 78], position: sqPos(pos.kings[pos.side], 0.05) }, 0.5, { ease: "in" }));
    game.wait(0.9, () => { game.shake(0.22, 0.45); game.sound("smash", 0.6); });
    game.popText("Checkmate!", sqPos(pos.kings[pos.side], 2.2), { color: "#FFD36B", size: 0.8, life: 1.6 });
  } else game.popText(end.reason, [0, 2.2, 0], { color: "#FFFFFF", size: 0.6, life: 1.6 });
  if (st.view) { game.wait(4, () => resetGame(st, game)); return; }
  const won = end.kind === "mate" && end.winner === st.human, lost = end.kind === "mate" && !won;
  const moves = st.playerMoves, par = st.L.par;
  if (st.feedRun) { st.mateBonus = won ? FEED.mate + FEED.spare * Math.max(0, FEED.moves - moves) : 0; feedVars(st, game); }
  const clean = st.undos === 0 && st.hintsUsed === 0, fast = moves <= par;
  const stars = won ? 1 + (clean ? 1 : 0) + (fast ? 1 : 0) : 0;
  game.set("won", won);
  game.set("resultStars", starLine(stars));
  game.set("status", won ? "Checkmate! You win" : lost ? "Checkmated" : "Draw: " + end.reason);
  if (won) {
    const best = recordLevel(game, st.levelNo, stars, moves, moves + " moves", true);
    game.set("resultTitle", stars === 3 ? "Brilliant win!" : "Checkmate! You win");
    game.set("resultLine1", "Beat " + st.L.who + " in " + moves + " moves" + (best ? "  · best!" : ""));
    game.set("resultLine2", (fast ? "Inside " + par + " moves ✓" : "Par " + par + " moves ✗") + "   ·   " + (clean ? "No undo or hints ✓" : "Undo / hints used ✗"));
    game.set("canNext", st.levelNo < LEVELS.length);
    game.wait(0.9, () => { game.burst([0, 1.5, 0], { color: "#FFD36B", color2: "#FFFFFF", count: 90, speed: 6, shape: "star" }); game.flash("#FFFFFF", 0.25); game.sound("clear", 0.9); });
    game.wait(1.3, () => game.sound("cheer", 0.6));
  } else {
    game.set("resultTitle", lost ? "Checkmate" : "Draw");
    game.set("resultLine1", lost ? st.L.who + " wins this one" : end.reason);
    game.set("resultLine2", lost ? "Look for checks and loose pieces; Undo takes a move back" : "A draw earns no star: go for the win!");
    game.set("canNext", false);
    game.sound(lost ? "over" : "whistle", 0.7);
  }
  game.wait(won ? 1.9 : 1.6, () => game.showScreen("Results"));
}
// ---- a game feed's run: twenty moves and four minutes on your clock against the first rival ----
function takenPoints(st) { let n = 0; for (const p of st.taken[st.human]) n += FEED.points[p & 7]; return n; }
function clockText(s) { return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
/** The run's score (material taken, and the mate bonus) and the moves left. */
function feedVars(st, game) {
  if (!st.feedRun) return;
  game.set("score", FEED.take * takenPoints(st) + (st.mateBonus || 0));
  game.set("movesLeft", Math.max(0, FEED.moves - st.playerMoves));
}
/** The run is over without a result on the board: the move limit, or your clock ran out. */
function feedEnd(st, game, why) {
  if (st.over) return;
  st.over = true; st.phase = "over"; st.search = null; st.hintSearch = null; st.pendingPromo = null;
  game.hideScreen("Promote");
  game.set("promoting", false); game.set("thinking", false);
  feedVars(st, game);
  game.set("status", why);
  game.set("won", false); game.set("canNext", false); game.set("resultStars", "");
  game.set("resultTitle", why);
  game.set("resultLine1", "You took " + takenPoints(st) + " points of material");
  game.set("resultLine2", "Checkmate " + st.L.who + " inside " + FEED.moves + " moves for the big bonus");
  game.popText(why, [0, 2.2, 0], { color: "#FFFFFF", size: 0.6, life: 1.6 });
  game.sound("whistle", 0.7);
  game.wait(1.2, () => game.showScreen("Results"));
}
function resetGame(st, game) {
  st.pos = parseFen(st.fen || START_FEN);
  st.startFull = st.pos.full; st.startSide = st.pos.side;
  st.taken = [[], []]; st.snaps = []; st.sans = []; st.keys = [posKey(st.pos)];
  st.legal = legalMoves(st.pos);
  st.sel = -1; st.last = null; st.over = false; st.phase = "anim";
  st.search = null; st.hintSearch = null; st.pendingPromo = null;
  st.undos = 0; st.hintsUsed = 0; st.hintsLeft = HINTS; st.playerMoves = 0;
  clearMarks(st, ["select", "move", "capture", "hint", "last", "check"]);
  rebuild(st, game);
  boardMarks(st, game);
  // The pieces drop onto the board rank by rank.
  for (let sq = 0; sq < 120; sq++) {
    const a = st.act[sq];
    if (!a) continue;
    const to = sqPos(sq), r = sq >> 4;
    a.setPosition(to[0], to[1] + 3, to[2]);
    game.wait(0.03 * (r < 4 ? r : 7 - r) + 0.01 * (sq & 7), () => game.tween(a, { position: to }, 0.3, { ease: "out" }));
  }
  game.set("hintsLeft", HINTS);
  game.set("promoting", false);
  game.set("thinking", false);
  game.set("moveList", moveListText(st));
  game.set("status", st.view ? "" : "Get ready…");
  st.mateBonus = 0; st.clockLeft = FEED.secs; st.clockShown = -1;
  if (st.feedRun) { feedVars(st, game); game.set("feedClock", clockText(FEED.secs)); }
  // A game feed's preview card is lively from the first second: the first move comes sooner.
  game.wait(st.quick ? 0.4 : 0.9, () => nextTurn(st, game));
}

behaviour("Chess match", {
  settings: { level: 0, view: 0, seed: 0, fen: "" },
  start(me, game) {
    const st = this;
    st.view = Number(st.view) === 1;
    const levelNo = Math.max(1, Math.min(LEVELS.length, Math.floor(Number(st.level || game.get("level") || 1))));
    st.levelNo = levelNo; st.L = LEVELS[levelNo - 1];
    st.human = 0; st.rnd = makeRng(st.seed);
    // In a game feed: a run is a short game on a clock (see FEED); the menu's showcase is the preview card, a little quicker.
    st.feedRun = !st.view && game.feed.mode === "play";
    st.quick = st.view && game.feed.mode === "preview";
    st.minThink = st.view ? (st.quick ? 0.6 : 1.0) : MIN_THINK;
    st.pool = {}; st.act = new Array(128).fill(null); st.trophies = [[], []]; st.taken = [[], []];
    st.maxSlice = 0; st.frames = 0;
    if (game.fitWidth) game.fitWidth(10.8, 23);
    if (!st.view) {
      game.set("level", levelNo);
      game.set("levelName", st.L.who + " · " + st.L.name);
      game.set("won", false); game.set("canNext", false);
    }
    resetGame(st, game);
    if (!st.view) game.wait(0.4, () => game.popText("vs " + st.L.who, [0, 0.6, 1], { color: "#FFFFFF", size: 1.1, rise: 0.5, life: 1.4 }));
    me.undo = () => undo(st, game);
    me.hint = () => hint(st, game);
    me.promoteQueen = () => promote(st, game, QUEEN);
    me.promoteRook = () => promote(st, game, ROOK);
    me.promoteBishop = () => promote(st, game, BISHOP);
    me.promoteKnight = () => promote(st, game, KNIGHT);
    me.cancelPromote = () => cancelPromote(st, game);
    st.core = {
      tap: (name) => tapSquare(st, game, typeof name === "number" ? name : sqOf(name)),
      fen: () => toFen(st.pos),
      marks: (kind) => marked(st, kind).map(sqName),
      piece: (name) => st.act[sqOf(name)],
    };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    if (st.feedRun && (st.phase === "player" || st.phase === "promote")) {
      // Your clock runs while it is your move.
      st.clockLeft -= dt;
      const left = Math.max(0, Math.ceil(st.clockLeft));
      if (left !== st.clockShown) { st.clockShown = left; game.set("feedClock", clockText(left)); }
      if (st.clockLeft <= 0) { feedEnd(st, game, "Out of time"); return; }
    }
    if (st.phase === "ai" && st.search) {
      st.think += dt;
      const s = st.search, before = s.nodes;
      if (!s.done) { searchStep(s, SLICE_NODES, SLICE_MS); st.frames++; }
      st.maxSlice = Math.max(st.maxSlice, s.nodes - before);
      if (s.done && st.think >= st.minThink) {
        const m = st.legal.find((x) => sameMove(x, s.best)) || st.legal[0];
        if (m) playMove(st, game, m);
      }
    } else if (st.hintSearch) {
      const s = st.hintSearch;
      if (!searchStep(s, SLICE_NODES, SLICE_MS)) return;
      st.hintSearch = null;
      showHint(st, game, st.legal.find((x) => sameMove(x, s.best)));
    }
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (st.view || !p || st.phase !== "player") return;
      // A piece under the finger (its own square), else the square under the finger on the board.
      let picked = -1, plane = -1;
      const hit = game.pickAt ? game.pickAt(p.x, p.y) : null;
      if (hit && hit.actor) picked = pieceAt(st, hit.actor);
      const w = game.toPlane ? game.toPlane(p.x, p.y, [0, 0, 0], [0, 1, 0]) : p.world;
      if (w) {
        const f = Math.floor(w[0] / SQ + 4), r = Math.floor(4 - w[2] / SQ);
        if (f >= 0 && f < 8 && r >= 0 && r < 8) plane = r * 16 + f;
      }
      let sq = plane;
      if (picked >= 0) {
        const own = (st.pos.b[picked] >> 3) === st.pos.side;
        const lit = (to) => st.sel >= 0 && st.legal.some((m) => m.from === st.sel && m.to === to);
        // Your own tall piece hides much of the square behind it: when that square is lit, the tap is a move there.
        if (plane < 0 || lit(picked) || (own && !lit(plane))) sq = picked;
      }
      if (sq >= 0) tapSquare(st, game, sq);
      else if (st.sel >= 0) deselect(st, game);
    },
  },
});
`.replace('__LEVELS__', JSON.stringify(CHESS_LEVELS));

// ---------- art: procedural pieces ----------

/** [shape, position, scale, rotation?, gold?] of each part of a piece, its origin on the board. */
type Part = [PrimitiveShape, Vec3, Vec3, Vec3?, boolean?];

function base(w: number): Part[] {
  return [['cylinder', [0, 0.05, 0], [w, 0.1, w]], ['cylinder', [0, 0.14, 0], [w * 0.84, 0.08, w * 0.84]]];
}

export function pieceParts(type: number): Part[] {
  switch (type) {
    case 1: return [...base(0.6), ['cone', [0, 0.37, 0], [0.42, 0.44, 0.42]], ['cylinder', [0, 0.55, 0], [0.34, 0.04, 0.34]], ['sphere', [0, 0.69, 0], [0.32, 0.32, 0.32]]];
    case 2: return [
      ...base(0.66), ['cylinder', [0, 0.3, 0], [0.44, 0.24, 0.44]],
      ['box', [0, 0.56, 0.02], [0.3, 0.44, 0.36], [-15, 0, 0]],
      ['box', [0, 0.8, -0.13], [0.26, 0.22, 0.48], [-22, 0, 0]],
      ['box', [0, 0.7, 0.18], [0.09, 0.42, 0.12], [-15, 0, 0], true],
      ['cone', [0.07, 0.96, 0.05], [0.07, 0.15, 0.07]], ['cone', [-0.07, 0.96, 0.05], [0.07, 0.15, 0.07]],
    ];
    case 3: return [...base(0.64), ['cone', [0, 0.42, 0], [0.4, 0.54, 0.4]], ['cylinder', [0, 0.68, 0], [0.36, 0.05, 0.36]], ['sphere', [0, 0.87, 0], [0.32, 0.44, 0.32]], ['sphere', [0, 1.12, 0], [0.11, 0.11, 0.11], undefined, true]];
    case 4: return [
      ...base(0.66), ['cylinder', [0, 0.45, 0], [0.44, 0.56, 0.44]], ['cylinder', [0, 0.8, 0], [0.56, 0.16, 0.56]],
      ['box', [0.17, 0.93, 0.17], [0.15, 0.12, 0.15]], ['box', [-0.17, 0.93, 0.17], [0.15, 0.12, 0.15]],
      ['box', [0.17, 0.93, -0.17], [0.15, 0.12, 0.15]], ['box', [-0.17, 0.93, -0.17], [0.15, 0.12, 0.15]],
    ];
    case 5: {
      const balls: Part[] = [];
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; balls.push(['sphere', [Math.round(Math.cos(a) * 0.2 * 1000) / 1000, 1.12, Math.round(Math.sin(a) * 0.2 * 1000) / 1000], [0.09, 0.09, 0.09], undefined, true]); }
      return [...base(0.7), ['cone', [0, 0.5, 0], [0.44, 0.72, 0.44]], ['cylinder', [0, 0.85, 0], [0.4, 0.05, 0.4]], ['cone', [0, 0.98, 0], [0.48, 0.24, 0.48], [180, 0, 0]], ...balls, ['sphere', [0, 1.16, 0], [0.17, 0.17, 0.17]]];
    }
    default: return [
      ...base(0.72), ['cone', [0, 0.54, 0], [0.46, 0.78, 0.46]], ['cylinder', [0, 0.92, 0], [0.42, 0.05, 0.42]],
      ['cone', [0, 1.04, 0], [0.46, 0.22, 0.46], [180, 0, 0]], ['cylinder', [0, 1.16, 0], [0.32, 0.05, 0.32]],
      ['box', [0, 1.33, 0], [0.07, 0.3, 0.07], undefined, true], ['box', [0, 1.36, 0], [0.22, 0.07, 0.07], undefined, true],
    ];
  }
}

const TYPE_NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const C = {
  ivory: '#F1E4C8', ebony: '#3A302B', gold: '#E3B341', light: '#EBD3A8', dark: '#9A6A43', frame: '#5A3219', frameEdge: '#7A4626',
  table: '#245A48', label: '#F3E2C0', bg: '#2A1D17',
};

/** The 12 piece templates (White pawn ... Black king), each a group with its parts attached. */
function pieceTemplates(): SceneObject[] {
  const out: SceneObject[] = [];
  for (const color of [0, 1]) for (let t = 1; t <= 6; t++) {
    const name = `${color ? 'Black' : 'White'} ${TYPE_NAMES[t]}`;
    const root = newObject('group', name, [0, -30, 0]);
    root.visible = false;
    root.about = `Template: a ${color ? 'ebony' : 'ivory'} ${TYPE_NAMES[t]}. The Chess match script copies it onto the board.`;
    if (color === 1 && t === 2) root.rotation = [0, 180, 0];
    out.push(root);
    pieceParts(t).forEach(([kind, pos, scale, rot, gold], i) => {
      out.push(shape(`${name} part ${i + 1}`, kind, pos, scale, gold ? C.gold : color ? C.ebony : C.ivory, { parent: root.id, rot, gloss: gold ? 0.7 : 0.55, shadows: true }));
    });
  }
  return out;
}

function markTemplates(): SceneObject[] {
  const tpl = (o: SceneObject, about: string) => { o.visible = false; o.position = [0, -30, 0]; o.about = about; o.ignoreTaps = true; return o; };
  return [
    tpl(shape('Mark select', 'box', [0, 0, 0], [0.96, 0.02, 0.96], '#F5C542', { opacity: 0.75, unlit: true }), 'Template: lights the square of the piece you picked up.'),
    tpl(shape('Mark move', 'cylinder', [0, 0, 0], [0.3, 0.03, 0.3], '#2FA866', { opacity: 0.9, unlit: true }), 'Template: a dot on a square the picked piece can move to.'),
    tpl(shape('Mark capture', 'torus', [0, 0, 0], [1.0, 0.25, 1.0], '#E5484D', { opacity: 0.9, unlit: true }), 'Template: a ring round a piece you can take.'),
    tpl(shape('Mark last', 'box', [0, 0, 0], [0.96, 0.02, 0.96], '#C6DE6E', { opacity: 0.5, unlit: true }), 'Template: lights the last move\'s from and to squares.'),
    tpl(shape('Mark check', 'box', [0, 0, 0], [0.96, 0.02, 0.96], '#FF3B30', { opacity: 0.75, unlit: true }), 'Template: the square of a king in check.'),
    tpl(shape('Mark hint', 'box', [0, 0, 0], [0.96, 0.02, 0.96], '#4FB3FF', { opacity: 0.75, unlit: true }), 'Template: a hinted move\'s squares.'),
  ];
}

/** The table, the framed board with its 64 squares and labels, and a chess clock. */
function boardDecor(): SceneObject[] {
  const o: SceneObject[] = [
    shape('Table', 'box', [0, -0.62, 0], [44, 0.5, 44], C.table, { gloss: 0.08, shadows: true, ignoreTaps: true, about: 'The green baize of the club table.' }),
    shape('Board frame', 'box', [0, -0.2, 0], [9.0, 0.34, 9.0], C.frame, { gloss: 0.5, shadows: true, ignoreTaps: true, about: 'The wooden frame round the board.' }),
    shape('Board inlay', 'box', [0, -0.06, 0], [8.24, 0.1, 8.24], C.frameEdge, { gloss: 0.5, ignoreTaps: true }),
    shape('Board light', 'box', [0, -0.05, 0], [8, 0.1, 8], C.light, { gloss: 0.35, shadows: true, ignoreTaps: true, about: 'The light squares (one slab; the dark squares sit on it).' }),
  ];
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    if ((r + f) % 2) continue;
    o.push(shape(`Square ${'abcdefgh'[f]}${r + 1}`, 'box', [f - 3.5, -0.045, 3.5 - r], [1, 0.1, 1], C.dark, { gloss: 0.35, shadows: true, batch: true, ignoreTaps: true }));
  }
  for (let i = 0; i < 8; i++) {
    const file = words(`File ${'abcdefgh'[i]}`, 'abcdefgh'[i], [i - 3.5, -0.02, 4.25], 0.3, C.label);
    file.rotation = [-90, 0, 0];
    const rank = words(`Rank ${i + 1}`, String(i + 1), [-4.25, -0.02, 3.5 - i], 0.3, C.label);
    rank.rotation = [-90, 0, 0];
    file.ignoreTaps = true; rank.ignoreTaps = true;
    o.push(file, rank);
  }
  // A chess clock behind the board.
  const clock = shape('Chess clock', 'box', [2.6, -0.02, -7.2], [2.4, 0.7, 0.9], '#6B3B1E', { gloss: 0.5, shadows: true, ignoreTaps: true, about: 'A club chess clock. Decoration.' });
  o.push(clock,
    shape('Clock face L', 'cylinder', [-0.55, 0.02, 0.46], [0.5, 0.05, 0.5], '#FFF8EA', { parent: clock.id, rot: [90, 0, 0], ignoreTaps: true }),
    shape('Clock face R', 'cylinder', [0.55, 0.02, 0.46], [0.5, 0.05, 0.5], '#FFF8EA', { parent: clock.id, rot: [90, 0, 0], ignoreTaps: true }),
    shape('Clock button L', 'cylinder', [-0.55, 0.42, 0], [0.24, 0.14, 0.24], '#D9473B', { parent: clock.id, ignoreTaps: true }),
    shape('Clock button R', 'cylinder', [0.55, 0.38, 0], [0.24, 0.06, 0.24], '#D9473B', { parent: clock.id, ignoreTaps: true }),
  );
  o.push(shape('Notebook', 'box', [-3.2, -0.35, -6.2], [1.5, 0.05, 1.9], '#EDE6D6', { rot: [0, 12, 0], shadows: true, ignoreTaps: true, about: 'A score sheet. Decoration.' }));
  return o;
}

// ---------- the project ----------

const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE08A', dim: '#E8DCC8', panel: 'rgba(32,22,16,0.9)', gold: '#FFD36B' };
const POST: PostSettings = { enabled: true, bloom: 0.12, bloomThreshold: 0.9, vignette: 0.35, saturation: 1.08, contrast: 1.05, brightness: 1.02, fringing: 0, sharpen: 0.2, tonemap: 'aces' };

function boardScene(name: string, script: { id: string; name: string }, view: number, hudId: string): Scene {
  const s = newScene(name, '3d');
  s.look = 'sunny';
  s.lookOverrides = { sky: '#3B2A22', horizon: '#5A4032', sun: '#FFF0DA', sunIntensity: 2.0, ambient: '#9A8A7C', shadows: true, fog: false, exposure: 1.05, toneMapping: 'aces' };
  s.post = { ...POST };
  s.gravity = 9.81;
  s.floorY = null;
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 19.5, 12.2];
  cam.rotation = [-58, 0, 0];
  cam.camera = { fov: 54, ortho: false, orthoHeight: 8, near: 0.5, far: 120, clearColor: C.bg, main: true };
  cam.about = 'Looks down at the board from white\'s side; the Chess match script fits the board\'s width to the phone.';
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.rotation = [-58, 28, 0];
  const ctrl = newObject('group', 'Match', [0, 0, 0]);
  ctrl.about = view ? 'Runs the menu\'s showcase: two rivals play each other, then set up again.' : 'Runs the game: the Chess match script. Undo, Hint and the promotion buttons call it.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { level: 0, view, seed: 0, fen: '' })];
  s.objects.push(...boardDecor(), ...pieceTemplates(), ...markTemplates(), ctrl);
  s.hud = [hudId];
  s.about = view ? 'The title: a game between two rivals on the club board.' : 'The club board: you play ivory against the chosen rival.';
  return s;
}

export function chessClubProject(): Project {
  const p = newProject('Chess Club', '3d');
  p.example = 'chessclub';
  p.settings.ui = { theme: 'storybook', primary: '#C8892E', accent: '#FFE08A', text: '#FFFFFF', panel: 'rgba(32,22,16,0.92)', radius: 14 };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('status', ''), newVariable('moveList', ''), newVariable('hintsLeft', HINTS),
    newVariable('thinking', false), newVariable('promoting', false),
    newVariable('score', 0), newVariable('movesLeft', 0), newVariable('feedClock', ''),
  ];

  const script = newScript('Chess match', 'developer', CHESS_SOURCE);
  script.steps = [
    'Set up the 32 pieces from the piece templates; you play ivory (white) against the level\'s rival.',
    'Tap one of your pieces: its legal squares light up (dots, rings on captures). Tap a lit square to move.',
    'Full rules: castling, en passant, promotion (pick the piece), check; checkmate wins, stalemate, threefold repetition, the 50-move rule and bare kings draw.',
    'The rival thinks with an alpha-beta search that runs a slice each frame, so the game never freezes.',
    'Undo takes back your move and the reply; Hint shows a good move (three a game).',
    'Stars: win, win without undo or hints, win inside the rival\'s par moves. Wins unlock the next rival.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this rival (0 = the chosen one)', value: 0, min: 0, max: CHESS_LEVELS.length, step: 1 },
    { key: 'view', label: 'Menu showcase (1) or play (0)', value: 0, min: 0, max: 1, step: 1 },
    { key: 'seed', label: 'Random seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 },
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each rival\'s tile from the saved progress.', 'Tap an open rival to play.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: CHESS_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Chess HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Level {level}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
    el({ type: 'text', text: '⏱ {feedClock} · {movesLeft} moves', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF', showWhen: { name: 'feedMode', op: 'eq', value: 'play' } }),
    el({ type: 'text', text: '{levelName}', anchor: 'top', align: 'left', size: 'small', color: '#FFE08A' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    // Right of the clock line, so that both fit on one line on a small phone.
    el({ type: 'text', text: '{status}', anchor: 'top', align: 'right', size: 'normal', color: '#FFFFFF' }),
    // A centre text longer than 18 characters gets a row of its own (overlays.ts): the marks without width make it
    // so, and the two buttons under it keep one size while the moves change.
    el({ type: 'text', text: '{moveList}' + '\u200B'.repeat(18), anchor: 'bottom', align: 'center', size: 'small', color: '#F3E2C0' }),
    el({ type: 'button', text: '↶ Undo', anchor: 'bottom', align: 'left', color: '#7A5A3A', actions: [act('playSound', { preset: 'click' }), act('callScript', { target: 'Match', method: 'undo' })] }),
    el({ type: 'button', text: '💡 Hint {hintsLeft}', anchor: 'bottom', align: 'right', color: '#3D7FB8', actions: [act('callScript', { target: 'Match', method: 'hint' })] }),
  ];
  const promote = newScreen('Promote', 'overlay');
  promote.pausesGame = false;
  promote.background = 'rgba(32,22,16,0.55)';
  promote.elements = [
    el({ type: 'text', text: 'Promote your pawn', anchor: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'button', text: '♛ Queen', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'select' }), act('callScript', { target: 'Match', method: 'promoteQueen' })] }),
    el({ type: 'button', text: '♜ Rook', anchor: 'center', actions: [act('playSound', { preset: 'click' }), act('callScript', { target: 'Match', method: 'promoteRook' })] }),
    el({ type: 'button', text: '♝ Bishop', anchor: 'center', actions: [act('playSound', { preset: 'click' }), act('callScript', { target: 'Match', method: 'promoteBishop' })] }),
    el({ type: 'button', text: '♞ Knight', anchor: 'center', actions: [act('playSound', { preset: 'click' }), act('callScript', { target: 'Match', method: 'promoteKnight' })] }),
    el({ type: 'button', text: 'Cancel', anchor: 'center', style: 'ghost', actions: [act('callScript', { target: 'Match', method: 'cancelPromote' })] }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Level {level} · {levelName}', anchor: 'center', color: '#FFE08A' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Chess Club', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'CHESS CLUB', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Five rivals. One board.', anchor: 'top', color: '#FFE08A' }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: '#FFD36B' }),
    el({ type: 'text', text: 'Tap a piece, then a lit square to move it', anchor: 'bottom', size: 'small', color: '#E8DCC8' }),
    el({ type: 'text', text: 'Undo takes a move back; Hint shows a good one', anchor: 'bottom', size: 'small', color: '#E8DCC8' }),
    el({ type: 'text', text: 'Checkmate a rival to unlock the next', anchor: 'bottom', size: 'small', color: '#E8DCC8', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
    // In a game feed this title is the preview card: the feed's own tap is Play, and stars are not kept.
    el({ type: 'text', text: `Take pieces, and checkmate inside ${CHESS_FEED_RUN.moves} moves`, anchor: 'bottom', size: 'small', color: '#E8DCC8', showWhen: { name: 'feedMode', op: 'ne', value: '' } }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', showWhen: { name: 'feedMode', op: 'eq', value: '' }, actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD36B', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
  ];
  p.screens = [hud, promote, pause, results, levelsHudScreen, menuScreen];

  // ---- scenes ----
  const play = boardScene('Play', script, 0, hud.id);
  play.rules = [
    saveProgressRule(),
    rule('Promotion picked', 'board', [when('varChanged', { name: 'promoting' })], [act('playSound', { preset: 'pop', volume: 0.3 })], 'A soft pop when the promotion choice opens or closes.'),
  ];
  const menu = boardScene('Menu', script, 1, menuScreen.id);
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: CHESS_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  const tiles = levelTiles(CHESS_LEVELS.map((_, i) => String(i + 1)), {
    w: 2.7, h: 2.0, gap: 0.3, cols: 2, center: [0, -0.6], edge: '#F3E2C0', label: '#FFFFFF', stars: '#FFE27A', info: '#F3E2C0',
    labelSize: 0.7, starsSize: 0.36, infoSize: 0.24, labelY: 0.42, starsY: -0.42, infoY: -0.72, sub: { color: '#FFE9B8', size: 0.26, y: 0.0 },
  }, lockArt.id, CHESS_LEVELS.map((l) => `${l.who} · ${l.name}`));
  const decor: SceneObject[] = [];
  for (let i = 0; i < 8; i++) decor.push(quad(`Levels square ${i + 1}`, [-3.5 + i, 5.6, -1], 1, 1, i % 2 ? '#9A6A43' : '#EBD3A8', { ignoreTaps: true, batch: true }));
  const levels = levelsScene('#2A1D17', 8.4, undefined, tiles, picker, { count: CHESS_LEVELS.length, playScene: 'Play', tileColor: '#8A5A2B', doneColor: '#3D7F5A', lockedColor: '#3A2E28', perfectColor: '#C8962E' }, levelsHudScreen.id, decor);

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}

