/**
 * Plays Arrow Hero's OLD rules (the source the live game is made of) and writes down every frame, so that `check=Port` in Unity can play the new ones with the same input beside them.
 * npx vite-node unity-games/tools/port-arrow.ts -- <file to write>
 * The file is doubles: how many runs; per run chapter, rooms, endless health, frames; per frame dt, walk x, walk z, pick (-1 none), then 24 numbers of the state after it.
 */
import fs from 'node:fs';
import { ARROW_RUN_SOURCE } from '../../packages/mminer/src/examples/action/arrowhero';

const make = new Function('behaviour', `${ARROW_RUN_SOURCE}\nreturn { newRun, stepRun, chooseSkill, demoStep, botChoice, rng };`);
const G = make(() => {});
const out: number[] = [];
const STATES = ['enter', 'fight', 'cleared', 'pick', 'door'], MODES = ['walk', 'aim', 'charge', 'cast', 'ringTell'];
const styles = ['demo', 'wobbly', 'roams', 'stands'] as const;
const runs: { ci: number; rooms: number; god: boolean; style: (typeof styles)[number]; dt: string; seed: number }[] = [];
const dts = ['60', '30', '120', 'jitter'];
for (let ci = 0; ci < 3; ci++) for (let k = 0; k < 12; k++) runs.push({ ci, rooms: k % 4 === 3 ? 5 : 10, god: k < 6, style: k < 6 ? styles[k % 2]! : styles[(k - 6) % 4]!, dt: dts[k % 4]!, seed: 100 + ci * 20 + k });
out.push(runs.length);
let far = 0;
for (const r of runs) {
  const st = G.newRun(r.ci), R = G.rng(r.seed * 7919), self: Record<string, unknown> = {};
  st.rooms = r.rooms;
  const head = out.length; out.push(r.ci, r.rooms, r.god ? 1 : 0, 0);
  let n = 0, t = 0, dir = 0, turn = 0, wait = 0, nudge = 0, nx = 0, nz = 0; st.events.length = 0;
  while (!st.over && t < 420) {
    const dt = r.dt === 'jitter' ? 0.004 + R() * 0.06 : 1 / Number(r.dt); t += dt;
    if (r.god) st.hero.hp = st.hero.maxHp;
    let pick = -1;
    if (st.state === 'pick') { wait += dt; if (wait > 0.4) { pick = r.style === 'demo' ? G.botChoice(st) : Math.floor(R() * st.choices.length); wait = 0; G.chooseSkill(st, pick); } }
    let inp: { x: number; z: number } | null = null;
    if (r.style === 'demo' || r.style === 'wobbly' || st.state === 'door') inp = G.demoStep(self, st, dt);
    if (r.style === 'wobbly') { nudge -= dt; if (nudge < 0) { nudge = 0.2 + R(); const a = R() * 6.28, k = R() < 0.4 ? R() : 0; nx = Math.sin(a) * k; nz = Math.cos(a) * k; } if (nx || nz) inp = { x: (inp ? inp.x * 0.6 : 0) + nx, z: (inp ? inp.z * 0.6 : 0) + nz }; }
    if (r.style === 'roams' && st.state !== 'door') { turn -= dt; if (turn < 0) { turn = 0.3 + R(); dir = R() < 0.35 ? -1 : R() * 6.28; } inp = dir < 0 ? null : { x: Math.sin(dir), z: Math.cos(dir) }; }
    G.stepRun(st, dt, inp); st.events.length = 0; st.gone.length = 0;
    const h = st.hero, sum = (l: any[], f: (o: any, i: number) => number) => l.reduce((a, o, i) => a + f(o, i), 0);
    out.push(dt, inp ? inp.x : 0, inp ? inp.z : 0, pick, h.x, h.z, h.hp, h.maxHp, h.face, h.cd, h.inv, STATES.indexOf(st.state), st.room, st.kills, st.shots, st.over ? 1 : 0, st.won ? 1 : 0,
      st.foes.length, sum(st.foes, (o, i) => o.x * (i + 1)), sum(st.foes, (o, i) => o.z * (i + 1)), sum(st.foes, (o) => o.hp), sum(st.foes, (o) => o.modeT), sum(st.foes, (o, i) => MODES.indexOf(o.mode) * (i + 1)),
      st.arrows.length, sum(st.arrows, (o, i) => o.x * (i + 1)), sum(st.arrows, (o, i) => o.z * (i + 1)), st.orbs.length, sum(st.orbs, (o, i) => (o.x + 2 * o.z) * (i + 1)));
    n++;
  }
  out[head + 3] = n; far = Math.max(far, st.room);
  console.log(`chapter ${r.ci + 1} ${r.style} ${r.dt}${r.god ? ' endless health' : ''}: ${n} frames, ${t.toFixed(0)} s, room ${st.room} of ${r.rooms}, ${st.kills} beaten, ${st.won ? 'won' : st.over ? 'fallen' : 'time up'}, skills ${Object.values(st.skills).join('')}`);
}
const file = process.argv.slice(2).filter((a) => a !== '--')[0]; if (!file) throw new Error('port-arrow.ts -- <file to write>'); fs.writeFileSync(file, Buffer.from(new Float64Array(out).buffer)); console.log(file, (out.length * 8 / 1e6).toFixed(1), 'MB');
