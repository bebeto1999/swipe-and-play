/**
 * Where clips are looked up: the engine's own clips (core.ts) and the animation library
 * (ANIM_LIBRARY from library.ts, registered by anim/index.ts). Also the Animator's locomotion styles
 * ("happy", "sneaky", "zombie"…) resolved to real clips by id and tags.
 */
import type { AnimCategory, AnimClip } from './clip';
import { CORE_CLIPS } from './core';

const byId = new Map<string, AnimClip>();
const byLower = new Map<string, AnimClip>();
let library: AnimClip[] = [];

function index(c: AnimClip, override: boolean) {
  const lo = c.id.toLowerCase();
  if (!override && byId.has(c.id)) return;
  byId.set(c.id, c);
  byLower.set(lo, c);
  const nameLo = c.name.toLowerCase();
  if (!byLower.has(nameLo)) byLower.set(nameLo, c);
}
for (const c of CORE_CLIPS) index(c, true);

/** Adds the animation library (core ids keep their own clip). */
export function registerLibrary(clips: readonly AnimClip[]) {
  library = clips.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.keys));
  for (const c of library) index(c, false);
  styleCache.clear();
}

/** A clip by id (or its plain name, any case); null when nothing matches. */
export function findClip(name: string | null | undefined): AnimClip | null {
  if (!name) return null;
  const s = String(name);
  return byId.get(s) ?? byLower.get(s.toLowerCase()) ?? byLower.get(s.toLowerCase().trim().replace(/[\s_]+/g, '-')) ?? null;
}

/** Every clip: the engine's own first, then the library. */
export function allClips(): AnimClip[] {
  const seen = new Set<string>();
  const out: AnimClip[] = [];
  for (const c of [...CORE_CLIPS, ...library]) if (!seen.has(c.id)) { seen.add(c.id); out.push(c); }
  return out;
}

/** Ids of every clip (what me.clips lists after a character's own clip names). */
export function allClipIds(): string[] { return allClips().map((c) => c.id); }

export function libraryClips(): readonly AnimClip[] { return library; }

export interface ClipInfo { id: string; name: string; category: AnimCategory; tags: string[]; about: string; loop: boolean; duration: number }

const info = (c: AnimClip): ClipInfo => ({ id: c.id, name: c.name, category: c.category, tags: [...c.tags], about: c.about, loop: c.loop, duration: c.duration });

/**
 * Searches clips. `filter` is words to match in the id, name, category, tags and description
 * ("happy walk", "dance"), or { category, tag, text, loop }.
 */
export function searchClips(filter?: string | { category?: string; tag?: string; text?: string; loop?: boolean }): ClipInfo[] {
  const f = typeof filter === 'string' ? { text: filter } : filter ?? {};
  const words = (f.text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const cat = f.category?.toLowerCase();
  const tag = f.tag?.toLowerCase();
  return allClips().filter((c) => {
    if (cat && c.category.toLowerCase() !== cat) return false;
    if (tag && !c.tags.some((t) => t.toLowerCase() === tag)) return false;
    if (f.loop !== undefined && c.loop !== f.loop) return false;
    if (!words.length) return true;
    const hay = [c.id, c.name, c.category, c.about, ...c.tags].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  }).map(info);
}

/** The categories in use, in a stable order, with how many clips each has. */
export function clipCategories(): Array<{ category: AnimCategory; count: number }> {
  const counts = new Map<AnimCategory, number>();
  for (const c of allClips()) counts.set(c.category, (counts.get(c.category) ?? 0) + 1);
  return [...counts.entries()].map(([category, count]) => ({ category, count }));
}

// ---------------------------------------------------------------------------------------------
// Locomotion styles
// ---------------------------------------------------------------------------------------------

export const LOCO_STYLES = ['normal', 'happy', 'sneaky', 'tired', 'robot', 'zombie', 'proud', 'scared', 'cool', 'old', 'drunk', 'injured'] as const;

/** Words a style also answers to when matching library tags. */
const STYLE_WORDS: Record<string, string[]> = {
  happy: ['happy', 'bouncy', 'cheerful', 'joy', 'skip'],
  sneaky: ['sneaky', 'sneak', 'stealth', 'tiptoe', 'crouch'],
  tired: ['tired', 'exhausted', 'weary', 'sleepy', 'slow'],
  robot: ['robot', 'robotic', 'mechanical', 'stiff'],
  zombie: ['zombie', 'undead', 'shamble', 'shambling'],
  proud: ['proud', 'confident', 'strut', 'swagger'],
  scared: ['scared', 'afraid', 'nervous', 'fear'],
  cool: ['cool', 'swagger', 'casual'],
  old: ['old', 'elderly', 'cane'],
  drunk: ['drunk', 'dizzy', 'wobbly', 'stagger'],
  injured: ['injured', 'hurt', 'limp', 'limping'],
};

export interface StyleClips {
  idle: AnimClip;
  walk: AnimClip;
  run: AnimClip;
  rise: AnimClip;
  fall: AnimClip;
  /** One-shots (or loops played once) the Animator plays after standing still for a while. */
  fidgets: AnimClip[];
}

const styleCache = new Map<string, StyleClips>();
const core = (id: string) => byId.get(id)!;

function pickFor(category: AnimCategory, style: string, role: string): AnimClip | null {
  const words = STYLE_WORDS[style] ?? [style];
  const pool = library.filter((c) => c.category === category && c.loop);
  // Exact ids first ("walk-happy", "happy-walk"), then the style word in the id, then in the tags.
  for (const id of [`${role}-${style}`, `${style}-${role}`]) { const c = pool.find((x) => x.id === id); if (c) return c; }
  for (const w of words) { const c = pool.find((x) => x.id.split('-').includes(w)); if (c) return c; }
  for (const w of words) { const c = pool.find((x) => x.tags.some((t) => t.toLowerCase() === w)); if (c) return c; }
  return null;
}

/**
 * The clips a locomotion style uses. "normal" is the engine's own idle / walk / run; other styles take
 * the library's matching Idle / Walk / Run clips and fall back to normal for any role they lack.
 * `overrides` (clip ids, e.g. from the Inspector's "Use as walk") win over the style.
 */
export function styleClips(style = 'normal', overrides: { idle?: string; walk?: string; run?: string } = {}): StyleClips {
  const key = `${style}|${overrides.idle ?? ''}|${overrides.walk ?? ''}|${overrides.run ?? ''}|${library.length}`;
  const hit = styleCache.get(key);
  if (hit) return hit;
  const st = String(style || 'normal').toLowerCase();
  const plain = st === 'normal' || st === 'default' || st === '';
  const idle = findClip(overrides.idle) ?? (plain ? null : pickFor('Idle', st, 'idle')) ?? core('idle');
  const styledWalk = plain ? null : pickFor('Walk', st, 'walk');
  const walk = findClip(overrides.walk) ?? styledWalk ?? core('walk');
  // A style with a walk but no run (a zombie) keeps its walk when it hurries instead of breaking into a normal run.
  const run = findClip(overrides.run) ?? (plain ? null : pickFor('Run', st, 'run')) ?? styledWalk ?? core('run');
  const fidgetPool = library.filter((c) => c.category === 'Idle' && c.tags.some((t) => /fidget|look|stretch|yawn|shift|bored|check/.test(t.toLowerCase())));
  const styled = plain ? [] : fidgetPool.filter((c) => (STYLE_WORDS[st] ?? [st]).some((w) => c.tags.includes(w) || c.id.includes(w)));
  const fidgets = [...styled, ...(styled.length ? [] : fidgetPool.slice(0, 8)), core('look-around'), core('stretch')];
  const out: StyleClips = { idle, walk, run, rise: core('rise'), fall: core('fall'), fidgets };
  styleCache.set(key, out);
  return out;
}
