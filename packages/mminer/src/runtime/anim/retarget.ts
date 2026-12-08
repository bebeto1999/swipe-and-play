/**
 * Plays channel poses on a rigged humanoid glTF (Mixamo / Meshy bone names: Hips, Spine, Spine01,
 * Spine02, neck, Head, LeftArm, LeftForeArm, LeftUpLeg, LeftLeg, LeftFoot…, with or without a
 * "mixamorig:" prefix). Each joint rotation from rigmath (character axes: +x left, +y up, +z forward,
 * glTF's own front) is turned into the bone's local frame with its rest pose:
 *   local = Wp⁻¹ · R · Wp · rest     (Wp = the parent's rest rotation in model space)
 * the same world-axis method scripts/add-hero-clips.mjs used on the library hero. The T-pose arms are
 * first turned to hang down (alignment A), so a channel pose means the same on every rig.
 */
import * as pc from 'playcanvas';
import type { Pose } from './clip';
import type { AnimOutput, Group } from './player';
import { jointRotations, qConj, qFromTo, qMul, qRotate, qSlerp, QI, type JointRotations, type Q, type V3 } from './rigmath';

type Role = 'hips' | 'spine' | 'neck' | 'head' | 'armL' | 'foreArmL' | 'armR' | 'foreArmR' | 'upLegL' | 'legL' | 'footL' | 'upLegR' | 'legR' | 'footR';

const NAMES: Record<Exclude<Role, 'spine'>, string[]> = {
  hips: ['hips', 'pelvis', 'hip'],
  neck: ['neck', 'neck1', 'neck01'],
  head: ['head'],
  armL: ['leftarm', 'leftupperarm', 'upperarml', 'larmupper', 'lupperarm', 'arml'],
  foreArmL: ['leftforearm', 'leftlowerarm', 'forearml', 'lowerarml', 'lforearm'],
  armR: ['rightarm', 'rightupperarm', 'upperarmr', 'rarmupper', 'rupperarm', 'armr'],
  foreArmR: ['rightforearm', 'rightlowerarm', 'forearmr', 'lowerarmr', 'rforearm'],
  upLegL: ['leftupleg', 'leftthigh', 'leftupperleg', 'thighl', 'upperlegl', 'lthigh'],
  legL: ['leftleg', 'leftcalf', 'leftlowerleg', 'leftshin', 'calfl', 'lowerlegl', 'shinl', 'lcalf'],
  footL: ['leftfoot', 'footl', 'lfoot'],
  upLegR: ['rightupleg', 'rightthigh', 'rightupperleg', 'thighr', 'upperlegr', 'rthigh'],
  legR: ['rightleg', 'rightcalf', 'rightlowerleg', 'rightshin', 'calfr', 'lowerlegr', 'shinr', 'rcalf'],
  footR: ['rightfoot', 'footr', 'rfoot'],
};

const GROUP_OF: Record<Role, Group> = {
  hips: 'hips', spine: 'torso', neck: 'head', head: 'head', armL: 'armL', foreArmL: 'armL', armR: 'armR', foreArmR: 'armR',
  upLegL: 'legL', legL: 'legL', footL: 'legL', upLegR: 'legR', legR: 'legR', footR: 'legR',
};

/** Bone name → plain key: "mixamorig:LeftForeArm" → "leftforearm", "Spine01" → "spine01". */
export function boneKey(name: string): string {
  return name.toLowerCase().replace(/^.*[:|]/, '').replace(/^(mixamorig\d*|armature|bip0?1|def|cc_base)[_\s.-]*/, '').replace(/[^a-z0-9]/g, '');
}

export type HumanoidBones = Partial<Record<Exclude<Role, 'spine'>, pc.GraphNode>> & { spine: pc.GraphNode[] };

/** The humanoid bones under a node, or null when the arms, legs and hips are not all there. */
export function findHumanoid(root: pc.GraphNode): HumanoidBones | null {
  const all: pc.GraphNode[] = [];
  const walk = (n: pc.GraphNode) => { all.push(n); for (const c of n.children) walk(c); };
  walk(root);
  const byKey = new Map<string, pc.GraphNode>();
  for (const n of all) { const k = boneKey(n.name); if (k && !byKey.has(k)) byKey.set(k, n); }
  const out: HumanoidBones = { spine: [] };
  for (const [role, keys] of Object.entries(NAMES) as Array<[Exclude<Role, 'spine'>, string[]]>) {
    for (const k of keys) { const n = byKey.get(k); if (n) { out[role] = n; break; } }
  }
  const required: Array<Exclude<Role, 'spine'>> = ['hips', 'armL', 'foreArmL', 'armR', 'foreArmR', 'upLegL', 'legL', 'upLegR', 'legR'];
  if (required.some((r) => !out[r])) return null;
  // Spine chain: the bones between the hips and the neck (or the arms' common parent), in order.
  const top = out.neck ?? out.head ?? out.armL!.parent;
  const chain: pc.GraphNode[] = [];
  for (let n: pc.GraphNode | null = top?.parent ?? null; n && n !== out.hips; n = n.parent) {
    const k = boneKey(n.name);
    if (/^(spine|chest|upperchest|torso)/.test(k)) chain.unshift(n);
  }
  out.spine = chain;
  return out;
}

const toQ = (q: pc.Quat): Q => [q.x, q.y, q.z, q.w];
const near = (a: Q, b: Q) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) + Math.abs(a[3] - b[3]) < 1e-6;
/** a^k (k = share of the turn), via slerp from no turn. */
const part = (q: Q, k: number): Q => qSlerp(QI, q, k);

interface BoneRig { node: pc.GraphNode; role: Role; rest: Q; wp: Q; wpInv: Q; align: Q; alignParentInv: Q; share: number; last: Q | null }

export interface Retargeter {
  bones: HumanoidBones;
  /** Writes the pose onto the bones; ext per group mixes with what the glTF animation put there this frame. */
  apply(out: AnimOutput): void;
  /** Model-space unit length per reference metre (for tests and debugging). */
  scale: number;
}

/** Builds a retargeter from the bones' current (rest) transforms. Call before any animation moves them. */
export function createRetargeter(root: pc.GraphNode, bones: HumanoidBones): Retargeter {
  const rootRot = root.getRotation().clone();
  const rootInv = rootRot.clone().invert();
  const rel = (n: pc.GraphNode): Q => toQ(new pc.Quat().mul2(rootInv, n.getRotation()));
  const relPos = (n: pc.GraphNode): V3 => {
    const m = root.getWorldTransform().clone().invert();
    const p = m.transformPoint(n.getPosition());
    return [p.x, p.y, p.z];
  };
  const dir = (a: pc.GraphNode, b: pc.GraphNode): V3 => { const pa = relPos(a), pb = relPos(b); return [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]]; };
  const dist = (a: pc.GraphNode, b: pc.GraphNode) => Math.hypot(...dir(a, b));

  // Arms: turn the rest arm to hang straight down; the forearm follows, then straightens out any rest bend.
  const DOWN: V3 = [0, -1, 0];
  const alignArmL = qFromTo(dir(bones.armL!, bones.foreArmL!), DOWN);
  const alignArmR = qFromTo(dir(bones.armR!, bones.foreArmR!), DOWN);
  const foreTip = (fore: pc.GraphNode) => fore.children.find((c) => /hand/.test(boneKey(c.name))) ?? fore.children[0] ?? null;
  const alignFore = (fore: pc.GraphNode, upperAlign: Q): Q => {
    const tip = foreTip(fore);
    if (!tip) return upperAlign;
    return qMul(qFromTo(qRotate(upperAlign, dir(fore, tip)), DOWN), upperAlign);
  };
  const alignForeL = alignFore(bones.foreArmL!, alignArmL);
  const alignForeR = alignFore(bones.foreArmR!, alignArmR);

  const list: BoneRig[] = [];
  const add = (node: pc.GraphNode | undefined, role: Role, align: Q = QI, parentAlign: Q = QI, share = 1) => {
    if (!node) return;
    const rest = toQ(node.getLocalRotation());
    const wp = node.parent ? rel(node.parent) : QI;
    list.push({ node, role, rest, wp, wpInv: qConj(wp), align, alignParentInv: qConj(parentAlign), share, last: null });
  };
  add(bones.hips, 'hips');
  bones.spine.forEach((n) => add(n, 'spine', QI, QI, 1 / Math.max(1, bones.spine.length)));
  if (bones.neck && bones.head) { add(bones.neck, 'neck', QI, QI, 0.4); add(bones.head, 'head', QI, QI, 0.6); }
  else add(bones.neck ?? bones.head, bones.neck ? 'neck' : 'head', QI, QI, 1);
  add(bones.armL, 'armL', alignArmL); add(bones.foreArmL, 'foreArmL', alignForeL, alignArmL);
  add(bones.armR, 'armR', alignArmR); add(bones.foreArmR, 'foreArmR', alignForeR, alignArmR);
  add(bones.upLegL, 'upLegL'); add(bones.legL, 'legL'); add(bones.footL, 'footL');
  add(bones.upLegR, 'upLegR'); add(bones.legR, 'legR'); add(bones.footR, 'footR');

  // Hips shift: reference metres (thigh + shin = 0.9 m) → model units → the hips parent's local space.
  const legSum = (dist(bones.upLegL!, bones.legL!) + (bones.footL ? dist(bones.legL!, bones.footL) : dist(bones.upLegL!, bones.legL!))) || 1;
  const scale = legSum / 0.9;
  const hipsRestPos = bones.hips!.getLocalPosition().clone();
  const toHipsParent = bones.hips!.parent
    ? new pc.Mat4().mul2(root.getWorldTransform().clone().invert(), bones.hips!.parent.getWorldTransform()).invert()
    : new pc.Mat4();
  let lastHips: pc.Vec3 | null = null;

  const rotFor = (b: BoneRig, j: JointRotations): Q => {
    switch (b.role) {
      case 'hips': return j.hips;
      case 'spine': return part(j.torso, b.share);
      case 'neck': case 'head': return part(j.head, b.share);
      case 'armL': return j.armL; case 'foreArmL': return j.elbowL;
      case 'armR': return j.armR; case 'foreArmR': return j.elbowR;
      case 'upLegL': return j.legL; case 'legL': return j.kneeL; case 'footL': return j.footL;
      case 'upLegR': return j.legR; case 'legR': return j.kneeR; case 'footR': return j.footR;
    }
  };
  const hasAdd = (p: Pose) => { for (const k in p) if (p[k as keyof Pose]) return true; return false; };

  return {
    bones, scale,
    apply(out) {
      const j = jointRotations(out.pose, { armRestOut: 10 });
      const add = hasAdd(out.add) ? jointRotations(out.add) : null;
      for (const b of list) {
        const ext = out.ext[GROUP_OF[b.role]] ?? 0;
        const cur = toQ(b.node.getLocalRotation());
        if (ext >= 0.999 && !add) { b.last = null; continue; }
        // The glTF animation's value this frame; a bone it does not animate still holds what we wrote: use rest.
        const animQ = b.last && near(cur, b.last) ? b.rest : cur;
        const R = qMul(qMul(b.alignParentInv, rotFor(b, j)), b.align);
        const lib = qMul(qMul(qMul(b.wpInv, R), b.wp), b.rest);
        let q = ext <= 0.001 ? lib : ext >= 0.999 ? animQ : qSlerp(lib, animQ, ext);
        if (add && (b.role === 'hips' || b.role === 'spine' || b.role === 'neck' || b.role === 'head' || b.role.startsWith('upLeg') || b.role === 'legL' || b.role === 'legR')) {
          const A = rotFor(b, add);
          q = qMul(qMul(qMul(b.wpInv, A), b.wp), q);
        }
        b.node.setLocalRotation(q[0], q[1], q[2], q[3]);
        b.last = q;
      }
      // Hips position: the clip's shift blended with the glTF animation's, then the Animator's offsets.
      const hips = bones.hips!;
      const ext = out.ext.hips ?? 0;
      const ax = out.add.hipsX ?? 0, ay = out.add.hipsY ?? 0;
      if (ext >= 0.999 && !ax && !ay) { lastHips = null; return; }
      const d = toHipsParent.transformVector(new pc.Vec3((out.pose.hipsX ?? 0) * scale, (out.pose.hipsY ?? 0) * scale, 0));
      const libPos = new pc.Vec3(hipsRestPos.x + d.x, hipsRestPos.y + d.y, hipsRestPos.z + d.z);
      const curPos = hips.getLocalPosition();
      const animPos = lastHips && curPos.distance(lastHips) < 1e-7 ? hipsRestPos : curPos.clone();
      const pos = ext <= 0.001 ? libPos : new pc.Vec3().lerp(libPos, animPos, Math.min(1, ext));
      if (ax || ay) pos.add(toHipsParent.transformVector(new pc.Vec3(ax * scale, ay * scale, 0)));
      hips.setLocalPosition(pos);
      lastHips = pos.clone();
    },
  };
}
