/**
 * Library model convention (shared decision 1): every non-rigged library model is a GLB whose origin is
 * the BOTTOM CENTRE of its mesh, at REAL SIZE IN METRES (natural height = the manifest `height`), facing +Z
 * (front / nose along +Z). An object at y = 0 then stands on the ground, scale 1 is its natural size and
 * yaw 0 faces +Z (what faceTowards / carDrive / movers use).
 *
 * pivotGlb() bakes that into the vertices (positions, normals, tangents; node transforms become identity),
 * so every consumer (studio drop, AI plans, spawners, colliders) sees the same thing. The pack models
 * (SAM 3D props, trophy, tree) keep their old files for saved projects and get new ones in
 * media/library/models/<id>.glb; scripts/blender-pack.mjs pivots the Blender models the same way.
 *
 *   node scripts/model-pivot.mjs          re-pivots the pack models listed in PACK_SOURCES
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';

/** Where each pack model's front looked in its source file, its source and its real height in metres. */
export const PACK_SOURCES = {
  crate: { src: 'pack/crate.glb', forward: '+z', height: 0.9 },
  chest: { src: 'pack/chest.glb', forward: '+z', height: 0.7 },
  boulder: { src: 'pack/boulder.glb', forward: '+z', height: 1 },
  barrel: { src: 'pack/barrel.glb', forward: '+z', height: 1.1 },
  mushroom: { src: 'pack/mushroom.glb', forward: '+z', height: 1.2 },
  crystals: { src: 'pack/crystals.glb', forward: '+z', height: 1 },
  cactus: { src: 'pack/cactus.glb', forward: '+z', height: 1.6 },
  signpost: { src: 'pack/signpost.glb', forward: '+z', height: 1.5 },
  trophy: { src: 'trophy.glb', forward: '+z', height: 0.9 },
  tree: { src: 'tree.glb', forward: '+z', height: 4 },
  'hero-static': { src: 'pack/hero-static.glb', forward: '+z', height: 1.3 },
};

const pad4 = (n) => (n + 3) & ~3;

export function readGlb(buf) {
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binLen = buf.length > 20 + jsonLen ? buf.readUInt32LE(20 + jsonLen) : 0;
  const bin = Buffer.from(buf.subarray(20 + jsonLen + 8, 20 + jsonLen + 8 + binLen));
  return { json, bin };
}

export function writeGlb(json, bin) {
  let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(pad4(jsonBuf.length) - jsonBuf.length, 0x20)]);
  const binBuf = Buffer.concat([bin, Buffer.alloc(pad4(bin.length) - bin.length)]);
  if (json.buffers?.[0]) json.buffers[0].byteLength = bin.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + binBuf.length, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonBuf.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(binBuf.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jh, jsonBuf, bh, binBuf]);
}

// ---- 4x4 column-major matrices (glTF order)
const ident = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function trs(n) {
  if (n.matrix) return n.matrix.slice();
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}
const point = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
const dir = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2]);
/** Inverse-transpose of the upper 3x3 (for normals), as a 4x4 without translation. */
function normalMatrix(m) {
  // Columns a, b, c of the 3x3: the inverse-transpose has columns (b×c, c×a, a×b) / det.
  const a = [m[0], m[1], m[2]], b = [m[4], m[5], m[6]], c = [m[8], m[9], m[10]];
  const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const bc = cross(b, c), ca = cross(c, a), ab = cross(a, b);
  const det = a[0] * bc[0] + a[1] * bc[1] + a[2] * bc[2];
  return [...bc.map((x) => x / det), 0, ...ca.map((x) => x / det), 0, ...ab.map((x) => x / det), 0, 0, 0, 0, 1];
}

/** Rotation about Y that turns the model's front from `forward` to +Z. */
export function yawToPlusZ(forward = '+z') {
  const R = ident();
  const set = (c, s) => { R[0] = c; R[2] = -s; R[8] = s; R[10] = c; }; // rotation about Y by θ (cos c, sin s)
  if (forward === '+x') set(0, -1); // (1,0,0) -> (0,0,1)
  else if (forward === '-x') set(0, 1);
  else if (forward === '-z') set(-1, 0);
  else if (forward !== '+z') throw new Error(`forward must be +x, -x, +z or -z (got ${forward})`);
  return R;
}

/** World matrix of every node that draws a mesh: [{ node, mesh, world }]. */
function meshNodes(json) {
  const out = [];
  const visit = (ni, parent) => {
    const n = json.nodes[ni];
    const w = mul(parent, trs(n));
    if (n.mesh !== undefined) out.push({ node: ni, mesh: n.mesh, world: w });
    for (const c of n.children ?? []) visit(c, w);
  };
  for (const r of json.scenes[json.scene ?? 0].nodes) visit(r, ident());
  return out;
}

function floatView(json, bin, accIndex) {
  const a = json.accessors[accIndex];
  if (a.componentType !== 5126 || a.sparse) throw new Error('only plain float accessors can be pivoted');
  const v = json.bufferViews[a.bufferView];
  const comps = { VEC3: 3, VEC4: 4 }[a.type];
  const stride = v.byteStride || comps * 4;
  const base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return {
    count: a.count, comps,
    get: (i) => Array.from({ length: comps }, (_, k) => bin.readFloatLE(base + i * stride + k * 4)),
    set: (i, vals) => vals.forEach((x, k) => bin.writeFloatLE(x, base + i * stride + k * 4)),
  };
}

/** Bounds of the drawn meshes after `extra` (applied on top of the node transforms). */
function boundsOf(json, bin, extra = ident()) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { mesh, world } of meshNodes(json)) {
    const m = mul(extra, world);
    for (const p of json.meshes[mesh].primitives) {
      const pos = floatView(json, bin, p.attributes.POSITION);
      for (let i = 0; i < pos.count; i++) {
        const q = point(m, pos.get(i));
        for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); }
      }
    }
  }
  return { lo, hi };
}

/**
 * Re-pivots a GLB to the library convention: front from `forward` to +Z, uniformly scaled so the mesh is
 * `height` metres tall, bottom centre at the origin. Returns the new GLB bytes.
 */
export function pivotGlb(buf, { forward = '+z', height }) {
  const { json, bin } = readGlb(buf);
  if (json.skins?.length || json.animations?.length) throw new Error('rigged or animated models keep their own origin');
  if (json.extensionsUsed?.includes('KHR_draco_mesh_compression')) throw new Error('Draco meshes cannot be pivoted here');
  const nodes = meshNodes(json);
  const users = new Map();
  for (const n of nodes) users.set(n.mesh, (users.get(n.mesh) ?? 0) + 1);
  if ([...users.values()].some((c) => c > 1)) throw new Error('a mesh drawn by several nodes cannot be baked');
  const R = yawToPlusZ(forward);
  const { lo, hi } = boundsOf(json, bin, R);
  const s = height > 0 ? height / Math.max(1e-9, hi[1] - lo[1]) : 1;
  const S = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];
  const T = ident();
  T[12] = -((lo[0] + hi[0]) / 2) * s; T[13] = -lo[1] * s; T[14] = -((lo[2] + hi[2]) / 2) * s;
  const pivot = mul(T, mul(S, R));
  const done = new Set();
  for (const { node, mesh, world } of nodes) {
    const m = mul(pivot, world);
    const nm = normalMatrix(m);
    for (const p of json.meshes[mesh].primitives) {
      if (p.targets?.length) throw new Error('morph targets cannot be pivoted');
      for (const [attr, fn] of [['POSITION', 'pos'], ['NORMAL', 'nrm'], ['TANGENT', 'tan']]) {
        const ai = p.attributes[attr];
        if (ai === undefined || done.has(ai)) continue;
        done.add(ai);
        const v = floatView(json, bin, ai);
        const amin = [Infinity, Infinity, Infinity], amax = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < v.count; i++) {
          const x = v.get(i);
          let y;
          if (fn === 'pos') {
            y = point(m, x);
            for (let k = 0; k < 3; k++) { amin[k] = Math.min(amin[k], y[k]); amax[k] = Math.max(amax[k], y[k]); }
          } else {
            const d = fn === 'nrm' ? dir(nm, x) : dir(m, x);
            const l = Math.hypot(d[0], d[1], d[2]) || 1;
            y = d.map((c) => c / l);
            if (fn === 'tan') y.push(x[3]);
          }
          v.set(i, y);
        }
        if (fn === 'pos') { json.accessors[ai].min = amin; json.accessors[ai].max = amax; }
      }
    }
    void node;
  }
  // Node transforms are now in the vertices.
  for (const n of json.nodes) { delete n.matrix; delete n.translation; delete n.rotation; delete n.scale; }
  return writeGlb(json, bin);
}

/** Mesh bounds { centre, size } of a GLB file's bytes (all node transforms applied). */
export function glbBufferBounds(buf) {
  const { json, bin } = readGlb(buf);
  const { lo, hi } = boundsOf(json, bin);
  if (!isFinite(lo[0])) return null;
  const r4 = (v) => Math.round(v * 10000) / 10000 || 0;
  return { centre: lo.map((v, i) => r4((v + hi[i]) / 2)), size: lo.map((v, i) => r4(hi[i] - v)) };
}

/** Writes media/library/models/<id>.glb for every pack model in PACK_SOURCES and updates the manifest. */
export function pivotPackModels(manifestFile = 'src/library/pack-manifest.json', root = 'media/library') {
  const m = JSON.parse(readFileSync(manifestFile, 'utf8'));
  mkdirSync(`${root}/models`, { recursive: true });
  let n = 0;
  for (const model of m.models ?? []) {
    const spec = PACK_SOURCES[model.id];
    if (model.animated || !spec) continue;
    const src = `${root}/${spec.src}`;
    if (!existsSync(src)) { console.warn(`missing ${src}`); continue; }
    const out = pivotGlb(readFileSync(src), spec);
    writeFileSync(`${root}/models/${model.id}.glb`, out);
    Object.assign(model, { file: `models/${model.id}.glb`, bytes: out.length, height: spec.height, forward: '+z', bounds: glbBufferBounds(out) });
    n++;
  }
  writeFileSync(manifestFile, JSON.stringify(m, null, 1) + '\n');
  return n;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/model-pivot.mjs')) {
  console.log(pivotPackModels(), 'pack models pivoted into media/library/models');
}
