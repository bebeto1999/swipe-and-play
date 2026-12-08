/**
 * Beat Steps: a 2D rhythm game in portrait. Arrows slide down four lanes to the hit line; tap the
 * lane (or press ← ↓ ↑ → / D F J K) as an arrow reaches it. Perfect and Great keep the groove meter
 * up and the combo climbing; sixteen in a row lights FEVER (double points, brighter glow, the
 * dancers go wild); misses drain the groove and an empty meter ends the song. Five songs from
 * 92 to 140 BPM, each a hand-written chart over a drum loop played with the engine's synth sounds.
 * Three dancers on the stage above bob to every beat and react to your combo.
 *
 * Built the way a studio user would: the stage, lanes, receptors and dancers are scene objects;
 * notes and beat lines are hidden templates the "Beat stage" developer script spawns and reuses;
 * the level select is the shared Level picker (arcadekit.ts); HUD with a groove bar, pause and
 * results are screens; the fever banner shows by a variable and rules save the progress.
 *
 * Audio note: the engine has synth presets with fixed pitch and no scheduling ahead of time, so the
 * beat is built from timed presets fired on the frame each step falls in (kick = pop, snare = hit,
 * hat = click). It keeps a steady groove at 60 fps; it cannot play a melody (no pitch control).
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../core/defaults';
import type { PostSettings, Project, SceneObject, Vec3 } from '../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, words, type ScreenColors,
} from './arcadekit';

// ---------- songs as data ----------

export interface SongSpec {
  name: string; bpm: number; level: string;
  /** Seconds an arrow takes from appearing to the hit line. */
  approach: number;
  /** Drum bar at 16ths: K kick, S snare, h hat, B kick + hat, Z snare + hat, '.' nothing. */
  drums: string; fill: string;
  /** The chart: one string per bar, eight steps (8th notes); 0 1 2 3 = ← ↓ ↑ →, '.' = rest. */
  bars: string[];
}

export interface Song {
  name: string; bpm: number; level: string; approach: number; drums: string; fill: string;
  /** Seconds per bar. */
  bar: number;
  /** Notes: [seconds from the song's first bar, lane]. */
  notes: Array<[number, number]>;
  /** Length of the chart in bars. */
  bars: number;
}

const phrase = (...bars: string[]) => bars;

export const SONG_SPECS: SongSpec[] = (() => {
  const s1 = { A: phrase('0...1...', '2...3...', '3...2...', '1...0...'), B: phrase('0...0...', '3...3...', '1...2...', '1...2...'), C: phrase('0.1.....', '2.3.....', '3.2.....', '1.0.....'), D: phrase('0...2...', '1...3...', '0...3...', '0.......') };
  const s2 = { A: phrase('0.1.2...', '3.2.1...', '0...3...', '1.2.3...'), B: phrase('0.0.3.3.', '1...2...', '2.2.1.1.', '0...3...'), C: phrase('0.1.0.1.', '3.2.3.2.', '0...2...', '1...3...'), E: phrase('0.1.2.3.', '3.2.1.0.', '0...3...', '2.......') };
  const s3 = { A: phrase('0..1..2.', '3..2..1.', '0..3..0.', '2..1....'), B: phrase('0.1..2.3', '..3.2..1', '0.3..0.3', '1...2...'), C: phrase('0123....', '3210....', '0.2.1.3.', '3.1.2.0.') };
  const s4 = { A: phrase('01230123', '3210.3.0', '0.3.0.3.', '12121212'), B: phrase('0303.1.2', '1212.0.3', '0123.321', '0...3...'), C: phrase('0.0.1.1.', '2.2.3.3.', '3.3.2.2.', '1.1.0...'), D: phrase('0.2.1.3.', '0.3.0.3.', '1.2.1.2.', '3...0...') };
  const s5 = { A: phrase('01320132', '23102310', '0.3.1.2.', '30213021'), B: phrase('0.1.2.3.', '3.2.1.0.', '01230123', '32103210'), C: phrase('0303.1.2', '2121.3.0', '01.23.10', '3...0...'), D: phrase('03120312', '21302130', '0.2.1.3.', '3210....') };
  return [
    { name: 'Sunny Steps', bpm: 92, level: 'Easy', approach: 1.7, drums: 'B.h.K.h.Z.h.h.h.', fill: 'B.h.K.h.Z.hSZ.SS', bars: [...s1.A, ...s1.B, ...s1.A, ...s1.C, ...s1.D] },
    { name: 'Bubble Pop', bpm: 104, level: 'Easy', approach: 1.55, drums: 'B.h.h.hKZ.h.B.h.', fill: 'B.h.h.hKZ.SSZSZS', bars: [...s2.A, ...s2.B, ...s2.A, ...s2.C, ...s2.E] },
    { name: 'Night Drive', bpm: 116, level: 'Normal', approach: 1.4, drums: 'B..hK.h.Z.hB.h.h', fill: 'B..hK.h.Z.SSZSSZ', bars: [...s3.A, ...s3.B, ...s3.C, ...s3.B, ...s3.A, ...s3.C] },
    { name: 'Neon Rush', bpm: 128, level: 'Hard', approach: 1.25, drums: 'B.hhB.hhZ.hhB.hh', fill: 'B.hhB.hhZSZSZZSS', bars: [...s4.A, ...s4.C, ...s4.B, ...s4.D, ...s4.A, ...s4.B] },
    { name: 'Star Fever', bpm: 140, level: 'Expert', approach: 1.1, drums: 'BhhhBhhhZhhhBhZh', fill: 'BhhhBhhhZSZSZSZZ', bars: [...s5.A, ...s5.B, ...s5.C, ...s5.D, ...s5.B, ...s5.A, ...s5.D] },
  ];
})();

export function buildSong(s: SongSpec): Song {
  const bar = (60 / s.bpm) * 4;
  const notes: Array<[number, number]> = [];
  s.bars.forEach((b, i) => {
    if (b.length !== 8) throw new Error(`${s.name}: bar ${i + 1} has ${b.length} steps, not 8`);
    for (let k = 0; k < 8; k++) {
      const ch = b[k];
      if (ch === '.') continue;
      const lane = Number(ch);
      if (!(lane >= 0 && lane <= 3)) throw new Error(`${s.name}: bar ${i + 1} has "${ch}"`);
      notes.push([Math.round((i * bar + (k * bar) / 8) * 10000) / 10000, lane]);
    }
  });
  if (s.drums.length !== 16 || s.fill.length !== 16) throw new Error(`${s.name}: a drum bar needs 16 steps`);
  return { name: s.name, bpm: s.bpm, level: s.level, approach: s.approach, drums: s.drums, fill: s.fill, bar, notes, bars: s.bars.length };
}

export const SONGS: Song[] = SONG_SPECS.map(buildSong);

/** Timing windows (seconds either side of the beat). */
export const PERFECT = 0.06;
export const GREAT = 0.13;
/** Combo that lights fever. */
export const FEVER_AT = 16;
export const LANE_X = [-2.7, -0.9, 0.9, 2.7];
export const HIT_Y = -5.2;
export const TOP_Y = 1.2;

// ---------- the script ----------

export const BEAT_STAGE_SOURCE = `// Beat stage: plays the song's drum loop from timed synth sounds, slides the arrows down their
// lanes, judges your taps (Perfect / Great / Miss), runs combo, groove and fever, and makes the
// dancers move to the beat. Tap a lane (its quarter of the screen) or press ← ↓ ↑ → or D F J K.
const SONGS = __SONGS__;
const PERFECT = ${PERFECT}, GREAT = ${GREAT}, FEVER_AT = ${FEVER_AT};
const LANE_X = ${JSON.stringify(LANE_X)}, HIT_Y = ${HIT_Y}, TOP_Y = ${TOP_Y};
const LANE_COLORS = ["#FF4FA3", "#35D6FF", "#7CFF6B", "#FFC23D"];
const KEYS = { ArrowLeft: 0, ArrowDown: 1, ArrowUp: 2, ArrowRight: 3, d: 0, f: 1, j: 2, k: 3, D: 0, F: 1, J: 2, K: 3 };
${PROGRESS_JS}
function drumHit(game, ch, loud) {
  const v = loud ? 1 : 0.85;
  if (ch === "K" || ch === "B") game.sound("pop", 0.95 * v);
  if (ch === "S" || ch === "Z") game.sound("hit", 0.5 * v);
  if (ch === "h" || ch === "B" || ch === "Z") game.sound("click", 0.12 * v);
}
function grade(acc) { return acc >= 0.95 ? "S" : acc >= 0.88 ? "A" : acc >= 0.75 ? "B" : acc >= 0.6 ? "C" : "D"; }

function setFever(st, game, on) {
  if (st.fever === on) return;
  st.fever = on;
  game.set("fever", on);
  if (on) {
    game.flash("#FFFFFF", 0.2);
    game.popText("FEVER!", [0, HIT_Y + 3.2, 1], { color: "#FFE14D", size: 1.2, life: 1.2 });
    game.sound("combo", 0.8);
    game.postPulse({ bloom: 1.2, fringing: 0.4 }, 0.8);
    game.setPost({ bloom: 0.85, saturation: 1.35 });
    if (st.highway) st.highway.setColor("#1D0B3C");
    game.vibrate(40);
  } else {
    game.setPost({ bloom: 0.7, saturation: 1.2 });
    if (st.highway) st.highway.setColor("#140A2B");
  }
}

function judge(st, game, note, off) {
  const lane = note.lane, at = [LANE_X[lane], HIT_Y, 1];
  const perfect = Math.abs(off) <= PERFECT;
  note.state = 1;
  if (note.a) { note.a.hide(); st.pool[lane].push(note.a); note.a = null; }
  st.combo++; st.maxCombo = Math.max(st.maxCombo, st.combo);
  if (perfect) st.perfect++; else st.great++;
  const mult = st.fever ? 2 : 1;
  st.score += (perfect ? 100 : 60) * mult + Math.min(50, st.combo);
  st.groove = Math.min(100, st.groove + (perfect ? 3 : 1.5));
  game.set("score", st.score); game.set("combo", st.combo); game.set("groove", Math.round(st.groove));
  game.popText(perfect ? "PERFECT" : (off < 0 ? "GREAT · early" : "GREAT · late"), [at[0], at[1] + 1.1, 1], { color: perfect ? "#FFE14D" : "#35D6FF", size: perfect ? 0.5 : 0.42, life: 0.5 });
  game.burst(at, { color: LANE_COLORS[lane], color2: "#FFFFFF", count: perfect ? 22 : 12, speed: perfect ? 4 : 2.5, shape: perfect ? "star" : "dot" });
  game.sound(perfect ? "select" : "click", perfect ? 0.3 : 0.35);
  const r = st.receptors[lane];
  if (r) { r.flash("#FFFFFF", 0.1); game.tween(r, { scale: 1.3 }, 0.05, { then: () => game.tween(r, { scale: 1 }, 0.15, { ease: "back" }) }); }
  if (st.comboText) { st.comboText.setText(st.combo + ""); st.comboText.show(); game.tween(st.comboText, { scale: 1.25 }, 0.05, { then: () => game.tween(st.comboText, { scale: 1 }, 0.15) }); }
  if (st.combo >= FEVER_AT) setFever(st, game, true);
  if (st.combo % 50 === 0) { game.popText(st.combo + " COMBO!", [0, HIT_Y + 2.4, 1], { color: "#FF4FA3", size: 0.9 }); game.sound("combo", 0.6); game.shake(0.08, 0.2); }
  if (perfect) game.vibrate(8);
}

function miss(st, game, note) {
  note.state = 2;
  if (note.a) { note.a.setOpacity(0.3); }
  st.misses++;
  const had = st.combo;
  st.combo = 0;
  st.groove = Math.max(0, st.groove - 9);
  game.set("combo", 0); game.set("groove", Math.round(st.groove));
  if (st.comboText) st.comboText.hide();
  game.popText("MISS", [LANE_X[note.lane], HIT_Y + 1.1, 1], { color: "#9A8FB5", size: 0.45, life: 0.5 });
  game.sound("fail", 0.18);
  game.vibrate(25);
  if (had >= 10) { game.shake(0.12, 0.2); game.postPulse({ fringing: 0.6, saturation: -0.3 }, 0.35); }
  setFever(st, game, false);
  if (st.lead) { st.lead.play("hit"); st.moodT = 0.6; }
  if (st.groove <= 0) finish(st, game, false);
}

function tapLane(st, game, lane) {
  if (st.over || st.demo || lane < 0 || lane > 3) return;
  const t = st.songT;
  const r = st.receptors[lane], pad = st.pads[lane];
  if (pad) pad.flash("#FFFFFF", 0.1);
  // The earliest waiting arrow in that lane inside the Great window.
  let best = null;
  for (let i = st.judgeFrom; i < st.notes.length; i++) {
    const n = st.notes[i];
    if (n.t - t > GREAT) break;
    if (n.state || n.lane !== lane) continue;
    if (Math.abs(n.t - t) <= GREAT) { best = n; break; }
  }
  if (best) judge(st, game, best, t - best.t);
  else if (r) { game.tween(r, { scale: 0.85 }, 0.04, { then: () => game.tween(r, { scale: 1 }, 0.12) }); }
}

// The feed's preview card plays itself: it taps each arrow close to its beat (now and then a bit
// early or late, rarely not at all).
function demoStep(st, game, t) {
  for (let i = st.judgeFrom; i < st.spawnAt && !st.over; i++) {
    const n = st.notes[i];
    if (n.state) continue;
    if (n.bot === undefined) { const r = st.rnd(); n.bot = r < 0.03 ? null : r < 0.12 ? (st.rnd() < 0.5 ? -1 : 1) * (0.07 + st.rnd() * 0.04) : (st.rnd() - 0.5) * 0.09; }
    if (n.bot === null || t < n.t + n.bot) continue;
    const pad = st.pads[n.lane];
    if (pad) pad.flash("#FFFFFF", 0.1);
    judge(st, game, n, t - n.t);
  }
}

function finish(st, game, cleared) {
  if (st.over) return;
  st.over = true;
  setFever(st, game, false);
  const total = st.notes.length;
  const acc = total ? (st.perfect + 0.6 * st.great) / total : 0;
  const pct = Math.round(acc * 100);
  const stars = cleared ? (acc >= 0.92 ? 3 : acc >= 0.8 ? 2 : 1) : 0;
  const g = grade(acc);
  game.set("won", cleared);
  game.set("resultStars", starLine(stars));
  game.set("accuracy", pct);
  game.set("resultLine2", "Perfect " + st.perfect + " · Great " + st.great + " · Miss " + st.misses + " · Max combo " + st.maxCombo);
  if (cleared) {
    const best = recordLevel(game, st.levelNo, stars, st.score, g + " · " + pct + "%", false);
    game.set("resultTitle", st.misses === 0 ? "Full combo!" : "Cleared!");
    game.set("resultLine1", "Grade " + g + " · " + pct + "% · " + st.score + (best ? " · best!" : ""));
    game.set("canNext", st.levelNo < SONGS.length);
    game.sound("clear", 0.9);
    game.wait(0.3, () => game.sound("cheer", 0.7));
    game.flash("#FFFFFF", 0.2);
    game.postPulse({ bloom: 1.3 }, 1);
    for (let k = 0; k < 6; k++) game.wait(k * 0.15, () => game.burst([game.random(-3, 3), game.random(2.5, 6), 1], { color: game.pick(LANE_COLORS), color2: "#FFFFFF", count: 30, speed: 5, shape: "star" }));
    for (const d of st.dancers) d.play("cheer", { loop: true });
  } else {
    game.set("resultTitle", "Groove lost");
    game.set("resultLine1", "Reached " + Math.max(0, Math.min(100, Math.round(st.songT / st.length * 100))) + "% of the song");
    game.set("canNext", false);
    game.sound("over", 0.8);
    game.shake(0.25, 0.4);
    for (const d of st.dancers) d.play("sit");
  }
  game.wait(cleared ? 1.6 : 1.0, () => game.showScreen("Results"));
}

behaviour("Beat stage", {
  settings: { level: 0, demo: false },
  start(me, game) {
    const st = this;
    const levelNo = Math.max(1, Math.min(SONGS.length, Math.floor(Number(st.level || game.get("level") || 1))));
    const S = SONGS[levelNo - 1];
    st.S = S; st.levelNo = levelNo; st.t0 = game.time; st.over = false;
    let seed = levelNo * 7919 + 5;
    st.rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    st.leadIn = S.bar + 0.3;                    // one bar of count-in, then the chart
    st.songT = -st.leadIn; st.step = Math.floor(st.songT / (S.bar / 16)) - 1;
    st.length = S.bars * S.bar;
    st.speed = (TOP_Y - HIT_Y) / S.approach;
    st.notes = st.demo ? [] : S.notes.map((n) => ({ t: n[0], lane: n[1], state: 0, a: null }));
    st.spawnAt = 0; st.judgeFrom = 0;
    st.pool = [[], [], [], []]; st.beatLines = []; st.beatSpawn = 0;
    st.combo = 0; st.maxCombo = 0; st.perfect = 0; st.great = 0; st.misses = 0; st.score = 0; st.groove = 60; st.fever = false; st.moodT = 0;
    st.receptors = [1, 2, 3, 4].map((i) => game.find("Receptor " + i));
    st.pads = [1, 2, 3, 4].map((i) => game.find("Pad " + i));
    st.dancers = ["Lead dancer", "Left dancer", "Right dancer"].map((n) => game.find(n)).filter(Boolean);
    st.lead = game.find("Lead dancer");
    st.speakers = ["Speaker left", "Speaker right"].map((n) => game.find(n)).filter(Boolean);
    st.eq = []; for (let i = 1; i <= 9; i++) { const b = game.find("EQ bar " + i); if (b) st.eq.push(b); }
    st.beams = ["Beam left", "Beam right"].map((n) => game.find(n)).filter(Boolean);
    st.highway = game.find("Highway");
    st.comboText = game.find("Combo");
    if (st.comboText) st.comboText.hide();
    st.mood = "";
    if (!st.demo) {
      game.set("level", levelNo); game.set("songName", S.name); game.set("songInfo", S.bpm + " BPM · " + S.level);
      game.set("score", 0); game.set("combo", 0); game.set("groove", 60); game.set("fever", false); game.set("won", false); game.set("canNext", false); game.set("accuracy", 0);
    }
  },
  update(me, game, dt) {
    const st = this, S = st.S;
    st.songT = game.time - st.t0 - st.leadIn;
    let t = st.songT;
    if (st.demo && t > 0) { t = t % (S.bar * 4); }
    // ---- the drum loop: every 16th that this frame passed ----
    const sixteenth = S.bar / 16;
    const stepNow = Math.floor(t / sixteenth);
    if (st.demo && stepNow < st.step) st.step = stepNow - 1;
    while (st.step < stepNow) {
      st.step++;
      const s = st.step;
      const barNo = Math.floor(s / 16), inBar = ((s % 16) + 16) % 16;
      if (s < 0) {
        // Count-in: hats on the beats and 3, 2, 1, GO.
        if (inBar % 4 === 0 && !st.demo) {
          const beat = inBar / 4;
          game.sound("click", 0.5);
          game.popText(["3", "2", "1", "GO!"][beat], [0, HIT_Y + 3, 1], { color: beat === 3 ? "#FFE14D" : "#FFFFFF", size: beat === 3 ? 1.3 : 1.0, life: 0.5 });
        }
        continue;
      }
      if (!st.demo && barNo >= S.bars + 1) continue;
      const pattern = (barNo % 4 === 3) ? S.fill : S.drums;
      drumHit(game, pattern[inBar], inBar === 0);
      if (st.fever && inBar === 0) game.sound("coin", 0.18);
      // Every beat: dancers bob, speakers thump, EQ bars jump, lights swing.
      if (inBar % 4 === 0) {
        const strong = inBar === 0;
        for (const d of st.dancers) { const s0 = d.scale[0]; game.tween(d, { scale: [s0, s0 * 0.92, s0] }, 0.06, { then: () => game.tween(d, { scale: s0 }, 0.22, { ease: "back" }) }); }
        for (const sp of st.speakers) game.tween(sp, { scale: strong ? 1.12 : 1.06 }, 0.05, { then: () => game.tween(sp, { scale: 1 }, 0.2) });
        st.eq.forEach((b, i) => { const h = 0.3 + Math.random() * (st.fever ? 1.6 : 1.0) + (strong && i % 2 === 0 ? 0.5 : 0); b.setScale(1, h, 1); });
        // Moods: idle, groove, fever.
        const want = st.over ? st.mood : st.fever ? "fever" : st.combo >= 8 || st.demo ? "groove" : "calm";
        if (want !== st.mood || strong) {
          st.mood = want;
          st.dancers.forEach((d, i) => {
            if (st.moodT > 0 && d === st.lead) return;
            const beat = Math.floor(s / 4);
            const clip = want === "fever" ? ((beat + i) % 2 ? "cheer" : "jump") : want === "groove" ? ((beat + i) % 4 === 0 ? "jump" : "wave") : "idle";
            d.play(clip, { loop: true });
          });
        }
      }
    }
    if (st.moodT > 0) st.moodT -= dt;
    // Stage lights swing.
    st.beams.forEach((b, i) => b.setRotation(0, 0, (i ? -1 : 1) * (12 + Math.sin(game.time * (st.fever ? 3 : 1.2) + i) * 18)));
    if (st.demo || st.over) return;
    // ---- arrows ----
    const appear = t + S.approach + 0.1;
    while (st.spawnAt < st.notes.length && st.notes[st.spawnAt].t <= appear) {
      const n = st.notes[st.spawnAt++];
      n.a = st.pool[n.lane].pop() || game.spawn("Note " + (n.lane + 1), [LANE_X[n.lane], TOP_Y + 1, 0.5]);
      if (n.a) { n.a.show(); n.a.setOpacity(1); }
    }
    if (game.feed.mode === "preview") demoStep(st, game, t);
    for (let i = st.judgeFrom; i < st.spawnAt; i++) {
      const n = st.notes[i];
      if (n.a) {
        const y = HIT_Y + (n.t - t) * st.speed;
        n.a.setPosition(LANE_X[n.lane], y, 0.5);
        if (n.state === 2 && y < HIT_Y - 2.6) { n.a.hide(); st.pool[n.lane].push(n.a); n.a = null; }
      }
      if (!n.state && t - n.t > GREAT) miss(st, game, n);
      if (st.over) return;
    }
    while (st.judgeFrom < st.notes.length && st.notes[st.judgeFrom].state && !st.notes[st.judgeFrom].a) st.judgeFrom++;
    // Beat lines slide down with the arrows (one per beat).
    const beat = 60 / S.bpm;
    while (st.beatSpawn * beat <= appear && st.beatSpawn * beat <= st.length) {
      const bl = st.beatLines.find((x) => !x.on) || (() => { const x = { a: game.spawn("Beat line", [0, TOP_Y, 0.2]), on: false, t: 0 }; st.beatLines.push(x); return x; })();
      bl.on = true; bl.t = st.beatSpawn * beat; if (bl.a) { bl.a.show(); bl.a.setScale(st.beatSpawn % 4 === 0 ? 1 : 0.6, st.beatSpawn % 4 === 0 ? 1.6 : 1, 1); }
      st.beatSpawn++;
    }
    for (const bl of st.beatLines) {
      if (!bl.on || !bl.a) continue;
      const y = HIT_Y + (bl.t - t) * st.speed;
      if (y < HIT_Y - 0.4) { bl.on = false; bl.a.hide(); continue; }
      bl.a.setPosition(0, y, 0.2);
    }
    // The end of the song.
    const last = st.notes.length ? st.notes[st.notes.length - 1].t : st.length;
    if (t > Math.max(last + 1.2, st.length)) finish(st, game, true);
  },
  on: {
    // Every finger counts (two thumbs, chords): fingerDown fires per finger, pointerDown only for the first.
    fingerDown(me, game, p) {
      if (game.feed.mode === "preview") return;
      const w = (game.screen && game.screen.width) || 390;
      tapLane(this, game, Math.max(0, Math.min(3, Math.floor(p.x / (w / 4)))));
    },
    keyDown(me, game, key) {
      if (game.feed.mode === "preview") return;
      if (KEYS[key] !== undefined) tapLane(this, game, KEYS[key]);
    },
  },
});
`.replace('__SONGS__', JSON.stringify(SONGS));

// ---------- the project ----------

const BG = '#0B0620';
const LANE_COLORS = ['#FF4FA3', '#35D6FF', '#7CFF6B', '#FFC23D'];
const ARROWS = ['◀', '▼', '▲', '▶'];
export const BEAT_POST: PostSettings = { enabled: true, bloom: 0.7, bloomThreshold: 0.5, vignette: 0.45, saturation: 1.2, contrast: 1.08, brightness: 1.0, fringing: 0.08, sharpen: 0.1, tonemap: 'neutral' };
const ORTHO = 8.2;
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#35D6FF', dim: '#B9A8E0', panel: 'rgba(11,6,32,0.86)', gold: '#FFE14D' };

function dancer(name: string, preset: 'striker' | 'runner' | 'robot' | 'knight', pos: Vec3, height: number, shirt: string, pants: string, hair: string): SceneObject {
  const d = newObject('character', name, pos);
  d.character = { preset, colors: { skin: preset === 'robot' ? '#C9D3E6' : '#E8B894', shirt, pants, hair, accent: '#FFFFFF' }, height, prop: 'none' };
  d.physics = undefined;
  d.behaviours = [newBehaviour('builtin', 'animator', 'Animator', { auto: false })];
  d.about = 'A dancer on the stage. The Beat stage script bobs it on every beat and picks its moves by your combo.';
  return d;
}

/** The stage: floor, back wall with EQ bars, two light beams, speakers and three dancers. */
function stage(y0: number): SceneObject[] {
  const out: SceneObject[] = [];
  out.push(quad('Stage wall', [0, y0 + 2.6, -1], 9, 5.4, '#170B36'));
  out.push(quad('Stage floor', [0, y0, -0.6], 9, 0.5, '#3B1E73'));
  out.push(quad('Stage lip', [0, y0 - 0.62, 0.7], 9, 0.85, '#1B0E3A', { about: 'The front of the stage: arrows slide out from under it.' }));
  out.push(quad('Stage edge', [0, y0 - 0.22, 0.72], 9, 0.1, '#FF4FA3'));
  for (let i = 0; i < 9; i++) {
    const b = quad(`EQ bar ${i + 1}`, [-3.2 + i * 0.8, y0 + 1.6, -0.9], 0.5, 1.2, LANE_COLORS[i % 4], { batch: false });
    out.push(b);
  }
  const beamL = quad('Beam left', [-3.4, y0 + 4.6, -0.8], 0.8, 6.5, '#241A55', { rot: 15 });
  const beamR = quad('Beam right', [3.4, y0 + 4.6, -0.8], 0.8, 6.5, '#1A2D55', { rot: -15 });
  out.push(beamL, beamR);
  for (const [n, x] of [['Speaker left', -3.35], ['Speaker right', 3.35]] as Array<[string, number]>) {
    const sp = quad(n, [x, y0 + 0.9, -0.3], 0.95, 1.5, '#0F0A1E');
    out.push(sp, quad(`${n} cone`, [0, 0.25, 0.01], 0.62, 0.62, '#3B3360', { rot: 45, parent: sp.id }), quad(`${n} tweeter`, [0, -0.45, 0.01], 0.3, 0.3, '#3B3360', { rot: 45, parent: sp.id }));
  }
  out.push(
    dancer('Left dancer', 'runner', [-1.75, y0 + 0.2, 0], 2.0, '#35D6FF', '#2A2F6B', '#FFB347'),
    dancer('Lead dancer', 'striker', [0, y0 + 0.15, 0.3], 2.3, '#FF4FA3', '#1E1446', '#2B1B12'),
    dancer('Right dancer', 'robot', [1.75, y0 + 0.2, 0], 2.0, '#7CFF6B', '#23314F', '#FFFFFF'),
  );
  return out;
}

function lightOf(): SceneObject {
  const l = newObject('light', 'Stage light', [0, 6, 8]);
  l.light = { type: 'directional', color: '#FFE9F6', intensity: 1.6, shadows: false };
  l.rotation = [-25, 0, 0];
  return l;
}

export function beatStepsProject(): Project {
  const p = newProject('Beat Steps', '2d');
  p.example = 'beatsteps';
  p.settings.ui = { theme: 'neon', primary: '#FF4FA3', accent: '#35D6FF', text: '#FFFFFF', panel: 'rgba(16,8,40,0.9)' };
  const lockArt = packArt('lock'), starArt = packArt('star');
  p.assets = [lockArt, starArt];
  p.variables = [
    ...progressVariables(),
    newVariable('songName', ''), newVariable('songInfo', ''), newVariable('score', 0), newVariable('combo', 0),
    newVariable('groove', 60), newVariable('fever', false), newVariable('accuracy', 0),
  ];

  const script = newScript('Beat stage', 'developer', BEAT_STAGE_SOURCE);
  script.steps = [
    'Count in one bar (3, 2, 1, GO), then play the song\'s drum loop from synth sounds on every 16th (a fill every fourth bar).',
    'Spawn each arrow so it reaches the hit line exactly on its beat; beat lines slide down with them.',
    'A tap in a lane (or a key) judges the nearest arrow: Perfect within 0.06 s, Great within 0.13 s; an arrow that passes is a Miss.',
    'Perfect and Great build the combo and the groove meter; 16 in a row lights FEVER (double points); a Miss drains the groove, an empty meter ends the song.',
    'The dancers bob on every beat and change moves with your combo; the speakers thump and the EQ bars jump.',
    'At the end: grade by accuracy, stars (clear, 80 %, 92 %), best score saved per song.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this song (0 = the chosen one)', value: 0, min: 0, max: SONGS.length, step: 1 },
    { key: 'demo', label: 'Just groove (title screen)', value: false },
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each song tile from the saved progress: stars, best grade, lock.', 'Tap an open song to play it.'];
  picker.settings = [{ key: 'count', label: 'Songs', value: SONGS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Beat HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{songName}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: '{songInfo}', anchor: 'top', align: 'left', size: 'small', color: '#B9A8E0' }),
    el({ type: 'text', text: '{score}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'bar', bind: 'groove', max: 100, anchor: 'top', align: 'center', color: '#7CFF6B' }),
    el({ type: 'text', text: 'FEVER ×2', anchor: 'top', align: 'center', size: 'small', color: '#FFE14D', showWhen: { name: 'fever', op: 'eq', value: true } }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{songName} · {score}', anchor: 'center', color: '#B9A8E0' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Songs', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'BEAT STEPS', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Tap the lanes on the beat', anchor: 'top', color: '#35D6FF' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFE14D' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- play ----
  const play = flatScene('Play', BG, ORTHO, BEAT_POST);
  play.lookOverrides = { ...play.lookOverrides, ambient: '#8E82B8' };
  play.about = 'The stage sits at the top (y 2..7.5), the four lanes below it; arrows slide from y 1.7 to the hit line at y -5.2. Tap a lane anywhere in its quarter of the screen.';
  play.hud = [hud.id];
  const conductor = newObject('group', 'Conductor', [0, 0, 0]);
  conductor.about = 'Runs the song: the Beat stage script.';
  conductor.behaviours = [newBehaviour('script', script.id, script.name, { level: 0, demo: false })];
  const highway = quad('Highway', [0, -2.2, -0.4], 7.4, 12, '#140A2B', { about: 'The dark floor of the four lanes (it glows purple in fever).' });
  const objs: SceneObject[] = [lightOf(), ...stage(2.3), highway];
  for (let i = 0; i < 3; i++) objs.push(quad(`Lane line ${i + 1}`, [(LANE_X[i] + LANE_X[i + 1]) / 2, -2.2, -0.35], 0.04, 12, '#2C1D55'));
  objs.push(quad('Hit line', [0, HIT_Y, -0.3], 7.4, 0.08, '#FFFFFF'));
  LANE_X.forEach((x, i) => {
    const r = quad(`Receptor ${i + 1}`, [x, HIT_Y, 0.1], 1.05, 1.05, '#2A1F4F', { rot: 45, about: 'Where the arrows of this lane should be tapped.' });
    objs.push(r, quad(`Receptor ${i + 1} ring`, [0, 0, -0.01], 1.22, 1.22, LANE_COLORS[i], { parent: r.id }));
    objs.push(words(`Receptor ${i + 1} arrow`, ARROWS[i], [0, 0, 0.02], 0.5, LANE_COLORS[i], r.id));
    objs[objs.length - 1].rotation = [0, 0, -45];
    const pad = quad(`Pad ${i + 1}`, [x, -7.0, 0], 1.6, 1.25, '#1E1240', { about: 'The lane\'s tap pad: tap anywhere in this quarter of the screen.' });
    objs.push(pad, words(`Pad ${i + 1} arrow`, ARROWS[i], [0, 0, 0.02], 0.6, LANE_COLORS[i], pad.id));
  });
  const combo = words('Combo', '0', [0, HIT_Y + 2.3, 0.3], 0.9, '#FFFFFF');
  combo.about = 'The combo count; the script shows it while you keep it going.';
  objs.push(combo, words('Combo label', 'COMBO', [0, -0.55, 0], 0.3, '#B9A8E0', combo.id));
  // Templates: one arrow per lane and the beat line.
  LANE_COLORS.forEach((c, i) => {
    const n = quad(`Note ${i + 1}`, [30, 30, 0], 0.95, 0.95, c, { rot: 45, about: `Template: an arrow in lane ${i + 1}.` });
    n.visible = false;
    objs.push(n, quad(`Note ${i + 1} core`, [0, 0, 0.01], 0.62, 0.62, '#FFFFFF', { parent: n.id }));
    const arrow = words(`Note ${i + 1} arrow`, ARROWS[i], [0, 0, 0.02], 0.46, c, n.id);
    arrow.rotation = [0, 0, -45];
    objs.push(arrow);
  });
  const beatLine = quad('Beat line', [30, 31, 0], 7.2, 0.05, '#3E2C78', { about: 'Template: a faint line for each beat.' });
  beatLine.visible = false;
  objs.push(beatLine, conductor);
  play.objects.push(...objs);
  play.rules = [
    saveProgressRule(),
    rule('Fever glow', 'song', [when('varCompare', { name: 'fever', op: 'eq', value: true })], [act('burst', { at: 'Lead dancer', color: '#FFE14D', color2: '#FF4FA3', count: 40, speed: 5, shape: 'star' })], 'When fever lights, the lead dancer bursts with stars.'),
    rule('Fever sparkle', 'song', [when('every', { seconds: 0.5 }), when('varCompare', { name: 'fever', op: 'eq', value: true })], [act('burst', { at: 'Stage edge', color: '#FF4FA3', color2: '#35D6FF', count: 12, speed: 3, shape: 'star' })]),
  ];

  // ---- songs ----
  const tiles = levelTiles(SONGS.map((s) => s.name), {
    w: 6.6, h: 2.0, gap: 0.3, cols: 1, center: [0, -1.2], edge: '#35D6FF', label: '#FFFFFF', stars: '#FFE14D', info: '#E8DDFF',
    labelSize: 0.55, starsSize: 0.36, infoSize: 0.28, labelY: 0.42, starsY: -0.5, infoY: -0.5, sub: { color: '#D7C9FF', size: 0.3, y: 0.0 },
  }, lockArt.id, SONGS.map((s) => `${s.bpm} BPM · ${s.level}`));
  // Stars on the left, best grade on the right of each song tile.
  for (const o of tiles) {
    if (o.name.endsWith(' stars')) o.position = [-1.9, o.position[1], o.position[2]];
    if (o.name.endsWith(' info')) o.position = [1.8, o.position[1], o.position[2]];
    if (o.name.endsWith(' lock')) o.position = [2.6, 0.2, 0.03];
  }
  const levels = levelsScene(BG, ORTHO, BEAT_POST, tiles, picker, { count: SONGS.length, playScene: 'Play', tileColor: '#3B1E8F', doneColor: '#5A2BB8', lockedColor: '#241A3D', perfectColor: '#B8327E' }, levelsHudScreen.id);

  // ---- menu: the dancers groove to the first song's beat ----
  const menu = flatScene('Menu', BG, ORTHO, BEAT_POST);
  menu.lookOverrides = { ...menu.lookOverrides, ambient: '#8E82B8' };
  menu.about = 'The title: the dancers groove on the stage to a drum loop.';
  menu.hud = [menuScreen.id];
  const groove = newObject('group', 'Groove', [0, 0, 0]);
  groove.behaviours = [newBehaviour('script', script.id, script.name, { level: 1, demo: true })];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: SONGS.length, playScene: 'Play' })];
  const notesDeco: SceneObject[] = [];
  LANE_COLORS.forEach((c, i) => {
    const n = quad(`Floating arrow ${i + 1}`, [LANE_X[i], -3.6 - (i % 2) * 0.9, 0], 0.95, 0.95, c, { rot: 45 });
    n.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.35, speed: 0.5 + i * 0.15 })];
    notesDeco.push(n, quad(`Floating arrow ${i + 1} core`, [0, 0, 0.01], 0.62, 0.62, '#FFFFFF', { parent: n.id }));
    const a = words(`Floating arrow ${i + 1} glyph`, ARROWS[i], [0, 0, 0.02], 0.46, c, n.id);
    a.rotation = [0, 0, -45];
    notesDeco.push(a);
  });
  menu.objects.push(lightOf(), ...stage(0.6), ...notesDeco, groove, counter);
  menu.rules = [];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
