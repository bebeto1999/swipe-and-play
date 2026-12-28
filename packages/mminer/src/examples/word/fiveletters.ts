/**
 * Five Letters: a 2D guess-the-word game in portrait (plays like the popular daily five-letter word
 * game). Guess the hidden five-letter word in six tries with the on-screen keyboard; after each guess
 * the tiles turn green (right letter, right spot), gold (in the word, elsewhere) or grey (not in it),
 * and the keyboard keeps the colours. Only real words count: anything else shakes the row.
 *
 * A daily word (the same for everyone on a given day, saved half-way so leaving does not lose it) and
 * endless practice. Saved stats: games played, win rate, current and best streak and a chart of how
 * many guesses each win took (the Stats scene draws it).
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject, Screen } from '../../core/schema';
import { act, el, flatScene, quad, rule, when, type ScreenColors } from '../arcadekit';
import { ORTHO, RNG_JS, WORD_KIT_JS, label, tile } from './common';
import { ANSWERS, WORDS_BY_LENGTH, packWords } from './words';

export const ROWS = 6, COLS = 5;
/** Grid and keyboard placement (world units). */
export const FIVE_LAYOUT = { cell: 1.0, pitch: 1.1, top: 5.85, msgY: -0.78, keyW: 0.68, keyH: 1.12, keyPitch: 0.76, wideW: 1.05, widePitch: 1.12, keyRows: [-1.75, -3.0, -4.25] };
export const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
/** Day 0 of the daily numbering (1 Dec 2026), as days since 1970. */
export const DAILY_EPOCH = 20788;

/** Where each key sits: letters, plus "enter" and "back" on the bottom row. */
export function keyLayout(): Array<{ key: string; x: number; y: number; w: number }> {
  const L = FIVE_LAYOUT, out: Array<{ key: string; x: number; y: number; w: number }> = [];
  KEY_ROWS.forEach((row, r) => {
    const y = L.keyRows[r];
    if (r < 2) [...row].forEach((k, i) => out.push({ key: k, x: (i - (row.length - 1) / 2) * L.keyPitch, y, w: L.keyW }));
    else {
      const inner = (row.length - 1) / 2 * L.keyPitch;
      out.push({ key: 'enter', x: -inner - (L.keyPitch + L.widePitch) / 2, y, w: L.wideW });
      [...row].forEach((k, i) => out.push({ key: k, x: (i - (row.length - 1) / 2) * L.keyPitch, y, w: L.keyW }));
      out.push({ key: 'back', x: inner + (L.keyPitch + L.widePitch) / 2, y, w: L.wideW });
    }
  });
  return out;
}

/** Green / gold / grey for each letter of a guess (2 = right spot, 1 = elsewhere in the word, 0 = not in it). */
export function scoreGuess(guess: string, answer: string): number[] {
  const res = [0, 0, 0, 0, 0];
  const left: Record<string, number> = {};
  for (let i = 0; i < 5; i++) { if (guess[i] === answer[i]) res[i] = 2; else left[answer[i]] = (left[answer[i]] ?? 0) + 1; }
  for (let i = 0; i < 5; i++) if (res[i] !== 2 && left[guess[i]] > 0) { res[i] = 1; left[guess[i]]--; }
  return res;
}

// ---------- the script ----------

export const FIVE_LETTERS_SOURCE = `// Five letters: type a guess on the keyboard (tap keys, or a real keyboard), Enter checks it.
// Green = right letter, right spot; gold = in the word elsewhere; grey = not in the word. Six tries.
// mode "daily" plays the word of the day (once a day); "practice" a new word each game.
const VALID = new Set("__VALID__".split(" "));
const ANSWERS = "__ANSWERS__".split(" ");
const LAY = ${JSON.stringify(FIVE_LAYOUT)};
const KEYS = ${JSON.stringify(keyLayout())};
const EPOCH = ${DAILY_EPOCH};
const COLORS = { empty: "#2B3950", typed: "#3D537A", hit: "#3FAF6A", near: "#D9A93A", miss: "#4A5262", key: "#7D879A", keyHit: "#3FAF6A", keyNear: "#D9A93A", keyMiss: "#323947" };
${RNG_JS}
${WORD_KIT_JS}
function scoreGuess(guess, answer) {
  const res = [0, 0, 0, 0, 0], left = {};
  for (let i = 0; i < 5; i++) { if (guess[i] === answer[i]) res[i] = 2; else left[answer[i]] = (left[answer[i]] || 0) + 1; }
  for (let i = 0; i < 5; i++) if (res[i] !== 2 && left[guess[i]] > 0) { res[i] = 1; left[guess[i]]--; }
  return res;
}
function dailyAnswer(day) { const n = ANSWERS.length; return ANSWERS[(((day * 7919 + 13) % n) + n) % n]; }
function cellX(c) { return (c - 2) * LAY.pitch; }
function cellY(r) { return LAY.top - r * LAY.pitch; }
function cell(game, r, c) { return game.find("Cell " + (r + 1) + "." + (c + 1)); }
function cellLabel(game, r, c) { return game.find("Cell " + (r + 1) + "." + (c + 1) + " label"); }
function keyObj(game, k) { return game.find("Key " + k); }

function readDist(game) {
  const d = String(game.get("dist") || "").split(",").map((x) => Number(x) || 0);
  while (d.length < 6) d.push(0);
  return d.slice(0, 6);
}

function showTyped(st, game) {
  for (let c = 0; c < 5; c++) {
    const ch = st.current[c] || "";
    const lab = cellLabel(game, st.row, c);
    if (lab) lab.setText(ch.toUpperCase());
    const a = cell(game, st.row, c);
    if (a) a.setColor(ch ? COLORS.typed : COLORS.empty);
  }
}

function paintKey(st, game, k) {
  const a = keyObj(game, k);
  if (!a) return;
  const s = st.keyState[k];
  a.setColor(s === 2 ? COLORS.keyHit : s === 1 ? COLORS.keyNear : s === 0 ? COLORS.keyMiss : COLORS.key);
}

function shakeRow(st, game, why) {
  game.popText(why, [0, LAY.msgY, 3], { color: "#FFFFFF", size: 0.55, life: 1.1, rise: 0.12 });
  game.sound("fail", 0.35);
  game.vibrate(40);
  st.shakes++;
  for (let c = 0; c < 5; c++) {
    const a = cell(game, st.row, c);
    if (!a) continue;
    [0.16, -0.16, 0.1, -0.1, 0.05, 0].forEach((dx, i) => game.wait(i * 0.045, () => a.setPosition(cellX(c) + dx, cellY(st.row), 0)));
  }
}

/** Colours a scored row: flips one tile after another (instant when restoring a saved day). */
function revealRow(st, game, r, guess, res, instant) {
  for (let c = 0; c < 5; c++) {
    const a = cell(game, r, c), lab = cellLabel(game, r, c);
    const color = res[c] === 2 ? COLORS.hit : res[c] === 1 ? COLORS.near : COLORS.miss;
    if (lab) lab.setText(guess[c].toUpperCase());
    if (instant || !a) { if (a) a.setColor(color); continue; }
    game.wait(c * 0.22, () => {
      game.tween(a, { scale: [1, 0.05, 1] }, 0.11, { ease: "in", then: () => { a.setColor(color); game.tween(a, { scale: [1, 1, 1] }, 0.11, { ease: "out" }); } });
      game.note([62, 66, 69, 74, 78][c] + (res[c] === 2 ? 0 : res[c] === 1 ? -5 : -12), 0.12, { wave: "triangle", volume: 0.35 });
    });
  }
  // The keyboard keeps the best colour each letter has earned.
  for (let c = 0; c < 5; c++) {
    const k = guess[c], prev = st.keyState[k];
    if (prev === undefined || res[c] > prev) st.keyState[k] = res[c];
  }
  const paint = () => { for (const k of guess) paintKey(st, game, k); };
  if (instant) paint(); else game.wait(5 * 0.22 + 0.1, paint);
}

function typeKey(st, game, k) {
  if (st.over || st.busy) return;
  if (k === "enter") return enter(st, game);
  if (k === "back") { if (st.current.length) { st.current = st.current.slice(0, -1); showTyped(st, game); game.sound("click", 0.25); } return; }
  if (!/^[a-z]$/.test(k) || st.current.length >= 5) return;
  st.current += k;
  showTyped(st, game);
  const a = cell(game, st.row, st.current.length - 1);
  if (a) { a.setScale(1.12, 1.12, 1); game.tween(a, { scale: [1, 1, 1] }, 0.12, { ease: "out" }); }
  game.sound("click", 0.3);
}

function enter(st, game) {
  if (st.current.length < 5) return shakeRow(st, game, "Not enough letters");
  if (!VALID.has(st.current)) return shakeRow(st, game, "Not in word list");
  const guess = st.current, res = scoreGuess(guess, st.answer), r = st.row;
  st.guesses.push(guess);
  st.current = "";
  st.row++;
  revealRow(st, game, r, guess, res, false);
  if (st.mode === "daily") { game.set("dailyDay", st.day); game.set("dailyGuesses", st.guesses.join(",")); }
  const won = guess === st.answer;
  if (won || st.row >= 6) {
    st.over = true;
    game.wait(5 * 0.22 + 0.35, () => finish(st, game, won, true));
  } else { st.busy = true; game.wait(5 * 0.22, () => { st.busy = false; }); }
}

function finish(st, game, won, fresh) {
  const n = st.guesses.length;
  if (fresh) {
    // Stats: played, wins, streak, best streak and the guess chart.
    game.add("played", 1);
    if (won) {
      game.add("wins", 1);
      const s = game.add("streak", 1);
      if (s > Number(game.get("maxStreak") || 0)) game.set("maxStreak", s);
      const d = readDist(game); d[n - 1]++; game.set("dist", d.join(","));
    } else game.set("streak", 0);
    game.set("lastRow", won ? n : 0);
    // In a game feed the run is this one word: 6 points for a first-guess win down to 1 for the sixth.
    if (feedMode(game)) game.set("score", won ? 7 - n : 0);
  }
  const played = Number(game.get("played") || 0), wins = Number(game.get("wins") || 0);
  game.set("winPct", played ? Math.round(wins / played * 100) : 0);
  game.set("won", won);
  game.set("resultStars", won ? (n <= 3 ? "★★★" : n <= 5 ? "★★☆" : "★☆☆") : "");
  game.set("resultTitle", won ? ["Genius!", "Superb!", "Brilliant!", "Great!", "Nice!", "Phew!"][n - 1] : "So close!");
  game.set("resultLine1", won ? "Solved in " + n + " / 6" : "The word was " + st.answer.toUpperCase());
  const next = st.mode === "daily" ? "   ·   New word in " + untilMidnight() : "";
  game.set("resultLine2", "🔥 Streak " + game.get("streak") + "  ·  best " + game.get("maxStreak") + "  ·  won " + game.get("winPct") + "%" + next);
  if (fresh && won) {
    for (let c = 0; c < 5; c++) { const a = cell(game, n - 1, c); if (a) game.wait(c * 0.08, () => game.tween(a, { position: [cellX(c), cellY(n - 1) + 0.35, 0] }, 0.12, { ease: "out", then: () => game.tween(a, { position: [cellX(c), cellY(n - 1), 0] }, 0.18, { ease: "back" }) })); }
    game.burst([0, cellY(n - 1), 2], { color: "#3FAF6A", color2: "#FFE07A", count: 70, speed: 5, shape: "star" });
    game.sound("clear", 0.8);
    game.wait(0.4, () => game.sound("cheer", 0.5));
  } else if (fresh) {
    game.popText(st.answer.toUpperCase(), [0, LAY.msgY, 3], { color: "#FFE07A", size: 0.8, life: 2, rise: 0.1 });
    game.sound("over", 0.6);
  }
  game.wait(fresh ? 1.2 : 0.6, () => game.showScreen("Results"));
}

function feedMode(game) { return (game.feed && game.feed.mode) || null; }

/** The words still possible after every guess so far (each would colour the guesses the same way). */
function candidates(st) {
  return ANSWERS.filter((w) => st.guesses.every((g) => scoreGuess(g, w).join("") === scoreGuess(g, st.answer).join("")));
}

/** The preview's player: thinks, types a word that fits the colours so far letter by letter, presses Enter. */
function demoStep(st, game, dt) {
  if (st.over || st.busy) return;
  st.botWait -= dt;
  if (st.botWait > 0) return;
  if (!st.botWord) {
    const pool = candidates(st).filter((w) => st.guesses.indexOf(w) < 0);
    const list = pool.length ? pool : ANSWERS;
    st.botWord = list[Math.floor(st.rnd() * list.length)];
  }
  const k = st.current.length;
  const key = k < 5 ? st.botWord[k] : "enter";
  const a = keyObj(game, key);
  if (a) a.flash("#FFFFFF", 0.08);
  typeKey(st, game, key);
  if (key === "enter") { st.botWord = ""; st.botWait = 0.9 + st.rnd() * 0.5; }
  else st.botWait = k === 4 ? 0.45 : 0.2 + st.rnd() * 0.12;
}

function untilMidnight() {
  const now = new Date(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const mins = Math.max(1, Math.round((next.getTime() - now.getTime()) / 60000));
  return Math.floor(mins / 60) + " h " + (mins % 60) + " min";
}

behaviour("Five letters", {
  settings: { day: 0, seed: 0 },
  start(me, game) {
    const st = this;
    st.mode = game.get("mode") === "practice" ? "practice" : "daily";
    st.day = Number(st.day) || dayNumber();
    st.rnd = makeRng(st.seed);
    st.answer = st.mode === "daily" ? dailyAnswer(st.day) : ANSWERS[Math.floor(st.rnd() * ANSWERS.length)];
    st.guesses = []; st.current = ""; st.row = 0; st.over = false; st.busy = false; st.keyState = {}; st.shakes = 0;
    st.botWord = ""; st.botWait = 1.2;
    frameScene(game, 7.8, LAY.top + LAY.cell / 2, LAY.keyRows[2] - LAY.keyH / 2 - 0.2, 48, 10);
    if (feedMode(game)) game.set("score", 0);
    game.set("won", false);
    game.set("modeLabel", st.mode === "daily" ? "Daily #" + Math.max(1, st.day - EPOCH + 1) : "Practice");
    for (let r = 0; r < 6; r++) for (let c = 0; c < 5; c++) { const a = cell(game, r, c); if (a) a.setColor(COLORS.empty); const l = cellLabel(game, r, c); if (l) l.setText(""); }
    // Today's daily word already started (or finished): put the guesses back.
    if (st.mode === "daily" && Number(game.get("dailyDay")) === st.day) {
      const saved = String(game.get("dailyGuesses") || "").split(",").filter((w) => w.length === 5);
      for (const g of saved) { revealRow(st, game, st.row, g, scoreGuess(g, st.answer), true); st.guesses.push(g); st.row++; }
      const won = st.guesses[st.guesses.length - 1] === st.answer;
      if (won || st.row >= 6) {
        st.over = true;
        game.popText("Today's word is done", [0, LAY.msgY, 3], { color: "#FFE07A", size: 0.55, life: 2, rise: 0.12 });
        finish(st, game, won, false);
      }
    } else if (st.mode === "daily") { game.set("dailyDay", st.day); game.set("dailyGuesses", ""); }
    // Keys and the first row pop in.
    KEYS.forEach((k, i) => { const a = keyObj(game, k.key); if (a) { a.setScale(0.01, 0.01, 1); game.wait(0.15 + i * 0.012, () => game.tween(a, { scale: [1, 1, 1] }, 0.2, { ease: "back" })); } });
    st.core = { type: (k) => typeKey(st, game, k), word: (w) => { for (const ch of w) typeKey(st, game, ch); typeKey(st, game, "enter"); } };
  },
  update(me, game, dt) {
    if (feedMode(game) === "preview") demoStep(this, game, dt);
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (!p || !p.world || feedMode(game) === "preview") return;
      for (const k of KEYS) if (inBox(p.world, k.x, k.y, k.w + 0.06, LAY.keyH + 0.08)) {
        const a = keyObj(game, k.key);
        if (a) a.flash("#FFFFFF", 0.08);
        typeKey(st, game, k.key);
        return;
      }
    },
    keyDown(me, game, key) {
      if (feedMode(game) === "preview") return;
      const k = String(key || "").toLowerCase();
      typeKey(this, game, k === "backspace" ? "back" : k);
    },
  },
});
`.replace('__VALID__', packWords(WORDS_BY_LENGTH[5])).replace('__ANSWERS__', packWords(ANSWERS));

// ---------- the stats board ----------

export const STATS_BOARD_SOURCE = `// Stats board: fills in the numbers and draws the guess chart (one bar per number of guesses,
// the last win's bar in green) from the saved stats.
behaviour("Stats board", {
  settings: { barLeft: -2.6, barMax: 5.6 },
  start(me, game) {
    const played = Number(game.get("played") || 0), wins = Number(game.get("wins") || 0);
    const vals = { played: played, pct: played ? Math.round(wins / played * 100) : 0, streak: Number(game.get("streak") || 0), best: Number(game.get("maxStreak") || 0) };
    for (const k in vals) { const t = game.find("Stat " + k); if (t) t.setText(String(vals[k])); }
    const d = String(game.get("dist") || "").split(",").map((x) => Number(x) || 0);
    while (d.length < 6) d.push(0);
    const most = Math.max(1, ...d), last = Number(game.get("lastRow") || 0);
    this.bars = [];
    for (let i = 0; i < 6; i++) {
      const bar = game.find("Bar " + (i + 1)), count = game.find("Bar " + (i + 1) + " count");
      const w = 0.55 + (this.barMax - 0.55) * d[i] / most;
      if (bar) {
        bar.setColor(i + 1 === last ? "#3FAF6A" : "#4A5262");
        bar.setScale(0.02, 1, 1);
        bar.setPosition(this.barLeft, bar.y, bar.z);
        game.wait(0.1 + i * 0.07, () => { game.tween(bar, { scale: [w, 1, 1], position: [this.barLeft + w / 2, bar.y, bar.z] }, 0.45, { ease: "out" }); });
      }
      if (count) { count.setText(String(d[i])); count.setPosition(this.barLeft + w - 0.3, count.y, count.z); }
      this.bars.push(w);
    }
  },
});
`;

// ---------- the project ----------

const C = { bg: '#141C28', band: '#1A2433', empty: '#2B3950', key: '#7D879A' };
const POST: PostSettings = { enabled: true, bloom: 0.12, bloomThreshold: 0.85, vignette: 0.25, saturation: 1.05, contrast: 1, brightness: 1, fringing: 0, sharpen: 0.2 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE07A', dim: '#C9D2E3', panel: 'rgba(16,22,34,0.94)', gold: '#FFD166' };

function menuScreen(): Screen {
  const s = newScreen('Menu screen', 'hud');
  s.elements = [
    el({ type: 'text', text: 'FIVE LETTERS', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'One hidden word · six guesses', anchor: 'top', color: '#FFE07A' }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: '#FFD166' }),
    el({ type: 'text', text: 'Type any real five-letter word and press Enter', anchor: 'bottom', size: 'small', color: '#C9D2E3' }),
    el({ type: 'text', text: 'Green: right spot · Gold: wrong spot · Grey: not in it', anchor: 'bottom', size: 'small', color: '#C9D2E3' }),
    el({ type: 'button', text: '☀ Daily word', anchor: 'bottom', size: 'big', actions: [act('setVar', { name: 'mode', value: 'daily' }), act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })] }),
    el({ type: 'button', text: '∞ Practice', anchor: 'bottom', color: '#3FAF6A', actions: [act('setVar', { name: 'mode', value: 'practice' }), act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })] }),
    el({ type: 'button', text: '📊 Stats', anchor: 'bottom', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('goToScene', { scene: 'Stats' })] }),
    el({ type: 'text', text: '🔥 Streak {streak} · best {maxStreak}', anchor: 'bottom', size: 'small', color: '#FFD166' }),
  ];
  return s;
}

function resultsScreen(): Screen {
  const s = newScreen('Results', 'overlay');
  s.pausesGame = false;
  s.background = COLORS.panel;
  s.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '{resultStars}', anchor: 'center', size: 'huge', color: '#FFD166', showWhen: { name: 'won', op: 'eq', value: true } }),
    el({ type: 'text', text: '{resultLine1}', anchor: 'center', size: 'big', color: '#FFE07A' }),
    el({ type: 'text', text: '{resultLine2}', anchor: 'center', size: 'small', color: '#C9D2E3' }),
    el({ type: 'spacer', anchor: 'center' }),
    el({ type: 'button', text: '∞ Practice word', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Results' }), act('setVar', { name: 'mode', value: 'practice' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: '📊 Stats', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Stats' })] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  return s;
}

/** A little row of coloured letter tiles (menu decoration). */
function tileRow(prefix: string, word: string, colors: string[], y: number, size: number): SceneObject[] {
  const out: SceneObject[] = [];
  [...word].forEach((ch, i) => out.push(...tile(`${prefix} ${i + 1}`, [(i - (word.length - 1) / 2) * size * 1.1, y, 0], size, size, colors[i], ch, size * 0.9, { lip: '#0B111A', ignoreTaps: true })));
  return out;
}

export function fiveLettersProject(): Project {
  const p = newProject('Five Letters', '2d');
  p.example = 'fiveletters';
  p.settings.ui = { theme: 'clean', primary: '#3FAF6A', accent: '#FFE07A', text: '#FFFFFF', panel: 'rgba(16,22,34,0.94)', radius: 14 };
  p.variables = [
    newVariable('mode', 'daily'), newVariable('modeLabel', ''),
    newVariable('played', 0, true), newVariable('wins', 0, true), newVariable('streak', 0, true), newVariable('maxStreak', 0, true),
    newVariable('dist', '0,0,0,0,0,0', true), newVariable('lastRow', 0, true), newVariable('winPct', 0),
    newVariable('dailyDay', 0, true), newVariable('dailyGuesses', '', true),
    newVariable('won', false), newVariable('resultTitle', ''), newVariable('resultStars', ''), newVariable('resultLine1', ''), newVariable('resultLine2', ''),
    newVariable('score', 0),
  ];
  const script = newScript('Five letters', 'developer', FIVE_LETTERS_SOURCE);
  script.steps = [
    'Pick the hidden word: the word of the day (the same for everyone that day) or a random practice word.',
    'Tap keys (or type) to fill the row; Enter checks it. A guess that is not a real word shakes the row.',
    'Tiles flip green (right spot), gold (elsewhere in the word) or grey; the keyboard keeps the colours.',
    'Find it within six guesses to win. Stats (played, win %, streaks, guess chart) are saved.',
  ];
  script.settings = [
    { key: 'day', label: 'Daily word of day number (0 = today)', value: 0, min: 0, max: 99999, step: 1 },
    { key: 'seed', label: 'Practice seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 },
  ];
  const statsScript = newScript('Stats board', 'developer', STATS_BOARD_SOURCE);
  statsScript.steps = ['Write the saved numbers into the Stat texts.', 'Grow one bar per number of guesses; the last win\'s bar is green.'];
  p.scripts = [script, statsScript];

  // ---- screens ----
  const hud = newScreen('Five HUD', 'hud');
  hud.elements = [
    el({ type: 'button', text: '◀', anchor: 'top', align: 'left', style: 'ghost', showWhen: { name: 'feedMode', op: 'eq', value: '' }, actions: [act('playSound', { preset: 'click' }), act('goToScene', { scene: 'Menu' })] }),
    el({ type: 'text', text: '{modeLabel}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '🔥 {streak}', anchor: 'top', align: 'right', size: 'small', color: '#FFD166', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
  ];
  const pause = newScreen('Pause', 'overlay');
  pause.pausesGame = true;
  pause.background = COLORS.panel;
  pause.elements = [
    el({ type: 'text', text: 'Paused', anchor: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '{modeLabel} · your guesses are kept', anchor: 'center', color: '#FFE07A' }),
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'click' }), act('hideScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: '📊 Stats', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Stats' })] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  const statsHud = newScreen('Stats HUD', 'hud');
  statsHud.elements = [
    el({ type: 'button', text: '◀ Menu', anchor: 'top', align: 'left', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('goToScene', { scene: 'Menu' })] }),
    el({ type: 'text', text: 'Statistics', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'button', text: '☀ Daily word', anchor: 'bottom', align: 'left', actions: [act('setVar', { name: 'mode', value: 'daily' }), act('goToScene', { scene: 'Play' })] }),
    el({ type: 'button', text: '∞ Practice', anchor: 'bottom', align: 'right', color: '#3FAF6A', actions: [act('setVar', { name: 'mode', value: 'practice' }), act('goToScene', { scene: 'Play' })] }),
  ];
  const menuHud = menuScreen();
  p.screens = [hud, pause, resultsScreen(), statsHud, menuHud];

  // ---- play: the grid and the keyboard ----
  const L = FIVE_LAYOUT;
  const play = flatScene('Play', C.bg, ORTHO, POST);
  play.about = 'Six rows of five tiles and an on-screen keyboard; the Five letters script fills and colours them.';
  play.hud = [hud.id];
  const objs: SceneObject[] = [quad('Keyboard tray', [0, -3.0, -1], 8.4, 4.4, C.band, { ignoreTaps: true, about: 'The darker band behind the keyboard.' })];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    objs.push(...tile(`Cell ${r + 1}.${c + 1}`, [(c - 2) * L.pitch, L.top - r * L.pitch, 0], L.cell, L.cell, C.empty, '', 0.95, { lip: '#0B111A', lipDrop: 0.07, ignoreTaps: true }));
  }
  for (const k of keyLayout()) {
    const text = k.key === 'enter' ? 'ENTER' : k.key === 'back' ? '⌫' : k.key.toUpperCase();
    objs.push(...tile(`Key ${k.key}`, [k.x, k.y, 0], k.w, L.keyH, C.key, text, k.key === 'enter' ? 0.4 : 0.66, { lip: '#0B111A', lipDrop: 0.07 }));
  }
  const ctrl = newObject('group', 'Board', [0, 0, 0]);
  ctrl.about = 'Runs the game: the Five letters script (keys, guesses, colours, stats).';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { day: 0, seed: 0 })];
  play.objects.push(...objs, ctrl);
  play.rules = [
    rule('Save the day', 'progress', [when('varChanged', { name: 'dailyGuesses' })], [act('save')], 'Each daily guess is saved, so leaving does not lose the day.'),
    rule('Save stats', 'progress', [when('varChanged', { name: 'played' })], [act('save')], 'Stats are saved when a game ends.'),
  ];

  // ---- stats ----
  const stats = flatScene('Stats', C.bg, ORTHO, POST);
  stats.about = 'Saved statistics: four numbers and the guess chart, drawn by the Stats board script.';
  stats.hud = [statsHud.id];
  const sObjs: SceneObject[] = [];
  const cards: Array<[string, string]> = [['played', 'Played'], ['pct', 'Win %'], ['streak', 'Streak'], ['best', 'Best streak']];
  cards.forEach(([key, name], i) => {
    const x = (i - 1.5) * 1.85;
    sObjs.push(quad(`Stat card ${key}`, [x, 5.2, 0], 1.7, 1.9, '#1F2A3A', { ignoreTaps: true }));
    sObjs.push(label(`Stat ${key}`, '0', [x, 5.45, 0.1], 0.95, '#FFFFFF'));
    sObjs.push(label(`Stat ${key} name`, name, [x, 4.6, 0.1], 0.34, '#9FB0C8'));
  });
  sObjs.push(label('Chart title', 'Guesses per win', [0, 3.3, 0.1], 0.5, '#FFE07A'));
  for (let i = 0; i < 6; i++) {
    const y = 2.2 - i * 0.9;
    sObjs.push(label(`Bar ${i + 1} guesses`, String(i + 1), [-3.05, y, 0.1], 0.55, '#FFFFFF'));
    sObjs.push(quad(`Bar ${i + 1}`, [-2.6 + 0.3, y, 0], 1, 0.66, '#4A5262', { ignoreTaps: true, about: `How many wins took ${i + 1} guess${i ? 'es' : ''}; the Stats board script sets its length.` }));
    sObjs.push(label(`Bar ${i + 1} count`, '0', [-2.3, y, 0.1], 0.5, '#FFFFFF'));
  }
  const board = newObject('group', 'Stats board', [0, 0, 0]);
  board.about = 'Runs the Stats board script.';
  board.behaviours = [newBehaviour('script', statsScript.id, statsScript.name, { barLeft: -2.6, barMax: 5.6 })];
  stats.objects.push(...sObjs, board);

  // ---- menu ----
  const menu = flatScene('Menu', C.bg, ORTHO, POST);
  menu.about = 'The title: two rows of coloured letter tiles.';
  menu.hud = [menuHud.id];
  const G = '#3FAF6A', Y = '#D9A93A', N = '#4A5262';
  const deco = [...tileRow('Menu tile A', 'GUESS', [N, Y, N, G, N], 3.6, 1.15), ...tileRow('Menu tile B', 'WORDS', [G, G, Y, G, G], 2.2, 1.15), ...tileRow('Menu tile C', 'SMILE', [G, G, G, G, G], 0.8, 1.15)];
  deco[0].behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.1, speed: 0.8 })];
  menu.objects.push(...deco);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, play, stats];
  p.start = menu.id;
  return p;
}
