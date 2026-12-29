/**
 * Brain Bits: 2D brain training in portrait (plays like the popular daily brain-training apps). Five
 * short mini-games, each training one skill:
 *  - Colour Clash (Focus): does the top word's meaning match the bottom word's ink colour? Yes / No.
 *  - Quick Sums (Maths): pick the answer of a sum out of four; sums get harder with every right answer.
 *  - Memory Grid (Memory): tiles light up, then hide; tap the ones that were lit. The pattern grows.
 *  - Speed Sort (Speed): sort shapes left or right by the rule on top; the rule changes as you go.
 *  - Pattern Recall (Recall): four pads play a tune; play it back, one note longer each round.
 * A daily workout picks three of them by the date; each result moves its skill score (0-1000) and
 * the Brain score (their average) grows. Any game can also be played on its own from the menu. Saved:
 * skill scores, best scores, workouts done and the day streak.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject, Screen } from '../../core/schema';
import { act, el, flatScene, quad, rule, when, type ScreenColors } from '../arcadekit';
import { ORTHO, RNG_JS, WORD_KIT_JS, disc, label, template, tile } from './common';

export const BRAIN_GAMES = [
  { id: 'color', scene: 'Colour Clash', name: 'Colour Clash', skill: 'Focus', icon: '🎨', color: '#FF5C8A', max: 2000 },
  { id: 'sums', scene: 'Quick Sums', name: 'Quick Sums', skill: 'Maths', icon: '➗', color: '#3DB2FF', max: 1300 },
  { id: 'grid', scene: 'Memory Grid', name: 'Memory Grid', skill: 'Memory', icon: '🔲', color: '#2FD3A6', max: 650 },
  { id: 'sort', scene: 'Speed Sort', name: 'Speed Sort', skill: 'Speed', icon: '⚡', color: '#FFC23D', max: 3000 },
  { id: 'simon', scene: 'Pattern Recall', name: 'Pattern Recall', skill: 'Recall', icon: '🎵', color: '#A77BFF', max: 600 },
];
export const ROUND_SECONDS = 45;
export const INK = [
  { name: 'RED', color: '#F0454B' }, { name: 'BLUE', color: '#3D7BFF' }, { name: 'GREEN', color: '#2FB36B' },
  { name: 'YELLOW', color: '#F5C531' }, { name: 'PURPLE', color: '#A066FF' }, { name: 'ORANGE', color: '#FF8A2A' },
];
export const BB_LAYOUT = {
  promptY: 5.3, topCardY: 3.0, bottomCardY: 0.35, cardW: 6.6, cardH: 2.1, noX: -1.85, yesX: 1.85, btnY: -3.3, btnW: 3.4, btnH: 1.7,
  sumY: 3.0, choiceX: [-1.8, 1.8, -1.8, 1.8], choiceY: [-0.4, -0.4, -2.35, -2.35], choiceW: 3.3, choiceH: 1.6,
  gridY: 1.2, gridSize: 6.0, itemY: 1.2, binY: -3.4, binX: 1.95, binW: 3.6, binH: 2.4, padX: [-1.65, 1.65, -1.65, 1.65], padY: [2.55, 2.55, -0.75, -0.75], padSize: 3.1,
};

// ---------- shared script code ----------

/** Pasted into every Brain Bits script: the games, the saved brain data, the daily choice, finishing a game. */
const BRAIN_JS = `const GAMES = ${JSON.stringify(BRAIN_GAMES)};
const LAY = ${JSON.stringify(BB_LAYOUT)};
function gameOf(id) { return GAMES.find((g) => g.id === id) || null; }
function readBrain(game) {
  let d = null;
  try { d = JSON.parse(String(game.get("brain") || "{}")); } catch (e) { d = null; }
  if (!d || typeof d !== "object") d = {};
  d.skills = d.skills || {}; d.best = d.best || {};
  d.plays = Number(d.plays) || 0; d.sessions = Number(d.sessions) || 0; d.streak = Number(d.streak) || 0; d.lastDay = Number(d.lastDay) || 0;
  return d;
}
function brainScoreOf(d) { let s = 0; for (const g of GAMES) s += Number(d.skills[g.id] || 0); return Math.round(s / GAMES.length); }
function todayGames(day) {
  const r = makeRng(day * 31 + 7), ids = GAMES.map((g) => g.id);
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = ids[i]; ids[i] = ids[j]; ids[j] = t; }
  return ids.slice(0, 3);
}
function sessionList(game) { return String(game.get("session") || "").split(",").filter((x) => gameOf(x)); }
function countdown(st, game, text, y) {
  st.t = -1.6;
  frameScene(game, 7.5, 5.9, -4.7, 54, 14);
  game.popText(text, [0, y === undefined ? 4.2 : y, 3], { color: "#FFD166", size: 0.5, life: 1.5 });
  game.wait(0.4, () => game.popText("3", [0, 1.2, 3], { color: "#FFD166", size: 1.2, life: 0.4 }));
  game.wait(0.8, () => game.popText("2", [0, 1.2, 3], { color: "#FFD166", size: 1.2, life: 0.4 }));
  game.wait(1.2, () => game.popText("Go!", [0, 1.2, 3], { color: "#7CFFB2", size: 1.2, life: 0.5 }));
  for (let i = 0; i < 3; i++) game.note(i < 2 ? 67 : 79, 0.12, { wave: "square", volume: 0.25, delay: 0.4 + i * 0.4 });
}
function addScore(st, game, pts, at) {
  st.score += pts;
  game.set("score", st.score);
  if (at) game.popText("+" + pts, at, { color: "#7CFFB2", size: 0.45 });
}
function finishGame(st, game, id, score) {
  if (st.over) return;
  st.over = true;
  const G = gameOf(id), d = readBrain(game);
  const perf = Math.max(0, Math.min(1000, Math.round(score / G.max * 1000)));
  const old = Number(d.skills[id] || 0);
  const now = Math.min(1000, perf > old ? Math.round(old + (perf - old) * 0.4) : old + (score > 0 ? 2 : 0));
  d.skills[id] = now; d.plays++;
  const isBest = score > Number(d.best[id] || 0);
  if (isBest) d.best[id] = score;
  const inSession = !!game.get("inSession"), list = sessionList(game);
  let step = Number(game.get("sessionStep") || 0);
  if (inSession) {
    step++;
    game.set("sessionStep", step);
    const sc = String(game.get("sessionScores") || "");
    game.set("sessionScores", (sc ? sc + "," : "") + score);
    if (step >= list.length) {
      const today = Number(st.day) || dayNumber();
      if (d.lastDay !== today) { d.streak = d.lastDay === today - 1 ? d.streak + 1 : 1; d.lastDay = today; }
      d.sessions++;
    }
  }
  game.set("brain", JSON.stringify(d));
  game.set("brainScore", brainScoreOf(d));
  const stars = perf >= 650 ? 3 : perf >= 350 ? 2 : score > 0 ? 1 : 0;
  game.set("won", score > 0);
  game.set("resultTitle", stars === 3 ? "Outstanding!" : stars === 2 ? "Well done!" : score > 0 ? "Good effort!" : "Keep practising");
  game.set("resultStars", ["☆☆☆", "★☆☆", "★★☆", "★★★"][stars]);
  game.set("resultLine1", "Score " + score + (isBest ? "  · new best!" : "  · best " + d.best[id]));
  game.set("resultLine2", G.skill + " " + old + " → " + now + "   ·   Brain score " + brainScoreOf(d));
  game.set("inSession", inSession);
  game.set("nextLabel", step < list.length ? "Next: " + gameOf(list[step]).name + " ▶" : "Workout results ▶");
  game.sound(stars >= 2 ? "clear" : "over", 0.7);
  if (stars >= 2) game.burst([0, 1, 2], { color: G.color, color2: "#FFFFFF", count: 60, speed: 5, shape: "star" });
  game.wait(1.1, () => game.showScreen("Results"));
}
function goNext(game) {
  const list = sessionList(game), step = Number(game.get("sessionStep") || 0);
  if (game.get("inSession") && step < list.length) game.goToScene(gameOf(list[step]).scene);
  else game.goToScene(game.get("inSession") ? "Workout" : "Menu");
}
function timeInfo(st, game, extra) {
  const left = Math.max(0, Math.ceil(st.seconds - Math.max(0, st.t)));
  const info = "⏱ " + left + (extra ? "  ·  " + extra : "");
  if (info !== st.info) { st.info = info; game.set("gameInfo", info); }
}
`;

const HEAD = `${RNG_JS}
${WORD_KIT_JS}
${BRAIN_JS}`;

// ---------- Colour Clash ----------

export const COLOUR_CLASH_SOURCE = `// Colour clash: does the TOP word's meaning match the BOTTOM word's ink colour? Tap Yes or No
// (or the arrow keys). Right answers in a row raise the multiplier.
${HEAD}
const INK = ${JSON.stringify(INK)};
function newRound(st, game) {
  const a = Math.floor(st.rnd() * INK.length);
  const word = Math.floor(st.rnd() * INK.length);
  let ink = a;
  if (st.rnd() >= 0.5) { ink = Math.floor(st.rnd() * (INK.length - 1)); if (ink >= a) ink++; }
  st.match = ink === a;
  const top = game.find("Top word"), bottom = game.find("Bottom word");
  if (top) { top.setText(INK[a].name); top.setColor("#FFFFFF"); }
  if (bottom) { bottom.setText(INK[word].name); bottom.setColor(INK[ink].color); }
  for (const n of ["Top card", "Bottom card"]) { const c = game.find(n); if (c) { c.setScale(0.94, 0.94, 1); game.tween(c, { scale: [1, 1, 1] }, 0.12, { ease: "out" }); } }
}
function answer(st, game, yes) {
  if (st.over || st.t < 0) return;
  if (yes === st.match) {
    st.right++; st.streak++;
    st.mult = Math.min(5, 1 + Math.floor(st.streak / 4));
    addScore(st, game, 10 * st.mult, [yes ? LAY.yesX : LAY.noX, LAY.btnY + 1.2, 3]);
    game.note(72 + Math.min(12, st.streak), 0.08, { wave: "triangle", volume: 0.35 });
    if (st.streak % 4 === 0 && st.streak <= 16) game.popText("x" + st.mult + "!", [0, LAY.btnY + 1.3, 3], { color: "#FFD166", size: 0.7 });
  } else {
    st.wrong++; st.streak = 0; st.mult = 1;
    game.sound("fail", 0.4);
    game.vibrate(40);
    game.shake(0.08, 0.2);
    const b = game.find(yes ? "Yes" : "No"); if (b) b.flash("#FF6B6B", 0.2);
  }
  newRound(st, game);
}
// In a game feed the run is one 45-second Colour Clash; in the preview a player answers by itself.
function feedMode(game) { return (game.feed && game.feed.mode) || null; }
function demoStep(st, game, dt) {
  if (st.t < 0) return;
  st.botWait -= dt;
  if (st.botWait > 0) return;
  const yes = st.rnd() < 0.86 ? st.match : !st.match;
  const b = game.find(yes ? "Yes" : "No"); if (b) b.flash("#FFFFFF", 0.1);
  answer(st, game, yes);
  st.botWait = 0.65 + st.rnd() * 0.5;
}
behaviour("Colour clash", {
  settings: { seed: 0, seconds: ${ROUND_SECONDS}, day: 0 },
  start(me, game) {
    const st = this;
    st.rnd = makeRng(st.seed); st.score = 0; st.streak = 0; st.mult = 1; st.right = 0; st.wrong = 0; st.over = false; st.botWait = 0.5;
    game.set("score", 0); game.set("gameName", "Colour Clash");
    countdown(st, game, "Meaning on top · colour below", -1.95);
    newRound(st, game);
    me.next = () => goNext(game);
    st.core = { answer: (yes) => answer(st, game, yes), match: () => st.match };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    st.t += dt;
    timeInfo(st, game, "x" + st.mult);
    if (feedMode(game) === "preview") demoStep(st, game, dt);
    if (st.t >= st.seconds) finishGame(st, game, "color", st.score);
  },
  on: {
    pointerDown(me, game, p) {
      if (!p || !p.world || feedMode(game) === "preview") return;
      if (inBox(p.world, LAY.noX, LAY.btnY, LAY.btnW, LAY.btnH)) answer(this, game, false);
      else if (inBox(p.world, LAY.yesX, LAY.btnY, LAY.btnW, LAY.btnH)) answer(this, game, true);
    },
    keyDown(me, game, key) { if (feedMode(game) === "preview") return; if (key === "ArrowLeft") answer(this, game, false); else if (key === "ArrowRight") answer(this, game, true); },
  },
});
`;

// ---------- Quick Sums ----------

export const QUICK_SUMS_SOURCE = `// Quick sums: tap the answer of the sum out of four. Each right answer moves the level up
// (bigger numbers, then minus, times and divide); a wrong one moves it down.
${HEAD}
function ri(rnd, a, b) { return a + Math.floor(rnd() * (b - a + 1)); }
function problem(level, rnd) {
  const kind = level <= 2 ? "+" : level === 3 ? "-" : level === 4 ? "x" : ["+", "-", "x", "/"][ri(rnd, 0, 3)];
  const big = level >= 5;
  let a, b, ans;
  if (kind === "+") { a = level === 1 ? ri(rnd, 1, 9) : ri(rnd, 10, big ? 89 : 49); b = level === 1 ? ri(rnd, 1, 9) : ri(rnd, 2, big ? 49 : 9); ans = a + b; }
  else if (kind === "-") { a = ri(rnd, 10, big ? 99 : 30); b = ri(rnd, 1, a - 1); ans = a - b; }
  else if (kind === "x") { a = ri(rnd, 2, big ? 12 : 9); b = ri(rnd, 2, big ? 12 : 9); ans = a * b; }
  else { b = ri(rnd, 2, 9); ans = ri(rnd, 2, 12); a = ans * b; }
  const sign = kind === "x" ? "×" : kind === "/" ? "÷" : kind === "-" ? "−" : "+";
  const choices = [ans];
  const spread = Math.max(3, Math.round(ans * 0.25));
  while (choices.length < 4) {
    const c = ans + (rnd() < 0.5 ? -1 : 1) * ri(rnd, 1, spread);
    if (c >= 0 && choices.indexOf(c) < 0) choices.push(c);
  }
  for (let i = 3; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = choices[i]; choices[i] = choices[j]; choices[j] = t; }
  return { text: a + " " + sign + " " + b, ans, choices };
}
function newSum(st, game) {
  st.p = problem(st.level, st.rnd);
  const t = game.find("Sum"); if (t) t.setText(st.p.text + " = ?");
  for (let i = 0; i < 4; i++) {
    const l = game.find("Choice " + (i + 1) + " label"); if (l) l.setText(String(st.p.choices[i]));
    const c = game.find("Choice " + (i + 1)); if (c) { c.setColor("#2A6FDB"); c.setScale(0.9, 0.9, 1); game.tween(c, { scale: [1, 1, 1] }, 0.15, { ease: "back" }); }
  }
}
function pick(st, game, i) {
  if (st.over || st.t < 0 || i < 0 || i > 3) return;
  const c = game.find("Choice " + (i + 1));
  if (st.p.choices[i] === st.p.ans) {
    st.right++;
    addScore(st, game, 10 * st.level, [LAY.choiceX[i], LAY.choiceY[i] + 1, 3]);
    st.level = Math.min(6, st.level + (st.right % 2 === 0 ? 1 : 0));
    if (c) c.flash("#7CFFB2", 0.15);
    game.note(67 + st.level * 2, 0.1, { wave: "triangle", volume: 0.35 });
  } else {
    st.wrong++;
    st.level = Math.max(1, st.level - 1);
    if (c) c.flash("#FF6B6B", 0.2);
    game.popText(st.p.text + " = " + st.p.ans, [0, LAY.sumY - 1.2, 3], { color: "#FFB3B3", size: 0.45 });
    game.sound("fail", 0.4);
    game.vibrate(40);
  }
  newSum(st, game);
}
behaviour("Quick sums", {
  settings: { seed: 0, seconds: ${ROUND_SECONDS}, day: 0 },
  start(me, game) {
    const st = this;
    st.rnd = makeRng(st.seed); st.score = 0; st.level = 1; st.right = 0; st.wrong = 0; st.over = false;
    game.set("score", 0); game.set("gameName", "Quick Sums");
    countdown(st, game, "Tap the right answer");
    newSum(st, game);
    me.next = () => goNext(game);
    st.core = { pick: (i) => pick(st, game, i), right: () => st.p.choices.indexOf(st.p.ans), problem: (lv, seed) => problem(lv, makeRng(seed)) };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    st.t += dt;
    timeInfo(st, game, "level " + st.level);
    if (st.t >= st.seconds) finishGame(st, game, "sums", st.score);
  },
  on: {
    pointerDown(me, game, p) {
      if (!p || !p.world) return;
      for (let i = 0; i < 4; i++) if (inBox(p.world, LAY.choiceX[i], LAY.choiceY[i], LAY.choiceW, LAY.choiceH)) return pick(this, game, i);
    },
    keyDown(me, game, key) { if (/^[1-4]$/.test(String(key))) pick(this, game, Number(key) - 1); },
  },
});
`;

// ---------- Memory Grid ----------

export const MEMORY_GRID_SOURCE = `// Memory grid: some tiles light up for a moment; tap the same tiles from memory. A clean round
// adds a tile (and the grid grows); a wrong tap shows the answer and takes a tile away. Ten rounds,
// three misses end it early.
${HEAD}
function gridFor(n) { return n <= 4 ? 3 : n <= 7 ? 4 : 5; }
function tilePos(st, k) {
  const g = st.g, s = LAY.gridSize / g;
  return [(k % g - (g - 1) / 2) * s, LAY.gridY + ((g - 1) / 2 - Math.floor(k / g)) * s];
}
function newRound(st, game) {
  for (const a of st.tiles) if (a) a.destroy();
  st.tiles = [];
  st.round++;
  game.set("round", st.round);
  st.g = gridFor(st.n);
  const cells = [];
  for (let k = 0; k < st.g * st.g; k++) cells.push(k);
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(st.rnd() * (i + 1)); const t = cells[i]; cells[i] = cells[j]; cells[j] = t; }
  st.lit = cells.slice(0, st.n);
  st.found = {};
  const size = LAY.gridSize / st.g * 0.88;
  for (let k = 0; k < st.g * st.g; k++) {
    const p = tilePos(st, k);
    const a = game.spawn("Square", [p[0], p[1], 0]);
    if (a) { a.setScale(size, size, 1); a.setColor("#24405A"); }
    st.tiles.push(a);
  }
  st.phase = "show";
  game.wait(0.35, () => { for (const k of st.lit) { const a = st.tiles[k]; if (a) a.setColor("#2FD3A6"); } game.sound("pop", 0.4); });
  game.wait(0.35 + 1.1 + st.n * 0.12, () => {
    if (st.over) return;
    for (const k of st.lit) { const a = st.tiles[k]; if (a) a.setColor("#24405A"); }
    st.phase = "recall";
  });
}
function tapTile(st, game, k) {
  if (st.over || st.phase !== "recall" || k < 0 || st.found[k]) return;
  const a = st.tiles[k];
  if (st.lit.indexOf(k) >= 0) {
    st.found[k] = true;
    if (a) { a.setColor("#2FD3A6"); a.flash("#FFFFFF", 0.1); }
    const n = Object.keys(st.found).length;
    game.note(60 + n * 2, 0.1, { wave: "triangle", volume: 0.35 });
    if (n === st.lit.length) {
      st.phase = "done";
      addScore(st, game, st.n * 10, [0, LAY.gridY + LAY.gridSize / 2 + 0.4, 3]);
      st.best = Math.max(st.best, st.n);
      st.n = Math.min(12, st.n + 1);
      game.sound("coin", 0.5);
      game.wait(0.7, () => next(st, game));
    }
  } else {
    st.phase = "done";
    st.misses++;
    game.set("misses", st.misses);
    if (a) { a.setColor("#F0454B"); a.flash("#FFFFFF", 0.15); }
    for (const j of st.lit) if (!st.found[j] && st.tiles[j]) st.tiles[j].setColor("#1E8C6F");
    game.sound("fail", 0.45);
    game.vibrate(50);
    st.n = Math.max(3, st.n - 1);
    game.wait(1.0, () => next(st, game));
  }
}
function next(st, game) {
  if (st.over) return;
  if (st.round >= st.rounds || st.misses >= 3) return finishGame(st, game, "grid", st.score);
  newRound(st, game);
}
behaviour("Memory grid", {
  settings: { seed: 0, rounds: 10, day: 0 },
  start(me, game) {
    const st = this;
    st.rnd = makeRng(st.seed); st.score = 0; st.n = 3; st.round = 0; st.misses = 0; st.best = 0; st.tiles = []; st.over = false; st.phase = "wait";
    game.set("score", 0); game.set("gameName", "Memory Grid"); game.set("misses", 0);
    countdown(st, game, "Remember the lit tiles");
    game.wait(1.6, () => newRound(st, game));
    me.next = () => goNext(game);
    st.core = { phase: () => st.phase, lit: () => st.lit.slice(), size: () => st.g * st.g, tap: (k) => tapTile(st, game, k), pos: (k) => tilePos(st, k) };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    st.t += dt;
    const info = "Round " + Math.max(1, st.round) + "/" + st.rounds + "  ·  " + "♥".repeat(3 - st.misses) + "♡".repeat(st.misses);
    if (info !== st.info) { st.info = info; game.set("gameInfo", info); }
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (!p || !p.world || st.phase !== "recall") return;
      const s = LAY.gridSize / st.g;
      for (let k = 0; k < st.g * st.g; k++) { const q = tilePos(st, k); if (inBox(p.world, q[0], q[1], s, s)) return tapTile(st, game, k); }
    },
  },
});
`;

// ---------- Speed Sort ----------

export const SPEED_SORT_SOURCE = `// Speed sort: a shape drops in; tap the LEFT or RIGHT half to sort it by the rule on top
// (circles / squares, or warm / cool colours). The rule changes every eight shapes.
${HEAD}
const WARM = ["#F0454B", "#FF8A2A", "#F5C531"], COOL = ["#3D7BFF", "#2FB36B", "#A066FF"];
const RULES = [
  { kind: "shape", left: "● Circles", right: "Squares ■" },
  { kind: "colour", left: "Warm", right: "Cool" },
];
function setRule(st, game, k) {
  st.rule = RULES[k];
  const l = game.find("Left bin label"), r = game.find("Right bin label"), t = game.find("Rule");
  if (l) l.setText(st.rule.left);
  if (r) r.setText(st.rule.right);
  if (t) t.setText(st.rule.kind === "shape" ? "Sort by SHAPE" : "Sort by COLOUR");
}
function newItem(st, game) {
  if (st.item && st.item.a) st.item.a.destroy();
  const round = st.rnd() < 0.5, warm = st.rnd() < 0.5;
  const pal = warm ? WARM : COOL, color = pal[Math.floor(st.rnd() * pal.length)];
  const a = game.spawn(round ? "Round item" : "Square item", [0, LAY.itemY + 1.2, 0.5]);
  if (a) { a.setColor(color); game.tween(a, { position: [0, LAY.itemY, 0.5] }, 0.12, { ease: "out" }); }
  st.item = { a, round, warm };
  st.shown = st.t;
}
function sortTo(st, game, left) {
  if (st.over || st.t < 0 || !st.item) return;
  const it = st.item;
  const goesLeft = st.rule.kind === "shape" ? it.round : it.warm;
  const ok = goesLeft === left;
  const x = left ? -LAY.binX : LAY.binX;
  // (a round item is a disc turned to face the camera: its flat axis is its local y)
  if (it.a) { const a = it.a; game.tween(a, { position: [x, LAY.binY, 0.5], scale: it.round ? [0.7, 0.04, 0.7] : [0.4, 0.4, 1] }, 0.12, { ease: "in", then: () => a.destroy() }); }
  st.item = null;
  st.count++;
  if (ok) {
    st.right++; st.streak++;
    st.mult = Math.min(5, 1 + Math.floor(st.streak / 5));
    // Quick sorts score a little more.
    const quick = st.t - st.shown < 0.8 ? 5 : 0;
    addScore(st, game, 10 * st.mult + quick, [x, LAY.binY + 1.6, 3]);
    game.note(left ? 64 : 71, 0.08, { wave: "triangle", volume: 0.35 });
    const bin = game.find(left ? "Left bin" : "Right bin"); if (bin) bin.flash("#FFFFFF", 0.1);
  } else {
    st.wrong++; st.streak = 0; st.mult = 1;
    game.sound("fail", 0.4);
    game.vibrate(40);
    game.shake(0.08, 0.2);
  }
  if (st.count % 8 === 0) {
    setRule(st, game, (RULES.indexOf(st.rule) + 1) % RULES.length);
    game.popText("New rule!", [0, LAY.itemY + 2.4, 3], { color: "#FFD166", size: 0.6 });
    game.sound("whoosh", 0.5);
  }
  newItem(st, game);
}
behaviour("Speed sort", {
  settings: { seed: 0, seconds: ${ROUND_SECONDS}, day: 0 },
  start(me, game) {
    const st = this;
    st.rnd = makeRng(st.seed); st.score = 0; st.streak = 0; st.mult = 1; st.right = 0; st.wrong = 0; st.count = 0; st.over = false; st.item = null;
    game.set("score", 0); game.set("gameName", "Speed Sort");
    setRule(st, game, 0);
    countdown(st, game, "Tap left or right to sort");
    newItem(st, game);
    me.next = () => goNext(game);
    st.core = { sort: (left) => sortTo(st, game, left), goesLeft: () => st.item ? (st.rule.kind === "shape" ? st.item.round : st.item.warm) : null };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    st.t += dt;
    timeInfo(st, game, "x" + st.mult);
    if (st.t >= st.seconds) finishGame(st, game, "sort", st.score);
  },
  on: {
    pointerDown(me, game, p) { if (p && p.world && p.world[1] < LAY.itemY + 3) sortTo(this, game, p.world[0] < 0); },
    keyDown(me, game, key) { if (key === "ArrowLeft") sortTo(this, game, true); else if (key === "ArrowRight") sortTo(this, game, false); },
  },
});
`;

// ---------- Pattern Recall ----------

export const PATTERN_RECALL_SOURCE = `// Pattern recall: watch the pads light up and sing, then play the same tune back. Each clean round
// adds a note; a wrong pad is a strike (two strikes end it) and the tune starts again.
${HEAD}
const PADS = [{ color: "#2FB36B", lit: "#8CFFC2", note: 60 }, { color: "#F0454B", lit: "#FF9DA0", note: 64 }, { color: "#F5C531", lit: "#FFF0A0", note: 67 }, { color: "#3D7BFF", lit: "#A6C6FF", note: 72 }];
function lightPad(game, i, secs) {
  const a = game.find("Pad " + (i + 1));
  if (a) { a.setColor(PADS[i].lit); game.wait(secs, () => a.setColor(PADS[i].color)); }
  game.note(PADS[i].note, secs, { wave: "triangle", volume: 0.45 });
}
function playTune(st, game) {
  st.phase = "watch";
  st.at = 0;
  const step = Math.max(0.32, 0.6 - st.seq.length * 0.025);
  st.seq.forEach((p, k) => game.wait(0.6 + k * step, () => { if (!st.over) lightPad(game, p, step * 0.7); }));
  game.wait(0.6 + st.seq.length * step, () => { if (!st.over) { st.phase = "play"; game.popText("Your turn", [0, 4.6, 3], { color: "#FFFFFF", size: 0.45 }); } });
}
function press(st, game, i) {
  if (st.over || st.phase !== "play" || i < 0 || i > 3) return;
  lightPad(game, i, 0.2);
  if (i === st.seq[st.at]) {
    st.at++;
    if (st.at === st.seq.length) {
      st.phase = "done";
      addScore(st, game, st.seq.length * 10, [0, 4.6, 3]);
      st.longest = Math.max(st.longest, st.seq.length);
      if (st.seq.length >= st.maxLen) return game.wait(0.6, () => finishGame(st, game, "simon", st.score));
      st.seq.push(Math.floor(st.rnd() * 4));
      game.wait(0.7, () => playTune(st, game));
    }
  } else {
    st.phase = "done";
    st.strikes++;
    game.set("misses", st.strikes);
    game.sound("fail", 0.5);
    game.vibrate(60);
    game.shake(0.1, 0.25);
    if (st.strikes >= 2) return game.wait(0.8, () => finishGame(st, game, "simon", st.score));
    game.popText("Watch again", [0, 4.6, 3], { color: "#FFB3B3", size: 0.45 });
    game.wait(1.0, () => playTune(st, game));
  }
}
behaviour("Pattern recall", {
  settings: { seed: 0, startLen: 3, maxLen: 12, day: 0 },
  start(me, game) {
    const st = this;
    st.rnd = makeRng(st.seed); st.score = 0; st.strikes = 0; st.longest = 0; st.over = false; st.phase = "wait";
    st.seq = [];
    for (let i = 0; i < st.startLen; i++) st.seq.push(Math.floor(st.rnd() * 4));
    game.set("score", 0); game.set("gameName", "Pattern Recall"); game.set("misses", 0);
    countdown(st, game, "Watch, listen, repeat");
    game.wait(1.4, () => playTune(st, game));
    me.next = () => goNext(game);
    st.core = { phase: () => st.phase, seq: () => st.seq.slice(), press: (i) => press(st, game, i) };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    st.t += dt;
    const info = "Tune of " + st.seq.length + "  ·  " + "♥".repeat(2 - st.strikes) + "♡".repeat(st.strikes);
    if (info !== st.info) { st.info = info; game.set("gameInfo", info); }
  },
  on: {
    pointerDown(me, game, p) {
      if (!p || !p.world) return;
      for (let i = 0; i < 4; i++) if (inBox(p.world, LAY.padX[i], LAY.padY[i], LAY.padSize, LAY.padSize)) return press(this, game, i);
    },
  },
});
`;

// ---------- menu and workout summary ----------

export const BRAIN_MENU_SOURCE = `// Brain menu: the Brain score, one card per game with its skill bar (tap a card to play that game
// on its own) and today's workout (three games picked by the date). The HUD button calls me.startWorkout().
${HEAD}
behaviour("Brain menu", {
  settings: { day: 0 },
  start(me, game) {
    const st = this;
    st.day = Number(st.day) || dayNumber();
    const d = readBrain(game);
    const today = todayGames(st.day);
    game.set("brainScore", brainScoreOf(d));
    game.set("dayStreak", d.lastDay >= st.day - 1 ? d.streak : 0);
    game.set("workouts", d.sessions);
    game.set("todayLine", (d.lastDay === st.day ? "Done today ✓  " : "Today: ") + today.map((id) => gameOf(id).name).join(" · "));
    GAMES.forEach((g, i) => {
      const v = Number(d.skills[g.id] || 0);
      const bar = game.find("Skill bar " + (i + 1)), val = game.find("Card " + (i + 1) + " value"), mark = game.find("Card " + (i + 1) + " today");
      const w = 0.05 + 2.6 * v / 1000;
      if (bar) { bar.setScale(0.01, 1, 1); game.wait(0.2 + i * 0.08, () => game.tween(bar, { scale: [w / 2.6, 1, 1], position: [-0.05 + w / 2, bar.y, bar.z] }, 0.5, { ease: "out" })); }
      if (val) val.setText(g.skill + " " + v + (d.best[g.id] ? "  ·  best " + d.best[g.id] : ""));
      if (mark) { if (today.indexOf(g.id) >= 0) mark.show(); else mark.hide(); }
    });
    me.startWorkout = () => {
      const list = todayGames(st.day);
      game.set("session", list.join(",")); game.set("sessionStep", 0); game.set("sessionScores", ""); game.set("inSession", true);
      game.set("brainBefore", brainScoreOf(readBrain(game)));
      game.sound("select", 0.7);
      game.goToScene(gameOf(list[0]).scene);
    };
    st.core = { today: () => todayGames(st.day), play: (i) => play(game, i) };
  },
  on: {
    pointerDown(me, game, p) {
      if (!p || !p.world) return;
      for (let i = 0; i < GAMES.length; i++) if (inBox(p.world, 0, LAY_MENU.cardY0 - i * LAY_MENU.cardPitch, LAY_MENU.cardW, LAY_MENU.cardH)) return play(game, i);
    },
  },
});
function play(game, i) {
  const c = game.find("Card " + (i + 1)); if (c) c.flash("#FFFFFF", 0.12);
  game.set("inSession", false); game.set("session", ""); game.set("sessionStep", 0);
  game.sound("select", 0.6);
  game.wait(0.15, () => game.goToScene(GAMES[i].scene));
}
const LAY_MENU = __MENU_LAYOUT__;
`;

export const BB_MENU_LAYOUT = { scoreY: 4.55, cardY0: 2.35, cardPitch: 1.12, cardW: 7.2, cardH: 1.0 };

export const WORKOUT_SOURCE = `// Workout summary: the three games of today's workout with their scores, the Brain score before
// and after, the workouts done and the day streak.
${HEAD}
behaviour("Workout summary", {
  settings: { day: 0 },
  start(me, game) {
    const d = readBrain(game);
    const list = sessionList(game), scores = String(game.get("sessionScores") || "").split(",");
    list.forEach((id, i) => {
      const g = gameOf(id), row = game.find("Row " + (i + 1)), val = game.find("Row " + (i + 1) + " score");
      if (row) { row.setText(g.icon + "  " + g.name); }
      if (val) val.setText((scores[i] || "0") + "  ·  " + g.skill + " " + (d.skills[id] || 0));
    });
    const before = Number(game.get("brainBefore") || 0), after = brainScoreOf(d);
    game.set("brainScore", after);
    game.set("brainGain", after - before >= 0 ? "+" + (after - before) : String(after - before));
    game.set("dayStreak", d.streak); game.set("workouts", d.sessions);
    game.set("inSession", false);
    game.wait(0.3, () => { game.burst([0, 4.4, 2], { color: "#FFD166", color2: "#A77BFF", count: 80, speed: 6, shape: "star" }); game.sound("cheer", 0.6); });
  },
});
`;

// ---------- the project ----------

const C = { bg: '#17123D', glow: '#231B57', card: '#2A2266', cardEdge: '#120E33', text: '#FFFFFF' };
const POST: PostSettings = { enabled: true, bloom: 0.25, bloomThreshold: 0.75, vignette: 0.3, saturation: 1.1, contrast: 1, brightness: 1.02, fringing: 0, sharpen: 0.15 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD9A0', dim: '#CFC8F5', panel: 'rgba(20,15,52,0.93)', gold: '#FFD166' };

function backdrop(prefix: string): SceneObject[] {
  const out: SceneObject[] = [disc(`${prefix} glow`, [0, 1.5, -3], 9, C.glow, { ignoreTaps: true })];
  for (let i = 0; i < 10; i++) out.push(disc(`${prefix} dot ${i + 1}`, [-3.5 + (i * 0.83) % 7, 7.4 - ((i * 3.7) % 15.5), -2.9], 0.12 + (i % 3) * 0.06, i % 2 ? '#3A2F8A' : '#5A3FB0', { ignoreTaps: true }));
  return out;
}

/** A mini-game scene: background, its title colour, the HUD, the Coach running `script`. */
function miniScene(name: string, hudId: string, script: { id: string; name: string }, settings: Record<string, number>, objs: SceneObject[], about: string): Scene {
  const s = flatScene(name, C.bg, ORTHO, POST);
  s.about = about;
  s.hud = [hudId];
  const coach = newObject('group', 'Coach', [0, 0, 0]);
  coach.about = `Runs the game: the ${script.name} script. The Results "Next" button calls its next().`;
  coach.behaviours = [newBehaviour('script', script.id, script.name, settings)];
  s.objects.push(...backdrop(name), ...objs, coach);
  s.rules = [rule('Save brain', 'progress', [when('varChanged', { name: 'brain' })], [act('save')], 'Skill scores are saved when a game ends.')];
  return s;
}

function resultsScreen(): Screen {
  const s = newScreen('Results', 'overlay');
  s.pausesGame = false;
  s.background = COLORS.panel;
  s.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '{resultStars}', anchor: 'center', size: 'huge', color: '#FFD166' }),
    el({ type: 'text', text: '{resultLine1}', anchor: 'center', size: 'big', color: '#FFD9A0' }),
    el({ type: 'text', text: '{resultLine2}', anchor: 'center', size: 'small', color: '#CFC8F5' }),
    el({ type: 'spacer', anchor: 'center' }),
    el({ type: 'button', text: '{nextLabel}', anchor: 'center', size: 'big', showWhen: { name: 'inSession', op: 'eq', value: true }, actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('callScript', { target: 'Coach', method: 'next' })] }),
    el({ type: 'button', text: 'Play again', anchor: 'center', size: 'big', showWhen: { name: 'inSession', op: 'eq', value: false }, actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('setVar', { name: 'inSession', value: false }), act('goToScene', { scene: 'Menu' })] }),
  ];
  return s;
}

export function brainBitsProject(): Project {
  const p = newProject('Brain Bits', '2d');
  p.example = 'brainbits';
  p.settings.ui = { theme: 'neon', primary: '#A77BFF', accent: '#FFD9A0', text: '#FFFFFF', panel: 'rgba(20,15,52,0.94)', radius: 16 };
  p.variables = [
    newVariable('brain', '{}', true), newVariable('brainScore', 0), newVariable('brainBefore', 0), newVariable('brainGain', ''),
    newVariable('dayStreak', 0), newVariable('workouts', 0), newVariable('todayLine', ''),
    newVariable('session', ''), newVariable('sessionStep', 0), newVariable('sessionScores', ''), newVariable('inSession', false), newVariable('nextLabel', ''),
    newVariable('score', 0), newVariable('gameName', ''), newVariable('gameInfo', ''), newVariable('round', 0), newVariable('misses', 0),
    newVariable('won', false), newVariable('resultTitle', ''), newVariable('resultStars', ''), newVariable('resultLine1', ''), newVariable('resultLine2', ''),
  ];
  const sources: Array<[string, string, string[]]> = [
    ['Colour clash', COLOUR_CLASH_SOURCE, ['Show a colour word on top and a colour word in an ink colour below (half the time the ink matches the top word).', 'Yes / No: does the top word\'s meaning match the bottom word\'s ink? Right answers in a row raise the multiplier.', '45 seconds; the score moves the Focus skill.']],
    ['Quick sums', QUICK_SUMS_SOURCE, ['Show a sum and four answers.', 'A right answer scores 10 × the level and raises it every second answer (bigger numbers, minus, times, divide); a wrong one lowers it.', '45 seconds; the score moves the Maths skill.']],
    ['Memory grid', MEMORY_GRID_SOURCE, ['Light some tiles of a grid for a moment, then hide them.', 'Tap the lit tiles: a clean round adds a tile (the grid grows from 3×3 to 5×5), a wrong tap takes one away.', 'Ten rounds or three misses; the score moves the Memory skill.']],
    ['Speed sort', SPEED_SORT_SOURCE, ['Drop in a circle or square in a warm or cool colour.', 'Tap left or right to sort it by the rule on top; the rule switches every eight shapes; quick sorts score more.', '45 seconds; the score moves the Speed skill.']],
    ['Pattern recall', PATTERN_RECALL_SOURCE, ['Play a short tune on four coloured pads.', 'Play it back: a clean round adds a note, a wrong pad is a strike (two end the game).', 'The score moves the Recall skill.']],
  ];
  const scripts = sources.map(([name, src, steps]) => { const sc = newScript(name, 'developer', src); sc.steps = steps; sc.settings = [{ key: 'seed', label: 'Random seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 }]; return sc; });
  const menuScript = newScript('Brain menu', 'developer', BRAIN_MENU_SOURCE.replace('__MENU_LAYOUT__', JSON.stringify(BB_MENU_LAYOUT)));
  menuScript.steps = ['Show the Brain score and each game\'s skill bar from the saved data.', 'Tap a game card to play it on its own.', 'Today\'s workout (HUD button): three games picked by the date, played one after another.'];
  const summaryScript = newScript('Workout summary', 'developer', WORKOUT_SOURCE);
  summaryScript.steps = ['List the workout\'s three games and scores.', 'Show the Brain score gain, workouts done and the day streak.'];
  p.scripts = [...scripts, menuScript, summaryScript];

  // ---- screens ----
  const hud = newScreen('Brain HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{gameName}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: '{gameInfo}', anchor: 'top', align: 'left', size: 'small', color: '#FFD9A0' }),
    el({ type: 'text', text: 'Score {score}', anchor: 'top', align: 'right', size: 'normal', color: '#FFD166' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
  ];
  const pause = newScreen('Pause', 'overlay');
  pause.pausesGame = true;
  pause.background = COLORS.panel;
  pause.elements = [
    el({ type: 'text', text: 'Paused', anchor: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '{gameName} · score {score}', anchor: 'center', color: '#FFD9A0' }),
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'click' }), act('hideScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('setVar', { name: 'inSession', value: false }), act('goToScene', { scene: 'Menu' })] }),
  ];
  const menuHud = newScreen('Menu screen', 'hud');
  menuHud.elements = [
    el({ type: 'text', text: 'BRAIN BITS', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Five quick games · one sharper brain', anchor: 'top', color: '#FFD9A0' }),
    el({ type: 'text', text: '{todayLine}', anchor: 'bottom', size: 'small', color: '#CFC8F5' }),
    el({ type: 'button', text: '▶ Today\'s workout', anchor: 'bottom', size: 'big', actions: [act('callScript', { target: 'Brain', method: 'startWorkout' })] }),
    el({ type: 'text', text: '🔥 {dayStreak} day streak · {workouts} workouts · tap a game to practise it', anchor: 'bottom', size: 'small', color: '#FFD166' }),
  ];
  const workoutHud = newScreen('Workout HUD', 'hud');
  workoutHud.elements = [
    el({ type: 'text', text: 'Workout done!', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'button', text: 'Menu', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Menu' })] }),
    el({ type: 'text', text: '🔥 {dayStreak} day streak · {workouts} workouts', anchor: 'bottom', size: 'small', color: '#FFD166' }),
  ];
  p.screens = [hud, pause, resultsScreen(), menuHud, workoutHud];
  const [sColor, sSums, sGrid, sSort, sSimon] = scripts;
  const L = BB_LAYOUT;

  // ---- Colour Clash ----
  const colorObjs: SceneObject[] = [
    label('Prompt 1', 'Does the TOP word\'s meaning', [0, L.promptY + 0.3, 0], 0.42, '#CFC8F5'),
    label('Prompt 2', 'match the BOTTOM word\'s colour?', [0, L.promptY - 0.25, 0], 0.42, '#CFC8F5'),
    quad('Top card', [0, L.topCardY, 0], L.cardW, L.cardH, C.card, { ignoreTaps: true, about: 'Meaning: a colour word in white.' }),
    quad('Bottom card', [0, L.bottomCardY, 0], L.cardW, L.cardH, '#0E0B24', { ignoreTaps: true, about: 'Ink: a colour word drawn in some colour.' }),
    label('Top word', 'RED', [0, L.topCardY, 0.1], 1.05, '#FFFFFF'),
    label('Bottom word', 'BLUE', [0, L.bottomCardY, 0.1], 1.05, '#FFFFFF'),
    label('Top tag', 'meaning', [-2.45, L.topCardY + 0.71, 0.1], 0.44, '#C9C2FF'),
    label('Bottom tag', 'colour', [-2.55, L.bottomCardY + 0.71, 0.1], 0.44, '#C9C2FF'),
    ...tile('No', [L.noX, L.btnY, 0], L.btnW, L.btnH, '#E5484D', '✗  NO', 0.6, { lip: '#8A1F2A' }),
    ...tile('Yes', [L.yesX, L.btnY, 0], L.btnW, L.btnH, '#2FB36B', 'YES  ✓', 0.6, { lip: '#1A6B3E' }),
  ];
  const color = miniScene('Colour Clash', hud.id, sColor, { seed: 0, seconds: ROUND_SECONDS, day: 0 }, colorObjs, 'Colour Clash: meaning on top, ink below. The Colour clash script deals the words and keeps score.');

  // ---- Quick Sums ----
  const sumsObjs: SceneObject[] = [
    quad('Sum card', [0, L.sumY, 0], 6.8, 2.4, C.card, { ignoreTaps: true }),
    label('Sum', '3 + 4 = ?', [0, L.sumY, 0.1], 1.05, '#FFFFFF'),
  ];
  for (let i = 0; i < 4; i++) sumsObjs.push(...tile(`Choice ${i + 1}`, [L.choiceX[i], L.choiceY[i], 0], L.choiceW, L.choiceH, '#2A6FDB', String(i + 5), 0.85, { lip: '#163B7A' }));
  const sums = miniScene('Quick Sums', hud.id, sSums, { seed: 0, seconds: ROUND_SECONDS, day: 0 }, sumsObjs, 'Quick Sums: a sum and four answers. The Quick sums script makes the sums and raises the level.');

  // ---- Memory Grid ----
  const gridObjs: SceneObject[] = [
    quad('Grid back', [0, L.gridY, -0.1], L.gridSize + 0.3, L.gridSize + 0.3, '#10294A', { ignoreTaps: true }),
    template(quad('Square', [0, 0, 0], 1, 1, '#24405A', { about: 'Template: one tile of the memory grid (scaled to the grid size).' })),
    label('Grid hint', 'Tap the tiles that lit up', [0, L.gridY - L.gridSize / 2 - 0.6, 0], 0.42, '#CFC8F5'),
  ];
  const grid = miniScene('Memory Grid', hud.id, sGrid, { seed: 0, rounds: 10, day: 0 }, gridObjs, 'Memory Grid: tiles light up and hide; the Memory grid script runs the rounds.');

  // ---- Speed Sort ----
  const sortObjs: SceneObject[] = [
    label('Rule', 'Sort by SHAPE', [0, 5.2, 0], 0.62, '#FFD166'),
    label('Sort hint', 'tap the left or right half', [0, 4.55, 0], 0.36, '#CFC8F5'),
    ...tile('Left bin', [-L.binX, L.binY, 0], L.binW, L.binH, '#2A2266', '● Circles', 0.48, { lip: '#120E33', textY: -0.5 }),
    ...tile('Right bin', [L.binX, L.binY, 0], L.binW, L.binH, '#2A2266', 'Squares ■', 0.48, { lip: '#120E33', textY: -0.5 }),
    quad('Divider', [0, L.binY + 1.6, -0.05], 0.06, 7.5, '#3A2F8A', { ignoreTaps: true }),
    template(disc('Round item', [0, 0, 0.5], 1.7, '#F0454B', { about: 'Template: a round shape to sort.' })),
    template(quad('Square item', [0, 0, 0.5], 1.55, 1.55, '#3D7BFF', { about: 'Template: a square shape to sort.' })),
  ];
  const sort = miniScene('Speed Sort', hud.id, sSort, { seed: 0, seconds: ROUND_SECONDS, day: 0 }, sortObjs, 'Speed Sort: shapes drop in and are sorted left or right by the rule; the Speed sort script runs it.');

  // ---- Pattern Recall ----
  const padColors = ['#2FB36B', '#F0454B', '#F5C531', '#3D7BFF'];
  const simonObjs: SceneObject[] = [disc('Pads back', [0, (L.padY[0] + L.padY[2]) / 2, -0.1], 7.4, '#120E33', { ignoreTaps: true })];
  for (let i = 0; i < 4; i++) simonObjs.push(quad(`Pad ${i + 1}`, [L.padX[i], L.padY[i], 0], L.padSize, L.padSize, padColors[i], { about: `Pad ${i + 1}: lights up and plays its note.` }));
  simonObjs.push(disc('Pads hub', [0, (L.padY[0] + L.padY[2]) / 2, 0.1], 1.3, '#17123D', { ignoreTaps: true }), label('Pads hub icon', '🎵', [0, (L.padY[0] + L.padY[2]) / 2, 0.2], 0.6, '#FFFFFF'));
  const simon = miniScene('Pattern Recall', hud.id, sSimon, { seed: 0, startLen: 3, maxLen: 12, day: 0 }, simonObjs, 'Pattern Recall: four pads play a growing tune; the Pattern recall script plays it and checks yours.');

  // ---- menu ----
  const M = BB_MENU_LAYOUT;
  const menu = flatScene('Menu', C.bg, ORTHO, POST);
  menu.about = 'The hub: the Brain score, a card per game with its skill bar, and today\'s workout.';
  menu.hud = [menuHud.id];
  const mObjs: SceneObject[] = [...backdrop('Menu')];
  const ring = newObject('group', 'Score ring', [0, M.scoreY, 0]);
  ring.about = 'The Brain score badge.';
  ring.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.06, speed: 0.7 })];
  mObjs.push(ring, disc('Score ring disc', [0, 0, 0], 2.3, '#A77BFF', { ignoreTaps: true, parent: ring.id }), disc('Score face', [0, 0, 0.05], 1.98, C.bg, { ignoreTaps: true, parent: ring.id }));
  mObjs.push(label('Brain score', '{brainScore}', [0, 0.1, 0.1], 0.85, '#FFFFFF', ring.id), label('Brain score name', 'BRAIN SCORE', [0, -0.42, 0.1], 0.24, '#CFC8F5', ring.id));
  BRAIN_GAMES.forEach((g, i) => {
    const y = M.cardY0 - i * M.cardPitch;
    const parts = tile(`Card ${i + 1}`, [0, y, 0], M.cardW, M.cardH, C.card, '', 0.4, { lip: C.cardEdge, lipDrop: 0.07, about: `${g.name}: tap to play it on its own.` });
    mObjs.push(...parts);
    mObjs.push(label(`Card ${i + 1} icon`, g.icon, [-3.15, 0, 0.05], 0.55, '#FFFFFF', parts[0].id));
    mObjs.push(label(`Card ${i + 1} name`, g.name, [-1.55, 0.2, 0.05], 0.4, g.color, parts[0].id));
    mObjs.push(label(`Card ${i + 1} value`, `${g.skill} 0`, [-1.55, -0.24, 0.05], 0.26, '#CFC8F5', parts[0].id));
    mObjs.push(quad(`Skill track ${i + 1}`, [1.25, y, 0.05], 2.6, 0.22, '#17123D', { ignoreTaps: true }));
    mObjs.push(quad(`Skill bar ${i + 1}`, [1.25, y, 0.1], 2.6, 0.22, g.color, { ignoreTaps: true, about: `${g.skill} skill (0-1000); the Brain menu script sets its length.` }));
    const today = label(`Card ${i + 1} today`, 'TODAY', [3.05, 0.3, 0.05], 0.22, '#FFD166', parts[0].id);
    mObjs.push(today);
  });
  const brain = newObject('group', 'Brain', [0, 0, 0]);
  brain.about = 'Runs the menu: the Brain menu script (skill bars, free play, today\'s workout).';
  brain.behaviours = [newBehaviour('script', menuScript.id, menuScript.name, { day: 0 })];
  menu.objects.push(...mObjs, brain);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  // ---- workout summary ----
  const workout = flatScene('Workout', C.bg, ORTHO, POST);
  workout.about = 'After today\'s three games: their scores, the Brain score gain and the day streak.';
  workout.hud = [workoutHud.id];
  const wObjs: SceneObject[] = [...backdrop('Workout')];
  const wRing = newObject('group', 'Workout ring', [0, 4.1, 0]);
  wRing.about = 'The Brain score after the workout and what it gained.';
  wObjs.push(wRing, disc('Workout ring disc', [0, 0, 0], 2.7, '#FFD166', { ignoreTaps: true, parent: wRing.id }), disc('Workout face', [0, 0, 0.05], 2.32, C.bg, { ignoreTaps: true, parent: wRing.id }));
  wObjs.push(label('Workout score', '{brainScore}', [0, 0.12, 0.1], 0.9, '#FFFFFF', wRing.id), label('Workout gain', '{brainGain}', [0, -0.45, 0.1], 0.32, '#7CFFB2', wRing.id));
  for (let i = 0; i < 3; i++) {
    const y = 1.6 - i * 1.35;
    wObjs.push(quad(`Row ${i + 1} card`, [0, y, 0], 7, 1.15, C.card, { ignoreTaps: true }));
    wObjs.push(label(`Row ${i + 1}`, '', [-1.2, y + 0.2, 0.1], 0.42, '#FFFFFF'), label(`Row ${i + 1} score`, '', [-1.2, y - 0.25, 0.1], 0.3, '#FFD9A0'));
  }
  const summary = newObject('group', 'Summary', [0, 0, 0]);
  summary.about = 'Runs the Workout summary script.';
  summary.behaviours = [newBehaviour('script', summaryScript.id, summaryScript.name, { day: 0 })];
  workout.objects.push(...wObjs, summary);

  p.scenes = [menu, color, sums, grid, sort, simon, workout];
  p.start = menu.id;
  return p;
}
