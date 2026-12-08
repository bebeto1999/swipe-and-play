/**
 * Behaviour check for AI-made games: plays the play scene headless with two simple bots (one that
 * does nothing, one that taps, swipes, drags and holds at random) and looks for what makes a game
 * unplayable: the player falling through the floor or leaving the view at once, score that grows
 * while the player is gone, a round that never ends, copies piling up, star thresholds that random
 * play reaches (or that nobody could), and a Play again that keeps the old score.
 *
 * The sampling runs in the browser (the real runtime); `analysePlay` and `staticFindings` are pure, so
 * tests feed them crafted samples and projects. Findings are sent back to the AI with the build issues.
 */
import * as pc from 'playcanvas';
import type { Action, Condition, Project, Scene, SceneObject } from '../core/schema';
import { yieldNow } from './yield';

// ---------- what the bots saw ----------

export interface PlaySample {
  /** Game time in seconds since the play scene started. */
  t: number;
  /** Name of the scene that is running. */
  scene: string;
  player: { alive: boolean; visible: boolean; onScreen: boolean; y: number } | null;
  score: number | null;
  /** Live object count, and the biggest group of copies (name without its number). */
  actors: number;
  biggest: { name: string; count: number };
}

export interface BotRun {
  bot: 'idle' | 'random';
  samples: PlaySample[];
  /** Seconds until the results scene, or null when it never came. */
  resultsAt: number | null;
  /** Seconds until something that loses (lives down, a game-over flag, the results scene). */
  loseAt: number | null;
  /** Score when the run ended (at results, or at the time limit). */
  finalScore: number | null;
}

export interface PlayInfo {
  playScene: string;
  resultsScene: string | null;
  playerName: string | null;
  scoreVar: string | null;
  floorY: number | null;
  /** Score needed for 3 stars (from the project's rules or screens), when there is a star system. */
  threeStars: number | null;
  /** The player follows the finger (touchMove / dragMove / tapToMove, a blade or cursor). */
  pointerDriven?: boolean;
}

// ---------- pure analysis ----------

/** What went wrong in the runs, as plain sentences for the AI's repair round. */
export function analysePlay(info: PlayInfo, runs: BotRun[]): string[] {
  const out: string[] = [];
  const who = info.playerName ?? 'the player';
  const idle = runs.find((r) => r.bot === 'idle');
  const first = (idle ?? runs[0])?.samples.filter((s) => s.scene === info.playScene && s.t <= 4) ?? [];

  // 1. Falls through the floor in the first seconds (nobody touched anything yet).
  if (info.playerName && first.length && info.floorY !== null) {
    const floor = info.floorY;
    const fell = first.find((s) => s.player && s.player.alive && s.player.y < floor - 3);
    if (fell) out.push(`Play check: ${who} falls through the floor in the first ${Math.max(1, Math.round(fell.t))} s (y ${fell.player!.y.toFixed(1)}) without any input. Stand it on a static floor/ground (or floor = true) with its feet at the floor's top, or make it kinematic.`);
  }
  // 2. Leaves the camera view in the first seconds.
  if (info.playerName && first.length > 10) {
    // A pointer-driven thing (a blade, a cursor) may wait off screen until touched: then only leaving counts.
    let off = 0, worst = 0, seen = !info.pointerDriven;
    for (let i = 1; i < first.length; i++) {
      const p = first[i].player;
      if (p?.onScreen) seen = true;
      if (seen && p && p.alive && p.visible && !p.onScreen) off += first[i].t - first[i - 1].t; else off = 0;
      worst = Math.max(worst, off);
    }
    if (worst >= 1) out.push(`Play check: ${who} is outside the camera view for ${worst.toFixed(1)} s in the first seconds. Point the camera at it (follow it, or place it inside the view: in 3D the visible half-width is about 0.22 × the camera distance; in 2D x -2.5..2.5).`);
  }
  // 3. Score grows while the player is gone (destroyed, hidden or off screen).
  if (info.playerName && info.scoreVar) {
    for (const r of runs) {
      let goneSince: number | null = null, scoreThen = 0, flagged = false;
      for (const s of r.samples) {
        if (s.scene !== info.playScene || flagged) continue;
        const gone = !s.player || !s.player.alive || !s.player.visible || !s.player.onScreen;
        if (gone && goneSince === null) { goneSince = s.t; scoreThen = s.score ?? 0; }
        if (!gone) goneSince = null;
        if (gone && goneSince !== null && s.t - goneSince > 1 && (s.score ?? 0) > scoreThen) {
          out.push(`Play check: ${info.scoreVar} keeps growing while ${who} is gone (destroyed, hidden or off screen) after ${goneSince.toFixed(0)} s. End the round when the player is lost (go to the results scene) and only score from things the player does.`);
          flagged = true;
        }
      }
      if (flagged) break;
    }
  }
  // 4. The round must end: no input should lose within ~30 s, random play should reach results within ~60 s.
  if (info.resultsScene) {
    const ended = runs.some((r) => r.resultsAt !== null);
    const lost = runs.some((r) => r.loseAt !== null && r.loseAt <= 32);
    if (!ended) out.push(`Play check: neither doing nothing for 30 s nor random taps, swipes and drags for 60 s ever reached the ${info.resultsScene} scene. Give the round an end the player meets in normal play: lives that run out on a miss/hit, a time limit, or a fail condition, then goToScene ${info.resultsScene}.`);
    else if (!lost) {
      const firstLoss = Math.min(...runs.map((r) => r.loseAt ?? Infinity));
      out.push(`Play check: neither doing nothing nor random play loses anything within 30 s (${Number.isFinite(firstLoss) ? `the first loss came after ${Math.round(firstLoss)} s` : 'nothing was ever lost'}). Make missing / ignoring the game cost a life or time early, so a careless round ends.`);
    }
  }
  // 5. Spawned copies pile up.
  for (const r of runs) {
    const peak = r.samples.reduce((m, s) => (s.biggest.count > m.biggest.count ? s : m), r.samples[0] ?? null);
    if (peak && peak.biggest.count > 150) {
      out.push(`Play check: ${peak.biggest.count} copies of ${peak.biggest.name} are alive after ${Math.round(peak.t)} s (${peak.actors} objects in all). Give its spawner a max and a life (seconds), or destroy copies when they leave the view.`);
      break;
    }
  }
  // 6. Stars versus what random play scores.
  if (info.threeStars !== null && info.scoreVar) {
    const best = Math.max(...runs.map((r) => r.finalScore ?? 0));
    if (best >= info.threeStars && info.threeStars >= 0) out.push(`Play check: random taps already score ${best} ${info.scoreVar}, which earns 3 stars (needs ${info.threeStars}). Raise the star thresholds to what a good round scores.`);
    else if (best > 0 && info.threeStars > best * 40) out.push(`Play check: 3 stars need ${info.threeStars} ${info.scoreVar} while random play scores ${best} in a round; that is probably out of reach. Set thresholds from the expected pace (score per second × round length).`);
  }
  return out;
}

const num = (v: unknown): number | null => { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };

/** The variable that holds the round's score: "score", else the first number variable that sounds like one. */
export function scoreVariable(project: Project): string | null {
  const nums = project.variables.filter((v) => typeof v.value === 'number' && !v.saved);
  return nums.find((v) => v.name.toLowerCase() === 'score')?.name ?? nums.find((v) => /score|points|coins|money|cash|juice|distance|meters|metres/i.test(v.name))?.name ?? null;
}

const goTargets = (actions: Action[] | undefined) => (actions ?? []).filter((a) => a.type === 'goToScene').map((a) => String(a.params.scene));

/** The play scene: where the start scene's buttons lead, else a scene named like one. */
export function playSceneOf(project: Project): Scene | undefined {
  const start = project.scenes.find((s) => s.id === project.start) ?? project.scenes[0];
  const targets = new Set<string>();
  for (const id of start?.hud ?? []) for (const e of project.screens.find((x) => x.id === id)?.elements ?? []) for (const t of goTargets(e.actions)) targets.add(t);
  for (const r of start?.rules ?? []) for (const t of goTargets(r.then)) targets.add(t);
  const viaButton = project.scenes.find((s) => s !== start && targets.has(s.name) && !/result|over|end/i.test(s.name));
  return viaButton ?? project.scenes.find((s) => /play|game|level/i.test(s.name) && s.id !== project.start) ?? project.scenes.find((s) => s.id !== project.start) ?? start;
}

export function resultsSceneOf(project: Project, play: Scene): Scene | undefined {
  const start = project.scenes.find((s) => s.id === project.start);
  const fromPlay = new Set([...play.rules.flatMap((r) => goTargets(r.then)), ...play.hud.flatMap((id) => (project.screens.find((x) => x.id === id)?.elements ?? []).flatMap((e) => goTargets(e.actions)))]);
  return project.scenes.find((s) => s !== play && s !== start && fromPlay.has(s.name))
    ?? project.scenes.find((s) => s !== play && /result|over|end|score/i.test(s.name));
}

/** The object the player controls: tag player, the camera's follow target, a control built-in, or a player-like name. */
export function playerOf(scene: Scene): SceneObject | undefined {
  const objs = scene.objects.filter((o) => o.visible !== false);
  const tagged = objs.find((o) => o.tags.some((t) => t.toLowerCase() === 'player'));
  if (tagged) return tagged;
  const cam = scene.objects.find((o) => o.camera?.main) ?? scene.objects.find((o) => o.camera);
  const followName = cam?.camera?.follow ?? (cam?.behaviours.find((b) => b.ref === 'follow')?.settings.target as string | undefined);
  const followed = followName ? objs.find((o) => o.name === followName) : undefined;
  if (followed) return followed;
  const CONTROLS = /^(laneSwipe|dragMove|touchMove|holdSides|swipeDash|tapJump|tapToMove|carDrive|gridStep|flapFly|jetpack|autoJump|gravityFlip|playerAssist)$/;
  const controlled = objs.find((o) => o.behaviours.some((b) => b.kind === 'builtin' && CONTROLS.test(b.ref)));
  return controlled ?? objs.find((o) => /\b(player|hero|runner|kart|snake|ship|car|paddle|basket|blade)\b/i.test(o.name.replace(/([a-z])([A-Z])/g, '$1 $2')));
}

/**
 * The score needed for 3 stars: from rules that set a stars variable to 3 after comparing the score,
 * or from screen elements shown when the score is high enough next to a stars picture/text.
 */
export function threeStarThreshold(project: Project, scoreVar: string | null): number | null {
  if (!scoreVar) return null;
  const cmp = (c: Condition) => c.type === 'varCompare' && c.params.name === scoreVar && (c.params.op === 'gte' || c.params.op === 'gt') ? num(c.params.value) : null;
  const found: number[] = [];
  for (const s of project.scenes) for (const r of s.rules) {
    const sets3 = r.then.some((a) => a.type === 'setVar' && /star/i.test(String(a.params.name)) && num(a.params.value) === 3);
    if (!sets3) continue;
    for (const c of r.when) { const v = cmp(c); if (v !== null) found.push(v); }
  }
  if (found.length) return Math.max(...found);
  for (const sc of project.screens) for (const e of sc.elements) {
    if (e.showWhen?.name === scoreVar && (e.showWhen.op === 'gte' || e.showWhen.op === 'gt') && /3|three|★★★|⭐⭐⭐/i.test(`${e.text ?? ''}`)) {
      const v = num(e.showWhen.value); if (v !== null) found.push(v);
    }
  }
  return found.length ? Math.max(...found) : null;
}

/** Checks that need no playing: Play again keeps the old score, a best that updates on a tie. */
export function staticFindings(project: Project): string[] {
  const out: string[] = [];
  const play = playSceneOf(project);
  const scoreVar = scoreVariable(project);
  if (!play || !scoreVar) return out;
  const resets = play.rules.some((r) => r.when.some((c) => c.type === 'sceneStart') && r.then.some((a) => (a.type === 'setVar' && a.params.name === scoreVar) || (a.type === 'calcVar' && a.params.name === scoreVar)));
  const variable = project.variables.find((v) => v.name === scoreVar);
  const playedAgain = project.scenes.some((s) => s !== play && [...s.rules.flatMap((r) => goTargets(r.then)), ...s.hud.flatMap((id) => (project.screens.find((x) => x.id === id)?.elements ?? []).flatMap((e) => goTargets(e.actions)))].includes(play.name));
  const scripted = project.scripts.some((x) => x.source.includes(scoreVar));
  if (!resets && !scripted && variable && playedAgain) out.push(`Play check: ${scoreVar} is not reset when ${play.name} starts, so Play again carries the last round's score. Add setVar ${scoreVar} 0 (and lives, timers, level) to a sceneStart rule in ${play.name}.`);
  // "NEW BEST" must only show when the score is strictly higher than the best.
  for (const sc of project.screens) for (const e of sc.elements) {
    if (/new best|record/i.test(e.text ?? '') && e.showWhen && e.showWhen.op === 'gte' && (e.showWhen.name === scoreVar || e.showWhen.other === scoreVar)) {
      out.push(`Play check: "${e.text}" shows when ${e.showWhen.name} gte ${e.showWhen.other ?? e.showWhen.value}, so it also shows on a tie. Use a flag set only when the score is strictly higher than the best (varVsVar gt) before the best is updated.`);
    }
  }
  return out;
}

// ---------- the browser part: drive the runtime ----------

type Gm = import('../runtime/game').Game;
type Act = import('../runtime/api').Actor;

const W = 390, H = 844;

/** Plays the project's play scene with the two bots. Browser only (needs WebGL). */
export async function runPlayCheck(project: Project, opts: { idleSeconds?: number; randomSeconds?: number; blobs?: Record<string, string> } = {}): Promise<{ findings: string[]; summary: string }> {
  const play = playSceneOf(project);
  if (!play) return { findings: [], summary: 'no play scene' };
  const results = resultsSceneOf(project, play) ?? null;
  const player = playerOf(play) ?? null;
  const scoreVar = scoreVariable(project);
  const pointerDriven = !!player && (player.behaviours.some((b) => b.kind === 'builtin' && /^(touchMove|dragMove|tapToMove)$/.test(b.ref)) || /\b(blade|cursor|finger|pointer|aim|crosshair|slash)\b/i.test(player.name));
  const info: PlayInfo = { pointerDriven, playScene: play.name, resultsScene: results?.name ?? null, playerName: player?.name ?? null, scoreVar, floorY: play.floorY ?? ((play.mode ?? project.mode) === '3d' ? -2 : null), threeStars: threeStarThreshold(project, scoreVar) };
  // The bots must not leave a best score behind for the creator.
  const key = `mminer:save:${project.id}`;
  let saved: string | null = null;
  try { saved = localStorage.getItem(key); } catch { /* no storage */ }
  const runs: BotRun[] = [];
  try {
    runs.push(await runBot(project, play, info, 'idle', opts.idleSeconds ?? 30, opts.blobs));
    runs.push(await runBot(project, play, info, 'random', opts.randomSeconds ?? 60, opts.blobs));
  } finally {
    try { if (saved === null) localStorage.removeItem(key); else localStorage.setItem(key, saved); } catch { /* no storage */ }
  }
  const findings = [...analysePlay(info, runs), ...staticFindings(project)];
  const r = runs.find((x) => x.bot === 'random');
  const summary = `bots: idle ${runs[0]?.resultsAt != null ? `ended at ${Math.round(runs[0].resultsAt)} s` : 'never ended'}, random ${r?.resultsAt != null ? `ended at ${Math.round(r.resultsAt)} s` : 'never ended'}${scoreVar ? ` (${scoreVar} ${r?.finalScore ?? 0})` : ''}`;
  return { findings, summary };
}

async function runBot(project: Project, play: Scene, info: PlayInfo, bot: BotRun['bot'], seconds: number, blobs?: Record<string, string>): Promise<BotRun> {
  const { Game } = await import('../runtime/game');
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${W}px;height:${H}px;opacity:0;pointer-events:none`;
  document.body.appendChild(host);
  const game: Gm = new Game(host, project, { headless: true, sceneId: play.id, blobs });
  const samples: PlaySample[] = [];
  let resultsAt: number | null = null, loseAt: number | null = null;
  const loseVars = project.variables.filter((v) => /lives|life|hearts|health|hp/i.test(v.name) && typeof v.value === 'number').map((v) => v.name);
  const overFlags = project.variables.filter((v) => /over|lost|dead|fail/i.test(v.name) && typeof v.value === 'boolean').map((v) => v.name);
  let t = 0;
  try {
    await game.start();
    const inp = game.input as unknown as { emit(type: string, e: unknown): void };
    const startLives = new Map(loseVars.map((n) => [n, Number(game.vars.get(n) ?? 0)]));
    const dt = 1 / 60;
    let action: (() => void) | null = null, actionLeft = 0, hold = false;
    let frame = 0;
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    while (t < seconds && !game.destroyed) {
      // The random bot: a new gesture every ~0.4 s.
      if (bot === 'random' && game.sceneId === play.id) {
        if (actionLeft <= 0) {
          if (hold) { inp.emit('up', { x: W / 2, y: H * 0.7, pointers: 0, id: 1 }); hold = false; }
          const kind = Math.random();
          const x = rnd(40, W - 40), y = rnd(H * 0.25, H * 0.85);
          if (kind < 0.35) { // tap (on a random spot, or on a random visible object)
            const target = pickVisible(game);
            const at = target ?? [x, y];
            inp.emit('down', { x: at[0], y: at[1], pointers: 1, id: 1 }); inp.emit('up', { x: at[0], y: at[1], pointers: 0, id: 1 }); inp.emit('tap', { x: at[0], y: at[1] });
            actionLeft = rnd(0.15, 0.5);
          } else if (kind < 0.7) { // swipe in one of four directions
            const dir = [[1, 0], [-1, 0], [0, -1], [0, 1]][Math.floor(Math.random() * 4)];
            const d = 140, ms = 120;
            inp.emit('down', { x, y, pointers: 1, id: 1 });
            for (let k = 1; k <= 3; k++) inp.emit('drag', { x: x + dir[0] * d * k / 3, y: y + dir[1] * d * k / 3, dx: dir[0] * d / 3, dy: dir[1] * d / 3, totalX: dir[0] * d * k / 3, totalY: dir[1] * d * k / 3, pointers: 1 });
            inp.emit('up', { x: x + dir[0] * d, y: y + dir[1] * d, pointers: 0, id: 1 });
            inp.emit('swipe', { x, y, dx: dir[0] * d, dy: dir[1] * d, dirX: dir[0], dirY: dir[1], speed: d / ms * 1000, distance: d, ms });
            actionLeft = rnd(0.25, 0.6);
          } else if (kind < 0.85) { // drag across for a while
            const x2 = rnd(40, W - 40), y2 = rnd(H * 0.3, H * 0.85);
            let k = 0; const steps = 20;
            inp.emit('down', { x, y, pointers: 1, id: 1 });
            action = () => { k++; const px = x + (x2 - x) * k / steps, py = y + (y2 - y) * k / steps; inp.emit('drag', { x: px, y: py, dx: (x2 - x) / steps, dy: (y2 - y) / steps, totalX: px - x, totalY: py - y, pointers: 1 }); if (k >= steps) { inp.emit('up', { x: px, y: py, pointers: 0, id: 1 }); action = null; } };
            actionLeft = steps / 60 + 0.1;
          } else { // hold one side
            const hx = Math.random() < 0.5 ? W * 0.2 : W * 0.8;
            inp.emit('down', { x: hx, y: H * 0.7, pointers: 1, id: 1 }); hold = true;
            actionLeft = rnd(0.4, 1.2);
          }
        }
        action?.();
        actionLeft -= dt;
      }
      game.tick(dt);
      t += dt; frame++;
      if (frame % 10 === 0) await yieldNow();
      const scene = game.scene?.name ?? '';
      if (info.resultsScene && scene === info.resultsScene && resultsAt === null) { resultsAt = t; loseAt ??= t; }
      if (loseAt === null && game.sceneId === play.id) {
        for (const n of loseVars) if (Number(game.vars.get(n) ?? 0) < (startLives.get(n) ?? 0)) loseAt = t;
        for (const n of overFlags) if (game.vars.get(n) === true) loseAt = t;
      }
      if (frame % 6 === 0 || resultsAt === t) samples.push(sample(game, info, t));
      if (resultsAt !== null && t - resultsAt > 0.5) break;
    }
  } catch (e) {
    void e; // errors are the error test's job
  } finally {
    try { game.destroy(); } catch { /* ignore */ }
    host.remove();
  }
  const last = [...samples].reverse().find((s) => s.score !== null);
  return { bot, samples, resultsAt, loseAt, finalScore: last?.score ?? null };
}

function sample(game: Gm, info: PlayInfo, t: number): PlaySample {
  const actors = game.actors as Act[];
  const counts = new Map<string, number>();
  for (const a of actors) { const base = a.name.replace(/\s+\d+$/, ''); counts.set(base, (counts.get(base) ?? 0) + 1); }
  let biggest = { name: '', count: 0 };
  for (const [name, count] of counts) if (count > biggest.count) biggest = { name, count };
  const p = info.playerName ? actors.find((a) => a.name === info.playerName) : null;
  const sv = info.scoreVar ? Number(game.vars.get(info.scoreVar) ?? 0) : null;
  return {
    t, scene: game.scene?.name ?? '',
    player: info.playerName ? (p && !p.dead ? { alive: true, visible: p.visible, onScreen: onScreen(game, p.position), y: p.position[1] } : { alive: false, visible: false, onScreen: false, y: 0 }) : null,
    score: sv !== null && Number.isFinite(sv) ? sv : null,
    actors: actors.length, biggest,
  };
}

/** Whether a world point is inside the camera's view (a little margin). */
function onScreen(game: Gm, p: [number, number, number]): boolean {
  const cam = game.cameraActor?.entity.camera;
  if (!cam) return true;
  const out = cam.worldToScreen(new pc.Vec3(p[0], p[1], p[2]));
  const r = game.app.graphicsDevice.clientRect;
  const w = r.width || W, h = r.height || H;
  if (cam.projection !== pc.PROJECTION_ORTHOGRAPHIC && !inFront(game, p)) return false;
  return out.x >= -w * 0.05 && out.x <= w * 1.05 && out.y >= -h * 0.05 && out.y <= h * 1.05;
}

/** Screen point of a random visible object that is not scenery (for taps), or null. */
function pickVisible(game: Gm): [number, number] | null {
  if (Math.random() < 0.5) return null;
  const cam = game.cameraActor?.entity.camera;
  if (!cam) return null;
  const list = (game.actors as Act[]).filter((a) => a.visible && !a.built.obj.camera && !a.built.obj.light && !a.built.obj.locked && a.built.obj.kind !== 'marker');
  if (!list.length) return null;
  const a = list[Math.floor(Math.random() * list.length)];
  const p = a.position;
  const out = cam.worldToScreen(new pc.Vec3(p[0], p[1], p[2]));
  const r = game.app.graphicsDevice.clientRect;
  const sx = r.width ? W / r.width : 1, sy = r.height ? H / r.height : 1;
  return cam.projection === pc.PROJECTION_ORTHOGRAPHIC || inFront(game, p) ? [out.x * sx, out.y * sy] : null;
}

/** A perspective camera only sees what is in front of it. */
function inFront(game: Gm, p: [number, number, number]): boolean {
  const e = game.cameraActor!.entity;
  const c = e.getPosition(), f = e.forward;
  return (p[0] - c.x) * f.x + (p[1] - c.y) * f.y + (p[2] - c.z) * f.z > 0;
}
