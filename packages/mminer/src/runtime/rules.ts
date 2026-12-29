/**
 * Visual rules: "when this, do that". Event conditions trigger, state conditions must hold,
 * rules with only state conditions fire when they become true.
 */
import type { Action, Condition, Rule, Vec3 } from '../core/schema';
import { songTitle } from '../library/songs';
import type { Actor } from './api';
import type { SwipeEvent } from './input';
import { beatsDone, type BeatClock } from './music';

export interface RuleContext {
  tapped?: Actor | null;
  swipe?: SwipeEvent | null;
  a?: Actor | null;
  b?: Actor | null;
  key?: string;
  clip?: string;
  timer?: string;
  land?: { actor: Actor; side: string; inside: boolean; pos: Vec3 };
  /** Where the beat was when the finger came down: a tap or swipe only counts once it is lifted, a tenth of a second later. */
  pressed?: Press;
}

export interface RuleHost {
  time: number;
  find(ref: string): Actor | null;
  matchActor(ref: string, actor: Actor | null | undefined, ctx: RuleContext): boolean;
  getVar(name: string): number | string | boolean | undefined;
  /** 0..1; Math.random when missing (tests pass their own). */
  random?(): number;
  runActions(actions: Action[], ctx: RuleContext, rule: Rule): void;
  log(text: string, rule: Rule): void;
  /** The beat of the music (music.ts); without it no beat ever comes. */
  readonly music?: BeatClock;
}

const EVENT_TYPES = new Set(['sceneStart', 'every', 'tap', 'swipe', 'keyDown', 'collide', 'enter', 'exit', 'lands', 'animationEnd', 'timerDone', 'varChanged', 'beat']);

export function isEventCondition(c: Condition) { return EVENT_TYPES.has(c.type); }

/** "Right on the beat": how far off, as a share of a beat and in seconds at most (a slow song has long beats), before and after it. */
const ON_BEAT: Record<string, [share: number, seconds: number]> = { easy: [0.22, 0.13], normal: [0.15, 0.09], strict: [0.1, 0.06] };

/** A finger that came down: when, in beats of which song. `first`: the first finger of a pair that came down together. `wild`: too soon after the last one. */
export interface Press extends Pick<BeatClock, 'beat' | 'turn'> { first: number; wild: boolean }

/** Fast tapping would hit every beat by chance. So a finger that comes down less than this share of a beat after the last one hits none; twice a beat is still playing.
 * Measured: seven taps a second over 40 beats of the fastest song hit 2 instead of 33, and an uneven hand that plays twice a beat keeps 38 of 40. */
const WILD = 0.4;
/** Two fingers within this many seconds are one press of both. */
const TOGETHER = 0.05;

export function pressAt({ beat, turn, bpm }: Pick<BeatClock, 'beat' | 'turn' | 'bpm'>, last?: Press): Press {
  if (last?.turn !== turn || beat < last.beat) return { beat, turn, first: beat, wild: false };
  if (((beat - last.first) * 60) / bpm < TOGETHER) return { ...last, beat };
  return { beat, turn, first: beat, wild: beat - last.beat < WILD };
}

export class RuleEngine {
  private timers = new Map<string, { next: number; period: number }>();
  private edge = new Map<string, boolean>();
  /** Last seen value per rule for "a variable changes" triggers. */
  private lastVar = new Map<string, number | string | boolean | undefined>();
  /** Beats counted so far per rule for "on the beat" triggers. */
  private lastBeat = new Map<string, { turn: number; done: number }>();
  /** The beat a rule with "right on the beat" fired on last: each beat counts once. */
  private hitBeat = new Map<string, string>();
  private running = false;

  constructor(private host: RuleHost, private rules: Rule[]) {}

  setRules(rules: Rule[]) { this.rules = rules; this.timers.clear(); this.edge.clear(); this.lastVar.clear(); this.lastBeat.clear(); this.hitBeat.clear(); }

  start() {
    this.running = true;
    for (const r of this.rules) {
      for (const c of r.when) if (c.type === 'every') this.timers.set(r.id, { next: this.host.time + Number(c.params.seconds ?? 1), period: Number(c.params.seconds ?? 1) });
      for (const c of r.when) if (c.type === 'varChanged') this.lastVar.set(r.id, this.host.getVar(String(c.params.name ?? '')));
      for (const c of r.when) if (c.type === 'beat') this.beatCame(r, c);
    }
    this.event('sceneStart', {});
  }

  /** Feeds an event to every rule whose trigger matches. */
  event(type: string, ctx: RuleContext) {
    if (!this.running) return;
    for (const r of this.rules) {
      if (!r.on) continue;
      const trigger = r.when.find((c) => isEventCondition(c));
      if (!trigger || trigger.type !== type) continue;
      if (!this.matchEvent(trigger, ctx)) continue;
      if (!this.stateHolds(r, ctx)) continue;
      this.fire(r, ctx);
    }
  }

  update() {
    if (!this.running) return;
    for (const r of this.rules) {
      if (!r.on) continue;
      const hasEvent = r.when.some((c) => isEventCondition(c));
      const timer = this.timers.get(r.id);
      if (timer) {
        if (this.host.time >= timer.next) { timer.next += timer.period; if (this.stateHolds(r, {})) this.fire(r, {}); }
        continue;
      }
      const changed = r.when.find((c) => c.type === 'varChanged');
      if (changed) {
        const v = this.host.getVar(String(changed.params.name ?? ''));
        if (v !== this.lastVar.get(r.id)) { this.lastVar.set(r.id, v); if (this.stateHolds(r, {})) this.fire(r, {}); }
        continue;
      }
      const beat = r.when.find((c) => c.type === 'beat');
      if (beat) {
        if (this.beatCame(r, beat) && this.stateHolds(r, {})) this.fire(r, {});
        continue;
      }
      if (hasEvent) continue;
      if (r.when.length === 0) continue;
      const holds = this.stateHolds(r, {});
      const was = this.edge.get(r.id) ?? false;
      if (holds && !was) this.fire(r, {});
      this.edge.set(r.id, holds);
    }
  }

  private matchEvent(c: Condition, ctx: RuleContext): boolean {
    const p = c.params;
    switch (c.type) {
      case 'sceneStart': return true;
      case 'tap': {
        const t = String(p.target ?? '*');
        if (t === '*' || t === 'anywhere' || t === '') return true;
        return this.host.matchActor(t, ctx.tapped, ctx);
      }
      case 'swipe': {
        const minSpeed = Number(p.minSpeed ?? 0);
        if (ctx.swipe && ctx.swipe.speed < minSpeed) return false;
        const t = String(p.target ?? 'anywhere');
        if (t === '*' || t === 'anywhere' || t === '') return true;
        return this.host.matchActor(t, ctx.tapped, ctx);
      }
      case 'keyDown': return !p.key || String(p.key).toLowerCase() === String(ctx.key ?? '').toLowerCase();
      case 'collide': case 'enter': case 'exit': {
        const a = String(p.a ?? '*'), b = String(p.b ?? '*');
        const ma = (ref: string, actor: Actor | null | undefined) => ref === '*' || ref === '' || this.host.matchActor(ref, actor, ctx);
        return (ma(a, ctx.a) && ma(b, ctx.b)) || (ma(a, ctx.b) && ma(b, ctx.a));
      }
      case 'lands': {
        if (!ctx.land) return false;
        const t = String(p.target ?? '*');
        if (t !== '*' && !this.host.matchActor(t, ctx.land.actor, ctx)) return false;
        const inParam = String(p.in ?? 'any');
        if (inParam === 'in' && !ctx.land.inside) return false;
        if (inParam === 'out' && ctx.land.inside) return false;
        const side = String(p.side ?? 'any');
        if (side === 'any' || side === '') return true;
        if (side === 'out') return !ctx.land.inside;
        return ctx.land.side === side;
      }
      case 'animationEnd': return (!p.target || this.host.matchActor(String(p.target), ctx.a, ctx)) && (!p.clip || p.clip === ctx.clip);
      case 'timerDone': return String(p.name ?? '') === String(ctx.timer ?? '');
      default: return false;
    }
  }

  /** Whether a beat this rule waits for has come since it was asked last. The first time it only looks where the count is; a song that changed counts from 0. */
  private beatCame(r: Rule, c: Condition): boolean {
    const m = this.host.music;
    if (!m) return false;
    const done = beatsDone(m.beat, Number(c.params.every ?? 1), m.swing);
    const last = this.lastBeat.get(r.id) ?? { turn: m.turn, done };
    this.lastBeat.set(r.id, { turn: m.turn, done });
    return done > (last.turn === m.turn ? last.done : 0);
  }

  /** The beat nearest to this moment (for a tap: to the moment the finger came down), and how far off it is, in beats. */
  private nearestBeat(m: BeatClock, ctx: RuleContext): { key: string; off: number } {
    const beat = ctx.pressed?.turn === m.turn ? ctx.pressed.beat : m.beat;
    return { key: `${m.turn}:${Math.round(beat)}`, off: Math.abs(beat - Math.round(beat)) };
  }

  private stateHolds(r: Rule, ctx: RuleContext): boolean {
    for (const c of r.when) {
      if (isEventCondition(c)) continue;
      if (!(c.type === 'onBeat' ? this.onBeat(r, c, ctx) : this.state(c, ctx))) return false;
    }
    return true;
  }

  private onBeat(r: Rule, c: Condition, ctx: RuleContext): boolean {
    const m = this.host.music;
    if (!m || (ctx.pressed?.turn === m.turn && ctx.pressed.wild)) return false;
    const [share, seconds] = ON_BEAT[String(c.params.window)] ?? ON_BEAT.normal;
    const { key, off } = this.nearestBeat(m, ctx);
    return off <= Math.min(share, (seconds * m.bpm) / 60) && this.hitBeat.get(r.id) !== key;
  }

  private state(c: Condition, ctx: RuleContext): boolean {
    const p = c.params;
    switch (c.type) {
      case 'near': {
        const a = this.resolve(String(p.a ?? ''), ctx), b = this.resolve(String(p.b ?? ''), ctx);
        if (!a || !b) return false;
        return a.distanceTo(b) <= Number(p.distance ?? 1);
      }
      case 'varCompare': {
        const v = this.host.getVar(String(p.name ?? ''));
        if (v === undefined) return false;
        return compareValues(v, String(p.op ?? 'eq'), p.value);
      }
      case 'varVsVar': {
        const v = this.host.getVar(String(p.name ?? ''));
        const w = this.host.getVar(String(p.other ?? ''));
        if (v === undefined || w === undefined) return false;
        return compareValues(v, String(p.op ?? 'gt'), w);
      }
      case 'chance': {
        const pct = Number(p.percent ?? 50);
        return (this.host.random?.() ?? Math.random()) * 100 < (Number.isFinite(pct) ? pct : 50);
      }
      case 'belowFloor': {
        const a = this.resolve(String(p.target ?? ''), ctx);
        return !!a && a.y < Number(p.y ?? -5);
      }
      default: return true;
    }
  }

  private resolve(ref: string, ctx: RuleContext): Actor | null {
    if (ref === '$tapped') return ctx.tapped ?? null;
    if (ref === '$a') return ctx.a ?? null;
    if (ref === '$b') return ctx.b ?? null;
    return this.host.find(ref);
  }

  private fire(r: Rule, ctx: RuleContext) {
    if (this.host.music && r.when.some((c) => c.type === 'onBeat')) this.hitBeat.set(r.id, this.nearestBeat(this.host.music, ctx).key);
    this.host.log(describeRule(r), r);
    this.host.runActions(r.then, ctx, r);
  }
}

// ---- Comparisons and variable maths, shared by rules, screens (Show when) and the game ----

type Val = number | string | boolean;

/** `a op b` with the varCompare operators (eq ne lt lte gt gte, or = != < <= > >=). Equality is loose ("3" is 3). */
export function compareValues(a: Val, op: string, b: Val | undefined): boolean {
  const n = Number(a), m = Number(b);
  switch (op) {
    case 'eq': case '=': case '==': return a == b; // eslint-disable-line eqeqeq
    case 'ne': case '!=': return a != b; // eslint-disable-line eqeqeq
    case 'lt': case '<': return n < m;
    case 'lte': case '<=': return n <= m;
    case 'gt': case '>': return n > m;
    case 'gte': case '>=': return n >= m;
    default: return false;
  }
}

/** A parameter that is a number, or the name of a variable holding one. NaN when neither. */
export function numOrVar(v: Val | undefined, getVar: (name: string) => Val | undefined): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === undefined) return NaN;
  const t = v.trim();
  if (t === '') return NaN;
  if (Number.isFinite(Number(t))) return Number(t);
  const x = getVar(t);
  return x === undefined ? NaN : Number(x);
}

// A tiny arithmetic parser (no eval): numbers, variables, + - * / % ( ), × ÷ −, min max round floor ceil abs.
type Expr = { k: 'n'; v: number } | { k: 'v'; name: string } | { k: 'u'; e: Expr } | { k: 'b'; op: string; a: Expr; b: Expr } | { k: 'f'; fn: string; args: Expr[] };
const FUNCS: Record<string, (...x: number[]) => number> = {
  min: (...x) => Math.min(...x), max: (...x) => Math.max(...x), round: (x, d = 0) => { const k = 10 ** d; return Math.round(x * k) / k; },
  floor: (x) => Math.floor(x), ceil: (x) => Math.ceil(x), abs: (x) => Math.abs(x),
};
const exprCache = new Map<string, Expr | string>();

/** Parses an expression; returns the tree, or a plain-language error. Cached, so rules can call it every time. */
export function parseExpr(src: string): Expr | string {
  const hit = exprCache.get(src);
  if (hit !== undefined) return hit;
  const text = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-');
  const toks = text.match(/\d+(?:\.\d+)?|\.\d+|[A-Za-z_][\w]*|[-+*/%(),]|\S/g) ?? [];
  let i = 0;
  const peek = () => toks[i];
  const fail = (msg: string): never => { throw new Error(msg); };
  const primary = (): Expr => {
    const t = toks[i++];
    if (t === undefined) return fail('The sum ends too early.');
    if (/^[\d.]/.test(t)) return { k: 'n', v: Number(t) };
    if (t === '(') { const e = sum(); if (toks[i++] !== ')') fail('A bracket is not closed.'); return e; }
    if (t === '-') return { k: 'u', e: primary() };
    if (t === '+') return primary();
    if (/^[A-Za-z_]/.test(t)) {
      if (peek() === '(') {
        const fn = t.toLowerCase();
        if (!FUNCS[fn]) fail(`${t}( ) is not a known function (min, max, round, floor, ceil, abs).`);
        i++;
        const args: Expr[] = [];
        if (peek() !== ')') { args.push(sum()); while (peek() === ',') { i++; args.push(sum()); } }
        if (toks[i++] !== ')') fail(`${t}( needs a closing bracket.`);
        if (args.length === 0) fail(`${t}( ) needs something inside.`);
        return { k: 'f', fn, args };
      }
      return { k: 'v', name: t };
    }
    return fail(`"${t}" is not allowed here.`);
  };
  const product = (): Expr => { let a = primary(); while (peek() === '*' || peek() === '/' || peek() === '%') { const op = toks[i++]; a = { k: 'b', op, a, b: primary() }; } return a; };
  const sum = (): Expr => { let a = product(); while (peek() === '+' || peek() === '-') { const op = toks[i++]; a = { k: 'b', op, a, b: product() }; } return a; };
  let out: Expr | string;
  try {
    if (toks.length === 0) fail('Write a sum, e.g. score * 2 + bonus.');
    out = sum();
    if (i < toks.length) fail(`"${toks[i]}" is not expected there.`);
  } catch (e) { out = (e as Error).message; }
  if (exprCache.size > 500) exprCache.clear();
  exprCache.set(src, out);
  return out;
}

/** Variable names an expression reads (for checks and renames). */
export function exprVariables(src: string): string[] {
  const e = parseExpr(src);
  const out = new Set<string>();
  const walk = (x: Expr) => { if (x.k === 'v') out.add(x.name); else if (x.k === 'u') walk(x.e); else if (x.k === 'b') { walk(x.a); walk(x.b); } else if (x.k === 'f') x.args.forEach(walk); };
  if (typeof e !== 'string') walk(e);
  return [...out];
}

/** Works an expression out. NaN when it does not parse or a variable is missing. */
export function evalExpr(src: string, getVar: (name: string) => Val | undefined): number {
  const e = parseExpr(src);
  if (typeof e === 'string') return NaN;
  const ev = (x: Expr): number => {
    switch (x.k) {
      case 'n': return x.v;
      case 'v': { const v = getVar(x.name); return v === undefined ? NaN : typeof v === 'boolean' ? (v ? 1 : 0) : Number(v); }
      case 'u': return -ev(x.e);
      case 'f': return FUNCS[x.fn](...x.args.map(ev));
      case 'b': { const a = ev(x.a), b = ev(x.b); return x.op === '+' ? a + b : x.op === '-' ? a - b : x.op === '*' ? a * b : x.op === '/' ? a / b : a % b; }
    }
  };
  return ev(e);
}

/** "red, blue, 3" → ['red', 'blue', 3]: numbers and true/false come out typed. */
export function splitValues(text: string): Val[] {
  return text.split(/[,;\n]/).map((x) => x.trim()).filter((x) => x !== '').map((x) => (Number.isFinite(Number(x)) ? Number(x) : x === 'true' ? true : x === 'false' ? false : x));
}

/**
 * The variable maths actions (mulVar, clampVar, randomVar, calcVar, pickVar). Returns false for any other
 * action type. A result that is not a finite number leaves the variable as it was.
 */
export function applyVarAction(a: Action, getVar: (name: string) => Val | undefined, setVar: (name: string, v: Val) => void, random: () => number = Math.random): boolean {
  const p = a.params;
  const name = String(p.name ?? '');
  const set = (v: number) => { if (name && Number.isFinite(v)) setVar(name, v); };
  const num = (k: string) => numOrVar(p[k], getVar);
  switch (a.type) {
    case 'mulVar': { const by = num('by'); set(Number(getVar(name) ?? 0) * (Number.isFinite(by) ? by : 1)); return true; }
    case 'clampVar': {
      let v = Number(getVar(name) ?? 0);
      const lo = num('min'), hi = num('max');
      if (Number.isFinite(lo)) v = Math.max(lo, v);
      if (Number.isFinite(hi)) v = Math.min(hi, v);
      set(v);
      return true;
    }
    case 'randomVar': {
      let lo = num('min'), hi = num('max');
      if (!Number.isFinite(lo)) lo = 0;
      if (!Number.isFinite(hi)) hi = lo;
      const a = Math.ceil(Math.min(lo, hi)), b = Math.floor(Math.max(lo, hi));
      set(b < a ? a : a + Math.min(b - a, Math.floor(random() * (b - a + 1))));
      return true;
    }
    case 'calcVar': set(evalExpr(String(p.expr ?? ''), getVar)); return true;
    case 'pickVar': { const list = splitValues(String(p.values ?? '')); if (name && list.length) setVar(name, list[Math.min(list.length - 1, Math.floor(random() * list.length))]); return true; }
    default: return false;
  }
}

// ---- Human-readable descriptions, shared with the Logic screen ----

const OP_WORDS: Record<string, string> = { eq: 'is', '=': 'is', '==': 'is', ne: 'is not', '!=': 'is not', lt: 'is under', '<': 'is under', lte: 'is at most', '<=': 'is at most', gt: 'is over', '>': 'is over', gte: 'reaches', '>=': 'reaches' };

export function describeCondition(c: Condition, name: (ref: string) => string = (x) => x): string {
  const p = c.params;
  const s = (k: string, d = '') => String(p[k] ?? d);
  switch (c.type) {
    case 'sceneStart': return 'the scene starts';
    case 'every': return `every ${s('seconds', '1')} s`;
    case 'tap': return s('target', '*') === '*' || s('target') === 'anywhere' ? 'the player taps anywhere' : `the player taps ${name(s('target'))}`;
    case 'swipe': return s('target', 'anywhere') === 'anywhere' || s('target') === '*' ? 'the player swipes' : `the player swipes on ${name(s('target'))}`;
    case 'keyDown': return `key ${s('key', 'any')} is pressed`;
    case 'collide': return `${name(s('a', 'anything'))} touches ${name(s('b', 'anything'))}`;
    case 'enter': return `${name(s('a'))} enters ${name(s('b'))}`;
    case 'exit': return `${name(s('a'))} leaves ${name(s('b'))}`;
    case 'lands': return `${name(s('target', 'the ball'))} lands${s('in', 'any') === 'in' ? ' in' : s('in', 'any') === 'out' ? ' out' : ''}${s('side', 'any') === 'any' ? '' : ` on the ${s('side')} side`}`;
    case 'near': return `${name(s('a'))} is within ${s('distance', '1')} m of ${name(s('b'))}`;
    case 'varCompare': {
      const ops = OP_WORDS;
      return `${s('name')} ${ops[s('op', 'eq')] ?? s('op')} ${s('value')}`;
    }
    case 'varVsVar': return `${s('name')} ${OP_WORDS[s('op', 'gt')] ?? s('op')} ${s('other')}`;
    case 'chance': return `a ${s('percent', '50')}% chance`;
    case 'belowFloor': return `${name(s('target'))} falls below ${s('y', '-5')}`;
    case 'animationEnd': return `${name(s('target'))} finishes ${s('clip')}`;
    case 'timerDone': return `timer ${s('name')} ends`;
    case 'varChanged': return `${s('name')} changes`;
    case 'beat': { const n = Number(p.every ?? 1); return n === 0.5 ? 'twice a beat' : n > 1 ? `every ${n} beats` : 'every beat'; }
    case 'onBeat': return `it is right on the beat${s('window', 'normal') === 'normal' ? '' : ` (${s('window')})`}`;
    default: return c.type;
  }
}

export function describeAction(a: Action, name: (ref: string) => string = (x) => x): string {
  const p = a.params;
  const s = (k: string, d = '') => String(p[k] ?? d);
  switch (a.type) {
    case 'setVar': return `${s('name')} = ${s('value')}`;
    case 'addVar': return `${s('name')} ${Number(p.value ?? 1) >= 0 ? '+' : '-'} ${Math.abs(Number(p.value ?? 1))}`;
    case 'toggleVar': return `toggle ${s('name')}`;
    case 'playAnim': return `Play animation: ${s('clip')} on ${name(s('target'))}`;
    case 'playSound': return `Sound: ${p.target ? name(s('target')) : s('preset')}`;
    case 'goToScene': return `Go to scene: ${name(s('scene'))}`;
    case 'showScreen': return `Show screen: ${name(s('screen'))}`;
    case 'hideScreen': return `Hide screen: ${name(s('screen'))}`;
    case 'spawn': return `Spawn ${name(s('template'))}${p.at ? ` at ${name(s('at'))}` : ''}`;
    case 'destroy': return `Remove ${name(s('target'))}`;
    case 'show': return `Show ${name(s('target'))}`;
    case 'hide': return `Hide ${name(s('target'))}`;
    case 'moveTo': return `Move ${name(s('target'))} to ${name(s('to'))}`;
    case 'teleport': return `Put ${name(s('target'))} at ${name(s('to'))}`;
    case 'launch': return `Launch ${name(s('target'))} ${s('direction') === 'swipe' ? 'along the swipe' : s('direction', 'forward')}`;
    case 'setSpeedScale': if (p.absolute === true || p.absolute === 'true') return Number(p.factor ?? 1) === 0 ? `Stop ${name(s('target'))}` : `${name(s('target'))} speed = ${Number(p.factor ?? 1)}× normal`;
      return `${name(s('target'))} speed ${Number(p.factor ?? 1) >= 1 ? '+' : '-'} ${Math.round(Math.abs(Number(p.factor ?? 1) - 1) * 100)}%`;
    case 'addForce': return `Push ${name(s('target'))}`;
    case 'setLook': return `Look: ${s('look')}`;
    case 'log': return `Log: ${s('text')}`;
    case 'save': return 'Save progress';
    case 'startTimer': return `Start timer ${s('name')} (${s('seconds')} s)`;
    case 'slowMotion': return `Slow motion x${s('factor', '0.3')}`;
    case 'pause': return 'Pause';
    case 'resume': return 'Resume';
    case 'restartScene': return 'Restart the scene';
    case 'effect': return `${s('do', 'play')} effect ${name(s('target'))}`;
    case 'vibrate': return 'Vibrate';
    case 'endRun': return 'End the run';
    case 'levelDone': return 'Level done';
    case 'serve': return `Serve ${name(s('target'))} from ${name(s('from'))} to ${name(s('towards'))}`;
    case 'maxVar': return `${s('name')} = highest of ${s('name')} and ${s('from')}`;
    case 'shake': return 'Shake the camera';
    case 'flash': return `Flash ${s('color', 'white')}`;
    case 'burst': return `Particles at ${name(s('at', 'it'))}`;
    case 'popText': return `Show "${s('text', '+1')}" at ${name(s('at', 'it'))}`;
    case 'callScript': return `${name(s('target'))}.${s('method')}()`;
    case 'mulVar': return `${s('name')} × ${s('by', '2')}`;
    case 'clampVar': return `Keep ${s('name')} between ${s('min', '0')} and ${s('max', '10')}`;
    case 'randomVar': return `${s('name')} = random ${s('min', '1')} to ${s('max', '6')}`;
    case 'calcVar': return `${s('name')} = ${s('expr')}`;
    case 'pickVar': return `${s('name')} = one of ${s('values')}`;
    case 'postPulse': return 'Pulse the glow';
    case 'playMusic': return p.song ? `Change the music to ${songTitle(s('song'))}` : 'Change the music';
    case 'stopMusic': return 'Stop the music';
    case 'setLight': return `Light ${name(s('target'))}${p.intensity !== undefined ? ` to ${s('intensity')}` : ''}${p.color ? ` ${s('color')}` : ''}`;
    default: return a.type;
  }
}

export function describeRule(r: Rule, name?: (ref: string) => string): string {
  return `When ${r.when.map((c) => describeCondition(c, name)).join(' and ')} → ${r.then.map((a) => describeAction(a, name)).join(', ')}`;
}
