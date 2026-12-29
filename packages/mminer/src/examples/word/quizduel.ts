/**
 * Quiz Duel: 2D trivia against a bot opponent in portrait (plays like the popular head-to-head quiz
 * apps). A match is three rounds of three questions; you pick the category in rounds one and three,
 * the opponent picks in round two. Each question has four answers and ten seconds: a right answer
 * scores 10 plus a point per second left, the last question counts double. The opponent answers with
 * its own accuracy and speed. Eight opponents from a sleepy rookie to a champion form the levels; win
 * to open the next. Stars: a win, seven or more right, and a 40-point lead (or all nine right).
 *
 * The questions are src/examples/word/quiz-bank.ts (177 original, checked general-knowledge
 * questions in six categories).
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, type ScreenColors,
} from '../arcadekit';
import { ORTHO, RNG_JS, WORD_KIT_JS, disc, label, startScreen, tile } from './common';
import { QUIZ_BANK } from './quiz-bank';

/** The opponents (one per level): accuracy 0..1 and the mean seconds they take to answer. */
export const OPPONENTS = [
  { name: 'Pip', face: '🐣', acc: 0.45, time: 6.5, title: 'Sleepy rookie' },
  { name: 'Tilly', face: '🦊', acc: 0.55, time: 6.0, title: 'Quick fox' },
  { name: 'Moss', face: '🐢', acc: 0.62, time: 5.6, title: 'Slow and steady' },
  { name: 'Juno', face: '🦉', acc: 0.68, time: 5.0, title: 'Night owl' },
  { name: 'Atlas', face: '🐻', acc: 0.74, time: 4.4, title: 'Big brain bear' },
  { name: 'Nova', face: '🐱', acc: 0.8, time: 3.8, title: 'Sharp cat' },
  { name: 'Quill', face: '🦁', acc: 0.86, time: 3.2, title: 'Quiz lion' },
  { name: 'Sage', face: '🐉', acc: 0.92, time: 2.6, title: 'The champion' },
];

export const QUIZ_RULES = { rounds: 3, perRound: 3, seconds: 10, offer: 3, base: 10 };
/** Question card text: characters per line and lines. */
export const CARD_TEXT = { perLine: 24, lines: 5, size: 0.56, gap: 0.5 };
export const QUIZ_LAYOUT = { avatarY: 6.28, timerY: 5.05, catY: 4.5, cardY: 2.85, cardW: 7.4, cardH: 2.85, answerY: [0.6, -0.8, -2.2, -3.6], answerW: 7.2, answerH: 1.2 };

// ---------- the script ----------

export const QUIZ_DUEL_SOURCE = `// Quiz duel: three rounds of three questions against a bot. Tap one of four answers before the
// timer runs out: 10 points plus one per second left (the last question counts double).
const BANK = __BANK__;
const BOTS = ${JSON.stringify(OPPONENTS)};
const RULES = ${JSON.stringify(QUIZ_RULES)};
const CARD = ${JSON.stringify(CARD_TEXT)};
const LAY = ${JSON.stringify(QUIZ_LAYOUT)};
${PROGRESS_JS}
${RNG_JS}
${WORD_KIT_JS}
function setCard(game, text, color) {
  const lines = wrapLines(text, CARD.perLine, CARD.lines);
  for (let i = 0; i < CARD.lines; i++) {
    const t = game.find("Q line " + (i + 1));
    if (!t) continue;
    if (i < lines.length) { t.setText(lines[i]); t.setColor(color || "#22283A"); t.setPosition(0, LAY.cardY + ((lines.length - 1) / 2 - i) * CARD.gap, 0.1); }
    else t.setText("");
  }
  return lines;
}
function setAnswer(game, i, text, color, textColor) {
  const b = game.find("Answer " + (i + 1)), l = game.find("Answer " + (i + 1) + " label");
  if (b) b.setColor(color);
  if (l) { l.setText(text); l.setColor(textColor || "#FFFFFF"); }
}
function showAnswer(game, i, on) { const b = game.find("Answer " + (i + 1)); if (b) { if (on) b.show(); else b.hide(); } }
function marks(game, i, you, bot) {
  const y = game.find("Answer " + (i + 1) + " you"), b = game.find("Answer " + (i + 1) + " bot");
  if (y) { if (you) y.show(); else y.hide(); }
  if (b) { if (bot) b.show(); else b.hide(); }
}
function timerBar(st, game, f) {
  const bar = game.find("Timer fill");
  if (!bar) return;
  const w = Math.max(0.01, f) * 7.2;
  bar.setScale(w / 7.2, 1, 1);
  bar.setPosition(-3.6 + w / 2, LAY.timerY, 0.1);
  bar.setColor(f > 0.5 ? "#4CD07D" : f > 0.25 ? "#FFC23D" : "#FF5A5A");
}
function scores(st, game) { game.set("youScore", st.you); game.set("botScore", st.bot); }

function startPick(st, game) {
  st.round++;
  game.set("round", st.round);
  st.phase = "pick";
  st.t0 = st.t;
  // Three categories on offer, all different, not the ones already played if possible.
  const fresh = BANK.map((c, i) => i).filter((i) => st.played.indexOf(i) < 0);
  st.offer = shuffleList(fresh.length >= RULES.offer ? fresh : BANK.map((c, i) => i), st.rnd).slice(0, RULES.offer);
  st.botPicks = st.round === 2;
  setCard(game, st.botPicks ? st.B.name + " is picking a category..." : "Round " + st.round + ": pick a category", st.botPicks ? "#5A6275" : "#22283A");
  game.set("catName", "Round " + st.round + " of " + RULES.rounds);
  const cat = game.find("Category"); if (cat) cat.setColor("#FFFFFF");
  for (let i = 0; i < 4; i++) {
    marks(game, i, false, false);
    showAnswer(game, i, i < st.offer.length);
    if (i < st.offer.length) { const c = BANK[st.offer[i]]; setAnswer(game, i, c.icon + "  " + c.name, c.color, "#FFFFFF"); }
    else setAnswer(game, i, "", "#2A3350", "#FFFFFF");
  }
  timerBar(st, game, 1);
  if (st.botPicks) game.wait(1.4, () => { if (st.phase === "pick") choose(st, game, Math.floor(st.rnd() * st.offer.length)); });
}

function choose(st, game, i) {
  if (st.phase !== "pick" || i >= st.offer.length) return;
  st.cat = st.offer[i];
  st.played.push(st.cat);
  st.inRound = 0;
  const c = BANK[st.cat];
  game.set("catName", c.icon + " " + c.name);
  const cat = game.find("Category"); if (cat) cat.setColor(c.color);
  const b = game.find("Answer " + (i + 1)); if (b) b.flash("#FFFFFF", 0.15);
  game.sound("select", 0.6);
  st.phase = "wait";
  game.wait(0.6, () => ask(st, game));
}

function ask(st, game) {
  const c = BANK[st.cat];
  // A question of this category not asked yet in this match.
  let pool = c.questions.map((q, i) => i).filter((i) => !st.asked[st.cat + ":" + i]);
  if (!pool.length) pool = c.questions.map((q, i) => i);
  const qi = pool[Math.floor(st.rnd() * pool.length)];
  st.asked[st.cat + ":" + qi] = true;
  const q = c.questions[qi];
  st.q = { text: q[0], answers: shuffleList(q.slice(1), st.rnd), right: q[1] };
  st.q.rightIndex = st.q.answers.indexOf(q[1]);
  st.qNo++;
  st.inRound++;
  st.double = st.qNo === RULES.rounds * RULES.perRound;
  game.set("qNo", st.qNo);
  setCard(game, st.q.text, "#22283A");
  for (let i = 0; i < 4; i++) { showAnswer(game, i, true); setAnswer(game, i, st.q.answers[i], "#3A4A80", "#FFFFFF"); marks(game, i, false, false); const b = game.find("Answer " + (i + 1)); if (b) { b.setScale(0.9, 0.9, 1); game.wait(i * 0.05, () => game.tween(b, { scale: [1, 1, 1] }, 0.2, { ease: "back" })); } }
  // The bot decides now: right with its accuracy, after its own time.
  const right = st.rnd() < st.B.acc;
  const wrongs = [0, 1, 2, 3].filter((i) => i !== st.q.rightIndex);
  st.botPick = right ? st.q.rightIndex : wrongs[Math.floor(st.rnd() * wrongs.length)];
  st.botTime = Math.max(1.2, Math.min(RULES.seconds - 0.4, st.B.time * (0.6 + st.rnd() * 0.8)));
  st.botDone = false;
  st.youPick = -1; st.youTime = 0;
  st.phase = "question";
  st.t0 = st.t;
  if (st.double) game.popText("Last one: double points!", [0, LAY.catY - 0.1, 3], { color: "#FFD166", size: 0.45, life: 1.4 });
  game.sound("pop", 0.4);
}

function points(st, secs) { return (RULES.base + Math.ceil(Math.max(0, RULES.seconds - secs))) * (st.double ? 2 : 1); }

function answer(st, game, i) {
  if (st.phase !== "question" || i < 0 || i > 3) return;
  st.youPick = i;
  st.youTime = st.t - st.t0;
  game.sound("click", 0.5);
  reveal(st, game);
}

function reveal(st, game) {
  st.phase = "reveal";
  const q = st.q;
  const youRight = st.youPick === q.rightIndex, botRight = st.botPick === q.rightIndex;
  const youPts = youRight ? points(st, st.youTime) : 0, botPts = botRight ? points(st, st.botTime) : 0;
  st.you += youPts; st.bot += botPts;
  if (youRight) st.right++;
  if (botRight) st.botRight++;
  scores(st, game);
  for (let i = 0; i < 4; i++) {
    if (i === q.rightIndex) setAnswer(game, i, q.answers[i], "#3FAF6A", "#FFFFFF");
    else if (i === st.youPick) setAnswer(game, i, q.answers[i], "#E5484D", "#FFFFFF");
    else setAnswer(game, i, q.answers[i], "#262E4A", "#8B93AD");
    marks(game, i, i === st.youPick, i === st.botPick);
  }
  const you = game.find("You avatar"), bot = game.find("Bot avatar");
  // The points stand under the score they go to, clear of its digits and of the faces.
  const popY = LAY.avatarY - 0.82;
  if (youRight) {
    game.popText("+" + youPts, [-1.4, popY, 3], { color: "#4CD07D", size: 0.56, rise: 0.22 });
    game.sound("coin", 0.6);
    game.burst([0, LAY.answerY[q.rightIndex], 1], { color: "#4CD07D", color2: "#FFFFFF", count: 20, speed: 3, shape: "star" });
    if (you) you.flash("#FFFFFF", 0.15);
  } else {
    game.popText(st.youPick < 0 ? "Time's up!" : "Wrong", [-1.4, popY, 3], { color: "#FF7A7A", size: 0.5, rise: 0.22 });
    game.sound("fail", 0.4);
    game.vibrate(30);
    game.shake(0.08, 0.2);
  }
  if (botPts) { game.popText("+" + botPts, [1.4, popY, 3], { color: "#7FB2FF", size: 0.56, rise: 0.22 }); if (bot) bot.flash("#FFFFFF", 0.15); }
  game.wait(1.9, () => {
    if (st.qNo >= RULES.rounds * RULES.perRound) return finish(st, game);
    if (st.inRound >= RULES.perRound) return startPick(st, game);
    ask(st, game);
  });
}

function finish(st, game) {
  if (st.over) return;
  st.over = true;
  st.phase = "end";
  const won = st.you > st.bot, margin = st.you - st.bot;
  const stars = won ? 1 + (st.right >= 7 ? 1 : 0) + (margin >= 40 || st.right === st.qNo ? 1 : 0) : 0;
  game.set("won", won);
  game.set("resultStars", starLine(stars));
  if (won) recordLevel(game, st.levelNo, stars, st.you, st.you + " pts", false);
  game.set("resultTitle", won ? "You beat " + st.B.name + "!" : st.you === st.bot ? "A draw!" : st.B.name + " wins");
  game.set("resultLine1", st.you + "  vs  " + st.bot);
  game.set("resultLine2", st.right + " of " + st.qNo + " right" + (won ? (st.levelNo < BOTS.length ? "   ·   " + BOTS[st.levelNo].name + " is waiting" : "   ·   You are the champion!") : "   ·   Beat " + st.B.name + " to meet the next rival"));
  game.set("canNext", won && st.levelNo < (feedMode(game) ? FEED_LEVELS : BOTS.length));
  setCard(game, won ? "Well played!" : "Good game!", "#22283A");
  if (won) {
    game.burst([0, LAY.cardY, 2], { color: "#FFD166", color2: "#7FB2FF", count: 80, speed: 6, shape: "star" });
    game.sound("clear", 0.9);
    game.wait(0.4, () => game.sound("cheer", 0.6));
  } else { game.sound("over", 0.7); }
  game.wait(1.3, () => game.showScreen("Results"));
}

// In a game feed: a run is the first FEED_LEVELS rivals (a lost match ends it); the score is your points.
const FEED_LEVELS = 3;
function feedMode(game) { return (game.feed && game.feed.mode) || null; }

/** The preview's player: picks a category after a moment and answers in 2-4 s, right three times in four. */
function demoStep(st, game) {
  const used = st.t - st.t0;
  if (st.phase === "pick" && !st.botPicks && used > 1.1 + st.rnd() * 0.02) { choose(st, game, Math.floor(st.rnd() * st.offer.length)); return; }
  if (st.phase !== "question") return;
  if (st.demoQ !== st.qNo) {
    st.demoQ = st.qNo;
    st.demoAt = 1.8 + st.rnd() * 2.2;
    const wrongs = [0, 1, 2, 3].filter((i) => i !== st.q.rightIndex);
    st.demoPick = st.rnd() < 0.75 ? st.q.rightIndex : wrongs[Math.floor(st.rnd() * wrongs.length)];
  }
  if (used >= st.demoAt) {
    const b = game.find("Answer " + (st.demoPick + 1));
    if (b) b.flash("#FFFFFF", 0.1);
    answer(st, game, st.demoPick);
  }
}

behaviour("Quiz duel", {
  settings: { level: 0, seed: 0 },
  start(me, game) {
    const st = this;
    const levelNo = Math.max(1, Math.min(BOTS.length, Math.floor(Number(st.level || game.get("level") || 1))));
    st.levelNo = levelNo; st.B = BOTS[levelNo - 1];
    st.rnd = makeRng(st.seed);
    st.t = 0; st.over = false; st.round = 0; st.qNo = 0; st.you = 0; st.bot = 0; st.right = 0; st.botRight = 0; st.played = []; st.asked = {}; st.phase = "intro";
    game.set("level", levelNo); game.set("won", false); game.set("canNext", false); game.set("round", 0); game.set("qNo", 0);
    game.set("botName", st.B.name); game.set("botTitle", st.B.title);
    scores(st, game);
    const face = game.find("Bot face"); if (face) face.setText(st.B.face);
    const name = game.find("Bot name"); if (name) name.setText(st.B.name);
    setCard(game, "You  vs  " + st.B.name + " · " + st.B.title, "#22283A");
    for (let i = 0; i < 4; i++) { setAnswer(game, i, "", "#2A3350", "#FFFFFF"); marks(game, i, false, false); showAnswer(game, i, false); }
    frameScene(game, 7.8, LAY.avatarY + 0.62, LAY.answerY[3] - LAY.answerH / 2 - 0.1, 44, game.screen && game.screen.width < 345 ? 58 : 40);
    game.set("catName", "Get ready!");
    timerBar(st, game, 1);
    game.wait(0.3, () => game.popText("VS", [0, LAY.avatarY - 0.35, 3], { color: "#FFD166", size: 1.1, life: 1, rise: 0.4 }));
    game.wait(1.5, () => startPick(st, game));
    st.core = {
      phase: () => st.phase, pick: (i) => choose(st, game, i), answer: (i) => answer(st, game, i),
      right: () => st.q ? st.q.rightIndex : -1, offer: () => st.offer.slice(), botPicks: () => st.botPicks,
    };
  },
  update(me, game, dt) {
    const st = this;
    st.t += dt;
    if (feedMode(game) === "preview" && !st.over) demoStep(st, game);
    if (st.phase !== "question") return;
    const used = st.t - st.t0;
    timerBar(st, game, 1 - used / RULES.seconds);
    if (!st.botDone && used >= st.botTime) {
      st.botDone = true;
      game.popText("✓", [2.1, LAY.avatarY - 0.65, 3], { color: "#7FB2FF", size: 0.5 });
      game.sound("click", 0.3);
    }
    const left = Math.ceil(RULES.seconds - used);
    if (left !== st.lastTick) { st.lastTick = left; if (left <= 3 && left > 0) game.note(72 + (3 - left) * 2, 0.08, { wave: "square", volume: 0.2 }); }
    if (used >= RULES.seconds) reveal(st, game);
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (!p || !p.world || feedMode(game) === "preview") return;
      for (let i = 0; i < 4; i++) {
        if (!inBox(p.world, 0, LAY.answerY[i], LAY.answerW, LAY.answerH)) continue;
        if (st.phase === "pick" && !st.botPicks) choose(st, game, i);
        else if (st.phase === "question") answer(st, game, i);
        return;
      }
    },
  },
});

function shuffleList(list, rnd) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}
`.replace('__BANK__', JSON.stringify(QUIZ_BANK.map((c) => ({ name: c.name, icon: c.icon, color: c.color, questions: c.questions }))));

// ---------- the project ----------

const C = { bg: '#1B1F3B', band: '#252B52', card: '#FFF8EC', cardEdge: '#C9B48A', answer: '#2F3B63', you: '#FF8A3D', bot: '#5B8CFF' };
const POST: PostSettings = { enabled: true, bloom: 0.2, bloomThreshold: 0.8, vignette: 0.3, saturation: 1.1, contrast: 1, brightness: 1.02, fringing: 0, sharpen: 0.15 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD9A0', dim: '#C9CFF0', panel: 'rgba(22,26,56,0.92)', gold: '#FFD166' };

function backdrop(prefix: string): SceneObject[] {
  const out: SceneObject[] = [quad(`${prefix} glow`, [0, 2.6, -3], 12, 7, C.band, { ignoreTaps: true })];
  for (let i = 0; i < 6; i++) out.push(disc(`${prefix} bubble ${i + 1}`, [-3.4 + i * 1.4, -7.2 + (i % 2) * 0.5, -2.8], 1.6 + (i % 3) * 0.5, i % 2 ? '#2A3164' : '#232A58', { ignoreTaps: true }));
  return out;
}

export function quizDuelProject(): Project {
  const p = newProject('Quiz Duel', '2d');
  p.example = 'quizduel';
  p.settings.ui = { theme: 'arcade', primary: '#FF8A3D', accent: '#FFD9A0', text: '#FFFFFF', panel: 'rgba(22,26,56,0.94)', radius: 16 };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('youScore', 0), newVariable('botScore', 0), newVariable('round', 0), newVariable('qNo', 0), newVariable('catName', ''),
    newVariable('botName', ''), newVariable('botTitle', ''),
  ];
  const script = newScript('Quiz duel', 'developer', QUIZ_DUEL_SOURCE);
  script.steps = [
    'Meet the level\'s opponent (accuracy and speed grow from level to level).',
    'Each round, pick one of three categories (the opponent picks in round two); three questions follow.',
    'Tap one of four answers within ten seconds: 10 points + 1 per second left, double on the last question.',
    'The opponent answers right with its accuracy, after its own time; both picks show after each question.',
    'After nine questions the higher score wins. Stars: a win, seven right, a 40-point lead or a perfect nine.',
  ];
  script.settings = [
    { key: 'level', label: 'Opponent (0 = the chosen one)', value: 0, min: 0, max: OPPONENTS.length, step: 1 },
    { key: 'seed', label: 'Question seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 },
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each opponent tile from the saved progress.', 'Tap an open opponent to play.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: OPPONENTS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Quiz HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Round {round}/3', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Question {qNo}/9', anchor: 'top', align: 'center', size: 'normal', color: '#FFD9A0' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: 'Tap the right answer · faster answers score more', anchor: 'bottom', align: 'center', size: 'small', color: '#C9CFF0' }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'You {youScore} · {botName} {botScore}', anchor: 'center', color: '#FFD9A0' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Pick a rival', COLORS);
  const menuScreen = startScreen({
    title: 'QUIZ DUEL', tagline: 'Trivia face-off against eight rivals',
    howTo: ['Three rounds, three questions each, ten seconds a question', 'Right answers score 10 + a point per second left', 'Beat a rival to meet the next one'],
    play: { label: 'Play', scene: 'Levels' }, best: '★ {totalStars} / {maxStars}', c: COLORS,
  });
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- play ----
  const L = QUIZ_LAYOUT;
  const play = flatScene('Play', C.bg, ORTHO, POST);
  play.about = 'The duel: both players up top, the timer, the question card and four answer buttons. The Quiz duel script runs it all.';
  play.hud = [hud.id];
  const objs: SceneObject[] = [...backdrop('Play')];
  // Players.
  const youAv = disc('You avatar', [-3.0, L.avatarY, 0], 1.15, C.you, { ignoreTaps: true, about: 'You.' });
  const botAv = disc('Bot avatar', [3.0, L.avatarY, 0], 1.15, C.bot, { ignoreTaps: true, about: 'The opponent (face and name set by the script).' });
  objs.push(youAv, label('You face', '🙂', [-3.0, L.avatarY, 0.1], 0.85, '#FFFFFF'), botAv, label('Bot face', '🤖', [3.0, L.avatarY, 0.1], 0.85, '#FFFFFF'));
  objs.push(label('You name', 'You', [-3.0, L.avatarY - 0.85, 0], 0.4, '#FFD9A0'), label('Bot name', 'Rival', [3.0, L.avatarY - 0.85, 0], 0.4, '#B9CCFF'));
  objs.push(label('You score', '{youScore}', [-1.4, L.avatarY, 0], 0.95, '#FFFFFF'), label('Bot score', '{botScore}', [1.4, L.avatarY, 0], 0.95, '#FFFFFF'));
  objs.push(label('Score dash', ':', [0, L.avatarY + 0.05, 0], 0.8, '#8B93AD'));
  // Timer and category.
  objs.push(quad('Timer back', [0, L.timerY, 0], 7.3, 0.28, '#11142A', { ignoreTaps: true }), quad('Timer fill', [0, L.timerY, 0.1], 7.2, 0.18, '#4CD07D', { ignoreTaps: true, about: 'Shrinks as the ten seconds run out.' }));
  objs.push(label('Category', '{catName}', [0, L.catY, 0], 0.46, '#FFFFFF'));
  // Question card.
  objs.push(quad('Card edge', [0.06, L.cardY - 0.1, -0.05], L.cardW, L.cardH, C.cardEdge, { ignoreTaps: true }), quad('Card', [0, L.cardY, 0], L.cardW, L.cardH, C.card, { ignoreTaps: true, about: 'The question card; its lines are the Q line texts.' }));
  for (let i = 0; i < CARD_TEXT.lines; i++) objs.push(label(`Q line ${i + 1}`, '', [0, L.cardY + (2 - i) * CARD_TEXT.gap, 0.1], CARD_TEXT.size, '#FFFFFF'));
  // Answers, with the marks that show who picked what.
  L.answerY.forEach((y, i) => {
    const parts = tile(`Answer ${i + 1}`, [0, y, 0], L.answerW, L.answerH, C.answer, '', 0.55, { lip: '#11142A', about: `Answer button ${i + 1} (also a category choice at the start of a round).` });
    objs.push(...parts);
    const you = label(`Answer ${i + 1} you`, '🙂', [-L.answerW / 2 + 0.45, 0, 0.05], 0.55, '#FFFFFF', parts[0].id);
    const bot = label(`Answer ${i + 1} bot`, '🤖', [L.answerW / 2 - 0.45, 0, 0.05], 0.55, '#FFFFFF', parts[0].id);
    you.visible = false; bot.visible = false;
    objs.push(you, bot);
  });
  const ctrl = newObject('group', 'Duel', [0, 0, 0]);
  ctrl.about = 'Runs the match: the Quiz duel script.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { level: 0, seed: 0 })];
  play.objects.push(...objs, ctrl);
  play.rules = [saveProgressRule()];

  // ---- levels: one tile per rival ----
  const tiles = levelTiles(OPPONENTS.map((o) => o.face), {
    w: 2.1, h: 2.05, gap: 0.3, cols: 3, center: [0, -0.6], edge: '#FFF8EC', label: '#FFFFFF', stars: '#FFE27A', info: '#E8ECFF',
    labelSize: 0.8, starsSize: 0.34, infoSize: 0.24, labelY: 0.35, starsY: -0.42, infoY: -0.72, sub: { color: '#FFFFFF', size: 0.32, y: -0.08 },
  }, lockArt.id, OPPONENTS.map((o) => o.name));
  const levels = levelsScene(C.bg, ORTHO, POST, tiles, picker, { count: OPPONENTS.length, playScene: 'Play', tileColor: '#5B8CFF', doneColor: '#7FA6FF', lockedColor: '#2C3260', perfectColor: '#E0A100' }, levelsHudScreen.id, backdrop('Levels'));

  // ---- menu ----
  const menu = flatScene('Menu', C.bg, ORTHO, POST);
  menu.about = 'The title: you and a rival face off over a question card.';
  menu.hud = [menuScreen.id];
  const mYou = newObject('group', 'Menu you', [-1.7, 2.6, 0]);
  const mBot = newObject('group', 'Menu rival', [1.7, 2.6, 0]);
  mYou.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.15, speed: 0.8 })];
  mBot.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.15, speed: 1.0 })];
  const deco: SceneObject[] = [
    ...backdrop('Menu'),
    mYou, disc('Menu you disc', [0, 0, 0], 2.1, C.you, { ignoreTaps: true, parent: mYou.id }), label('Menu you face', '🙂', [0, 0, 0.1], 1.5, '#FFFFFF', mYou.id),
    mBot, disc('Menu rival disc', [0, 0, 0], 2.1, C.bot, { ignoreTaps: true, parent: mBot.id }), label('Menu rival face', '🦉', [0, 0, 0.1], 1.5, '#FFFFFF', mBot.id),
    label('Menu vs', 'VS', [0, 2.6, 0.2], 0.9, '#FFD166'),
    quad('Menu card', [0, 0.1, 0], 6.4, 1.5, C.card, { ignoreTaps: true }), label('Menu question', 'Which planet has rings?', [0, 0.1, 0.1], 0.5, '#22283A'),
  ];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: OPPONENTS.length, playScene: 'Play' })];
  menu.objects.push(...deco, counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
