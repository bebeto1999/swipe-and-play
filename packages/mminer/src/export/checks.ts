/**
 * Export checks: will the exported game load and play on its own? Pure and synchronous, so the
 * Export screen re-runs it on every project change.
 */
import type { Action, Condition, Project, Scene } from '../core/schema';
import { findImports, violatesPolicy } from '../runtime/scripts';
import { scriptInfo } from '../play/script-info';
import { FEED_MODE_VAR } from '../runtime/feed';
import { songById, songsNamedIn } from '../library/songs';
import { SONGS_IN_DOWNLOADS } from './song-files';

export interface CheckItem {
  kind: 'ok' | 'warn' | 'bad';
  title: string;
  text?: string;
  /** The screen offers a button for this fix. */
  fix?: 'icon';
}

export interface CheckReport { ok: boolean; items: CheckItem[] }

export interface CheckExtras {
  /** A used model needs the Draco decoder and public/draco/ is missing. */
  dracoMissing?: boolean;
  /** Whether the downloaded file carries the game's songs (song-files.ts). */
  songsInside?: boolean;
}

const FREE_REFS = new Set(['', '*', 'anywhere', 'anything', '$tapped', '$a', '$b']);
const SYNTH_PRESETS = new Set(['point', 'hit', 'whoosh', 'cheer', 'click', 'fail', 'jump', 'coin', 'crowd', 'pop', 'smash', 'place', 'clear', 'combo', 'over', 'select', 'whistle']);

/** Params that name an object (or marker tag) in the scene, by condition / action type. */
const CONDITION_REFS: Partial<Record<Condition['type'], string[]>> = {
  tap: ['target'], swipe: ['target'], collide: ['a', 'b'], enter: ['a', 'b'], exit: ['a', 'b'],
  lands: ['target'], near: ['a', 'b'], belowFloor: ['target'], animationEnd: ['target'],
};
const ACTION_REFS: Partial<Record<Action['type'], string[]>> = {
  playAnim: ['target'], spawn: ['template', 'at'], destroy: ['target'], show: ['target'], hide: ['target'],
  moveTo: ['target', 'to'], teleport: ['target', 'to'], launch: ['target'], setSpeedScale: ['target'],
  addForce: ['target'], effect: ['target'], serve: ['target', 'from', 'towards'], callScript: ['target'],
};

function norm(s: string) { return s.replace(/\s+/g, '').toLowerCase(); }

function resolvesInScene(scene: Scene, ref: string): boolean {
  if (FREE_REFS.has(ref)) return true;
  if (ref.startsWith('tag:')) return true;
  if (ref.startsWith('towards:')) return resolvesInScene(scene, ref.slice(8));
  const n = norm(ref);
  return scene.objects.some((o) => o.id === ref || o.name === ref || norm(o.name) === n || (o.marker && (o.marker.tag === ref || o.marker.tag.toLowerCase() === ref.toLowerCase())) || o.tags.includes(ref));
}

function listOf(items: string[], max = 3): string {
  if (items.length <= max) return items.join(' · ');
  return `${items.slice(0, max).join(' · ')} and ${items.length - max} more`;
}

/** Problems that stop a scene or a rule from loading. */
export function loadProblems(project: Project): string[] {
  const problems: string[] = [];
  if (project.scenes.length === 0) problems.push('The game has no scene.');
  if (!project.scenes.some((s) => s.id === project.start || s.name === project.start)) problems.push('The start scene is missing.');
  const sceneExists = (ref: string) => project.scenes.some((s) => s.id === ref || s.name === ref || norm(s.name) === norm(ref));
  const screenExists = (ref: string) => project.screens.some((s) => s.id === ref || s.name === ref || norm(s.name) === norm(ref));
  // feedMode is built in (the game feed's mode: 'play', 'preview', or '' outside a feed).
  const varExists = (name: string) => name === FEED_MODE_VAR || project.variables.some((v) => v.name === name);
  const scriptIds = new Set(project.scripts.map((s) => s.id));

  for (const scene of project.scenes) {
    if (!scene.objects.some((o) => o.kind === 'camera' || o.camera)) problems.push(`${scene.name} has no camera.`);
    for (const hud of scene.hud) if (!screenExists(hud)) problems.push(`${scene.name} shows a HUD screen that does not exist (${hud}).`);
    for (const o of scene.objects) {
      for (const b of o.behaviours) if (b.kind === 'script' && !scriptIds.has(b.ref)) problems.push(`${o.name} has a behaviour whose script is gone (${b.name}).`);
      if (o.kind === 'screen' && o.screen && !screenExists(o.screen)) problems.push(`${o.name} points at a missing screen.`);
    }
    for (const r of scene.rules) {
      const label = r.name || r.words || 'A rule';
      const where = `${label} (${scene.name})`;
      for (const c of r.when) {
        for (const key of CONDITION_REFS[c.type] ?? []) {
          const ref = String(c.params[key] ?? '');
          if (!resolvesInScene(scene, ref)) problems.push(`${where}: nothing called "${ref}" in the scene.`);
        }
        if (c.type === 'varCompare') { const name = String(c.params.name ?? ''); if (name && !varExists(name)) problems.push(`${where}: no variable called ${name}.`); }
      }
      for (const a of r.then) {
        for (const key of ACTION_REFS[a.type] ?? []) {
          const ref = String(a.params[key] ?? '');
          if (!resolvesInScene(scene, ref)) problems.push(`${where}: nothing called "${ref}" in the scene.`);
        }
        switch (a.type) {
          case 'goToScene': { const ref = String(a.params.scene ?? ''); if (ref && !sceneExists(ref)) problems.push(`${where}: no scene called ${ref}.`); break; }
          case 'showScreen': case 'hideScreen': { const ref = String(a.params.screen ?? ''); if (ref && !screenExists(ref)) problems.push(`${where}: no screen called ${ref}.`); break; }
          case 'setVar': case 'addVar': case 'toggleVar': case 'maxVar': {
            const name = String(a.params.name ?? ''); if (name && !varExists(name)) problems.push(`${where}: no variable called ${name}.`);
            if (a.type === 'maxVar') { const from = String(a.params.from ?? ''); if (from && !varExists(from)) problems.push(`${where}: no variable called ${from}.`); }
            break;
          }
          case 'playSound': {
            const ref = String(a.params.target ?? a.params.preset ?? '');
            if (ref && !SYNTH_PRESETS.has(ref) && !resolvesInScene(scene, ref)) problems.push(`${where}: no sound called ${ref}.`);
            break;
          }
          case 'playMusic': { const ref = String(a.params.song ?? ''); if (ref && !songById(ref)) problems.push(`${where}: no song called ${ref}.`); break; }
          default: break;
        }
      }
    }
  }
  // Screen buttons may change scene, screen or music too.
  for (const sc of project.screens) for (const e of sc.elements) for (const a of e.actions ?? []) {
    if (a.type === 'goToScene' && a.params.scene && !sceneExists(String(a.params.scene))) problems.push(`${sc.name}: a button goes to a scene that does not exist (${String(a.params.scene)}).`);
    if ((a.type === 'showScreen' || a.type === 'hideScreen') && a.params.screen && !screenExists(String(a.params.screen))) problems.push(`${sc.name}: a button opens a screen that does not exist (${String(a.params.screen)}).`);
    if (a.type === 'playMusic' && a.params.song && !songById(a.params.song)) problems.push(`${sc.name}: a button plays a song that does not exist (${String(a.params.song)}).`);
  }
  for (const s of project.scripts) {
    if (s.from === 'ai') { const bad = violatesPolicy(s.source); if (bad) { problems.push(`${s.name} ${bad}; AI behaviours may only use the engine API.`); continue; } }
    if (s.lang === 'ts' && !s.compiled) { problems.push(`${s.name} is TypeScript and has not been compiled: open it in Code once.`); continue; }
    const c = scriptInfo(s);
    if (c.error) problems.push(`${s.name} does not compile: ${c.error}`);
  }
  return problems;
}

/** Developer scripts that load a library or call the network (allowed, flagged). */
export function networkUses(project: Project): string[] {
  const out: string[] = [];
  for (const s of project.scripts) {
    if (s.from !== 'developer') continue;
    const imports = [...new Set([...(s.imports ?? []), ...findImports(s.source)])];
    for (const u of imports) out.push(`${s.name} imports ${u}`);
    if (/\b(fetch|XMLHttpRequest|WebSocket|EventSource|navigator\.sendBeacon)\b/.test(s.source)) out.push(`${s.name} calls the network`);
  }
  return out;
}

/** Objects that point at an asset which is not in the project any more. */
export function missingAssetRefs(project: Project): string[] {
  const ids = new Set(project.assets.map((a) => a.id));
  const out: string[] = [];
  for (const s of project.scenes) for (const o of s.objects) {
    if (o.sound?.asset && !ids.has(o.sound.asset)) out.push(`Sound ${o.name} (${s.name}) plays a file that is gone`);
    if (o.sprite?.asset && !ids.has(o.sprite.asset)) out.push(`${o.name} (${s.name}) shows an image that is gone`);
    if (o.render?.asset && !ids.has(o.render.asset)) out.push(`${o.name} (${s.name}) uses a model that is gone`);
    if (o.render?.material?.texture && !ids.has(o.render.material.texture)) out.push(`${o.name} (${s.name}) uses a texture that is gone`);
    if (o.character?.face && !ids.has(o.character.face)) out.push(`${o.name} (${s.name}) uses a face photo that is gone`);
    if (o.character?.asset && !ids.has(o.character.asset)) out.push(`${o.name} (${s.name}) uses a character model that is gone`);
  }
  for (const sc of project.screens) for (const e of sc.elements) if (e.image && !ids.has(e.image)) out.push(`Screen ${sc.name} shows an image that is gone`);
  return out;
}

export function runChecks(project: Project, runtimeOk: boolean, extras: CheckExtras = {}): CheckReport {
  const items: CheckItem[] = [];

  const problems = loadProblems(project);
  if (!runtimeOk) problems.unshift('The engine bundle did not load: reload the studio and try again.');
  if (problems.length === 0) items.push({ kind: 'ok', title: 'Every scene loads and every rule compiles' });
  else items.push({ kind: 'bad', title: problems.length === 1 ? 'One thing will not load.' : `${problems.length} things will not load.`, text: listOf(problems) });

  const net = networkUses(project);
  if (net.length === 0) items.push({ kind: 'ok', title: 'Works offline, no network calls inside' });
  else items.push({ kind: 'warn', title: 'This game loads a library / calls the network:', text: `${listOf(net)}. It still exports; players need a connection for that part.` });

  const inside = extras.songsInside ?? SONGS_IN_DOWNLOADS;
  if (!inside && songsNamedIn(project).some((id) => songById(id))) items.push({ kind: 'warn', title: 'The music plays only in Swipe And Play.', text: 'A downloaded file plays without it.' });

  const icon = project.settings.icon ? project.assets.find((a) => a.id === project.settings.icon) : undefined;
  if (!icon) items.push({ kind: 'warn', title: 'No icon yet.', text: 'Stores and home screens will show a blank square.', fix: 'icon' });
  else items.push({ kind: 'ok', title: 'Icon ready', text: `${icon.name} is used for the home screen and stores.` });

  const missing = missingAssetRefs(project);
  if (missing.length > 0) items.push({ kind: 'warn', title: 'Some files are missing.', text: `${listOf(missing)}. Those parts stay silent or plain.` });

  if (extras.dracoMissing) items.push({ kind: 'warn', title: 'A model needs the Draco decoder.', text: 'public/draco/ is not in this build, so compressed models will not open in the export. Import the model uncompressed.' });

  return { ok: !items.some((i) => i.kind === 'bad'), items };
}
