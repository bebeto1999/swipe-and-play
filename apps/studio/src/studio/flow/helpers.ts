/**
 * Game flow helpers: pure functions over the project document (no DOM, no store), so they are
 * testable in node. The Flow screen and the Screen editor build on them.
 */
import { t as tr, tn } from '@sap/shared/i18n';
import type { Action, Project, Scene, Screen, ScreenElement, Transition } from '@sap/mminer/core/schema';
import { findObject, findScene } from '@sap/mminer/core/schema';
import { clone } from '@sap/mminer/core/defaults';
import { uid } from '@sap/mminer/core/ids';
import { describeCondition } from '../logic/say';

export const TRANSITIONS: Transition[] = ['cut', 'fade', 'slide'];
export const TRANSITION_NAMES: Record<Transition, string> = { cut: tr('Cut'), fade: tr('Fade'), slide: tr('Slide') };

export const SCREEN_KIND_NAMES: Record<Screen['kind'], string> = { hud: tr('HUD'), overlay: tr('Overlay'), loading: tr('Loading') };

// ---------- lookups ----------

export function screenByRef(p: Project, ref: string | number | boolean | undefined): Screen | undefined {
  if (ref === undefined) return undefined;
  const key = String(ref);
  return p.screens.find((s) => s.id === key) ?? p.screens.find((s) => s.name === key);
}

export function buttonsOf(screen: Screen): ScreenElement[] {
  return screen.elements.filter((e) => e.type === 'button');
}

/** HUD screens the scene shows while it runs, in scene.hud order. */
export function hudScreens(p: Project, scene: Scene): Screen[] {
  return scene.hud.map((id) => p.screens.find((s) => s.id === id)).filter((s): s is Screen => !!s);
}

export function refersToScene(a: Action, scene: Scene): boolean {
  if (a.type !== 'goToScene') return false;
  const ref = a.params.scene;
  return ref === scene.id || ref === scene.name;
}

function actionsOfScene(p: Project, scene: Scene): Action[] {
  const out: Action[] = [];
  for (const r of scene.rules) if (r.on) out.push(...r.then);
  for (const s of hudScreens(p, scene)) for (const b of buttonsOf(s)) out.push(...(b.actions ?? []));
  return out;
}

/** Screens (not HUDs) the scene can show: referenced by its rules, HUD buttons or screen objects, transitively. */
function overlaysReachedFrom(p: Project, scene: Scene): Set<string> {
  const reached = new Set<string>();
  const add = (ref: string | number | boolean | undefined) => { const s = screenByRef(p, ref); if (s && s.kind !== 'hud') reached.add(s.id); };
  for (const a of actionsOfScene(p, scene)) if (a.type === 'showScreen') add(a.params.screen);
  for (const o of scene.objects) if (o.kind === 'screen' && o.screen) add(o.screen);
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of [...reached]) {
      const s = p.screens.find((x) => x.id === id);
      if (!s) continue;
      for (const b of buttonsOf(s)) for (const a of b.actions ?? []) if (a.type === 'showScreen') { const before = reached.size; add(a.params.screen); if (reached.size > before) grew = true; }
    }
  }
  return reached;
}

/**
 * Overlay and loading screens that count as "over this scene": the ones it can show, plus the ones
 * no scene shows at all (the runtime can show them from anywhere, so their links belong everywhere).
 */
export function overlaysFor(p: Project, scene: Scene): Screen[] {
  const mine = overlaysReachedFrom(p, scene);
  const anywhere = new Set<string>();
  for (const s of p.scenes) for (const id of overlaysReachedFrom(p, s)) anywhere.add(id);
  return p.screens.filter((s) => s.kind !== 'hud' && (mine.has(s.id) || !anywhere.has(s.id)));
}

// ---------- links between scenes ----------

export interface SceneLink { label: string; to: Scene; via: 'rule' | 'button'; /** The button's own words, when a tap makes the link. */ tap?: string; }

/** Every way out of a scene: rules whose actions go to a scene, and buttons on its HUDs and overlays. */
export function linksFrom(p: Project, scene: Scene): SceneLink[] {
  const out: SceneLink[] = [];
  const name = (ref: string) => findObject(scene, ref)?.name ?? ref;
  const target = (a: Action) => (a.type === 'goToScene' ? findScene(p, String(a.params.scene ?? '')) : undefined);
  for (const r of scene.rules) {
    if (!r.on) continue;
    for (const a of r.then) {
      const to = target(a);
      if (!to) continue;
      out.push({ label: r.when.length ? describeCondition(r.when[0], name) : (r.name ?? tr('always')), to, via: 'rule' });
    }
  }
  for (const s of [...hudScreens(p, scene), ...overlaysFor(p, scene)]) {
    for (const b of buttonsOf(s)) for (const a of b.actions ?? []) {
      const to = target(a);
      if (!to) continue;
      out.push({ label: tr`tap ${b.text?.trim() || tr('Button')}`, tap: b.text?.trim() || tr('Button'), to, via: 'button' });
    }
  }
  // Dedupe (same label to the same scene).
  const seen = new Set<string>();
  return out.filter((l) => { const k = `${l.label}→${l.to.id}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** Labels of the links from scene a to scene b ("score reaches 21", "tap Play"). */
export function linksBetween(p: Project, a: Scene, b: Scene): string[] {
  return linksFrom(p, a).filter((l) => l.to.id === b.id).map((l) => l.label);
}

export function joinLinks(labels: string[]): string {
  return labels.join(tr(' · or '));
}

/** Links out of a scene that do not go to `except` (the next card in the chain), as "Play again → Match". */
export function otherLinks(p: Project, scene: Scene, except?: Scene): string[] {
  return linksFrom(p, scene)
    .filter((l) => !except || l.to.id !== except.id)
    .filter((l) => l.to.id !== scene.id)
    .map((l) => `${l.tap ?? l.label} → ${l.to.name}`);
}

// ---------- summaries ----------

/** Variables a scene's HUD buttons set (setVar / addVar / toggleVar). */
export function variablesSetBy(p: Project, scene: Scene): string[] {
  const names: string[] = [];
  for (const s of hudScreens(p, scene)) for (const b of buttonsOf(s)) for (const a of b.actions ?? []) {
    if ((a.type === 'setVar' || a.type === 'addVar' || a.type === 'toggleVar') && a.params.name !== undefined) {
      const n = String(a.params.name);
      if (!names.includes(n)) names.push(n);
    }
  }
  return names;
}

/** "Scene · 14 objects, 12 rules · HUD: Scoreboard" or "Scene · sets variable: player". */
export function sceneSummary(p: Project, scene: Scene): string {
  const sets = variablesSetBy(p, scene);
  if (sets.length) return tr`Scene · sets variable: ${sets.join(', ')}`;
  const parts = [`${tn(scene.objects.length, '{n} object', '{n} objects')}, ${tn(scene.rules.length, '{n} rule', '{n} rules')}`];
  const hud = hudScreens(p, scene).map((s) => s.name);
  if (hud.length) parts.push(tr`HUD: ${hud.join(', ')}`);
  return tr`Scene · ${parts.join(' · ')}`;
}

const ANCHOR_WORDS = { top: tr('top'), center: tr('center'), bottom: tr('bottom') } as const;

/** "HUD · top", "Resume, Quit" (overlay button texts) or "Loading". */
export function screenSummary(screen: Screen): string {
  if (screen.kind === 'hud') {
    const anchors = (['top', 'center', 'bottom'] as const).filter((a) => screen.elements.some((e) => e.anchor === a));
    return `HUD · ${anchors.length ? anchors.map((a) => ANCHOR_WORDS[a]).join(', ') : tr('empty')}`;
  }
  if (screen.kind === 'overlay') {
    const texts = buttonsOf(screen).map((b) => b.text?.trim() || tr('Button'));
    if (texts.length) return texts.join(', ');
    return screen.elements.length ? tr`Overlay · ${tn(screen.elements.length, '{n} element', '{n} elements')}` : tr('Overlay · empty');
  }
  return tr('Loading');
}

export function savedVariables(p: Project): string[] {
  return p.variables.filter((v) => v.saved).map((v) => v.name);
}

/** Scenes that show this HUD. */
export function scenesShowing(p: Project, screen: Screen): Scene[] {
  return p.scenes.filter((s) => s.hud.includes(screen.id));
}

// ---------- edits on a project draft ----------

/** A copy of the scene with new ids for the scene, its objects, behaviours and rules; references inside follow. */
export function deepCloneScene(scene: Scene, name = `${scene.name} copy`): Scene {
  const copy = clone(scene);
  copy.id = uid('s');
  copy.name = name;
  const idMap = new Map<string, string>();
  for (const o of copy.objects) { const n = uid('o'); idMap.set(o.id, n); o.id = n; }
  const remap = (params: Record<string, string | number | boolean>) => {
    for (const k of Object.keys(params)) { const v = params[k]; if (typeof v === 'string' && idMap.has(v)) params[k] = idMap.get(v)!; }
  };
  for (const o of copy.objects) {
    if (o.parent) o.parent = idMap.get(o.parent) ?? o.parent;
    if (o.camera?.follow) o.camera.follow = idMap.get(o.camera.follow) ?? o.camera.follow;
    o.behaviours = o.behaviours.map((b) => ({ ...b, id: uid('b'), settings: { ...b.settings } }));
    for (const b of o.behaviours) remap(b.settings);
  }
  for (const r of copy.rules) {
    r.id = uid('r');
    for (const c of r.when) remap(c.params);
    for (const a of r.then) remap(a.params);
  }
  return copy;
}

/** A scene name not yet used: "Scene 2", "Scene 3"... */
export function freeSceneName(p: Project, base = tr('Scene')): string {
  let n = p.scenes.length + 1;
  const taken = new Set(p.scenes.map((s) => s.name));
  while (taken.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

export function freeScreenName(p: Project, kind: Screen['kind']): string {
  const base = SCREEN_KIND_NAMES[kind];
  const taken = new Set(p.screens.map((s) => s.name));
  let n = p.screens.filter((s) => s.kind === kind).length + 1;
  while (taken.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

/**
 * Removes a scene from a draft. Keeps at least one scene. Moves the start to the first remaining
 * scene when it pointed at the removed one. Returns the removed scene, or null when nothing changed.
 */
export function deleteSceneFrom(draft: Project, id: string): Scene | null {
  if (draft.scenes.length <= 1) return null;
  const i = draft.scenes.findIndex((s) => s.id === id);
  if (i < 0) return null;
  const [gone] = draft.scenes.splice(i, 1);
  if (draft.start === id) draft.start = draft.scenes[0].id;
  return gone;
}

/** Removes a screen from a draft and every scene's HUD list. */
export function deleteScreenFrom(draft: Project, id: string): Screen | null {
  const i = draft.screens.findIndex((s) => s.id === id);
  if (i < 0) return null;
  const [gone] = draft.screens.splice(i, 1);
  for (const s of draft.scenes) s.hud = s.hud.filter((h) => h !== id);
  return gone;
}

function everyAction(draft: Project, fn: (a: Action) => void) {
  for (const s of draft.scenes) for (const r of s.rules) for (const a of r.then) fn(a);
  for (const sc of draft.screens) for (const e of sc.elements) for (const a of e.actions ?? []) fn(a);
}

/** Renames a scene; actions that pointed at it by name now point at its id. */
export function renameSceneIn(draft: Project, id: string, name: string) {
  const s = draft.scenes.find((x) => x.id === id);
  if (!s) return;
  const old = s.name;
  s.name = name;
  everyAction(draft, (a) => { if (a.type === 'goToScene' && a.params.scene === old) a.params.scene = id; });
}

/** Renames a screen; actions that pointed at it by name now point at its id. */
export function renameScreenIn(draft: Project, id: string, name: string) {
  const s = draft.screens.find((x) => x.id === id);
  if (!s) return;
  const old = s.name;
  s.name = name;
  everyAction(draft, (a) => { if ((a.type === 'showScreen' || a.type === 'hideScreen') && a.params.screen === old) a.params.screen = id; });
}

export function moveScene(draft: Project, id: string, dir: -1 | 1) {
  const i = draft.scenes.findIndex((s) => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= draft.scenes.length) return;
  const [s] = draft.scenes.splice(i, 1);
  draft.scenes.splice(j, 0, s);
}

/** The transition every scene shares, or undefined when they differ (or none has one). */
export function sharedTransition(p: Project): Transition | undefined {
  const first = p.scenes[0]?.transition;
  if (!first) return undefined;
  return p.scenes.every((s) => s.transition === first) ? first : undefined;
}

/**
 * Sets the default transition: scenes without one, and scenes that followed the previous shared
 * default, take it; scenes with their own different transition keep it.
 */
export function applyDefaultTransition(draft: Project, t: Transition) {
  const shared = sharedTransition(draft);
  for (const s of draft.scenes) if (!s.transition || s.transition === shared) s.transition = t;
}

// ---------- screen elements ----------

export function newElement(type: ScreenElement['type'], p: Project, kind: Screen['kind']): ScreenElement {
  const anchor: ScreenElement['anchor'] = kind === 'hud' ? 'top' : 'center';
  const base: ScreenElement = { id: uid('e'), type, anchor };
  switch (type) {
    case 'text': return { ...base, text: tr('Text'), size: 'normal' };
    case 'button': return { ...base, text: tr('Button'), style: 'primary', actions: [] };
    case 'bar': return { ...base, bind: p.variables.find((v) => v.type === 'number')?.name, max: 100 };
    case 'image': return { ...base, image: p.assets.find((a) => a.kind === 'image')?.id };
    default: return base;
  }
}

export const ELEMENT_NAMES: Record<ScreenElement['type'], string> = { text: tr('Text'), button: tr('Button'), image: tr('Image'), bar: tr('Bar'), spacer: tr('Spacer') };

/** One line about an element, for the card header. */
export function elementSummary(e: ScreenElement): string {
  const when = e.showWhen?.name ? tr` · when ${e.showWhen.name} ${SHOW_OPS.find((o) => o.value === e.showWhen!.op)?.label ?? e.showWhen.op} ${e.showWhen.other ?? String(e.showWhen.value ?? '')}` : '';
  switch (e.type) {
    case 'text': return (e.text?.trim() || tr('empty')) + when;
    case 'button': return `${e.text?.trim() || tr('Button')} · ${(e.actions ?? []).length ? tn((e.actions ?? []).length, '{n} action', '{n} actions') : tr('does nothing yet')}${e.fireOnPress ? tr(' · on press') : ''}${when}`;
    case 'bar': return (e.bind ? tr`shows ${e.bind} of ${e.maxVar ?? e.max ?? 100}` : tr('no variable yet')) + when;
    case 'image': return (e.image ? tr('image') : tr('no image yet')) + when;
    default: return tr('12 px gap') + when;
  }
}

/** Operators for a screen element's "Show when", in words. */
export const SHOW_OPS: Array<{ value: NonNullable<ScreenElement['showWhen']>['op']; label: string }> = [
  { value: 'eq', label: tr('is') }, { value: 'ne', label: tr('is not') }, { value: 'lt', label: tr('is under') },
  { value: 'lte', label: tr('is at most') }, { value: 'gt', label: tr('is over') }, { value: 'gte', label: tr('reaches') },
];
