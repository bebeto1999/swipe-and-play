/**
 * Sky Runner in a game feed (Swipe & Play): the run's rules in feed mode only (a spike ends the run with
 * End the run instead of the Results scene; the saved best stays out of a feed), the preview's own
 * jumping rules played against a small stand-in of the run (gravity, the jump, the scrolling spikes and
 * the speed-ups), and the gallery example's feed setup. The plain game's own checks are in examples.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { LOOP_AT, LOOP_TO, RUN_SPEED, runnerProject } from '../src/examples/runner';
import { RuleEngine, compareValues, type RuleHost } from '../src/runtime/rules';
import { showWhenHolds } from '../src/runtime/overlays';
import type { Action, Rule, SceneObject } from '../src/core/schema';
import type { Actor } from '../src/runtime/api';

const p = runnerProject();
const run = p.scenes.find((s) => s.name === 'Run')!;
const rule = (name: string) => run.rules.find((r) => r.name === name)!;
/** Whether a rule's feedMode conditions hold in this mode ('' outside a feed). */
const holds = (name: string, feedMode: string) => rule(name).when.filter((c) => c.type === 'varCompare' && c.params.name === 'feedMode').every((c) => compareValues(feedMode, String(c.params.op), c.params.value as string));

// ---------- a small stand-in of the run: the player's jump and the scrolling spikes ----------

interface Body { name: string; obj: SceneObject; x: number; y: number; vx: number; vy: number; half: [number, number] }

function standIn(feedMode: 'preview' | 'play' | '') {
  const gravity = run.gravity ?? 18;
  const objOf = (n: string) => run.objects.find((o) => o.name === n)!;
  const bodyOf = (n: string): Body => {
    const o = objOf(n);
    const size = (o.physics?.size ?? [0.5, 0.5, 0.5]) as number[];
    return { name: n, obj: o, x: o.position[0], y: o.position[1], vx: 0, vy: 0, half: [size[0], size[1]] };
  };
  const player = bodyOf('Player');
  // The grass slabs' top is the floor at y = 0: the player stands on it.
  const slab = objOf('Ground 1');
  const groundY = slab.position[1] + slab.scale[1] / 2 + player.half[1];
  player.y = groundY;
  const power = Number(objOf('Player').behaviours.find((b) => b.ref === 'tapJump')!.settings.power);
  const spikes = ['Spike 1', 'Spike 2', 'Spike 3'].map(bodyOf);
  for (const s of spikes) s.vx = RUN_SPEED;
  const vars = new Map<string, number | string | boolean>([['feedMode', feedMode], ['score', 0], ['speed', 1], ['bestScore', 0]]);
  let time = 0, jumps = 0, hits = 0, overs = 0, paused = false;
  let timers: Array<{ name: string; at: number }> = [];
  const grounded = () => player.y <= groundY + 1e-6 && player.vy <= 0;
  const actor = (b: Body) => ({ name: b.name, get x() { return b.x; }, get y() { return b.y; }, distanceTo: (o: { x: number; y: number }) => Math.hypot(o.x - b.x, o.y - b.y) }) as unknown as Actor;
  const actors = new Map<string, Actor>([[player.name, actor(player)], ...spikes.map((s) => [s.name, actor(s)] as [string, Actor])]);
  const host: RuleHost = {
    get time() { return time; },
    find: (ref) => actors.get(ref) ?? null,
    matchActor: (ref, a) => !!a && (ref === (a as unknown as { name: string }).name || (ref === 'tag:spike' && /^Spike/.test((a as unknown as { name: string }).name))),
    getVar: (n) => vars.get(n),
    random: () => 0.5,
    runActions(actions: Action[]) {
      for (const a of actions) {
        const pr = a.params;
        if (a.type === 'callScript' && pr.target === 'Player' && pr.method === 'jump') { if (grounded()) { player.vy = power; jumps++; } }
        else if (a.type === 'setVar') vars.set(String(pr.name), pr.value as number);
        else if (a.type === 'addVar') vars.set(String(pr.name), Number(vars.get(String(pr.name)) ?? 0) + Number(pr.value));
        else if (a.type === 'startTimer') timers = timers.filter((t) => t.name !== pr.name).concat({ name: String(pr.name), at: time + Number(pr.seconds) });
        else if (a.type === 'setSpeedScale' && pr.target === 'tag:spike') for (const s of spikes) s.vx *= Number(pr.factor);
        else if (a.type === 'endRun') overs++;
        else if (a.type === 'pause') paused = true;
      }
    },
    log() { /* quiet */ },
  };
  const engine = new RuleEngine(host, run.rules as Rule[]);
  engine.start();
  const dt = 1 / 60;
  const step = () => {
    if (paused) return;
    time += dt;
    for (const t of timers.filter((x) => x.at <= time)) { timers = timers.filter((x) => x !== t); engine.event('timerDone', { timer: t.name }); }
    player.vy -= gravity * dt; player.y += player.vy * dt;
    if (player.y < groundY) { player.y = groundY; player.vy = 0; }
    for (const s of spikes) {
      s.x += s.vx * dt;
      if (s.x < LOOP_AT) s.x = LOOP_TO;
      const touching = Math.abs(s.x - player.x) < s.half[0] + player.half[0] && Math.abs(s.y - player.y) < s.half[1] + player.half[1];
      if (touching && !(s as Body & { inside?: boolean }).inside) { hits++; engine.event('enter', { a: actors.get('Player')!, b: actors.get(s.name)! }); }
      (s as Body & { inside?: boolean }).inside = touching;
    }
    engine.update();
  };
  return { step, get time() { return time; }, get jumps() { return jumps; }, get hits() { return hits; }, get overs() { return overs; }, get paused() { return paused; } };
}

describe('Sky Runner in a game feed', () => {
  it('a spike ends the run with End the run in a feed, and goes to the Results scene outside one', () => {
    const feedRule = rule('Hit a spike in a feed');
    expect(feedRule.then.find((a) => a.type === 'endRun')?.params).toEqual({ score: 'score' });
    expect(feedRule.then.some((a) => a.type === 'goToScene' || a.type === 'save')).toBe(false);
    for (const mode of ['play', 'preview']) { expect(holds('Hit a spike in a feed', mode)).toBe(true); expect(holds('Hit a spike', mode)).toBe(false); }
    expect(holds('Hit a spike', '')).toBe(true); expect(holds('Hit a spike in a feed', '')).toBe(false);
    expect(rule('Hit a spike').then.find((a) => a.type === 'goToScene')?.params.scene).toBe('Results');
  });

  it('the saved best stays out of a feed', () => {
    const hud = p.screens.find((s) => s.name === 'Run HUD')!;
    const best = hud.elements.find((e) => e.text === 'Best {bestScore}')!;
    const vars = (mode: string) => (n: string) => (n === 'feedMode' ? mode : undefined);
    expect(showWhenHolds(best.showWhen, vars(''))).toBe(true);
    expect(showWhenHolds(best.showWhen, vars('play'))).toBe(false);
    expect(showWhenHolds(best.showWhen, vars('preview'))).toBe(false);
  });

  it('the preview jumps the spikes by itself for over 25 s (with the speed-ups), then ends and starts again', () => {
    const sim = standIn('preview');
    while (sim.time < 28 && !sim.hits) sim.step();
    expect(sim.hits).toBe(0);
    expect(sim.jumps).toBeGreaterThanOrEqual(15);
    // Faster and faster: sooner or later a spike wins, which ends the demo (the feed starts it again).
    while (sim.time < 300 && !sim.hits) sim.step();
    expect(sim.overs).toBe(1);
    expect(sim.paused).toBe(true);
  });

  it('feed play: nobody jumps for you; the first spike ends the run', () => {
    const sim = standIn('play');
    while (sim.time < 10 && !sim.hits) sim.step();
    expect(sim.jumps).toBe(0);
    expect(sim.hits).toBe(1);
    expect(sim.overs).toBe(1);
  });

  it('outside a feed nothing of the feed runs (the plain game is unchanged)', () => {
    const sim = standIn('');
    while (sim.time < 10 && !sim.hits) sim.step();
    expect(sim.jumps).toBe(0);
    expect(sim.overs).toBe(0);
    for (let i = 1; i <= 3; i++) expect(holds(`Preview jump (Spike ${i})`, '')).toBe(false);
  });

  it('the gallery example carries its feed setup', () => {
    const q = EXAMPLES.find((e) => e.id === 'runner')!.make();
    const feed = q.settings.feed!;
    expect(feed.play).toEqual({ scene: 'Run' });
    expect(feed.preview).toEqual({ scene: 'Run', autoplay: 'none' });
    expect(feed.results).toBeUndefined();
    expect(feed.score).toBe('score');
    expect(feed.verticalInput).toBeUndefined();
    expect(q.scenes.some((s) => s.name === 'Run')).toBe(true);
    expect(feed.palette).toHaveLength(6);
  });
});
