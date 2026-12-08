/**
 * Built-in behaviours: the ones the Inspector offers "from library". Each exposes settings and may
 * contribute methods to its actor (so AI scripts can call me.runTo, game.Shuttle.predictLanding...).
 */
import type { ObjectKind, SettingDef, Vec3 } from '../core/schema';
import { Actor, toVec3, type BehaviourInstance, type GameApi, type PosLike } from './api';
import { predictLanding, solveLaunch } from './physics';
import { MORE_BUILTINS } from './builtins-more';
import { PAINT_GRID } from './paint-grid';
import { FIRST_PERSON } from './first-person';
import { LOCO_STYLES, styleClips } from './anim';

/** A setting; `options` lists the words a text setting accepts (the Inspector shows them as a picker). */
export type BuiltinSetting = SettingDef & { options?: string[] };

export interface BuiltinDef {
  id: string;
  label: string;
  about: string;
  applies: ObjectKind[] | 'any';
  settings: BuiltinSetting[];
  /** Methods this built-in adds, for the AI's API description. */
  methods: string[];
  create(actor: Actor, settings: Record<string, number | string | boolean>, game: GameApi): Partial<BehaviourInstance>;
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d);

function courtOf(game: GameApi): Actor | null {
  return game.actors.find((a) => a.getBehaviour('court')) ?? null;
}
function sideOfPos(game: GameApi, pos: Vec3): 'player' | 'opponent' | 'none' {
  const c = courtOf(game);
  if (!c) return 'none';
  const fn = c['sideOf'] as ((p: Vec3) => 'player' | 'opponent' | 'none') | undefined;
  return fn ? fn(pos) : 'none';
}

const CORE_BUILTINS: Record<string, BuiltinDef> = {
  mover: {
    id: 'mover', label: 'Character mover', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Runs and walks to points, faces where it goes, stays on its own half of a court.',
    settings: [
      { key: 'run', label: 'Run speed', value: 7, min: 1, max: 20, step: 0.5, unit: 'm/s' },
      { key: 'dash', label: 'Dash speed', value: 12, min: 1, max: 30, step: 0.5, unit: 'm/s' },
      { key: 'stayOnOwnHalf', label: 'Stay on own half', value: true },
      { key: 'side', label: 'Side', value: 'auto' },
      { key: 'turn', label: 'Turn speed', value: 720, min: 90, max: 1440, step: 30, unit: '°/s' },
    ],
    methods: ['runTo(point)', 'walkTo(point)', 'dashTo(point)', 'stop()', 'moving', 'home', 'side', 'arrived(point, within?)'],
    create(me, s, game) {
      let target: Vec3 | null = null;
      let mode: 'run' | 'walk' | 'dash' = 'run';
      let moveSpeed = 0;
      const sideSetting = str(s.side, 'auto');
      if (sideSetting === 'player' || sideSetting === 'opponent') me.side = sideSetting;
      const clampToHalf = (p: Vec3): Vec3 => {
        if (!bool(s.stayOnOwnHalf, true)) return p;
        const court = courtOf(game);
        if (!court || me.side === 'none') return p;
        const clampFn = court['clampToSide'] as ((p: Vec3, side: string) => Vec3) | undefined;
        return clampFn ? clampFn(p, me.side) : p;
      };
      const goto = (m: typeof mode) => (point: PosLike) => { target = clampToHalf(toVec3(point)); mode = m; };
      const inst: Partial<BehaviourInstance> = {
        api: {
          runTo: goto('run'), walkTo: goto('walk'), dashTo: goto('dash'),
          stop: () => { target = null; },
          arrived: (point: PosLike, within = 0.3) => me.flatDistanceTo(point) <= within,
        },
        start() {
          if (me.side === 'none') { const sd = sideOfPos(game, me.position); if (sd !== 'none') me.side = sd; }
          me.home = me.position;
          const homeMarker = game.marker(`home-${me.name.toLowerCase()}`);
          if (homeMarker) me.home = homeMarker;
        },
        update(dt) {
          const run = num(s.run, 7) * me.speedScale, dash = num(s.dash, 12) * me.speedScale;
          const speed = mode === 'dash' ? dash : mode === 'walk' ? run * 0.45 : run;
          const p = me.position;
          let vx = 0, vz = 0;
          if (target) {
            const dx = target[0] - p[0], dz = target[2] - p[2];
            const d = Math.hypot(dx, dz);
            if (d < 0.08) { target = null; }
            else {
              const step = Math.min(d, speed * dt);
              vx = (dx / d) * step; vz = (dz / d) * step;
              me.setPosition(p[0] + vx, p[1], p[2] + vz);
              const wantYaw = Math.atan2(dx, dz) * 180 / Math.PI;
              let diff = ((wantYaw - me.yaw + 540) % 360) - 180;
              const maxTurn = num(s.turn, 720) * dt;
              diff = Math.max(-maxTurn, Math.min(maxTurn, diff));
              me.yaw = me.yaw + diff;
            }
          }
          const inst = Math.hypot(vx, vz) / Math.max(dt, 1e-4);
          moveSpeed += (inst - moveSpeed) * Math.min(1, dt * 12);
          if (me.body) me.body.kinematicVel = [vx / Math.max(dt, 1e-4), 0, vz / Math.max(dt, 1e-4)];
          me['moving'] = !!target;
          me['moveSpeed'] = moveSpeed;
        },
      };
      return inst;
    },
  },

  animator: {
    id: 'animator', label: 'Animator', applies: ['character', 'model'],
    about: 'Plays clips (idle, walk, run, swing, smash, dive, cheer, jump, hit, wave, sit and 500 library clips) with smooth blends. On its own it picks idle, walk or run from how fast the object moves, rise and fall poses in the air, a squash on landing, a lean into turns and an idle fidget now and then.',
    settings: [
      { key: 'auto', label: 'Auto idle / walk / run', value: true },
      { key: 'style', label: 'Locomotion style', value: 'normal', options: [...LOCO_STYLES] },
      { key: 'idleClip', label: 'Idle clip', value: '' },
      { key: 'walkClip', label: 'Walk clip', value: '' },
      { key: 'runClip', label: 'Run clip', value: '' },
      { key: 'air', label: 'Jump and fall poses', value: true },
      { key: 'land', label: 'Squash on landing', value: true },
      { key: 'lean', label: 'Lean into turns', value: 1, min: 0, max: 2, step: 0.1 },
      { key: 'fidget', label: 'Idle fidget after', value: 7, min: 0, max: 30, step: 1, unit: 's' },
      { key: 'fade', label: 'Blend time', value: 0.2, min: 0, max: 1, step: 0.05, unit: 's' },
    ],
    methods: ['play(clip, { loop?, speed?, fade?, layer: "upper" })', 'stopLayer()', 'setAnimStyle(style)', 'currentClip', 'clips'],
    create(me, s) {
      let last = '';
      let style = str(s.style, 'normal');
      let configured: unknown = null;
      let prev: Vec3 | null = null;
      let prevYaw = 0;
      let speedH = 0, vy = 0, yawRate = 0;
      let airborne = false, airFor = 0, airDur = 0, groundFor = 0, airMaxFall = 0, settle = 0;
      let groundY = me.position[1];
      let land = 0, landPower = 0;
      let still = 0;
      let fidgetAt = num(s.fidget, 7) * (0.8 + Math.random() * 0.5);
      let fidgetN = 0;
      // The animator drives the rig; drop the idle tick the world builder installed so it runs once per frame.
      me.built.tick = undefined;
      const configure = () => {
        const rig = me.built.rig;
        const anim = rig?.anim;
        if (!anim) return;
        const key = `${style}|${str(s.idleClip, '')}|${str(s.walkClip, '')}|${str(s.runClip, '')}`;
        if (configured === anim && anim.styleKey === key) return;
        anim.setLoco(styleClips(style, { idle: str(s.idleClip, '') || undefined, walk: str(s.walkClip, '') || undefined, run: str(s.runClip, '') || undefined }));
        // A glTF hero keeps its own idle / walk / run in the normal style unless a clip was picked.
        const plain = (style === 'normal' || !style) && !s.idleClip && !s.walkClip && !s.runClip;
        anim.externalLoco = plain && anim.ownLoco;
        anim.styleKey = key;
        anim.onEnd = (clip) => me.emit('animationEnd', clip);
        configured = anim;
      };
      return {
        api: {
          setAnimStyle: (st: string) => { style = String(st || 'normal').toLowerCase(); configured = null; },
        },
        update(dt) {
          const rig = me.built.rig;
          if (me.built.tick) me.built.tick = undefined; // a glTF that finished loading installed one
          if (!rig) return;
          const auto = bool(s.auto, true);
          // Movement from where the object really went (any mover, script, physics or tween).
          const p = me.position;
          if (dt > 0 && prev) {
            const dx = p[0] - prev[0], dy = p[1] - prev[1], dz = p[2] - prev[2];
            const h = Math.hypot(dx, dz) / dt;
            if (h < 40) speedH += (h - speedH) * Math.min(1, dt * 10); // a teleport is not a sprint
            const body = me.body;
            const v = body && body.type === 'dynamic' ? body.vel[1] : (Math.abs(dy / dt) < 60 ? dy / dt : 0);
            vy += (v - vy) * Math.min(1, dt * 20);
            let dYaw = ((me.yaw - prevYaw + 540) % 360) - 180;
            if (Math.abs(dYaw) > 90) dYaw = 0;
            yawRate += (dYaw / dt - yawRate) * Math.min(1, dt * 8);
          }
          prev = p; prevYaw = me.yaw;
          const moverSpeed = typeof me['moveSpeed'] === 'number' ? (me['moveSpeed'] as number) : -1;
          const speed = Math.max(moverSpeed, speedH);
          const anim = rig.anim;
          if (!anim) {
            rig.update(dt, auto ? speed : 0);
            if (last && rig.current !== last) me.emit('animationEnd', last);
            last = rig.current;
            return;
          }
          configure();
          anim.fadeDefault = num(s.fade, 0.2);
          const add: Record<string, number> = {};
          if (auto) {
            // In the air: a falling body says when it leaves the ground; anything else, when it climbs or drops
            // fast and until it settles (back at its ground height, or on something higher).
            const body = me.body;
            let grounded: boolean;
            if (body && body.type === 'dynamic' && body.gravityScale > 0) grounded = body.grounded;
            else if (!airborne) {
              grounded = !(Math.abs(vy) > 1.5 || p[1] > groundY + 0.25);
              if (grounded) groundY = p[1];
            } else {
              settle = Math.abs(vy) < 0.3 ? settle + dt : 0;
              grounded = p[1] <= groundY + 0.04 || settle > 0.15;
              if (grounded) groundY = p[1];
            }
            if (!grounded) { airFor += dt; groundFor = 0; } else { groundFor += dt; settle = 0; airFor = 0; }
            if (!airborne && !grounded && airFor > 0.06) { airborne = true; airDur = 0; }
            if (airborne) { airDur += dt; airMaxFall = Math.max(airMaxFall, -vy); }
            if (airborne && grounded && groundFor > 0.02) {
              if (airDur > 0.15 && bool(s.land, true)) { land = 1; landPower = Math.min(1, 0.35 + airMaxFall / 9); }
              airborne = false; airMaxFall = 0;
            }
            anim.air = bool(s.air, true) && airborne ? (vy > 0.4 ? 'rise' : 'fall') : null;
            // Landing squash: a quick dip that springs back.
            if (land > 0) {
              const k = Math.sin(Math.min(1, (1 - land) / 0.35) * Math.PI * 0.5) * land * landPower;
              add.hipsY = -0.12 * k; add.kneeL = 40 * k; add.kneeR = 40 * k; add.legL = -22 * k; add.legR = -22 * k; add.torsoPitch = 14 * k;
              land = Math.max(0, land - dt / 0.38);
            }
            // Lean into turns while moving (turning left = toward +x = the character's left).
            const lean = num(s.lean, 1);
            if (lean > 0 && speed > 0.3 && anim.inLocomotion) {
              const roll = Math.max(-14, Math.min(14, yawRate * 0.045 * Math.min(1, speed / 4) * lean));
              add.hipsRoll = roll * 0.5; add.torsoRoll = roll * 0.5; add.headTurn = Math.max(-20, Math.min(20, yawRate * 0.05 * lean));
            }
            // Idle fidgets now and then while standing still.
            const fidget = num(s.fidget, 7);
            if (anim.inLocomotion && speed < 0.1 && !anim.air && anim.locoRole() === 'idle' && !anim.layerClip) still += dt; else if (!anim.busy) still = 0;
            if (fidget > 0 && still > fidgetAt && anim.inLocomotion) {
              const pool = styleClips(style).fidgets;
              const pick = pool[(fidgetN++ + Math.floor(Math.random() * pool.length)) % pool.length];
              if (pick) anim.play(pick.id, { loop: false, fade: 0.45, auto: true } as Parameters<typeof anim.play>[1]);
              still = 0; fidgetAt = fidget * (0.8 + Math.random() * 0.6);
            }
          } else anim.air = null;
          anim.additive = add;
          rig.update(dt, auto ? speed : 0);
        },
      };
    },
  },

  projectile: {
    id: 'projectile', label: 'Projectile', applies: ['primitive', 'model', 'sprite'],
    about: 'A ball or shuttle: flies with gravity and air drag, can be hit toward a point, predicts where it lands.',
    settings: [
      { key: 'drag', label: 'Air drag', value: 1.1, min: 0, max: 4, step: 0.1 },
      { key: 'power', label: 'Hit power', value: 1, min: 0.3, max: 3, step: 0.1 },
      { key: 'arc', label: 'Arc height', value: 0.55, min: 0.2, max: 1.2, step: 0.05 },
      { key: 'cooldown', label: 'Hit cooldown', value: 0.5, min: 0.1, max: 2, step: 0.1, unit: 's' },
    ],
    methods: ['predictLanding()', 'hitToward(point, { power?, miss?, arc?, by? })', 'launch(direction, speed)', 'serve(from, towards, speed?)', 'inFlight', 'lastHitBy', 'resetTo(point)', 'hits'],
    create(me, s, game) {
      let lastHitAt = -10, lastHitBy: Actor | null = null, inFlight = false, hits = 0;
      let restTime = 0, cameFrom: [number, number] | null = null;
      const dragOf = () => num(s.drag, 1.1);
      const api = {
        predictLanding: (): Vec3 => {
          if (!me.body) return me.position;
          const floor = game.floorY ?? 0;
          return predictLanding(me.body.pos, me.body.vel, game.gravity * me.body.gravityScale, me.body.drag, floor).pos;
        },
        timeToLand: (): number => {
          if (!me.body) return 0;
          return predictLanding(me.body.pos, me.body.vel, game.gravity * me.body.gravityScale, me.body.drag, game.floorY ?? 0).time;
        },
        hitToward: (point: PosLike, opts: { power?: number; miss?: number; arc?: number; by?: Actor } = {}) => {
          if (!me.body) return false;
          const now = game.time;
          if (now - lastHitAt < num(s.cooldown, 0.5)) return false;
          const by = opts.by ?? null;
          if (by && lastHitBy === by && now - lastHitAt < 1.5) return false;
          const target = toVec3(point);
          const miss = Math.max(0, opts.miss ?? 0);
          target[0] += (Math.random() * 2 - 1) * miss * 2.0;
          target[2] += (Math.random() * 2 - 1) * miss * 2.0;
          const power = (opts.power ?? 1) * num(s.power, 1) * me.speedScale;
          const arc = opts.arc ?? num(s.arc, 0.55);
          const v = solveLaunch(me.body.pos, target, game.gravity * me.body.gravityScale, me.body.drag, game.floorY ?? 0, arc / Math.max(0.5, power));
          me.body.vel = [v[0] * power, v[1] * power, v[2] * power];
          lastHitAt = now; lastHitBy = by; inFlight = true; hits++;
          me.emit('hit', by);
          game.sound('hit', 0.7);
          return true;
        },
        launch: (direction: PosLike, speed = 10) => {
          if (!me.body) return;
          const d = toVec3(direction);
          const len = Math.hypot(d[0], d[1], d[2]) || 1;
          me.body.vel = [d[0] / len * speed, d[1] / len * speed, d[2] / len * speed];
          inFlight = true; lastHitAt = game.time;
          me.emit('launch');
        },
        serve: (from: PosLike | string, towards: PosLike | string, speed = 1) => {
          const fromPos = typeof from === 'string' ? (game.marker(from) ?? game.find(from)?.position ?? me.position) : toVec3(from);
          const toPos = typeof towards === 'string' ? (game.find(towards)?.position ?? game.marker(towards) ?? me.position) : toVec3(towards);
          me.setPosition(fromPos[0], fromPos[1] + 1.2, fromPos[2]);
          if (me.body) me.body.vel = [0, 0, 0];
          lastHitAt = -10; lastHitBy = null;
          api.hitToward([toPos[0], 0, toPos[2]], { power: 0.9 * speed, arc: 0.75 });
          me.emit('serve');
        },
        resetTo: (point: PosLike) => { const p = toVec3(point); me.setPosition(p[0], p[1], p[2]); if (me.body) me.body.vel = [0, 0, 0]; inFlight = false; lastHitBy = null; },
      };
      return {
        api: api as unknown as Record<string, (...args: never[]) => unknown>,
        start() {
          if (me.body) { me.body.drag = dragOf(); }
          Object.defineProperty(me, 'inFlight', { get: () => inFlight, configurable: true });
          Object.defineProperty(me, 'lastHitBy', { get: () => lastHitBy, configurable: true });
          Object.defineProperty(me, 'hits', { get: () => hits, configurable: true });
          me.on('land', () => { inFlight = false; });
        },
        update(dt: number) {
          const b = me.body;
          if (!b) return;
          b.drag = dragOf();
          // A shot that comes to rest on top of something that is not the floor (the net's tape) would
          // hang there forever: after a moment it drops off to the side it came from, so it lands and
          // the court decides the point.
          const flat = Math.hypot(b.vel[0], b.vel[2]);
          if (inFlight && flat > 0.6) { cameFrom = [-b.vel[0] / flat, -b.vel[2] / flat]; }
          const speed = Math.hypot(b.vel[0], b.vel[1], b.vel[2]);
          const bottom = b.pos[1] - (b.shape === 'box' ? b.half[1] : b.shape === 'capsule' ? b.height / 2 : b.radius);
          const aboveFloor = game.floorY !== null && game.floorY !== undefined && bottom > game.floorY + 0.15;
          const stuckOn = inFlight && aboveFloor && speed < 0.6 && b.touching.size > 0
            ? game.actors.find((a) => b.touching.has(a.id) && a.body && a.body.type !== 'dynamic' && a.body.type !== 'trigger') ?? null
            : null;
          restTime = stuckOn ? restTime + (dt || 0) : 0;
          if (stuckOn && restTime > 0.35) {
            restTime = 0;
            let dir = cameFrom;
            if (!dir) {
              const o = stuckOn.position, p = me.position;
              const dx = p[0] - o[0], dz = p[2] - o[2];
              dir = Math.abs(dz) >= Math.abs(dx) ? [0, Math.sign(dz) || 1] : [Math.sign(dx) || 1, 0];
            }
            b.vel = [dir[0] * 1.6, 1.2, dir[1] * 1.6];
            me.emit('nudged', stuckOn);
          }
        },
      };
    },
  },

  court: {
    id: 'court', label: 'Court', applies: ['primitive', 'model'],
    about: 'Marks a playing area with two halves split by a net line: tells which side a point is on and where the far corner is.',
    settings: [
      { key: 'playerSide', label: 'Player side', value: '+z' },
      { key: 'margin', label: 'Edge margin', value: 0.3, min: 0, max: 2, step: 0.1, unit: 'm' },
    ],
    methods: ['sideOf(point)', 'isOnSide(point, side)', 'farCornerFrom(actor)', 'nearCornerFrom(actor)', 'randomSpotOn(side)', 'isInside(point)', 'center', 'halfLength', 'halfWidth'],
    create(me, s) {
      const sc = me.scale;
      const halfW = Math.abs(sc[0]) / 2, halfL = Math.abs(sc[2]) / 2;
      const c = me.position;
      const sign = str(s.playerSide, '+z') === '-z' ? -1 : 1;
      const margin = num(s.margin, 0.3);
      const sideOf = (p: PosLike): 'player' | 'opponent' | 'none' => {
        const v = toVec3(p);
        if (Math.abs(v[0] - c[0]) > halfW || Math.abs(v[2] - c[2]) > halfL) return 'none';
        return (v[2] - c[2]) * sign >= 0 ? 'player' : 'opponent';
      };
      const cornerFor = (side: 'player' | 'opponent', towardsX: number): Vec3 => {
        const zs = side === 'player' ? sign : -sign;
        return [c[0] + Math.sign(towardsX || 1) * (halfW - margin), c[1], c[2] + zs * (halfL - margin)];
      };
      return {
        api: {
          sideOf,
          isOnSide: (p: PosLike, side: string) => sideOf(p) === side,
          isInside: (p: PosLike) => sideOf(p) !== 'none',
          farCornerFrom: (a: Actor | PosLike) => {
            const pos = toVec3(a as PosLike);
            const side = sideOf(pos) === 'opponent' ? 'opponent' : 'player';
            return cornerFor(side, -(pos[0] - c[0]));
          },
          nearCornerFrom: (a: Actor | PosLike) => {
            const pos = toVec3(a as PosLike);
            const side = sideOf(pos) === 'opponent' ? 'opponent' : 'player';
            return cornerFor(side, pos[0] - c[0]);
          },
          randomSpotOn: (side: 'player' | 'opponent'): Vec3 => {
            const zs = side === 'player' ? sign : -sign;
            return [c[0] + (Math.random() * 2 - 1) * (halfW - margin), c[1], c[2] + zs * (margin + Math.random() * (halfL - 2 * margin))];
          },
          clampToSide: (p: Vec3, side: string): Vec3 => {
            const zs = side === 'player' ? sign : -sign;
            const x = Math.max(c[0] - halfW - 0.5, Math.min(c[0] + halfW + 0.5, p[0]));
            let z = p[2];
            if (zs > 0) z = Math.max(c[2] + 0.4, Math.min(c[2] + halfL + 1, z)); else z = Math.min(c[2] - 0.4, Math.max(c[2] - halfL - 1, z));
            return [x, p[1], z];
          },
        },
        start() {
          Object.defineProperty(me, 'center', { get: () => [c[0], c[1], c[2]], configurable: true });
          Object.defineProperty(me, 'halfLength', { get: () => halfL, configurable: true });
          Object.defineProperty(me, 'halfWidth', { get: () => halfW, configurable: true });
        },
      };
    },
  },

  playerAssist: {
    id: 'playerAssist', label: 'Player assist', applies: ['character'],
    about: 'Runs the player toward where the ball will land on their half, so a swipe is enough to play.',
    settings: [
      { key: 'ball', label: 'Ball', value: 'Shuttle' },
      { key: 'assist', label: 'Assist', value: 0.85, min: 0, max: 1, step: 0.05 },
    ],
    methods: [],
    create(me, s, game) {
      return {
        update() {
          const ball = game.find(str(s.ball, 'Shuttle'));
          if (!ball || typeof ball['predictLanding'] !== 'function') return;
          if (!(ball['inFlight'] as boolean)) return;
          const spot = (ball['predictLanding'] as () => Vec3)();
          const side = sideOfPos(game, spot);
          const runTo = me['runTo'] as ((p: PosLike) => void) | undefined;
          if (!runTo) return;
          if (side === me.side || (me.side === 'none' && side !== 'none')) {
            const assist = num(s.assist, 0.85);
            const p = me.position;
            runTo([p[0] + (spot[0] - p[0]) * assist, p[1], p[2] + (spot[2] - p[2]) * assist]);
          } else if (!(me['moving'] as boolean)) {
            (me['walkTo'] as (p: PosLike) => void)(me.home);
          }
        },
      };
    },
  },

  touchMove: {
    id: 'touchMove', label: 'Follow the finger', applies: ['character', 'sprite', 'primitive', 'model'],
    about: 'While a finger is down, moves the object toward the finger (sideways only, or on the ground).',
    settings: [
      { key: 'axis', label: 'Axis', value: 'x' },
      { key: 'speed', label: 'Speed', value: 8, min: 1, max: 30, step: 0.5, unit: 'm/s' },
    ],
    methods: [],
    create(me, s, game) {
      return {
        update(dt) {
          const ptr = game.input.pointer;
          if (!ptr.down) return;
          const w = game.toWorld(ptr.x, ptr.y, me.y);
          if (!w) return;
          const axis = str(s.axis, 'x');
          const p = me.position;
          const target: Vec3 = axis === 'x' ? [w[0], p[1], p[2]] : axis === 'xz' ? [w[0], p[1], w[2]] : [p[0], p[1], w[2]];
          const runTo = me['runTo'] as ((p: PosLike) => void) | undefined;
          if (runTo) runTo(target);
          else {
            const speed = num(s.speed, 8) * dt;
            const dx = target[0] - p[0], dz = target[2] - p[2], d = Math.hypot(dx, dz);
            if (d > 0.01) { const k = Math.min(1, speed / d); me.setPosition(p[0] + dx * k, p[1], p[2] + dz * k); }
          }
        },
      };
    },
  },

  tapJump: {
    id: 'tapJump', label: 'Tap to jump', applies: ['character', 'sprite', 'primitive', 'model'],
    about: 'A tap anywhere (or the space key) makes the object jump when it stands on something.',
    settings: [{ key: 'power', label: 'Jump power', value: 7, min: 1, max: 20, step: 0.5 }, { key: 'double', label: 'Double jump', value: false }],
    methods: ['jump()'],
    create(me, s, game) {
      let jumps = 0;
      const jump = () => {
        if (!me.body) return;
        if (me.grounded) jumps = 0;
        if (!me.grounded && !(bool(s.double, false) && jumps < 2)) return;
        me.body.vel[1] = num(s.power, 7);
        me.body.grounded = false;
        jumps++;
        me.play('jump');
        game.sound('jump', 0.5);
      };
      return {
        api: { jump },
        on(event, ...args) {
          if (event === 'tapAnywhere') jump();
          if (event === 'keyDown' && (args[0] === ' ' || args[0] === 'ArrowUp')) jump();
        },
      };
    },
  },

  autoScroll: {
    id: 'autoScroll', label: 'Auto move', applies: 'any',
    about: 'Moves at a constant speed in one direction, and loops back when it passes a limit.',
    settings: [
      { key: 'vx', label: 'Speed X', value: -4, min: -30, max: 30, step: 0.5 }, { key: 'vy', label: 'Speed Y', value: 0, min: -30, max: 30, step: 0.5 }, { key: 'vz', label: 'Speed Z', value: 0, min: -30, max: 30, step: 0.5 },
      { key: 'loopAt', label: 'Loop when X below', value: -12, min: -200, max: 200, step: 1 }, { key: 'loopTo', label: 'Loop back to X', value: 12, min: -200, max: 200, step: 1 },
    ],
    methods: [],
    create(me, s) {
      return {
        update(dt) {
          me.moveBy(num(s.vx, -4) * me.speedScale * dt, num(s.vy, 0) * dt, num(s.vz, 0) * dt);
          const loopAt = num(s.loopAt, -12), loopTo = num(s.loopTo, 12);
          if (num(s.vx, -4) < 0 && me.x < loopAt) me.setPosition(loopTo, me.y, me.z);
          if (num(s.vx, -4) > 0 && me.x > loopAt) me.setPosition(loopTo, me.y, me.z);
        },
      };
    },
  },

  spin: {
    id: 'spin', label: 'Spin', applies: 'any',
    about: 'Turns the object around an axis all the time.',
    settings: [{ key: 'speed', label: 'Speed', value: 90, min: -720, max: 720, step: 10, unit: '°/s' }, { key: 'axis', label: 'Axis', value: 'y' }],
    methods: [],
    create(me, s) {
      return { update(dt) { const r = me.rotation; const d = num(s.speed, 90) * dt; const ax = str(s.axis, 'y'); me.setRotation(r[0] + (ax === 'x' ? d : 0), r[1] + (ax === 'y' ? d : 0), r[2] + (ax === 'z' ? d : 0)); } };
    },
  },

  bob: {
    id: 'bob', label: 'Hover', applies: 'any',
    about: 'Floats gently up and down.',
    settings: [{ key: 'height', label: 'Height', value: 0.2, min: 0.02, max: 3, step: 0.02, unit: 'm' }, { key: 'speed', label: 'Speed', value: 1.5, min: 0.1, max: 6, step: 0.1 }],
    methods: [],
    create(me, s) {
      let t = 0; const baseY = me.y;
      return { update(dt) { t += dt; me.setPosition(me.x, baseY + Math.sin(t * num(s.speed, 1.5) * Math.PI * 2) * num(s.height, 0.2), me.z); } };
    },
  },

  follow: {
    id: 'follow', label: 'Follow', applies: 'any',
    about: 'Follows another object, keeping an offset. Put it on a camera to make it track the player.',
    settings: [
      { key: 'target', label: 'Target', value: 'Player' },
      { key: 'ox', label: 'Offset X', value: 0, min: -30, max: 30, step: 0.5 }, { key: 'oy', label: 'Offset Y', value: 5, min: -30, max: 30, step: 0.5 }, { key: 'oz', label: 'Offset Z', value: 8, min: -30, max: 30, step: 0.5 },
      { key: 'smooth', label: 'Smoothing', value: 0.15, min: 0, max: 1, step: 0.05 },
      { key: 'lookAt', label: 'Look at target', value: true },
      { key: 'followX', label: 'Follow left / right (X)', value: true },
      { key: 'followY', label: 'Follow up / down (Y)', value: true },
      { key: 'followZ', label: 'Follow forward / back (Z)', value: true },
    ],
    methods: [],
    create(me, s, game) {
      return {
        update() {
          const t = game.find(str(s.target, 'Player'));
          if (!t) return;
          const tp = t.position;
          const p = me.position;
          // An axis switched off stays where it is (e.g. a side-scroller camera that never moves up).
          const want: Vec3 = [
            bool(s.followX, true) ? tp[0] + num(s.ox, 0) : p[0],
            bool(s.followY, true) ? tp[1] + num(s.oy, 5) : p[1],
            bool(s.followZ, true) ? tp[2] + num(s.oz, 8) : p[2],
          ];
          const k = 1 - Math.pow(num(s.smooth, 0.15), 1);
          me.setPosition(p[0] + (want[0] - p[0]) * k, p[1] + (want[1] - p[1]) * k, p[2] + (want[2] - p[2]) * k);
          if (bool(s.lookAt, true)) me.entity.lookAt(tp[0], tp[1] + 0.8, tp[2]);
        },
      };
    },
  },

  patrol: {
    id: 'patrol', label: 'Patrol', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Walks back and forth between two markers.',
    settings: [{ key: 'a', label: 'Marker A', value: 'patrol-a' }, { key: 'b', label: 'Marker B', value: 'patrol-b' }, { key: 'speed', label: 'Speed', value: 2.5, min: 0.2, max: 15, step: 0.1 }],
    methods: [],
    create(me, s, game) {
      let toB = true;
      return {
        update(dt) {
          const a = game.marker(str(s.a, 'patrol-a')) ?? me.home, b = game.marker(str(s.b, 'patrol-b')) ?? me.home;
          const target = toB ? b : a;
          const p = me.position;
          const dx = target[0] - p[0], dz = target[2] - p[2], d = Math.hypot(dx, dz);
          if (d < 0.15) { toB = !toB; return; }
          const step = Math.min(d, num(s.speed, 2.5) * me.speedScale * dt);
          me.setPosition(p[0] + dx / d * step, p[1], p[2] + dz / d * step);
          me.faceTowards(target);
          me['moveSpeed'] = num(s.speed, 2.5);
        },
      };
    },
  },

  outOfBounds: {
    id: 'outOfBounds', label: 'Out of bounds', applies: 'any',
    about: 'When the object falls below a height or goes too far, it is reset to its start or removed.',
    settings: [{ key: 'belowY', label: 'Below Y', value: -5, min: -100, max: 100, step: 0.5 }, { key: 'farther', label: 'Farther than', value: 80, min: 5, max: 1000, step: 5 }, { key: 'do', label: 'Then', value: 'reset' }],
    methods: [],
    create(me, s, game) {
      return {
        update() {
          const p = me.position;
          if (p[1] < num(s.belowY, -5) || Math.hypot(p[0], p[2]) > num(s.farther, 80)) {
            if (str(s.do, 'reset') === 'remove') me.destroy();
            else { me.setPosition(me.home[0], me.home[1], me.home[2]); if (me.body) me.body.vel = [0, 0, 0]; me.emit('reset'); game.log(`${me.name} went out and was reset`); }
          }
        },
      };
    },
  },

  billboard: {
    id: 'billboard', label: 'Face the camera', applies: ['sprite', 'text', 'primitive', 'model'],
    about: 'Always turns to face the camera.',
    settings: [],
    methods: [],
    create(me, _s, game) {
      return { update() { const c = game.camera; if (c) { const cp = c.position; me.entity.lookAt(cp[0], me.y, cp[2]); me.yaw = me.yaw + 180; } } };
    },
  },
};

/** Every engine kind: the core ones above plus the generic library kinds in builtins-more.ts. */
export const BUILTINS: Record<string, BuiltinDef> = { ...CORE_BUILTINS, ...MORE_BUILTINS, paintGrid: PAINT_GRID, firstPerson: FIRST_PERSON };

export function builtinDefaults(id: string): Record<string, number | string | boolean> {
  const def = BUILTINS[id];
  const out: Record<string, number | string | boolean> = {};
  if (def) for (const s of def.settings) out[s.key] = s.value;
  return out;
}

export function builtinsFor(kind: ObjectKind): BuiltinDef[] {
  return Object.values(BUILTINS).filter((b) => b.applies === 'any' || b.applies.includes(kind));
}
