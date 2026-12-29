/**
 * Game plans: what the game-making AI (or an offline template) returns, and the builder that
 * turns one into a valid mMiner Project.
 *
 * The plan is deliberately a little looser than the project format: objects are named, not
 * id'd; assets are pack ids; behaviours are library preset ids or built-in kinds; params are
 * {key, value} pairs (structured outputs keep declared fields only). The builder resolves names,
 * repairs what it can (missing variables, fuzzy names, defaults) and drops what it cannot,
 * reporting both, so the studio can show the result and send real problems back for one repair.
 */
import type {
  Action, ActionType, BodyType, Condition, ConditionType, LookId, PostSettings, PrimitiveShape, Project,
  Rule, Scene, SceneObject, Screen, ScreenElement, Script, SettingDef, ShowWhen, UiThemeId, Variable, Vec3,
} from '@sap/mminer/core/schema';
import { artFor, backgroundFor, PART_WORDS } from './auto-art';
import { FEED_MODE_VAR } from '@sap/mminer/runtime/feed';
import * as pc from 'playcanvas';
import { uid } from '@sap/mminer/core/ids';
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable, POST_PRESETS } from '@sap/mminer/core/defaults';
import { BUILTINS, builtinDefaults } from '@sap/mminer/runtime/builtins';
import { BEHAVIOUR_PRESETS } from '@sap/mminer/runtime/behaviour-presets';
import { scriptInfo } from '@sap/mminer/play/script-info';
import { exprVariables } from '@sap/mminer/runtime/rules';
import { ACTIONS, CONDITIONS, coerceValue, exprProblem, isTrigger, LOOK_IDS, ruleProblems, SOUND_PRESETS, VARIABLE_NAME, type FieldDef } from '@/studio/logic/catalog';
import { PACK_ANIMS, PACK_IMAGES, PACK_MODELS, PACK_SPRITES, packAnimAsset, packImageAsset, packModelAsset, modelPlacement } from '@sap/mminer/library/pack';
import { MODELS } from '@sap/mminer/library/models';
import { CHARACTERS } from '@sap/mminer/library/characters';
import { EFFECTS } from '@sap/mminer/library/effects';
import { loadProblems } from '@sap/mminer/export/checks';
import { songById } from '@sap/mminer/library/songs';
import { songsFor } from '@sap/mminer/library/song-info';

// ---------- Plan types (mirrors the zod schema in server/ai-server.mjs) ----------

export type PlanValue = string | number | boolean;
export interface PlanParam { key: string; value: PlanValue }
export type PlanRole = 'menu' | 'play' | 'results' | 'other';
export type PlanPost = 'none' | keyof typeof POST_PRESETS;
export type PlanObjectKind = 'primitive' | 'sprite' | 'model' | 'character' | 'text' | 'effect' | 'marker' | 'light' | 'sound';

export interface PlanBehaviour { id: string; settings: PlanParam[] }

export interface PlanObject {
  name: string;
  kind: PlanObjectKind;
  /** Pack image / animated sprite / model id, "lib:<prop>", or a character preset. */
  asset: string | null;
  shape: PrimitiveShape | null;
  position: Vec3;
  /** Primitives: scale. Sprites: [width, height, 0]. Models: [h, h, h] = height. Text: [_, letter height, _]. */
  size: Vec3;
  rotation: Vec3 | null;
  color: string | null;
  text: string | null;
  effect: string | null;
  markerTag: string | null;
  physics: BodyType;
  collider: 'box' | 'sphere' | 'capsule' | null;
  bounce: number | null;
  gravityScale: number | null;
  visible: boolean;
  ignoreTaps: boolean;
  tags: string[];
  about: string | null;
  parent: string | null;
  behaviours: PlanBehaviour[];
}

export interface PlanStep { type: string; params: PlanParam[] }
export interface PlanRule { name: string; group: string | null; when: PlanStep[]; then: PlanStep[] }

export interface PlanCamera { position: Vec3; lookAt: Vec3 | null; orthoHeight: number | null; follow: string | null; followAxis: 'x' | 'y' | 'both' | null }

export interface PlanScene {
  name: string;
  role: PlanRole;
  about: string;
  look: LookId;
  background: string | null;
  post: PlanPost;
  gravity: number;
  floor: boolean;
  camera: PlanCamera;
  hud: string[];
  objects: PlanObject[];
  rules: PlanRule[];
}

export interface PlanElement {
  type: ScreenElement['type'];
  text: string | null;
  bind: string | null;
  max: number | null;
  maxVar: string | null;
  image: string | null;
  anchor: ScreenElement['anchor'];
  align: 'left' | 'center' | 'right' | null;
  size: 'small' | 'normal' | 'big' | 'huge' | null;
  color: string | null;
  style: 'primary' | 'ghost' | null;
  fireOnPress: boolean;
  showWhen: { name: string; op: ShowWhen['op']; value: PlanValue } | null;
  actions: PlanStep[];
}

export interface PlanScreen { name: string; kind: 'hud' | 'overlay'; pausesGame: boolean; background: string | null; elements: PlanElement[] }

export interface PlanScriptSetting { key: string; label: string; value: PlanValue; min: number | null; max: number | null; step: number | null; unit: string | null }
export interface PlanScript { name: string; scene: string; attachTo: string[]; about: string; source: string; settings: PlanScriptSetting[] }

export interface PlanVariable { name: string; value: PlanValue; saved: boolean }

export interface GamePlan {
  title: string;
  pitch: string;
  howToPlay: string[];
  mode: '2d' | '3d';
  ui: { theme: UiThemeId; primary: string | null; accent: string | null };
  /** A song's id, '' (choose for me), 'none', or 'keep' (leave the music as it is). Plans kept from before there was music have none: read it with planMusic. */
  music?: string;
  variables: PlanVariable[];
  screens: PlanScreen[];
  scenes: PlanScene[];
  scripts: PlanScript[];
  notes: string[];
}

/** The short "here's the plan" summary shown before building. */
export interface GameOutline {
  title: string;
  pitch: string;
  mode: '2d' | '3d';
  howToPlay: string[];
  scenes: Array<{ name: string; role: PlanRole; about: string }>;
  features: string[];
}

export interface BuildResult {
  project: Project;
  /** Things that were dropped or are still broken: sent back to the AI for one repair. */
  issues: string[];
  /** Things the builder fixed on its own (auto-declared variables, renamed duplicates...). */
  fixes: string[];
}

// ---------- small coercions ----------

const THEMES: UiThemeId[] = ['clean', 'arcade', 'neon', 'candy', 'retro', 'storybook', 'noir', 'sport'];
const SHAPES: PrimitiveShape[] = ['box', 'sphere', 'capsule', 'cylinder', 'cone', 'plane', 'torus'];
const BODIES: BodyType[] = ['none', 'static', 'dynamic', 'kinematic', 'trigger'];
const OPS: ShowWhen['op'][] = ['eq', 'ne', 'lt', 'lte', 'gt', 'gte'];
const FREE_REFS = new Set(['*', 'anywhere', 'anything', '$tapped', '$a', '$b']);

const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : d);
const num = (v: unknown, d: number): number => { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN; return Number.isFinite(n) ? n : d; };
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const hex = (v: unknown): string | undefined => { const s = str(v).trim(); return /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s) ? s.toUpperCase() : undefined; };
function vec(v: unknown, d: Vec3): Vec3 {
  const a = arr<unknown>(v);
  return [num(a[0], d[0]), num(a[1], d[1]), num(a[2], d[2])];
}
/** true / "true" / "yes" / "on" / 1 → true; anything else false. */
const truthy = (v: unknown): boolean => v === true || v === 1 || (typeof v === 'string' && /^(true|yes|on|1)$/i.test(v.trim()));
/** A number kept inside its catalogue range; each repair is reported. */
function clampTo(ctx: { fixes: string[] }, n: number, min: number | undefined, max: number | undefined, what: string): number {
  const c = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
  if (c !== n) ctx.fixes.push(`${what} was ${n}, outside ${min ?? '…'}..${max ?? '…'}; set to ${c}.`);
  return c;
}
const norm = (s: string) => s.replace(/[\s_-]+/g, '').toLowerCase();
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const plain = (v: unknown): v is PlanValue => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
/** Values may arrive as text ("3", "true"): numbers and true/false become typed, other text stays. */
export function loose(v: PlanValue): PlanValue {
  if (typeof v !== 'string') return v;
  const t = v.trim();
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (t !== '' && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return Number(t);
  return v;
}
/** Param keys whose value is always text (never turned into a number). */
const TEXT_KEYS = new Set(['text', 'color', 'color2', 'values', 'expr', 'name', 'shape', 'scene', 'screen', 'clip', 'key', 'look', 'method', 'transition', 'do', 'side', 'in', 'op', 'direction', 'preset', 'target', 'a', 'b', 'at', 'to', 'from', 'towards', 'template', 'other', 'by']);

/** The id of the song an answer names, by its id or its name ("Kite Weather"); undefined when we have no such song. */
const songId = (v: unknown): string | undefined => songById(slug(str(v).replace(/['’]/g, '')))?.id;

/**
 * What a plan says about the music: the id of a song we have, 'none', or 'keep' for everything that names neither ('keep'
 * itself, '', nothing, an unknown song). In a new game 'keep' leaves the choice to the studio (buildProjectFromPlan); in a
 * change the music stays the creator's (mergeChange).
 */
export function planMusic(plan: Pick<GamePlan, 'music'>): string {
  return songId(plan.music) ?? (str(plan.music).trim().toLowerCase() === 'none' ? 'none' : 'keep');
}

/** {key, value} pairs (or a plain object) to a params record. */
export function pairsToParams(list: unknown): Record<string, PlanValue> {
  const out: Record<string, PlanValue> = {};
  if (Array.isArray(list)) {
    for (const p of list) if (p && typeof p === 'object' && typeof (p as PlanParam).key === 'string' && plain((p as PlanParam).value)) out[(p as PlanParam).key] = (p as PlanParam).value;
  } else if (list && typeof list === 'object') {
    for (const [k, v] of Object.entries(list as Record<string, unknown>)) if (plain(v)) out[k] = v;
  }
  return out;
}

function prettyKey(k: string): string { return k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()); }

/**
 * A character's size[1] is its height in metres (1.75 adults, about 1.2 kids). A uniform size of 1 or
 * less ([1, 1, 1], [0.8, 0.8, 0.8]) is a scale written by habit: it becomes 1.75 × that.
 */
function characterHeight(ctx: Ctx, size: unknown, who: string): number {
  const s = arr<unknown>(size).map((v) => num(v, 0));
  const h = s[1] ?? 0;
  if (!(h > 0)) return 1.75;
  if (s.length === 3 && s[0] === h && s[2] === h && h <= 1) {
    const out = Math.round(1.75 * h * 100) / 100;
    ctx.fixes.push(`${who}: size [${s.join(', ')}] read as a scale; a character's size[1] is its height, so it is ${out} m tall.`);
    return Math.max(0.5, out);
  }
  return clampTo(ctx, h, 0.5, 3, `${who}: character height`);
}

/**
 * A library model's height from the plan's size (decision: size[1] = height in metres). Missing → its
 * natural height. A uniform size far below the natural height ([0.5, 0.5, 0.5] for a 2.4 m train) is a
 * raw scale, so it is turned into metres (scale × natural height).
 */
function modelHeight(ctx: Ctx, size: unknown, natural: number, who: string): number {
  const s = arr<unknown>(size).map((v) => num(v, 0));
  const h = s[1] ?? 0;
  if (!(h > 0)) return natural;
  const uniform = s.length === 3 && s[0] === h && s[2] === h;
  if (uniform && natural > 0 && h <= 1.5 && h < natural * 0.35) {
    const out = Math.round(h * natural * 100) / 100;
    ctx.fixes.push(`${who}: size ${h} read as a scale of its ${natural} m natural height, so it is ${out} m tall (size[1] is the height in metres).`);
    return out;
  }
  return h;
}

// ---------- asset helpers ----------

/** Height of a procedural prop when built at the origin (for sizing it to a wanted height). */
function propHeight(objs: SceneObject[]): number {
  let top = 0;
  for (const o of objs) {
    if (o.kind === 'light' || o.kind === 'group') continue;
    top = Math.max(top, o.position[1] + Math.abs(o.scale[1]) / 2);
  }
  return top > 0.05 ? top : 1;
}

export function findPreset(id: string) {
  const s = slug(id);
  return BEHAVIOUR_PRESETS.find((p) => p.id === s) ?? BEHAVIOUR_PRESETS.find((p) => norm(p.name) === norm(id));
}

function findBuiltin(id: string) {
  if (BUILTINS[id]) return BUILTINS[id];
  return Object.values(BUILTINS).find((b) => b.id.toLowerCase() === id.toLowerCase() || norm(b.label) === norm(id));
}

/** Known ids a plan may use for assets, for messages and tests. */
export function assetKind(id: string): 'image' | 'background' | 'anim' | 'model' | 'prop' | 'character' | null {
  if (!id) return null;
  if (id.startsWith('lib:')) return MODELS.some((m) => m.id === id.slice(4)) ? 'prop' : null;
  const im = PACK_IMAGES.find((i) => i.id === id);
  if (im) return im.set === 'Backgrounds' ? 'background' : 'image';
  if (PACK_SPRITES.some((s) => s.id === id)) return 'anim';
  if (PACK_MODELS.some((m) => m.id === id)) return 'model';
  if (CHARACTERS.some((c) => c.id === id)) return 'character';
  return null;
}

// ---------- the builder ----------

interface Ctx {
  project: Project;
  issues: string[];
  fixes: string[];
  plan: GamePlan;
  /** Objects that got library art in place of a shape build: their leftover parts are removed. */
  arted?: Set<string>;
}

function declare(ctx: Ctx, name: string, value: PlanValue = 0, why = ''): boolean {
  if (!name) return false;
  // feedMode is built in (the game feed's mode): declaring it would hide the engine's own value.
  if (name === FEED_MODE_VAR) return true;
  if (ctx.project.variables.some((v) => v.name === name)) return true;
  if (!VARIABLE_NAME.test(name)) { ctx.issues.push(`"${name}" is not a valid variable name${why ? ` (${why})` : ''}.`); return false; }
  ctx.project.variables.push(newVariable(name, value, false));
  ctx.fixes.push(`Declared the variable ${name}${why ? ` (used by ${why})` : ''}.`);
  return true;
}

function varType(ctx: Ctx, name: string): Variable['type'] | undefined { return ctx.project.variables.find((v) => v.name === name)?.type; }

/** Resolves an object reference to a canonical name, tag ref or wildcard; null when nothing matches. */
function resolveRef(scene: Scene, ref: string, opts: { point?: boolean } = {}): string | null {
  const r = ref.trim();
  if (FREE_REFS.has(r)) return r;
  if (r === '') return null;
  if (r.startsWith('towards:')) { const x = resolveRef(scene, r.slice(8), { point: true }); return x ? `towards:${x}` : null; }
  if (r.startsWith('tag:')) {
    const t = r.slice(4).trim().toLowerCase();
    if (scene.objects.some((o) => o.tags.some((x) => x.toLowerCase() === t))) return `tag:${t}`;
    const named = scene.objects.find((o) => norm(o.name) === norm(t));
    return named ? named.name : null;
  }
  const exact = scene.objects.find((o) => o.name === r || o.id === r);
  if (exact) return exact.name;
  const loose = scene.objects.find((o) => norm(o.name) === norm(r));
  if (loose) return loose.name;
  const low = r.toLowerCase();
  if (opts.point && scene.objects.some((o) => o.marker && o.marker.tag.toLowerCase() === low)) return r;
  if (scene.objects.some((o) => o.tags.some((t) => t.toLowerCase() === low))) return `tag:${low}`;
  return null;
}

function resolveSceneName(ctx: Ctx, ref: string): string | null {
  const s = ctx.project.scenes.find((x) => x.name === ref) ?? ctx.project.scenes.find((x) => norm(x.name) === norm(ref));
  return s ? s.name : null;
}
function resolveScreenName(ctx: Ctx, ref: string): string | null {
  const s = ctx.project.screens.find((x) => x.name === ref) ?? ctx.project.screens.find((x) => norm(x.name) === norm(ref));
  return s ? s.name : null;
}

/** A scene-free stand-in used for screen button actions: every object of every scene. */
function allObjectsScene(project: Project): Scene {
  const s = newScene('_all', project.mode === '2d' ? '2d' : undefined);
  s.objects = project.scenes.flatMap((x) => x.objects);
  return s;
}

/**
 * Cleans one condition or action against the catalogue. Returns null when it cannot be repaired.
 * `scene` is null for screen buttons (object refs checked against every scene).
 */
function cleanStep(ctx: Ctx, scene: Scene, step: unknown, kind: 'condition' | 'action', where: string): Condition | Action | null {
  const s = step as Partial<PlanStep> | null;
  const type = str(s?.type);
  const defs = (kind === 'condition' ? CONDITIONS : ACTIONS) as Record<string, { fields: FieldDef[] } | undefined>;
  const def = defs[type];
  if (!def) { ctx.issues.push(`${where}: there is no ${kind} type "${type}".`); return null; }
  const given = pairsToParams((s as { params?: unknown })?.params);
  // setSpeedScale multiplies; a factor of 0 (or less) only makes sense as "set to": freeze.
  if (type === 'setSpeedScale' && !truthy(given.absolute) && given.factor !== undefined && num(given.factor, 1) <= 0) {
    given.absolute = true; given.factor = 0;
    ctx.fixes.push(`${where}: setSpeedScale with factor 0 multiplies by nothing, made it absolute (freeze).`);
  }
  const params: Record<string, PlanValue> = {};
  // Keep the action's own extra keys the catalogue does not list (playSound target, burst color2...).
  for (const [k, v] of Object.entries(given)) params[k] = TEXT_KEYS.has(k) ? v : loose(v);
  for (const f of def.fields) {
    const v = given[f.key];
    if (v === undefined || v === '') {
      if (f.kind === 'object' && f.any) { params[f.key] = f.any.value; continue; }
      if (f.optional || (f.kind === 'object' && f.point)) { delete params[f.key]; continue; }
      if (f.kind === 'sound') { if (given.target === undefined) params.preset = 'pop'; continue; }
      if (f.default !== undefined) { params[f.key] = f.default; continue; }
      if (f.kind === 'variable' || f.kind === 'object' || f.kind === 'scene' || f.kind === 'screen' || f.kind === 'song') { ctx.issues.push(`${where}: ${type} needs "${f.key}".`); return null; }
      continue;
    }
    switch (f.kind) {
      case 'object': {
        const r = resolveRef(scene, str(v), { point: f.point });
        if (!r) { ctx.issues.push(`${where}: ${type} ${f.key} names "${str(v)}", which is not in the scene.`); return null; }
        params[f.key] = r; break;
      }
      case 'variable': {
        const name = str(v).trim();
        const type0: PlanValue = type === 'toggleVar' ? false : type === 'pickVar' ? '' : 0;
        if (!declare(ctx, name, type0, `${where}`)) return null;
        params[f.key] = name; break;
      }
      case 'amount': {
        if (typeof v === 'string' && v.trim() !== '' && !Number.isFinite(Number(v))) { if (!declare(ctx, v.trim(), 0, where)) return null; }
        else if (typeof v === 'string') { params[f.key] = v.trim() === '' ? '' : Number(v); }
        break;
      }
      case 'expr': {
        const e = str(v);
        const why = exprProblem(e);
        if (why) { ctx.issues.push(`${where}: the sum "${e}" does not read: ${why}`); return null; }
        for (const name of exprVariables(e)) declare(ctx, name, 0, where);
        params[f.key] = e; break;
      }
      case 'scene': {
        const r = resolveSceneName(ctx, str(v));
        if (!r) { ctx.issues.push(`${where}: no scene called "${str(v)}".`); return null; }
        params[f.key] = r; break;
      }
      case 'screen': {
        const r = resolveScreenName(ctx, str(v));
        if (!r) { ctx.issues.push(`${where}: no screen called "${str(v)}".`); return null; }
        params[f.key] = r; break;
      }
      case 'sound': {
        const p = str(v);
        if (!(SOUND_PRESETS as readonly string[]).includes(p)) {
          const r = resolveRef(scene, p);
          if (r && !r.startsWith('tag:') && !FREE_REFS.has(r)) { delete params.preset; params.target = r; }
          else { params.preset = 'pop'; ctx.fixes.push(`${where}: unknown sound "${p}" became pop.`); }
        }
        break;
      }
      case 'song': {
        const id = songId(v);
        if (!id) { ctx.issues.push(`${where}: no song called "${str(v)}".`); return null; }
        params[f.key] = id; break;
      }
      case 'look': params[f.key] = oneOf(v, LOOK_IDS, 'sunny'); break;
      case 'number': {
        const n = num(v, typeof f.default === 'number' ? f.default : 0);
        // A freeze (setSpeedScale to 0 with absolute) may go below the multiplier's lowest step.
        const min = type === 'setSpeedScale' && f.key === 'factor' && truthy(given.absolute) ? 0 : f.min;
        params[f.key] = clampTo(ctx, n, min, f.max, `${where}: ${type} ${f.key}`);
        break;
      }
      case 'boolean': params[f.key] = truthy(v); break;
      case 'select': {
        const opts = (f.options ?? []).map((o) => o.value);
        // A choice of numbers takes the nearest one: "every 8 beats" is not on the list.
        if (typeof f.default === 'number') { const n = num(v, f.default); params[f.key] = opts.map(Number).reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a)); }
        else if (opts.length && !opts.includes(str(v))) params[f.key] = (f.default as PlanValue) ?? opts[0];
        break;
      }
      case 'direction': {
        const d = str(v);
        if (d.startsWith('towards:')) { const r = resolveRef(scene, d, { point: true }); if (!r) { ctx.issues.push(`${where}: launch towards "${d.slice(8)}", which is not in the scene.`); return null; } params[f.key] = r; }
        else if (!['swipe', 'up', 'forward'].includes(d)) params[f.key] = 'forward';
        break;
      }
      default: break;
    }
  }
  // A sound action given as target (a sound object) wins over a preset.
  if (type === 'playSound' && typeof params.target === 'string') {
    const r = resolveRef(scene, params.target);
    if (r && !r.startsWith('tag:')) { params.target = r; delete params.preset; }
    else { delete params.target; if (!params.preset) params.preset = 'pop'; }
  }
  // Values compared with or set on a variable take that variable's type.
  if ((type === 'setVar' || type === 'varCompare') && params.value !== undefined) {
    const t = varType(ctx, str(params.name));
    if (t) params.value = coerceValue(params.value, t);
  }
  if ((type === 'addVar') && typeof params.value === 'string') params.value = num(params.value, 1);
  if (type === 'setSpeedScale') { if (truthy(params.absolute)) params.absolute = true; else delete params.absolute; }
  return { type: type as ConditionType & ActionType, params };
}

function cleanRule(ctx: Ctx, scene: Scene, raw: unknown, index: number): Rule | null {
  const r = raw as Partial<PlanRule> | null;
  const name = str(r?.name, `Rule ${index + 1}`);
  const where = `Rule "${name}" (${scene.name})`;
  const when = arr<unknown>(r?.when).map((c) => cleanStep(ctx, scene, c, 'condition', where)).filter((c): c is Condition => !!c);
  const then = arr<unknown>(r?.then).map((a) => cleanStep(ctx, scene, a, 'action', where)).filter((a): a is Action => !!a);
  const brokenWhen = arr<unknown>(r?.when).length !== when.length;
  if (brokenWhen || when.length === 0 || then.length === 0) {
    if (!brokenWhen && (when.length === 0 || then.length === 0)) ctx.issues.push(`${where} was left out: it needs a "when" and a "then".`);
    else if (brokenWhen) ctx.issues.push(`${where} was left out because one of its conditions could not be used.`);
    return null;
  }
  // Only the first trigger counts: drop the others rather than confuse the creator.
  const triggers = when.filter((c) => isTrigger(c.type));
  const kept = triggers.length > 1 ? when.filter((c) => !isTrigger(c.type) || c === triggers[0]) : when;
  if (kept.length !== when.length) ctx.fixes.push(`${where}: kept only its first trigger.`);
  const rule: Rule = { id: uid('r'), name, on: true, when: kept, then, group: str(r?.group) || undefined };
  const probs = ruleProblems(rule).filter((p) => !p.startsWith('Only the first trigger'));
  if (probs.length) { ctx.issues.push(`${where}: ${probs.join(' ')}`); return null; }
  compoundingSpeed(ctx, rule, where);
  return rule;
}

/**
 * setSpeedScale multiplies. Run from a repeating trigger with no check that stops it, the speed grows
 * (or shrinks) without end: 1.1 every 5 s is 3× after a minute and 10× after two.
 */
function compoundingSpeed(ctx: Ctx, rule: Rule, where: string) {
  const trig = rule.when.find((c) => isTrigger(c.type));
  const repeats = trig?.type === 'every' || trig?.type === 'timerDone' || trig?.type === 'beat';
  const gated = rule.when.some((c) => c.type === 'varCompare' || c.type === 'varVsVar');
  if (!repeats || gated) return;
  // Beats at 120 a minute: near enough for a warning, whichever song it is.
  const secs = trig!.type === 'every' ? Math.max(0.05, num(trig!.params.seconds, 1)) : trig!.type === 'beat' ? num(trig!.params.every, 1) / 2 : 10;
  for (const a of rule.then) {
    if (a.type !== 'setSpeedScale' || a.params.absolute === true) continue;
    const f = num(a.params.factor, 1);
    if (f === 1) continue;
    const perMinute = Math.pow(f, 60 / secs);
    if (perMinute > 2.5 || perMinute < 0.4) {
      ctx.issues.push(`${where}: setSpeedScale multiplies by ${f} every ${trig!.type === 'timerDone' ? 'timer' : `${secs} s`} with nothing to stop it, so after one minute things move ${perMinute.toFixed(1)}× as fast and it keeps growing. Add a check (varCompare on a level/speed variable) that caps it, or use absolute: true with the factor for each level.`);
    }
  }
}

function cameraRotation(pos: Vec3, at: Vec3): Vec3 {
  const dx = at[0] - pos[0], dy = at[1] - pos[1], dz = at[2] - pos[2];
  const flat = Math.hypot(dx, dz);
  const pitch = (Math.atan2(dy, flat) * 180) / Math.PI;
  const yaw = (Math.atan2(-dx, -dz) * 180) / Math.PI;
  return [Math.round(pitch * 10) / 10, Math.round(yaw * 10) / 10, 0];
}

/** Builds one object (or a little family for procedural props). The first is the root. */
function buildObject(ctx: Ctx, scene: Scene, raw: unknown, mode: '2d' | '3d', orthoHeight: number, camPos: Vec3): SceneObject[] {
  const p = raw as Partial<PlanObject>;
  const name = str(p.name).trim() || 'Thing';
  let kind = oneOf<PlanObjectKind>(p.kind, ['primitive', 'sprite', 'model', 'character', 'text', 'effect', 'marker', 'light', 'sound'], 'primitive');
  const kind0 = kind;
  const pos = vec(p.position, [0, 0, 0]);
  let asset = str(p.asset).trim();
  let color = hex(p.color);
  const is2d = mode === '2d';
  // Auto art: a visible thing without a (valid) picture gets library art whose name fits it.
  const tagWords = arr<unknown>(p.tags).map((t) => str(t));
  const knownPicture = (id: string) => PACK_IMAGES.some((i) => i.id === id) || PACK_SPRITES.some((x) => x.id === id);
  const knownModel = (id: string) => PACK_MODELS.some((m) => m.id === id) || (id.startsWith('lib:') && MODELS.some((m) => m.id === id.slice(4)));
  if ((kind === 'sprite' && !knownPicture(asset)) || (kind === 'primitive' && is2d)) {
    const art = artFor(name, tagWords);
    if (art && art.kind !== 'model') {
      ctx.fixes.push(`${name} (${scene.name}) uses the library picture "${art.id}".`);
      (ctx.arted ??= new Set()).add(norm(name));
      kind = 'sprite'; asset = art.id;
      // A colour meant for a plain shape would muddy the picture.
      if (kind0 === 'primitive') color = undefined;
    }
  } else if ((kind === 'model' && !knownModel(asset)) || (kind === 'primitive' && !is2d)) {
    const art = artFor(name, tagWords, 'model');
    if (art) { ctx.fixes.push(`${name} (${scene.name}) uses the library model "${art.id}".`); kind = 'model'; asset = art.id; if (kind0 === 'primitive') color = undefined; }
  }
  let out: SceneObject[] = [];
  let o: SceneObject;

  const assets = ctx.project.assets;
  const addAsset = (r: { asset: { id: string }; added: boolean }) => { if (r.added) assets.push(r.asset as Project['assets'][number]); return r.asset.id; };

  switch (kind) {
    case 'sprite': {
      o = newObject('sprite', name, pos);
      const size = vec(p.size, [1, 1, 0]);
      const im = PACK_IMAGES.find((i) => i.id === asset);
      const sp = PACK_SPRITES.find((s) => s.id === asset);
      if (im) {
        const id = addAsset(packImageAsset(assets, im));
        const ratio = im.width / im.height;
        if (im.set === 'Backgrounds') {
          const h = Math.round(orthoHeight * 2 * 1.04 * 100) / 100;
          o.position = [camPos[0], camPos[1], -6];
          o.sprite = { asset: id, color: '#FFFFFF', width: Math.round(ratio * h * 100) / 100, height: h };
          o.locked = true; o.ignoreTaps = true;
        } else {
          const h = size[1] > 0 ? size[1] : size[0] > 0 ? size[0] / ratio : 1;
          o.sprite = { asset: id, color: color ?? '#FFFFFF', width: Math.round(ratio * h * 100) / 100, height: h };
        }
      } else if (sp) {
        const clips = sp.clips.map((c) => {
          const an = PACK_ANIMS.find((a) => a.id === c.anim)!;
          const id = addAsset(packAnimAsset(assets, an));
          return { name: c.name, asset: id, frames: an.frames, fps: an.fps, ...(an.loop ? {} : { loop: false }) };
        });
        const first = PACK_ANIMS.find((a) => a.id === sp.clips[0].anim)!;
        const ratio = first.frameWidth / first.frameHeight;
        const h = size[1] > 0 ? size[1] : sp.height;
        o.sprite = { asset: clips[0].asset, color: color ?? '#FFFFFF', width: Math.round(ratio * h * 100) / 100, height: h, frames: clips[0].frames, fps: clips[0].fps, clips };
      } else {
        if (asset) ctx.issues.push(`${name} (${scene.name}) asks for the picture "${asset}", which is not in the asset pack; it is drawn as a coloured rectangle.`);
        o.sprite = { color: color ?? '#F2B33D', width: size[0] > 0 ? size[0] : 1, height: size[1] > 0 ? size[1] : 1 };
      }
      out = [o];
      break;
    }
    case 'model': {
      const size = vec(p.size, [1, 1, 1]);
      const h = size[1] > 0 ? size[1] : 1;
      if (asset.startsWith('lib:') && MODELS.some((m) => m.id === asset.slice(4))) {
        const lib = MODELS.find((m) => m.id === asset.slice(4))!;
        const fam = lib.make([0, 0, 0]);
        const root = fam[0];
        const factor = h / propHeight(fam);
        if (fam.length === 1) {
          root.scale = root.scale.map((v) => Math.round(v * factor * 1000) / 1000) as Vec3;
          root.position = [pos[0], pos[1] + root.position[1] * factor, pos[2]];
        } else {
          root.scale = [factor, factor, factor].map((v) => Math.round(v * 1000) / 1000) as Vec3;
          root.position = pos;
          for (const c of fam.slice(1)) c.name = `${name} ${c.name.toLowerCase()}`;
        }
        root.name = name;
        o = root;
        out = fam;
        if (color && fam.length === 1 && root.render?.material) root.render.material.color = color;
      } else if (PACK_MODELS.some((m) => m.id === asset)) {
        const m = PACK_MODELS.find((x) => x.id === asset)!;
        const id = addAsset(packModelAsset(assets, m));
        // The plan gives the floor point and the height in metres: stand it there at that real height.
        const place = modelPlacement(m, pos, modelHeight(ctx, p.size, m.height, `${name} (${scene.name})`));
        o = newObject('model', name, place.position);
        o.scale = [place.scale, place.scale, place.scale];
        o.render = { asset: id, material: color ? { color } : {}, castShadows: !is2d, receiveShadows: true };
        o.physics = defaultPhysics('none', 'box');
        if (m.animated) o.behaviours.push(newBehaviour('builtin', 'animator', 'Animator', builtinDefaults('animator')));
        out = [o];
      } else {
        if (asset) ctx.issues.push(`${name} (${scene.name}) asks for the model "${asset}", which does not exist; a box stands in.`);
        o = newObject('primitive', name, [pos[0], pos[1] + h / 2, pos[2]]);
        o.scale = [size[0] || 1, h, size[2] || 1];
        o.render = { primitive: 'box', material: { color: color ?? '#B07A3F' }, castShadows: !is2d, receiveShadows: true };
        out = [o];
      }
      break;
    }
    case 'character': {
      o = newObject('character', name, pos);
      const preset = CHARACTERS.find((c) => c.id === asset) ?? CHARACTERS.find((c) => asset && norm(c.name) === norm(asset)) ?? CHARACTERS[0];
      if (asset && !CHARACTERS.some((c) => c.id === asset)) ctx.fixes.push(`${name}: unknown character "${asset}", used ${preset.id}.`);
      o.character = { preset: preset.id, colors: { ...preset.colors, ...(color ? { shirt: color } : {}) }, height: characterHeight(ctx, p.size, `${name} (${scene.name})`), prop: 'none' };
      out = [o];
      break;
    }
    case 'text': {
      o = newObject('text', name, pos);
      o.text = { text: str(p.text, name), size: num(arr<number>(p.size)[1], 0.6) || 0.6, color: color ?? '#F2F3F5', align: 'center' };
      out = [o];
      break;
    }
    case 'effect': {
      o = newObject('effect', name, pos);
      const fx = EFFECTS.find((e) => e.id === str(p.effect)) ?? EFFECTS.find((e) => e.id === 'sparkle')!;
      o.effect = { ...fx.def, ...(color ? { color } : {}) };
      out = [o];
      break;
    }
    case 'marker': {
      o = newObject('marker', name, pos);
      o.marker = { tag: str(p.markerTag).trim() || slug(name) || 'spawn', color: '#E05A5A' };
      out = [o];
      break;
    }
    case 'light': {
      o = newObject('light', name, pos);
      o.position = pos;
      o.light = { type: 'point', color: color ?? '#FFFFFF', intensity: 1.5, shadows: false, range: num(arr<number>(p.size)[0], 10) || 10 };
      out = [o];
      break;
    }
    case 'sound': {
      o = newObject('sound', name, pos);
      const preset = str(p.text) || asset;
      o.sound = { preset: (SOUND_PRESETS as readonly string[]).includes(preset) ? (preset as never) : 'pop', volume: 0.8, loop: preset === 'crowd', autoplay: preset === 'crowd' };
      out = [o];
      break;
    }
    default: {
      o = newObject('primitive', name, pos);
      const shape = oneOf(p.shape, SHAPES, 'box');
      o.scale = vec(p.size, [1, 1, is2d ? 0.2 : 1]).map((v) => (v === 0 ? 0.2 : v)) as Vec3;
      o.render = { primitive: shape, material: { color: color ?? '#F2B33D' }, castShadows: !is2d, receiveShadows: !is2d };
      out = [o];
      break;
    }
  }

  // Shared fields on the root.
  if (arr(p.rotation).length === 3) o.rotation = vec(p.rotation, [0, 0, 0]);
  o.visible = p.visible !== false;
  if (p.ignoreTaps) o.ignoreTaps = true;
  o.tags = [...new Set(arr<unknown>(p.tags).map((t) => str(t).replace(/^tag:/, '').trim().toLowerCase()).filter(Boolean))];
  if (str(p.about)) o.about = str(p.about);
  if (color && o.render?.material && kind !== 'model') o.render.material.color = color;

  const body = oneOf(p.physics, BODIES, o.physics?.body ?? 'none');
  const physical = kind === 'primitive' || kind === 'sprite' || kind === 'character' || (kind === 'model' && out.length === 1);
  if (physical && !(o.locked && o.ignoreTaps && kind === 'sprite')) {
    const given = str(p.collider);
    const shape = given === 'box' || given === 'sphere' || given === 'capsule' ? given : kind === 'character' ? 'capsule' : kind === 'primitive' && p.shape === 'sphere' ? 'sphere' : 'box';
    const base = o.physics ?? defaultPhysics(body, shape);
    o.physics = { ...base, body, shape: oneOf(shape, ['box', 'sphere', 'capsule'] as const, 'box') };
    if (o.physics.shape === 'sphere' && o.physics.radius === undefined) {
      // Round primitives (a coin is a flat cylinder turned upright) get the radius of their disc, not of their thickness.
      const round = kind === 'primitive' && (o.render?.primitive === 'cylinder' || o.render?.primitive === 'cone' || o.render?.primitive === 'torus');
      const s = kind === 'sprite' ? Math.min(o.sprite!.width, o.sprite!.height) : round ? Math.max(Math.abs(o.scale[0]), Math.abs(o.scale[2])) : Math.min(o.scale[0], o.scale[1]);
      o.physics.radius = Math.round((s / 2) * 100) / 100;
    }
    if (typeof p.bounce === 'number' && p.bounce >= 0) o.physics.bounce = Math.max(0, Math.min(1, num(p.bounce, 0.3)));
    if (typeof p.gravityScale === 'number' && p.gravityScale !== 1) o.physics.gravityScale = p.gravityScale;
    if (is2d) { o.physics.lockZ = true; o.physics.lockRotation = true; }
  }

  // Behaviours: library presets, built-in kinds.
  for (const b of arr<PlanBehaviour>(p.behaviours)) {
    const id = str(b?.id).trim();
    const over = pairsToParams(b?.settings);
    const preset = BUILTINS[id] ? undefined : findPreset(id);
    const builtin = BUILTINS[id] ?? (preset ? BUILTINS[preset.base] : findBuiltin(id));
    if (!builtin) { ctx.issues.push(`${name} (${scene.name}): no behaviour called "${id}".`); continue; }
    if (builtin.applies !== 'any' && !builtin.applies.includes(o.kind)) { ctx.issues.push(`${name} (${scene.name}): ${builtin.label} does not work on a ${o.kind}.`); continue; }
    const defaults = builtinDefaults(builtin.id);
    const settings: Record<string, PlanValue> = { ...defaults, ...(preset?.settings ?? {}) };
    for (const [k, v] of Object.entries(over)) {
      if (!(k in defaults)) { ctx.fixes.push(`${name}: ${builtin.label} has no setting "${k}" (ignored).`); continue; }
      const d = defaults[k];
      const def = builtin.settings.find((s) => s.key === k);
      settings[k] = typeof d === 'number' ? clampTo(ctx, num(v, d), def?.min, def?.max, `${name} (${scene.name}): ${builtin.label} ${k}`) : typeof d === 'boolean' ? truthy(v) : str(v);
      const opt = def?.options;
      if (opt && !opt.includes(String(settings[k]))) { ctx.fixes.push(`${name}: ${builtin.label} ${k} "${str(v)}" is not one of ${opt.join('/')}; kept ${String(d)}.`); settings[k] = d; }
    }
    // One of each kind: a second copy replaces the first's settings.
    const have = o.behaviours.find((x) => x.kind === 'builtin' && x.ref === builtin.id);
    if (have) { have.settings = settings; have.name = preset?.name ?? have.name; continue; }
    o.behaviours.push(newBehaviour('builtin', builtin.id, preset?.name ?? builtin.label, settings));
  }
  return out;
}

function cleanElement(ctx: Ctx, all: Scene, raw: unknown, screenName: string): ScreenElement | null {
  const e = raw as Partial<PlanElement>;
  const type = oneOf<ScreenElement['type']>(e.type, ['text', 'button', 'image', 'bar', 'spacer'], 'text');
  const el: ScreenElement = { id: uid('e'), type, anchor: oneOf(e.anchor, ['top', 'center', 'bottom'] as const, type === 'button' ? 'bottom' : 'top') };
  const where = `Screen "${screenName}"`;
  if (e.text) {
    el.text = str(e.text);
    for (const m of el.text.matchAll(/\{([A-Za-z_]\w*)\}/g)) declare(ctx, m[1], 0, `${where} text`);
  }
  if (type === 'bar') {
    const bind = str(e.bind).trim();
    if (!bind || !declare(ctx, bind, 0, `${where} bar`)) { ctx.issues.push(`${where}: a bar has no variable to show.`); return null; }
    el.bind = bind;
    el.max = num(e.max, 100) || 100;
    if (str(e.maxVar) && declare(ctx, str(e.maxVar), 100, `${where} bar`)) el.maxVar = str(e.maxVar);
  }
  if (type === 'image') {
    const im = PACK_IMAGES.find((i) => i.id === str(e.image));
    if (!im) { ctx.issues.push(`${where}: no picture "${str(e.image)}".`); return null; }
    const r = packImageAsset(ctx.project.assets, im);
    if (r.added) ctx.project.assets.push(r.asset);
    el.image = r.asset.id;
  }
  if (e.align) el.align = oneOf(e.align, ['left', 'center', 'right'] as const, 'center');
  if (e.size) el.size = oneOf(e.size, ['small', 'normal', 'big', 'huge'] as const, 'normal');
  const c = hex(e.color); if (c) el.color = c;
  if (type === 'button') {
    if (!el.text) el.text = 'OK';
    el.style = oneOf(e.style, ['primary', 'ghost'] as const, 'primary');
    if (e.fireOnPress) el.fireOnPress = true;
    el.actions = arr<unknown>(e.actions).map((a) => cleanStep(ctx, all, a, 'action', `${where} button "${el.text}"`)).filter((a): a is Action => !!a);
  }
  if (e.showWhen && str(e.showWhen.name)) {
    const name = str(e.showWhen.name);
    if (declare(ctx, name, 0, `${where} showWhen`)) {
      const t = varType(ctx, name)!;
      const raw = e.showWhen.value;
      const other = typeof raw === 'string' && ctx.project.variables.some((v) => v.name === raw.trim()) ? raw.trim() : '';
      el.showWhen = other ? { name, op: oneOf(e.showWhen.op, OPS, 'gt'), other } : { name, op: oneOf(e.showWhen.op, OPS, 'gt'), value: coerceValue(plain(raw) ? raw : 0, t) };
    }
  }
  return el;
}

// ---------- attaching (parent) ----------

const r3 = (v: number) => Math.round(v * 1000) / 1000;
function worldMatrix(o: SceneObject): pc.Mat4 {
  return new pc.Mat4().setTRS(new pc.Vec3(...o.position), new pc.Quat().setFromEulerAngles(o.rotation[0], o.rotation[1], o.rotation[2]), new pc.Vec3(...o.scale));
}
/** Rewrites a child's transform so that, under a parent at `parentWorld`, it stays where `childWorld` put it. */
function toLocal(child: SceneObject, parentWorld: pc.Mat4, childWorld: pc.Mat4) {
  const local = new pc.Mat4().copy(parentWorld).invert().mul(childWorld);
  const t = local.getTranslation(), s = local.getScale(), e = local.getEulerAngles();
  child.position = [r3(t.x), r3(t.y), r3(t.z)];
  child.scale = [r3(s.x), r3(s.y), r3(s.z)];
  child.rotation = [r3(e.x), r3(e.y), r3(e.z)];
}
function isAncestor(scene: Scene, of: SceneObject, maybe: SceneObject): boolean {
  for (let p = maybe.parent, n = 0; p && n < 50; n++) { if (p === of.id) return true; p = scene.objects.find((x) => x.id === p)?.parent ?? null; }
  return false;
}
/** A child written as a small offset next to the origin while its parent stands far away was meant as local. */
function looksLocal(child: Vec3, parent: Vec3): boolean {
  const len = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
  return len(parent) > 3 && len(child) < 1.5 && len([child[0] - parent[0], child[1] - parent[1], child[2] - parent[2]]) > 2.5;
}

function scriptName(source: string): string | null {
  const m = /behaviour\s*\(\s*(["'`])([^"'`]+)\1/.exec(source);
  return m ? m[2] : null;
}

/** Turns a plan into a project. Never throws: problems end up in `issues`. */
export function buildProjectFromPlan(planIn: GamePlan): BuildResult {
  const plan = (planIn ?? {}) as GamePlan;
  const mode = plan.mode === '3d' ? '3d' : '2d';
  const title = str(plan.title).trim().slice(0, 40) || 'My game';
  const project = newProject(title, mode);
  project.scenes = [];
  const ctx: Ctx = { project, issues: [], fixes: [], plan };

  // UI theme.
  const ui = (plan.ui ?? {}) as GamePlan['ui'];
  project.settings.ui = { theme: oneOf(ui.theme, THEMES, 'clean') };
  if (hex(ui.primary)) project.settings.ui.primary = hex(ui.primary);
  if (hex(ui.accent)) project.settings.ui.accent = hex(ui.accent);

  // Music: the plan's song, else one that suits the look, the same for the same title.
  const music = planMusic(plan);
  const song = music === 'none' ? undefined : music === 'keep' ? songsFor(project, 1)[0]?.id : music;
  if (song) project.settings.music = { song };

  // Variables.
  for (const v of arr<PlanVariable>(plan.variables)) {
    const name = str(v?.name).trim();
    if (!VARIABLE_NAME.test(name)) { if (name) ctx.issues.push(`"${name}" is not a valid variable name.`); continue; }
    if (project.variables.some((x) => x.name === name)) continue;
    project.variables.push(newVariable(name, plain(v.value) ? loose(v.value) : 0, !!v.saved));
  }

  // Screens first (scenes point at them), elements later (they may name scenes).
  const planScreens = arr<PlanScreen>(plan.screens);
  for (const s of planScreens) {
    const name = str(s?.name).trim();
    if (!name || project.screens.some((x) => norm(x.name) === norm(name))) continue;
    const sc = newScreen(name, s.kind === 'overlay' ? 'overlay' : 'hud');
    if (s.kind === 'overlay') { sc.pausesGame = s.pausesGame !== false; const bg = str(s.background); if (bg) sc.background = bg; }
    project.screens.push(sc);
  }

  // Scenes and their objects.
  const planScenes = arr<PlanScene>(plan.scenes).filter((s) => str(s?.name).trim());
  if (planScenes.length === 0) ctx.issues.push('The plan has no scenes.');
  const sceneOf = new Map<Scene, PlanScene>();
  for (const ps of planScenes) {
    const name = str(ps.name).trim();
    if (project.scenes.some((x) => norm(x.name) === norm(name))) { ctx.fixes.push(`A second scene called ${name} was left out.`); continue; }
    const scene = newScene(name, mode === '2d' ? '2d' : undefined);
    scene.objects = [];
    scene.about = str(ps.about) || undefined;
    scene.look = oneOf(ps.look, LOOK_IDS, mode === '2d' ? 'flat' : 'sunny');
    const bg = hex(ps.background);
    if (bg) scene.lookOverrides = { sky: bg, horizon: bg };
    scene.gravity = num(ps.gravity, 9.81);
    scene.floorY = mode === '2d' ? (ps.floor ? 0 : null) : ps.floor === false ? null : 0;
    const post = oneOf<PlanPost>(ps.post, ['none', ...Object.keys(POST_PRESETS)] as PlanPost[], 'none');
    if (post !== 'none') scene.post = { enabled: true, ...POST_PRESETS[post as keyof typeof POST_PRESETS].settings } as PostSettings;

    // Camera + sun (+ ground in 3D).
    const camIn = (ps.camera ?? {}) as Partial<PlanCamera>;
    const cam = newObject('camera', 'Camera');
    const orthoHeight = Math.max(2, num(camIn.orthoHeight, 6) || 6);
    if (mode === '2d') {
      const cp = vec(camIn.position, [0, 0, 10]);
      cam.position = [cp[0], cp[1], 10];
      cam.rotation = [0, 0, 0];
      cam.camera = { fov: 50, ortho: true, orthoHeight, near: 0.1, far: 100, main: true, ...(bg ? { clearColor: bg } : {}) };
    } else {
      cam.position = vec(camIn.position, [0, 9, 9]);
      cam.rotation = cameraRotation(cam.position, arr(camIn.lookAt).length === 3 ? vec(camIn.lookAt, [0, 0, 0]) : [0, 0, 0]);
      cam.camera = { fov: 50, ortho: false, orthoHeight: 6, near: 0.1, far: 300, main: true };
    }
    const sun = newObject('light', 'Sun light', [0, 10, 0]);
    sun.light = { type: 'directional', color: '#FFF4D6', intensity: mode === '2d' ? 1 : 2, shadows: mode !== '2d' };
    sun.rotation = [-52, 35, 0];
    scene.objects.push(cam, sun);
    if (mode === '3d' && ps.floor !== false) {
      const ground = newObject('primitive', 'Ground', [0, -0.05, 0]);
      ground.render = { primitive: 'box', material: { color: '#58A77D' }, receiveShadows: true, castShadows: false };
      ground.scale = [40, 0.1, 40];
      ground.physics = defaultPhysics('static', 'box');
      ground.tags = ['ground'];
      ground.ignoreTaps = false;
      scene.objects.push(ground);
    }

    const parents: Array<[SceneObject, string]> = [];
    for (const raw of arr<PlanObject>(ps.objects)) {
      const fam = buildObject(ctx, scene, raw, mode, orthoHeight, cam.position);
      const root = fam[0];
      // Unique names: rules find objects by name.
      const base = root.name;
      if (base === 'Ground' && scene.objects.some((x) => x.name === 'Ground')) { scene.objects = scene.objects.filter((x) => x.name !== 'Ground'); }
      let n = 2;
      while (scene.objects.some((x) => norm(x.name) === norm(root.name))) root.name = `${base} ${n++}`;
      if (root.name !== base) ctx.fixes.push(`Two objects were called ${base} in ${name}; the second is ${root.name}.`);
      if (str(raw?.parent)) parents.push([root, str(raw.parent)]);
      scene.objects.push(...fam);
    }
    // Shape parts of something that now has a picture (FishSmallTail, FishSmallEye) are not needed any more.
    if (ctx.arted?.size) {
      const before = scene.objects.length;
      scene.objects = scene.objects.filter((x) => {
        const n = norm(x.name);
        for (const base of ctx.arted!) if (n !== base && n.startsWith(base) && PART_WORDS.test(n.slice(base.length).replace(/[^a-z]+/g, ' '))) return false;
        return true;
      });
      if (scene.objects.length < before) ctx.fixes.push(`${name}: removed ${before - scene.objects.length} shape parts now drawn by library pictures.`);
    }
    // A 2D scene with no background picture gets one that suits the game, when one fits.
    if (mode === '2d' && !scene.objects.some((x) => x.sprite?.asset && ctx.project.assets.find((a) => a.id === x.sprite!.asset)?.meta.pack?.toString().startsWith('bg-'))) {
      const bgId = backgroundFor([title, str(plan.pitch), name, ...scene.objects.map((x) => x.name)].join(' '));
      if (bgId) {
        const fam = buildObject(ctx, scene, { name: 'Background', kind: 'sprite', asset: bgId, position: [0, 0, -6], size: [0, 0, 0] }, mode, orthoHeight, cam.position);
        scene.objects.splice(scene.objects.indexOf(cam) + 1, 0, ...fam);
        ctx.fixes.push(`${name} got the "${bgId}" background.`);
      }
    }
    // Plan positions are world positions; an attached object keeps where it was drawn (its transform
    // becomes local to the parent). Snapshot the world transforms first: parents may be children too.
    const world = new Map(scene.objects.map((x) => [x, worldMatrix(x)] as const));
    for (const [child, parentName] of parents) {
      if (!world.has(child)) continue; // removed above (a shape part now drawn by a picture)
      const par = scene.objects.find((x) => x.name === parentName) ?? scene.objects.find((x) => norm(x.name) === norm(parentName));
      if (!par || par === child || isAncestor(scene, child, par)) { ctx.fixes.push(`${child.name}: no parent called ${parentName}.`); continue; }
      child.parent = par.id;
      if (looksLocal(child.position, par.position)) { ctx.fixes.push(`${child.name}: its position reads as an offset from ${par.name}, kept as it is.`); continue; }
      toLocal(child, world.get(par)!, world.get(child)!);
    }

    // The camera may follow something.
    const follow = str(camIn.follow).trim();
    if (follow) {
      const t = scene.objects.find((x) => norm(x.name) === norm(follow));
      if (t) {
        const axis = oneOf(camIn.followAxis, ['x', 'y', 'both'] as const, 'both');
        cam.behaviours.push(newBehaviour('builtin', 'follow', 'Follow', {
          ...builtinDefaults('follow'), target: t.name, ox: cam.position[0] - t.position[0], oy: cam.position[1] - t.position[1], oz: cam.position[2] - t.position[2],
          lookAt: mode === '3d', followX: axis !== 'y', followY: axis !== 'x', followZ: mode === '3d',
        }));
        // A 2D background travels with the camera so it always fills the view.
        if (mode === '2d') for (const bg of scene.objects.filter((x) => x.kind === 'sprite' && x.locked && x.ignoreTaps && x.position[2] <= -5)) { bg.parent = cam.id; bg.position = [0, 0, bg.position[2] - cam.position[2]]; }
      } else ctx.fixes.push(`${name}: the camera should follow ${follow}, which is not in the scene.`);
    }
    project.scenes.push(scene);
    sceneOf.set(scene, ps);
  }

  // Rules (all scenes exist now, so goToScene resolves).
  for (const [scene, ps] of sceneOf) scene.rules = arr<unknown>(ps.rules).map((r, i) => cleanRule(ctx, scene, r, i)).filter((r): r is Rule => !!r);

  // Screen elements.
  const all = allObjectsScene(project);
  for (const s of planScreens) {
    const sc = project.screens.find((x) => norm(x.name) === norm(str(s?.name)));
    if (!sc || sc.elements.length) continue;
    sc.elements = arr<unknown>(s.elements).map((e) => cleanElement(ctx, all, e, sc.name)).filter((e): e is ScreenElement => !!e);
  }

  // HUDs.
  for (const [scene, ps] of sceneOf) {
    for (const h of arr<unknown>(ps.hud)) {
      const sc = project.screens.find((x) => x.name === str(h)) ?? project.screens.find((x) => norm(x.name) === norm(str(h)));
      if (sc && !scene.hud.includes(sc.id)) scene.hud.push(sc.id);
      else if (!sc) ctx.fixes.push(`${scene.name}: no screen called ${str(h)} to show.`);
    }
  }

  // Scripts.
  for (const s of arr<PlanScript>(plan.scripts)) {
    const source = str(s?.source);
    if (!source.trim()) continue;
    const bname = scriptName(source) ?? (str(s.name) || 'Game script');
    const script: Script = newScript(bname, 'ai', source);
    script.words = str(s.about) || undefined;
    // In the studio the play frame answered this before the build (game-maker.ts warms the plan's scripts).
    const compiled = scriptInfo(script);
    if (compiled.error) { ctx.issues.push(`The script "${bname}" does not run: ${compiled.error}`); continue; }
    const def = compiled.behaviours.find((b) => b.name === bname) ?? compiled.behaviours[0] ?? { name: bname, settings: {} };
    script.name = def.name;
    const fromPlan = arr<PlanScriptSetting>(s.settings).filter((x) => x && str(x.key));
    const settings: SettingDef[] = fromPlan.length
      ? fromPlan.map((x) => ({ key: x.key, label: str(x.label) || prettyKey(x.key), value: plain(x.value) ? loose(x.value) : 0, ...(x.min != null ? { min: x.min } : {}), ...(x.max != null ? { max: x.max } : {}), ...(x.step != null ? { step: x.step } : {}), ...(x.unit ? { unit: x.unit } : {}) }))
      : Object.entries(def.settings ?? {}).filter(([, v]) => plain(v)).map(([k, v]) => ({ key: k, label: prettyKey(k), value: v as PlanValue }));
    script.settings = settings;
    const scene = project.scenes.find((x) => norm(x.name) === norm(str(s.scene))) ?? project.scenes.find((x) => sceneOf.get(x)?.role === 'play') ?? project.scenes[0];
    if (!scene) continue;
    const targets = arr<unknown>(s.attachTo).map((t) => resolveRef(scene, str(t))).filter((t): t is string => !!t && !t.startsWith('tag:') && !FREE_REFS.has(t));
    const objs = targets.map((t) => scene.objects.find((o) => o.name === t)!).filter(Boolean);
    if (objs.length === 0) {
      // A game-wide script with nowhere to live goes on a small "Game" marker.
      const holder = newObject('marker', 'Game', [0, 0, 0]);
      holder.marker = { tag: 'game', color: '#4C8DFF' };
      holder.about = 'Holds the game script.';
      let n = 2; while (scene.objects.some((o) => o.name === holder.name)) holder.name = `Game ${n++}`;
      scene.objects.push(holder);
      objs.push(holder);
      if (arr(s.attachTo).length) ctx.fixes.push(`The script ${bname} was attached to a Game marker in ${scene.name} (its objects were not found).`);
    }
    const values: Record<string, PlanValue> = {};
    for (const st of settings) values[st.key] = st.value;
    for (const o of objs) o.behaviours.push(newBehaviour('script', script.id, script.name, { ...values }));
    project.scripts.push(script);
  }

  ensureFlow(ctx, sceneOf);

  // Final check with the export checks: anything left that will not load is an issue.
  for (const p of loadProblems(project)) if (!ctx.issues.includes(p)) ctx.issues.push(p);
  return { project, issues: [...new Set(ctx.issues)], fixes: [...new Set(ctx.fixes)] };
}

/** Start scene, and the menu → play → results loop with buttons that always work. */
function ensureFlow(ctx: Ctx, sceneOf: Map<Scene, PlanScene>) {
  const p = ctx.project;
  if (p.scenes.length === 0) {
    const s = newScene('Play', p.mode === '2d' ? '2d' : undefined);
    p.scenes.push(s);
    ctx.issues.push('The plan had no usable scene; an empty Play scene stands in.');
  }
  const byRole = (role: PlanRole) => p.scenes.find((s) => sceneOf.get(s)?.role === role);
  const menu = byRole('menu');
  const play = byRole('play') ?? p.scenes.find((s) => s !== menu && sceneOf.get(s)?.role !== 'results') ?? p.scenes[0];
  const results = byRole('results');
  p.start = (menu ?? play).id;

  const goes = (scene: Scene, target: Scene) => scene.hud.some((id) => p.screens.find((x) => x.id === id)?.elements.some((e) => e.type === 'button' && (e.actions ?? []).some((a) => a.type === 'goToScene' && a.params.scene === target.name)))
    || scene.rules.some((r) => r.then.some((a) => a.type === 'goToScene' && a.params.scene === target.name));
  const hudOf = (scene: Scene, fallbackName: string): Screen => {
    let sc = p.screens.find((x) => scene.hud.includes(x.id) && x.kind === 'hud');
    if (!sc) { sc = newScreen(fallbackName, 'hud'); p.screens.push(sc); scene.hud.push(sc.id); }
    return sc;
  };
  const button = (text: string, scene: string, style: 'primary' | 'ghost' = 'primary'): ScreenElement => ({ id: uid('e'), type: 'button', text, anchor: 'bottom', style, actions: [{ type: 'goToScene', params: { scene } }] });
  if (menu && menu !== play && !goes(menu, play)) {
    const sc = hudOf(menu, `${menu.name} screen`);
    if (!sc.elements.some((e) => e.type === 'text' && e.size === 'huge')) sc.elements.unshift({ id: uid('e'), type: 'text', text: p.name, anchor: 'top', size: 'huge' });
    sc.elements.push(button('Play', play.name));
    ctx.fixes.push(`Added a Play button to ${menu.name}.`);
  }
  if (results && results !== play && !goes(results, play)) {
    const sc = hudOf(results, `${results.name} screen`);
    sc.elements.push(button('Play again', play.name));
    if (menu) sc.elements.push(button('Menu', menu.name, 'ghost'));
    ctx.fixes.push(`Added a Play again button to ${results.name}.`);
  }
  // The ending, wired for both worlds with no code from anyone. In a game feed (Swipe & Play) the run ends
  // the moment the game goes to a results scene: the feed settings name them ("Run ends on"), and the feed's
  // own end card takes over. Anywhere else (the plain HTML export, another site) the same step simply loads
  // the scene, which shows the result with Play again. Ids, so renaming a scene keeps it.
  const ending = resultsScenesOfPlan(ctx.plan, p).filter((s) => s !== play && s.id !== p.start);
  if (ending.length) {
    const feed = (p.settings.feed ??= {});
    feed.results = { ...feed.results, scenes: ending.map((s) => s.id) };
  }
  // In a feed Play goes straight into the game (the feed is the menu; the owner, 2026-12-14): the run and the
  // card's preview start in the play scene. Anywhere else the game opens on its own menu, as before.
  if (menu && menu !== play) {
    const feed = (p.settings.feed ??= {});
    if (!feed.play?.scene) feed.play = { ...feed.play, scene: play.id };
  }
  if (results && !p.scenes.some((s) => s !== results && goes(s, results)) && !p.scripts.some((s) => s.source.includes(results.name))) {
    ctx.issues.push(`Nothing ever goes to the ${results.name} scene: ${NO_ENDING}.`);
  } else if (!ending.length) {
    ctx.issues.push(`The plan has no results scene: ${NO_ENDING}. Give it a scene with the role "results" and go to it when the round is won or lost.`);
  }
}

/** The words of every "no ending" issue: game-maker.ts treats it as a must-fix (hasNoEnding). */
export const NO_ENDING = 'the game has no ending';

/** The scene of a project that a plan gave the role "play" (found by name), when the game opens on another scene (its menu). */
export function playSceneOfPlan(plan: GamePlan | null | undefined, project: Project): Scene | null {
  const names = arr<PlanScene>(plan?.scenes).filter((s) => s?.role === 'play').map((s) => norm(str(s.name).trim())).filter(Boolean);
  const scene = project.scenes.find((s) => names.includes(norm(s.name)));
  return scene && scene.id !== project.start && scene.name !== project.start ? scene : null;
}

/** The scenes of a project that a plan gave the role "results" (found by name, as the builder names them). */
export function resultsScenesOfPlan(plan: GamePlan | null | undefined, project: Project): Scene[] {
  const names = arr<PlanScene>(plan?.scenes).filter((s) => s?.role === 'results').map((s) => norm(str(s.name).trim())).filter(Boolean);
  return project.scenes.filter((s) => names.includes(norm(s.name)));
}

// ---------- outline helpers ----------

/** A short outline from a full plan (used by the offline maker). */
export function outlineOf(plan: GamePlan): GameOutline {
  return {
    title: plan.title, pitch: plan.pitch, mode: plan.mode, howToPlay: plan.howToPlay,
    scenes: plan.scenes.map((s) => ({ name: s.name, role: s.role, about: s.about })),
    features: plan.notes.slice(0, 4),
  };
}

// ---------- plan constructors (used by the offline templates and tests) ----------

export const P = (key: string, value: PlanValue): PlanParam => ({ key, value });
export function params(o: Record<string, PlanValue>): PlanParam[] { return Object.entries(o).map(([k, v]) => P(k, v)); }
export function step(type: string, p: Record<string, PlanValue> = {}): PlanStep { return { type, params: params(p) }; }
export function planRule(name: string, when: PlanStep[], then: PlanStep[], group: string | null = null): PlanRule { return { name, group, when, then }; }

export function planObject(name: string, kind: PlanObjectKind, o: Partial<PlanObject> = {}): PlanObject {
  return {
    name, kind, asset: null, shape: null, position: [0, 0, 0], size: [1, 1, kind === 'primitive' ? 0.2 : 0], rotation: null, color: null, text: null,
    effect: null, markerTag: null, physics: 'none', collider: null, bounce: null, gravityScale: null, visible: true, ignoreTaps: false,
    tags: [], about: null, parent: null, behaviours: [], ...o,
  };
}
export function behaviour(id: string, settings: Record<string, PlanValue> = {}): PlanBehaviour { return { id, settings: params(settings) }; }

export function planElement(type: PlanElement['type'], o: Partial<PlanElement> = {}): PlanElement {
  return {
    type, text: null, bind: null, max: null, maxVar: null, image: null, anchor: type === 'button' ? 'bottom' : 'top', align: null, size: null,
    color: null, style: null, fireOnPress: false, showWhen: null, actions: [], ...o,
  };
}

export function planScene(name: string, role: PlanRole, o: Partial<PlanScene> = {}): PlanScene {
  return {
    name, role, about: '', look: 'flat', background: null, post: 'none', gravity: 9.81, floor: false,
    camera: { position: [0, 0, 10], lookAt: null, orthoHeight: null, follow: null, followAxis: null }, hud: [], objects: [], rules: [], ...o,
  };
}
