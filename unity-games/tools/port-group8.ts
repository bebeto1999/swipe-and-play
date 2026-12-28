/**
 * Plays the OLD Snake Arena and Hoop Flick (the sources the first versions were made of) and writes every step down, so that a port of their rules can be played beside them with the same input.
 * npx vite-node unity-games/tools/port-group8.ts -- <file to write>
 * Doubles. Snake: runs; per run round, frames; per frame dt, wanted heading (NaN none), boost, then 12 numbers of the state. Hoop: runs; per run stage, steps; per step throw?, dx, dy, speed, then 9 numbers.
 */
import fs from 'node:fs';
import { SNAKE_SOURCE } from '../../packages/mminer/src/examples/arcade/snakearena';
import { HOOP_CORE } from '../../packages/mminer/src/examples/sports/hoopflick';
import { FakeActor, fakeGame, runScript } from '../../packages/mminer/test/helpers/fake-game';

const file = process.argv.slice(2).filter((a) => a !== '--')[0]; if (!file) throw new Error('port-group8.ts -- <file to write>');
const out: number[] = [], rnd = (s: number) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const styles = ['clever', 'wobbly', 'boosts', 'roams'] as const, dts = ['60', '30', '120', 'jitter'];
out.push(32);
for (let q = 0; q < 32; q++) {
  const level = (q % 8) + 1, style = styles[(q >> 1) % 4]!, R = rnd(q * 7919 + 5), f = fakeGame({ level, progress: '{}' }); f.feed.mode = 'play' as never;
  for (const n of ['Boost pad', 'Boost pad icon']) f.named.set(n, new FakeActor(n));
  const s = runScript(SNAKE_SOURCE, 'Snake arena', f, new FakeActor('Arena'), { level: 0 }); s.start(); const st: any = s.state, head = out.length; out.push(level, 0);
  let n = 0, wait = 0, a = 0, boost = false, t = 0, held = false;
  while (!st.over && t < 100) {
    const dt = dts[(q >> 2) % 4] === 'jitter' ? 0.004 + R() * 0.045 : 1 / Number(dts[(q >> 2) % 4]); t += dt; let want = NaN;
    if ((wait -= dt) <= 0) {
      wait = 0.1 + R() * 0.2; st.core.bodyAt(0, 0, 0.1, st.me); const d = style === 'roams' ? { ang: R() * 6.28, boost: R() < 0.3 } : styleSteer(st, style, R); a = d.ang; boost = d.boost;
      /* The finger gives the heading; what the old game makes of the pixels is what we write down. */
      s.on(held ? 'fingerMove' : 'fingerDown', { x: 195 + Math.cos(a) * 120, y: 422 - Math.sin(a) * 120, finger: 0, fingers: 1 }); held = true; if (boost) st.fingers[1] = 'boost'; else delete st.fingers[1];
    }
    if (st.steerAt) want = Math.atan2(422 - st.steerAt[1], st.steerAt[0] - 195);
    f.advance(dt); s.update(dt); const sum = (g: (o: any) => number) => st.snakes.reduce((x: number, o: any, i: number) => x + (o.alive ? g(o) : 0) * (i + 1), 0), on = st.orbs.filter((o: any) => o.on), m = st.me;
    out.push(dt, want, boost ? 1 : 0, m.x, m.y, m.ang, m.mass, sum((o) => o.x), sum((o) => o.y), sum((o) => o.mass), on.length, on.reduce((x: number, o: any) => x + o.x, 0), on.reduce((x: number, o: any) => x + o.v, 0), st.kills, st.over ? (st.won ? 2 : 1) : 0); n++;
  }
  out[head + 1] = n;
}
/* The rivals' own way of steering costs random numbers when it thinks about a dash; for "me" it costs none. */
function styleSteer(st: any, style: string, R: () => number) { const d = st.core.steer(st.me, style === 'clever' ? 1 : 0.4); return { ang: d.ang + (style === 'wobbly' ? (R() - 0.5) * 0.9 : 0), boost: style === 'boosts' ? true : d.boost }; }
const C: any = new Function(`${HOOP_CORE}; return { newRound, throwBall, stepRound, botFlick };`)();
out.push(24);
for (let q = 0; q < 24; q++) {
  const stage = (q % 6) + 1, R = rnd(q * 104729 + 11), st = C.newRound(stage), head = out.length, err = [0.01, 0.05, 0.12, 0.25][q >> 2 & 3]!; out.push(stage, 0); let n = 0, next = 0.3;
  while (!st.over) {
    let th = 0, dx = 0, dy = 0, sp = 0; if (st.t >= next) { next = st.t + 0.2 + R() * 1.2; const f = C.botFlick(st, (R() - 0.5) * 2 * err); if (f) { th = 1; dx = f.dx + (R() - 0.5) * err; dy = f.dy; sp = f.speed; C.throwBall(st, { dx, dy, speed: sp }); } }
    C.stepRound(st); st.events.length = 0; const S = (k: number) => st.balls.reduce((x: number, b: any) => x + b.p[k] * b.id, 0); out.push(th, dx, dy, sp, S(0), S(1), S(2), st.score, st.makes, st.streak, st.swishes, st.balls.length, st.over ? 1 : 0); n++;
  }
  out[head + 1] = n;
}
fs.writeFileSync(file, Buffer.from(new Float64Array(out).buffer)); console.log(file, (out.length * 8 / 1e6).toFixed(1), 'MB');
