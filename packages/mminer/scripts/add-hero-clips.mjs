/**
 * Adds procedural Walk and Run clips to the rigged hero (media/library/pack/hero-rigged.glb), next to
 * the Idle clip that came from rigging. Each pose is a rotation about a world axis (side axis for
 * legs, forward axis to lower the T-pose arms) turned into the bone's own frame, so it works on any
 * humanoid skeleton with these bone names. Run after optimize-models: node scripts/add-hero-clips.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = process.argv[2] ?? 'media/library/pack/hero-rigged.glb';
const pad4 = (n) => (n + 3) & ~3;

// ---- quaternions [x, y, z, w] ----
const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const conj = (q) => [-q[0], -q[1], -q[2], q[3]];
const axisAngle = (ax, deg) => { const r = (deg * Math.PI) / 360, s = Math.sin(r), l = Math.hypot(...ax) || 1; return [(ax[0] / l) * s, (ax[1] / l) * s, (ax[2] / l) * s, Math.cos(r)]; };
const rotate = (q, v) => { const p = mul(mul(q, [...v, 0]), conj(q)); return [p[0], p[1], p[2]]; };
const norm = (q) => { const l = Math.hypot(...q); return q.map((x) => x / l); };

const glb = readFileSync(FILE);
const jsonLen = glb.readUInt32LE(12);
const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'));
const binLen = glb.readUInt32LE(20 + jsonLen);
let bin = glb.subarray(20 + jsonLen + 8, 20 + jsonLen + 8 + binLen);

json.animations = (json.animations ?? []).filter((a) => !/walk|run/i.test(a.name));

const nodes = json.nodes;
const parent = new Map();
nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)));
const byName = new Map(nodes.map((n, i) => [n.name, i]));
const restQ = (i) => nodes[i].rotation ?? [0, 0, 0, 1];
const worldQ = (i) => { let q = restQ(i); let p = parent.get(i); while (p !== undefined) { q = mul(restQ(p), q); p = parent.get(p); } return q; };
const worldScale = (i) => { let s = 1; let p = i; while (p !== undefined) { s *= nodes[p].scale?.[1] ?? 1; p = parent.get(p); } return s; };

// World axes of the character: up = Y; forward = +Z (front of the head); side = X (character's left).
const UP = [0, 1, 0], FWD = [0, 0, 1], SIDE = [1, 0, 0];

/** Local rotation of bone i after rotating it in world space by R (rest pose of the parent). */
function posed(i, R) {
  const p = parent.get(i);
  const Wp = p === undefined ? [0, 0, 0, 1] : worldQ(p);
  return norm(mul(mul(mul(conj(Wp), R), Wp), restQ(i)));
}
const rot = (ax, deg) => axisAngle(ax, deg);

function pose(t, k) {
  // t in [0,1): one full stride. k: 0 = walk, 1 = run.
  const a = 2 * Math.PI * t;
  const lerp = (w, r) => w + (r - w) * k;
  const legSwing = lerp(26, 48), knee = lerp(38, 95), armSwing = lerp(22, 50), armDown = lerp(72, 62), elbow = lerp(12, 70);
  const out = {};
  const sL = Math.sin(a), sR = Math.sin(a + Math.PI);
  // Thighs swing about the side axis (negative = forward), knees bend while the leg travels back up.
  out.LeftUpLeg = rot(SIDE, -legSwing * sL);
  out.RightUpLeg = rot(SIDE, -legSwing * sR);
  out.LeftLeg = rot(SIDE, knee * Math.max(0, Math.sin(a - 1.2)) + 4);
  out.RightLeg = rot(SIDE, knee * Math.max(0, Math.sin(a + Math.PI - 1.2)) + 4);
  out.LeftFoot = rot(SIDE, -10 * Math.sin(a - 0.6));
  out.RightFoot = rot(SIDE, -10 * Math.sin(a + Math.PI - 0.6));
  // Arms: lower from the T-pose about the forward axis, then swing opposite to the legs.
  out.LeftArm = mul(rot(SIDE, armSwing * sL), rot(FWD, -armDown));
  out.RightArm = mul(rot(SIDE, armSwing * sR), rot(FWD, armDown));
  out.LeftForeArm = rot(UP, -elbow);
  out.RightForeArm = rot(UP, elbow);
  // Body: lean into the run, counter-twist the chest.
  out.Spine = mul(rot(SIDE, lerp(3, 12)), rot(UP, -lerp(6, 10) * sL));
  out.Head = rot(SIDE, -lerp(2, 8));
  return out;
}

function clip(name, seconds, k) {
  const N = 24, times = [], rotations = new Map(), hips = [];
  const hipsIdx = byName.get('Hips');
  const hipsRest = nodes[hipsIdx].translation ?? [0, 0, 0];
  const pScale = worldScale(parent.get(hipsIdx));
  const upInParent = rotate(conj(worldQ(parent.get(hipsIdx))), UP);
  const animated = json.skins[0].joints;
  for (let f = 0; f <= N; f++) {
    const t = (f % N) / N;
    times.push((f / N) * seconds);
    const ps = pose(t, k);
    for (const j of animated) {
      const nm = nodes[j].name;
      const q = ps[nm] ? posed(j, ps[nm]) : restQ(j);
      if (!rotations.has(j)) rotations.set(j, []);
      rotations.get(j).push(...q);
    }
    const bob = ((k ? 0.05 : 0.025) * Math.abs(Math.cos(2 * Math.PI * t))) / pScale - (k ? 0.04 : 0.01) / pScale;
    hips.push(hipsRest[0] + upInParent[0] * bob, hipsRest[1] + upInParent[1] * bob, hipsRest[2] + upInParent[2] * bob);
  }
  return { name, times, rotations, hips, hipsIdx };
}

// ---- write accessors ----
const extra = [];
let offset = bin.length;
function addAccessor(floats, type, minmax) {
  const start = pad4(offset);
  if (start > offset) extra.push(Buffer.alloc(start - offset));
  const buf = Buffer.from(new Float32Array(floats).buffer);
  extra.push(buf);
  json.bufferViews.push({ buffer: 0, byteOffset: start, byteLength: buf.length });
  offset = start + buf.length;
  const comps = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
  const acc = { bufferView: json.bufferViews.length - 1, componentType: 5126, count: floats.length / comps, type };
  if (minmax) { acc.min = [Math.min(...floats)]; acc.max = [Math.max(...floats)]; }
  json.accessors.push(acc);
  return json.accessors.length - 1;
}

for (const c of [clip('Walk', 1.0, 0), clip('Run', 0.62, 1)]) {
  const input = addAccessor(c.times, 'SCALAR', true);
  const samplers = [], channels = [];
  for (const [j, q] of c.rotations) {
    samplers.push({ input, output: addAccessor(q, 'VEC4'), interpolation: 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node: j, path: 'rotation' } });
  }
  samplers.push({ input, output: addAccessor(c.hips, 'VEC3'), interpolation: 'LINEAR' });
  channels.push({ sampler: samplers.length - 1, target: { node: c.hipsIdx, path: 'translation' } });
  json.animations.push({ name: `Armature|${c.name}|baselayer`, samplers, channels });
}

bin = Buffer.concat([bin, ...extra, Buffer.alloc(pad4(offset) - offset)]);
json.buffers = [{ byteLength: bin.length }];
let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(pad4(jsonBuf.length) - jsonBuf.length, 0x20)]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + bin.length, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonBuf.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
writeFileSync(FILE, Buffer.concat([header, jh, jsonBuf, bh, bin]));
console.log(`${FILE}: clips ${json.animations.map((a) => a.name).join(', ')}, ${(bin.length / 1024).toFixed(0)} KB bin`);
// Diagnostics: where the character faces and which way is up after the armature transform.
const head = byName.get('Head'), hipsI = byName.get('Hips');
console.log('armature rot', JSON.stringify(nodes[parent.get(hipsI)].rotation), 'scale', worldScale(parent.get(hipsI)), 'head world up check', rotate(worldQ(head), [0, 1, 0]).map((v) => v.toFixed(2)).join(','));
