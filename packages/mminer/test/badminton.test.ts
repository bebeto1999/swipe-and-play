/**
 * Shuttle Rush in a game feed: a vertical swipe belongs to the feed, so the Feed swing script hits on
 * a tap there, and the preview card plays itself; the match is the run (End the run with your points);
 * outside a feed nothing changes (the swipe rule swings, the match goes to the Results scene).
 */
import { describe, expect, it } from 'vitest';
import { FEED_SWING_SOURCE, badmintonProject } from '../src/examples/badminton';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

function start(mode: 'play' | 'preview' | null) {
  const f = fakeGame({ winner: '', rally: 0 });
  f.feed.mode = mode;
  const hits: number[][] = [];
  const shuttle = Object.assign(new FakeActor('Shuttle', [0.5, 1.2, 4]), {
    inFlight: true, velocity: [0, -1, 6],
    hitToward(p: number[]) { hits.push(p); return true; },
  });
  const opponent = new FakeActor('Opponent', [1.5, 0, -4.6]);
  f.named.set('Shuttle', shuttle); f.named.set('Opponent', opponent);
  const player = new FakeActor('Player', [0, 0, 4.6]);
  const s = runScript(FEED_SWING_SOURCE, 'Feed swing', f, player, { reach: 2.4 });
  s.start();
  return { f, s, shuttle, player, hits };
}

describe('Shuttle Rush in a game feed', () => {
  it('the preview card plays itself: an incoming shuttle within reach is hit deep to the corner away from the opponent', () => {
    const g = start('preview');
    g.s.update(1 / 60);
    expect(g.hits).toHaveLength(1);
    const [x, , z] = g.hits[0];
    expect(x).toBeLessThan(0);                 // the opponent is on the right: away from him
    expect(z).toBeLessThan(-3.5);              // deep on the far half
    expect(g.f.vars.get('rally')).toBe(1);
    expect(g.player.clip).toBe('swing');
    // A shuttle going away, or out of reach, is left alone; taps on the card do nothing.
    const h = start('preview');
    h.shuttle.velocity = [0, 0, -6];
    h.s.update(1 / 60);
    h.shuttle.velocity = [0, 0, 6]; h.shuttle.setPosition(3, 1, 0.5);
    h.s.update(1 / 60);
    h.s.on('tapAnywhere', null);
    expect(h.hits).toHaveLength(0);
  });

  it('in a feed run a tap swings when the shuttle is within reach, and only then', () => {
    const g = start('play');
    g.s.update(1 / 60);
    expect(g.hits).toHaveLength(0);            // no swing without a tap
    g.shuttle.setPosition(0, 1, 8);
    g.s.on('tapAnywhere', null);
    expect(g.hits).toHaveLength(0);            // too far
    g.shuttle.setPosition(0.6, 1.1, 4.2);
    g.s.on('tapAnywhere', null);
    expect(g.hits).toHaveLength(1);
    g.f.vars.set('winner', 'You');
    g.s.on('tapAnywhere', null);
    expect(g.hits).toHaveLength(1);            // the match is over
  });

  it('does nothing outside a feed', () => {
    const g = start(null);
    g.s.update(1 / 60);
    g.s.on('tapAnywhere', null);
    expect(g.hits).toHaveLength(0);
  });

  it('the match rules: the swipe swings and the match goes to Results outside a feed; in a feed the match end is the run\'s end', () => {
    const p = badmintonProject();
    const match = p.scenes.find((s) => s.name === 'Match')!;
    const byName = (n: string) => match.rules.find((r) => r.name === n)!;
    const outside = { type: 'varCompare', params: { name: 'feedMode', op: 'eq', value: '' } };
    expect(byName('Swing').when).toContainEqual(outside);
    expect(byName('Match over').when).toContainEqual(outside);
    const feedEnd = byName('Match over in a feed');
    expect(feedEnd.when).toContainEqual({ type: 'varCompare', params: { name: 'feedMode', op: 'ne', value: '' } });
    expect(feedEnd.then).toEqual([{ type: 'endRun', params: { score: 'playerScore' } }]);
    const player = match.objects.find((o) => o.name === 'Player')!;
    expect(player.behaviours.some((b) => b.name === 'Feed swing')).toBe(true);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });

  it('the gallery example carries its feed setup: straight into the match, its own demo, your points', () => {
    const p = EXAMPLES.find((e) => e.id === 'badminton')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Match' }, preview: { scene: 'Match', autoplay: 'none' }, score: 'playerScore' });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
