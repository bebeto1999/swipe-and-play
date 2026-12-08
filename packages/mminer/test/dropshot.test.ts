/**
 * Drop Shot: the project is a valid 3D badminton game built on the engine's court, mover,
 * projectile, player assist and animator built-ins with two coloured fire-on-press buttons and a
 * NOW! cue shown by Show when; the CPU serve runs on the real rule engine; the shot script and the
 * opponent script play headless against a stand-in engine.
 */
import { describe, expect, it } from 'vitest';
import { DROP_COLOR, dropShotProject, LONG_COLOR, MIX_SHOTS_SOURCE, SHOT_BUTTONS_SOURCE } from '../src/examples/dropshot';
import { RuleEngine, applyVarAction } from '../src/runtime/rules';
import { showWhenHolds } from '../src/runtime/overlays';
import type { Action, Rule } from '../src/core/schema';
import { EXAMPLES } from '../src/examples';
import { compileScript, instantiate } from '../src/runtime/scripts';
import type { Actor, GameApi } from '../src/runtime/api';
import type { Vec3 } from '../src/core/schema';

// ---------- the project ----------

describe('Drop Shot project', () => {
  const p = dropShotProject();
  const match = p.scenes.find((s) => s.name === 'Match')!;

  it('is a 3D game with a menu, the match and a result scene', () => {
    expect(p.mode).toBe('3d');
    expect(EXAMPLES.some((e) => e.id === 'dropshot' && e.mode === '3d')).toBe(true);
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Match', 'Result']);
    expect(p.scenes.find((s) => s.id === p.start)!.name).toBe('Menu');
  });

  it('reuses the badminton built-ins: court, mover, player assist, animator, projectile', () => {
    const refs = (name: string) => match.objects.find((o) => o.name === name)!.behaviours.map((b) => b.ref);
    expect(refs('Court')).toContain('court');
    expect(refs('Player')).toEqual(expect.arrayContaining(['mover', 'animator', 'playerAssist']));
    expect(refs('Opponent')).toEqual(expect.arrayContaining(['mover', 'animator']));
    expect(refs('Shuttle')).toContain('projectile');
    for (const n of ['Player', 'Opponent']) expect(match.objects.find((o) => o.name === n)!.character!.prop).toBe('racket');
    expect(match.objects.find((o) => o.name === 'Reach ring')!.behaviours[0].ref).toBe('follow');
  });

  it('has DROP and LONG buttons in their own colours that fire on press, set a variable and start the swing timer', () => {
    const hud = p.screens.find((s) => s.name === 'Match HUD')!;
    for (const [text, shot, color] of [['DROP', 'drop', DROP_COLOR], ['LONG', 'long', LONG_COLOR]]) {
      const b = hud.elements.find((e) => e.type === 'button' && e.text === text)!;
      expect(b.anchor).toBe('bottom');
      expect(b.fireOnPress).toBe(true);
      expect(b.color).toBe(color);
      expect(b.actions![0]).toMatchObject({ type: 'setVar', params: { name: 'shot', value: shot } });
      expect(b.actions![1]).toMatchObject({ type: 'startTimer', params: { name: 'swing' } });
    }
    expect(DROP_COLOR).not.toBe(LONG_COLOR);
  });

  it('shows the NOW! cue only while the shuttle can be hit (Show when, no text variable)', () => {
    const hud = p.screens.find((s) => s.name === 'Match HUD')!;
    const now = hud.elements.find((e) => e.text === 'NOW!')!;
    expect(now.showWhen).toEqual({ name: 'canHit', op: 'eq', value: true });
    expect(showWhenHolds(now.showWhen, () => false)).toBe(false);
    expect(showWhenHolds(now.showWhen, () => true)).toBe(true);
    expect(p.variables.some((v) => v.name === 'cue')).toBe(false);
  });

  it('serves, misses and scores with rules', () => {
    const names = match.rules.map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(['Your serve', 'Serve short', 'Serve long', 'CPU serve', 'Swung too early', 'Point for you', 'Point for CPU', 'Out behind the opponent', 'Out behind you', 'You win', 'CPU wins', 'Match over']));
    const short = match.rules.find((r) => r.name === 'Serve short')!;
    expect(short.then[0]).toMatchObject({ type: 'serve', params: { target: 'Shuttle', towards: 'drop-target' } });
    expect(match.rules.find((r) => r.name === 'Serve long')!.then[0].params.towards).toBe('long-target');
    expect(match.rules.find((r) => r.name === 'You win')!.when[0]).toMatchObject({ type: 'varCompare', params: { name: 'playerScore', op: 'gte', value: 11 } });
  });

  it('serves for the CPU with rules: walk to the spot, pick short or long, serve after a moment', () => {
    const vars = new Map<string, number | string | boolean>([['server', 'opponent'], ['winner', ''], ['phase', 'point'], ['cpuServe', 'long']]);
    const done: Action[] = [];
    let roll = 0;
    const engine = new RuleEngine({
      time: 0, find: () => null, matchActor: () => false, getVar: (n) => vars.get(n),
      runActions: (actions: Action[], _ctx, _rule: Rule) => {
        for (const a of actions) {
          done.push(a);
          if (a.type === 'setVar') vars.set(String(a.params.name), a.params.value);
          else applyVarAction(a, (n) => vars.get(n), (n, v) => vars.set(n, v), () => roll);
        }
      },
      log: () => undefined,
    }, match.rules);
    engine.start();   // "Start the match" runs; then hand the serve to the CPU
    vars.set('server', 'opponent');
    const serves: string[] = [];
    for (const r of [0.1, 0.5, 0.9]) {
      roll = r; done.length = 0; vars.set('phase', 'point');
      engine.event('timerDone', { timer: 'next' });
      expect(vars.get('phase')).toBe('cpu-serve');
      expect(done.map((a) => a.type)).toEqual(expect.arrayContaining(['moveTo', 'pickVar', 'startTimer']));
      engine.event('timerDone', { timer: 'serveDelay' });
      const serve = done.find((a) => a.type === 'serve')!;
      serves.push(String(serve.params.towards));
      expect(vars.get('phase')).toBe('rally');
    }
    // "short, short, long, long, long": 2 in 5 serves are short.
    expect(serves).toEqual(['cpu-short', 'cpu-long', 'cpu-long']);
  });

  it('keeps the opponent script inside the AI scope and the shot script within the engine API', () => {
    expect(p.scripts.find((s) => s.name === 'Mix drops and clears')!.from).toBe('ai');
    expect(compileScript({ source: SHOT_BUTTONS_SOURCE, from: 'ai', lang: 'js', name: 'Shot buttons' }).error).toBeUndefined();
  });
});

// ---------- a stand-in engine ----------

class FakeActor {
  pos: Vec3; vel: Vec3 = [0, 0, 0]; clip = ''; color = ''; shown = true; tags: string[] = [];
  home: Vec3; side: string;
  constructor(public name: string, at: Vec3, side = 'none') { this.pos = [...at] as Vec3; this.home = [...at] as Vec3; this.side = side; }
  get position(): Vec3 { return [...this.pos] as Vec3; }
  get x() { return this.pos[0]; } get y() { return this.pos[1]; } get z() { return this.pos[2]; }
  get velocity(): Vec3 { return [...this.vel] as Vec3; }
  get speed() { return Math.hypot(...this.vel); }
  setVelocity(x: number, y: number, z: number) { this.vel = [x, y, z]; }
  setPosition(x: number, y: number, z: number) { this.pos = [x, y, z]; }
  distanceTo(o: FakeActor) { return Math.hypot(o.x - this.x, o.y - this.y, o.z - this.z); }
  flatDistanceTo(p: FakeActor | Vec3) { const q = Array.isArray(p) ? p : p.position; return Math.hypot(q[0] - this.x, q[2] - this.z); }
  play(c: string) { this.clip = c; }
  setColor(c: string) { this.color = c; }
  show() { this.shown = true; } hide() { this.shown = false; }
}

class FakeShuttle extends FakeActor {
  inFlight = true; lastHitBy: unknown = null; hits = 0;
  shots: Array<{ target: Vec3; opts: { power?: number; arc?: number; miss?: number; by?: unknown } }> = [];
  serves: Array<{ from: unknown; towards: unknown }> = [];
  landing: Vec3 = [0, 0, 3];
  predictLanding() { return [...this.landing] as Vec3; }
  hitToward(target: Vec3, opts: { by?: unknown }) { this.shots.push({ target, opts }); this.lastHitBy = opts.by ?? null; this.hits++; this.vel = [0, 2, -8]; return true; }
  serve(from: unknown, towards: unknown) { this.serves.push({ from, towards }); this.inFlight = true; }
}

function world(chance: (p: number) => boolean = () => false, feedMode: 'play' | 'preview' | null = null) {
  const vars = new Map<string, number | string | boolean>([['phase', 'rally'], ['shot', ''], ['whiffed', false], ['perfect', false], ['late', false], ['canHit', false], ['rally', 0]]);
  const player = new FakeActor('Player', [0, 0, 4.6], 'player');
  const opponent = new FakeActor('Opponent', [0, 0, -3.8], 'opponent');
  const shuttle = new FakeShuttle('Shuttle', [0, 6, -1]);
  const ring = new FakeActor('Reach ring', [0, 0, 4.6]);
  const spot = new FakeActor('Landing spot', [0, 0, 0]);
  const texts: string[] = [];
  const runs: Vec3[] = [];
  let time = 0;
  const court = { isOnSide: (p: Vec3, side: string) => (side === 'player' ? p[2] > 0 : p[2] < 0) && Math.abs(p[0]) <= 3.05 && Math.abs(p[2]) <= 6.7 };
  const game = {
    get time() { return time; }, dt: 1 / 60,
    get: (n: string) => vars.get(n), set: (n: string, v: number | string | boolean) => { vars.set(n, v); },
    add: (n: string, d: number) => { const v = Number(vars.get(n) ?? 0) + d; vars.set(n, v); return v; },
    find: (n: string) => ({ 'Reach ring': ring, 'Landing spot': spot } as Record<string, FakeActor>)[n] ?? null,
    marker: () => null,
    Shuttle: shuttle, Player: player, Opponent: opponent, Court: court,
    chance, random: (a = 0, b = 1) => (a + b) / 2,
    sound() { /* quiet */ }, burst() { /* quiet */ }, shake() { /* quiet */ }, vibrate() { /* quiet */ },
    popText: (t: string) => { texts.push(t); },
    feed: { mode: feedMode },
  };
  (opponent as unknown as Record<string, unknown>).runTo = (p: Vec3) => runs.push(p);
  (opponent as unknown as Record<string, unknown>).walkTo = () => undefined;
  const make = (source: string, name: string, me: FakeActor) => {
    const c = compileScript({ source, from: 'ai', lang: 'js', name });
    expect(c.error).toBeUndefined();
    const inst = instantiate(me as unknown as Actor, game as unknown as GameApi, name, c.behaviours[0].def, {}, { id: 'b', kind: 'script', ref: 's', name, settings: {}, on: true });
    inst.start?.();
    return inst;
  };
  const step = (inst: ReturnType<typeof make>, seconds = 1 / 60) => { for (let t = 0; t < seconds - 1e-9; t += 1 / 60) { time += 1 / 60; inst.update?.(1 / 60); } };
  return { vars, player, opponent, shuttle, ring, spot, texts, runs, make, step, advance: (s: number) => { time += s; } };
}

/** The shuttle coming down toward the player, still out of reach. */
function incoming(w: ReturnType<typeof world>) {
  w.shuttle.lastHitBy = w.opponent; w.shuttle.inFlight = true;
  w.shuttle.setPosition(0.3, 4.5, 2.0); w.shuttle.vel = [0, -3, 4];
}
/** Brings the shuttle within reach of the player. */
function inReach(w: ReturnType<typeof world>) { w.shuttle.setPosition(0.3, 1.6, 3.9); }

describe('Shot buttons script, headless', () => {
  it('waits while the shuttle is out of reach, shows where it lands, then shows NOW! and lights the ring', () => {
    const w = world();
    const shot = w.make(SHOT_BUTTONS_SOURCE, 'Shot buttons', w.player);
    incoming(w);
    w.vars.set('shot', 'drop');
    w.step(shot);
    expect(w.shuttle.shots.length).toBe(0);
    expect(w.vars.get('canHit')).toBe(false);
    expect(w.spot.shown).toBe(true);
    w.vars.set('shot', ''); w.step(shot);
    inReach(w);
    w.step(shot);
    expect(w.vars.get('canHit')).toBe(true);
    expect(w.ring.color).toBe('#3DFF8B');
  });

  it('plays an armed DROP just over the net, away from the opponent', () => {
    const w = world();
    const shot = w.make(SHOT_BUTTONS_SOURCE, 'Shot buttons', w.player);
    w.opponent.setPosition(1.5, 0, -3);
    incoming(w); w.step(shot);
    w.vars.set('shot', 'drop'); w.step(shot);   // tapped early: armed before it is in reach
    inReach(w); w.step(shot);
    expect(w.shuttle.shots.length).toBe(1);
    const { target, opts } = w.shuttle.shots[0];
    expect(target[2]).toBeGreaterThan(-2.2); expect(target[2]).toBeLessThan(-0.8);
    expect(target[0]).toBeLessThan(0);           // opponent is on the right, so the drop goes left
    expect(opts.by).toBe(w.player);
    expect(w.vars.get('shot')).toBe('');
    expect(w.vars.get('rally')).toBe(1);
    expect(w.vars.get('perfect')).toBe(false);
    expect(w.player.clip).toBe('swing');
  });

  it('plays LONG to the back line, and a tap the moment it is in reach is Perfect', () => {
    const w = world();
    const shot = w.make(SHOT_BUTTONS_SOURCE, 'Shot buttons', w.player);
    incoming(w); w.step(shot);
    inReach(w); w.step(shot);
    w.vars.set('shot', 'long'); w.step(shot);
    const { target, opts } = w.shuttle.shots[0];
    expect(target[2]).toBeLessThan(-5.5);
    expect(opts.miss).toBe(0);
    expect(w.vars.get('perfect')).toBe(true);
    expect(w.texts).toContain('Perfect!');
  });

  it('calls a tap late in the reach time Late!', () => {
    const w = world();
    const shot = w.make(SHOT_BUTTONS_SOURCE, 'Shot buttons', w.player);
    incoming(w); w.step(shot);
    inReach(w); w.step(shot, 0.3);
    w.vars.set('shot', 'drop'); w.step(shot);
    expect(w.vars.get('late')).toBe(true);
    expect(w.texts).toContain('Late!');
  });

  it('does not hit after a miss, on its own shot, or on a shuttle flying away', () => {
    const w = world();
    const shot = w.make(SHOT_BUTTONS_SOURCE, 'Shot buttons', w.player);
    incoming(w); inReach(w);
    w.vars.set('whiffed', true); w.vars.set('shot', 'drop'); w.step(shot);
    expect(w.shuttle.shots.length).toBe(0);
    w.vars.set('whiffed', false); w.shuttle.vel = [0, 1, -6]; w.step(shot);   // just served by the player, moving away
    expect(w.shuttle.shots.length).toBe(0);
    w.shuttle.vel = [0, -3, 4]; w.shuttle.lastHitBy = w.player; w.step(shot);
    expect(w.shuttle.shots.length).toBe(0);
    w.vars.set('phase', 'serve'); w.shuttle.lastHitBy = w.opponent; w.step(shot);
    expect(w.shuttle.shots.length).toBe(0);
  });

  it('leaves a shuttle resting on the net tape to the engine (the projectile nudges it off)', () => {
    const w = world();
    const shot = w.make(SHOT_BUTTONS_SOURCE, 'Shot buttons', w.player);
    w.shuttle.setPosition(0, 1.64, 0); w.shuttle.vel = [0, 0, 0]; w.shuttle.lastHitBy = w.player;
    w.step(shot, 0.4);
    expect(w.shuttle.vel).toEqual([0, 0, 0]);
    expect(SHOT_BUTTONS_SOURCE).not.toMatch(/setVelocity/);
  });
});

describe('Mix drops and clears script, headless', () => {
  it('leaves its serve to the rules: no serving, running or hitting while the phase is cpu-serve', () => {
    const w = world();
    const ai = w.make(MIX_SHOTS_SOURCE, 'Mix drops and clears', w.opponent);
    w.vars.set('phase', 'cpu-serve');
    w.shuttle.lastHitBy = w.player; w.shuttle.landing = [0, 0, -3.8]; w.shuttle.setPosition(w.opponent.x, 1.5, w.opponent.z);
    w.step(ai, 1);
    expect(w.shuttle.serves.length).toBe(0);
    expect(w.shuttle.shots.length).toBe(0);
    expect(w.runs.length).toBe(0);
    expect(w.vars.get('phase')).toBe('cpu-serve');
  });

  it('reacts after a moment, runs to the landing spot and returns the shuttle', () => {
    const w = world();
    const ai = w.make(MIX_SHOTS_SOURCE, 'Mix drops and clears', w.opponent);
    w.shuttle.lastHitBy = w.player; w.shuttle.landing = [-1, 0, -5]; w.shuttle.setPosition(0, 4, 1);
    w.step(ai, 0.15);
    expect(w.runs.length).toBe(0);              // still reacting
    w.step(ai, 0.3);
    expect(w.runs.at(-1)).toEqual([-1, 0, -5]);
    w.shuttle.setPosition(w.opponent.x + 0.5, 1.5, w.opponent.z);
    w.step(ai);
    expect(w.shuttle.shots.length).toBe(1);
    expect(w.shuttle.shots[0].opts.by).toBe(w.opponent);
    expect(w.shuttle.shots[0].target[2]).toBeGreaterThan(0); // onto the player's half
    expect(w.vars.get('rally')).toBe(1);
  });

  it('drops when the player is at the back and clears when the player is at the net', () => {
    for (const [pz, wantDrop] of [[5.5, true], [2, false]] as const) {
      const w = world((p) => p >= 0.6);       // only likely things happen
      const ai = w.make(MIX_SHOTS_SOURCE, 'Mix drops and clears', w.opponent);
      w.player.setPosition(0, 0, pz);
      w.shuttle.lastHitBy = w.player; w.shuttle.landing = [0, 0, -5.8]; w.shuttle.setPosition(0, 4, 1);
      w.step(ai, 0.5);
      w.shuttle.setPosition(w.opponent.x, 1.6, w.opponent.z + 0.4);
      w.step(ai);
      const z = w.shuttle.shots[0].target[2];
      expect(wantDrop ? z < 2.5 : z > 5).toBe(true);
    }
  });

  it('smashes a shot that lands where it already stands', () => {
    const w = world();
    const ai = w.make(MIX_SHOTS_SOURCE, 'Mix drops and clears', w.opponent);
    w.shuttle.lastHitBy = w.player; w.shuttle.landing = [0.4, 0, -3.5]; w.shuttle.setPosition(0, 4, 1);
    w.step(ai, 0.5);
    w.shuttle.setPosition(w.opponent.x, 1.5, w.opponent.z);
    w.step(ai);
    expect(w.shuttle.shots[0].opts.power).toBeGreaterThan(1.2);
    expect(w.texts).toContain('SMASH!');
  });

  it('lets a shuttle go that will land out, and walks back between rallies', () => {
    const w = world();
    const ai = w.make(MIX_SHOTS_SOURCE, 'Mix drops and clears', w.opponent);
    w.shuttle.lastHitBy = w.player; w.shuttle.landing = [0, 0, -8]; w.shuttle.setPosition(0, 4, -2);
    w.step(ai, 1);
    expect(w.runs.length).toBe(0);
    expect(w.shuttle.shots.length).toBe(0);
  });
});

describe('Drop Shot in a game feed', () => {
  it('the preview card serves by itself after a moment', () => {
    const w = world(() => false, 'preview');
    const shot = w.make(SHOT_BUTTONS_SOURCE, 'Shot buttons', w.player);
    w.vars.set('phase', 'serve');
    w.step(shot, 0.5);
    expect(w.vars.get('shot')).toBe('');
    w.step(shot, 0.4);
    expect(w.vars.get('shot')).toBe('long');     // the rules serve it
  });

  it('the preview card plays its own shots as the shuttle comes into reach: a drop on a deep opponent, a clear on one at the net', () => {
    const w = world(() => false, 'preview');
    const shot = w.make(SHOT_BUTTONS_SOURCE, 'Shot buttons', w.player);
    w.opponent.setPosition(1.2, 0, -5);
    incoming(w); w.step(shot);
    expect(w.shuttle.shots.length).toBe(0);
    inReach(w); w.step(shot, 0.3);
    expect(w.shuttle.shots.length).toBe(1);
    expect(w.shuttle.shots[0].target[2]).toBeGreaterThan(-2.2);   // a drop
    expect(w.vars.get('rally')).toBe(1);
    const v = world(() => false, 'preview');
    const s2 = v.make(SHOT_BUTTONS_SOURCE, 'Shot buttons', v.player);
    v.opponent.setPosition(0, 0, -2);
    incoming(v); v.step(s2); inReach(v); v.step(s2, 0.3);
    expect(v.shuttle.shots[0].target[2]).toBeLessThan(-5.5);     // a clear
  });

  it('a feed run plays only the buttons the player presses, as before', () => {
    const w = world(() => false, 'play');
    const shot = w.make(SHOT_BUTTONS_SOURCE, 'Shot buttons', w.player);
    incoming(w); w.step(shot); inReach(w); w.step(shot, 0.5);
    expect(w.shuttle.shots.length).toBe(0);
    w.vars.set('phase', 'serve'); w.step(shot, 2);
    expect(w.vars.get('shot')).toBe('');
  });

  it('the match goes to the Result scene outside a feed; in a feed its end is the run\'s end, with your points', () => {
    const p = dropShotProject();
    const match = p.scenes.find((s) => s.name === 'Match')!;
    expect(match.rules.find((r) => r.name === 'Match over')!.when).toContainEqual({ type: 'varCompare', params: { name: 'feedMode', op: 'eq', value: '' } });
    const end = match.rules.find((r) => r.name === 'Match over in a feed')!;
    expect(end.when).toContainEqual({ type: 'varCompare', params: { name: 'feedMode', op: 'ne', value: '' } });
    expect(end.then).toEqual([expect.objectContaining({ type: 'endRun', params: { score: 'playerScore' } })]);
  });

  it('the gallery example carries its feed setup: straight into the match, its own demo, your points', () => {
    const p = EXAMPLES.find((e) => e.id === 'dropshot')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Match' }, preview: { scene: 'Match', autoplay: 'none' }, score: 'playerScore' });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
