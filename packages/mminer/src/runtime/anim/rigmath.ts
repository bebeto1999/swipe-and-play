/**
 * Channel pose → joint rotations, shared by the procedural characters and the glTF retargeter.
 * Pure maths (no PlayCanvas) so tests can check the signs.
 *
 * Character axes: x = the character's LEFT, y = up, z = forward (where the face looks).
 * Every joint rotation is local to its parent joint, with the parent in its rest pose
 * (standing tall, arms hanging down). Left limbs sit on +x, right limbs on -x.
 *
 *   hips / torso / head  Ry(turn) · Rz(-roll) · Rx(pitch)        (+pitch tips the top forward)
 *   arm (side s = +1 left, -1 right)  Rx(arm) · Rz(s·out) · Ry(s·twist)
 *   elbow  Rx(-elbow)   (forearm folds forward when the arm hangs)
 *   leg    Rx(leg) · Rz(s·legOut)   (-leg = thigh forward)
 *   knee   Rx(knee)     (shin folds back)
 *   foot   Rx(-foot)    (+foot = toes up)
 */
import type { Pose } from './clip';

export type Q = [number, number, number, number];
export type V3 = [number, number, number];

export const QI: Q = [0, 0, 0, 1];
const D2R = Math.PI / 180;

export function qAxis(axis: 'x' | 'y' | 'z', deg: number): Q {
  const h = deg * D2R * 0.5, s = Math.sin(h), c = Math.cos(h);
  return axis === 'x' ? [s, 0, 0, c] : axis === 'y' ? [0, s, 0, c] : [0, 0, s, c];
}

export function qMul(a: Q, b: Q): Q {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

export const qConj = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]];

export function qNorm(q: Q): Q {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

export function qRotate(q: Q, v: V3): V3 {
  const p = qMul(qMul(q, [v[0], v[1], v[2], 0]), qConj(q));
  return [p[0], p[1], p[2]];
}

/** Spherical blend a → b (k 0..1), shortest way round. */
export function qSlerp(a: Q, b: Q, k: number): Q {
  let bx = b[0], by = b[1], bz = b[2], bw = b[3];
  let cos = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (cos < 0) { cos = -cos; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  if (cos > 0.9995) return qNorm([a[0] + (bx - a[0]) * k, a[1] + (by - a[1]) * k, a[2] + (bz - a[2]) * k, a[3] + (bw - a[3]) * k]);
  const th = Math.acos(Math.min(1, cos)), s = Math.sin(th);
  const wa = Math.sin((1 - k) * th) / s, wb = Math.sin(k * th) / s;
  return [a[0] * wa + bx * wb, a[1] * wa + by * wb, a[2] * wa + bz * wb, a[3] * wa + bw * wb];
}

/** The shortest rotation turning direction a into direction b. */
export function qFromTo(a: V3, b: V3): Q {
  const la = Math.hypot(...a) || 1, lb = Math.hypot(...b) || 1;
  const ax = a[0] / la, ay = a[1] / la, az = a[2] / la, bx = b[0] / lb, by = b[1] / lb, bz = b[2] / lb;
  const d = ax * bx + ay * by + az * bz;
  if (d < -0.999999) {
    // Opposite: any axis at right angles.
    const axis: V3 = Math.abs(ax) < 0.9 ? [0, -az, ay] : [az, 0, -ax];
    const l = Math.hypot(...axis);
    return [axis[0] / l, axis[1] / l, axis[2] / l, 0];
  }
  return qNorm([ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx, 1 + d]);
}

const v = (p: Pose, ch: keyof Pose) => {
  const x = p[ch];
  return typeof x === 'number' && Number.isFinite(x) ? x : 0;
};

/** Turn + roll + pitch for the hips, torso and head. */
function body(turn: number, roll: number, pitch: number): Q {
  return qMul(qMul(qAxis('y', turn), qAxis('z', -roll)), qAxis('x', pitch));
}

export interface JointRotations {
  /** Hips shift in metres for a 1.75 m person: [x (+ = left), y (+ = up)]. */
  hipsOffset: [number, number];
  hips: Q; torso: Q; head: Q;
  armL: Q; armR: Q; elbowL: Q; elbowR: Q;
  legL: Q; legR: Q; kneeL: Q; kneeR: Q; footL: Q; footR: Q;
  /** Held prop roll in degrees. */
  prop: number;
}

export interface JointOptions {
  /** Arm spread at channel 0 (degrees out from straight down; negative = in). Fades out as the arm is raised. */
  armRestOut?: number;
}

export function jointRotations(p: Pose, opts: JointOptions = {}): JointRotations {
  const rest = opts.armRestOut ?? 0;
  const arm = (s: 1 | -1, swing: number, out: number, twist: number): Q => {
    const eff = out + rest * Math.max(0, 1 - Math.abs(out) / 45);
    return qMul(qMul(qAxis('x', swing), qAxis('z', s * eff)), qAxis('y', s * twist));
  };
  const leg = (s: 1 | -1, swing: number, out: number): Q => qMul(qAxis('x', swing), qAxis('z', s * out));
  return {
    hipsOffset: [v(p, 'hipsX'), v(p, 'hipsY')],
    hips: body(v(p, 'hipsTurn'), v(p, 'hipsRoll'), v(p, 'hipsPitch')),
    torso: body(v(p, 'torsoTurn'), v(p, 'torsoRoll'), v(p, 'torsoPitch')),
    head: body(v(p, 'headTurn'), v(p, 'headRoll'), v(p, 'headPitch')),
    armL: arm(1, v(p, 'armL'), v(p, 'armOutL'), v(p, 'armTwistL')),
    armR: arm(-1, v(p, 'armR'), v(p, 'armOutR'), v(p, 'armTwistR')),
    elbowL: qAxis('x', -Math.max(0, v(p, 'elbowL'))),
    elbowR: qAxis('x', -Math.max(0, v(p, 'elbowR'))),
    legL: leg(1, v(p, 'legL'), v(p, 'legOutL')),
    legR: leg(-1, v(p, 'legR'), v(p, 'legOutR')),
    kneeL: qAxis('x', Math.max(0, v(p, 'kneeL'))),
    kneeR: qAxis('x', Math.max(0, v(p, 'kneeR'))),
    footL: qAxis('x', -v(p, 'footL')),
    footR: qAxis('x', -v(p, 'footR')),
    prop: v(p, 'prop'),
  };
}
