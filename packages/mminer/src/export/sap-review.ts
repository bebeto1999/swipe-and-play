/**
 * The review manifest that goes with a Swipe & Play build at publish: the feed's automated review runs
 * its text filter and names check on every text a player can see, and its photo check on the pictures
 * the creator added (library art is mMiner's own and needs no check). Built from the project, so the
 * review never has to dig through game.js.
 *
 *   pictures       every image and model file in the build: its path in the zip, its sha256, and own =
 *                  not a library file (the review trusts library art only when the hash is in
 *                  library/index.json, see own-pictures.ts)
 *   texts          text the game shows: title, screens, world text, popText, text variables and the
 *                  text values rules give them
 *   scriptStrings  string literals in scripts (source and compiled) that read as words: they may be
 *                  shown (popText, labels), so the review filters them too
 */
import type { Project } from '../core/schema';
import { assetPath, projectForFeed, sapId } from './swipeandplay';
import { usedAssetIds } from './assets';
import { isLibraryFile, isPictureAsset } from './own-pictures';

export interface SapReviewPicture {
  /** Path in the zip (assets/<id>.<ext>). */
  file: string;
  /** sha256 of the file's bytes in the zip (hex). */
  sha256: string;
  name: string;
  /** The creator's own file (photo check); false = mMiner's library art (its hash is in library/index.json). */
  own: boolean;
  /** How the game uses it: face = a photo on a character's face (people: 16 and over). */
  use: 'image' | 'sprite' | 'texture' | 'face' | 'icon' | 'model';
}

export interface SapReviewText { where: string; text: string }

/** A sound recorded in the player's own voice (a remix, 2026-12-16): the review listens to it (16 and over, its words). */
export interface SapReviewSound {
  file: string;
  sha256: string;
  slot: 'jump' | 'start' | 'end';
}

export interface SapReviewManifest {
  version: 1;
  id: string;
  title: string;
  pictures: SapReviewPicture[];
  texts: SapReviewText[];
  scriptStrings: SapReviewText[];
  /** A remix's recorded sounds; absent when there are none. */
  voices?: SapReviewSound[];
}

export interface SapReviewOptions {
  /** The bytes of every asset the build ships, by asset id (what goes in the zip). */
  assets: Record<string, Uint8Array>;
  /** sha256 of every library file (library/index.json). Without it, own = not a file from library/. */
  library?: ReadonlySet<string>;
}

/** The manifest of a project as it ships in the feed (the same asset bytes as the zip). */
export async function sapReviewManifest(project: Project, opts: SapReviewOptions): Promise<SapReviewManifest> {
  const p = projectForFeed(project);
  return {
    version: 1,
    id: sapId(p),
    title: p.name || 'Game',
    pictures: await picturesOf(p, opts),
    texts: textsOf(p),
    scriptStrings: scriptStringsOf(p),
    ...(await voicesOf(p, opts)),
  };
}

/** A remix's recorded sounds in the build (only files it ships). */
async function voicesOf(p: Project, opts: SapReviewOptions): Promise<{ voices?: SapReviewSound[] }> {
  const used = usedAssetIds(p);
  const voices: SapReviewSound[] = [];
  for (const slot of ['jump', 'start', 'end'] as const) {
    const id = p.remix?.sounds?.[slot];
    const a = id ? p.assets.find((x) => x.id === id) : undefined;
    const bytes = a ? opts.assets[a.id] : undefined;
    if (!a || !bytes || !used.has(a.id)) continue;
    voices.push({ file: assetPath(a), sha256: await sha256Hex(bytes), slot });
  }
  return voices.length ? { voices } : {};
}

/** sha256 of bytes as lower-case hex (Web Crypto: the studio and Node alike). */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function picturesOf(p: Project, opts: SapReviewOptions): Promise<SapReviewPicture[]> {
  const used = usedAssetIds(p);
  const uses = new Map<string, SapReviewPicture['use']>();
  const mark = (id: string | undefined, use: SapReviewPicture['use']) => {
    // A face wins over any other use: it is the one the age rule is about.
    if (id && (use === 'face' || !uses.has(id))) uses.set(id, use);
  };
  for (const s of p.scenes) for (const o of s.objects) {
    mark(o.character?.face, 'face');
    mark(o.sprite?.asset, 'sprite');
    for (const c of o.sprite?.clips ?? []) mark(c.asset, 'sprite');
    mark(o.render?.material?.texture, 'texture');
    mark(o.render?.asset, 'model');
    mark(o.character?.asset, 'model');
  }
  for (const sc of p.screens) for (const e of sc.elements) mark(e.image, 'image');
  mark(p.settings.icon, 'icon');
  // A remix's face photo is a face wherever it is worn (a sticker on a sprite, too); a drawn face is a picture like any other.
  const remixFace = p.remix?.face ? p.assets.find((a) => a.id === p.remix!.face) : undefined;
  if (remixFace && remixFace.meta.drawn !== true) mark(remixFace.id, 'face');
  const out: SapReviewPicture[] = [];
  for (const a of p.assets) {
    const bytes = opts.assets[a.id];
    // Not in the zip without its bytes (the object shows without its art), so not in the manifest either.
    if (!used.has(a.id) || !isPictureAsset(a) || !bytes) continue;
    const sha256 = await sha256Hex(bytes);
    const own = opts.library ? !opts.library.has(sha256) : !isLibraryFile(a);
    out.push({ file: assetPath(a), sha256, name: a.name, own, use: uses.get(a.id) ?? (a.kind === 'model' ? 'model' : 'image') });
  }
  return out;
}

function textsOf(p: Project): SapReviewText[] {
  const out: SapReviewText[] = [];
  const seen = new Set<string>();
  const add = (where: string, text: unknown) => {
    if (typeof text !== 'string') return;
    const t = text.trim();
    if (!t || !/\p{L}/u.test(t)) return;
    const key = `${where}\u0000${t}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ where, text: t });
  };
  add('title', p.name);
  add('remix line', p.remix?.line);
  for (const sc of p.screens) for (const e of sc.elements) add(`screen ${sc.name} · ${e.type}`, e.text);
  for (const s of p.scenes) {
    for (const o of s.objects) add(`scene ${s.name} · ${o.name} (text)`, o.text?.text);
    for (const r of s.rules) for (const a of r.then) {
      const where = `scene ${s.name} · rule ${r.name || r.words || a.type}`;
      if (a.type === 'popText') add(where, a.params.text);
      if (a.type === 'setVar') add(where, a.params.value);
      if (a.type === 'pickVar') for (const v of String(a.params.values ?? '').split(',')) add(where, v);
    }
  }
  for (const v of p.variables) add(`variable ${v.name}`, v.value);
  return out;
}

/** Names the project uses as references (objects, scenes, screens, variables...): not text for players. */
function referenceNames(p: Project): Set<string> {
  const names = new Set<string>();
  for (const s of p.scenes) {
    names.add(s.name);
    for (const o of s.objects) { names.add(o.name); for (const t of o.tags) names.add(t); }
  }
  for (const sc of p.screens) names.add(sc.name);
  for (const v of p.variables) names.add(v.name);
  for (const a of p.assets) { names.add(a.id); names.add(a.name); }
  for (const sc of p.scripts) names.add(sc.name);
  return names;
}

function scriptStringsOf(p: Project): SapReviewText[] {
  const refs = referenceNames(p);
  const out: SapReviewText[] = [];
  for (const sc of p.scripts) {
    const seen = new Set<string>();
    // The source and, for TypeScript, the compiled JavaScript (what runs).
    for (const raw of [...stringLiterals(sc.source), ...(sc.compiled ? stringLiterals(sc.compiled) : [])]) {
      const t = raw.trim();
      if (seen.has(t) || !readsAsWords(t, refs)) continue;
      seen.add(t);
      out.push({ where: `script ${sc.name}`, text: t });
    }
  }
  return out;
}

/** A string that could be shown to a player: has a letter, is not a colour, a key, a path or a reference name. */
function readsAsWords(t: string, refs: Set<string>): boolean {
  if (t.length < 2 || !/\p{L}/u.test(t)) return false;
  if (refs.has(t) || t === 'use strict') return false;
  if (/^#[0-9a-f]{3,8}$/i.test(t)) return false;                    // colour
  if (/^(rgba?|hsla?)\(/i.test(t)) return false;
  if (/^[\w$.-]+[/:][\w$./:-]*$/.test(t)) return false;              // path, URL, lib:id
  if (/^[a-z][a-zA-Z0-9]*$/.test(t) && /[A-Z]/.test(t)) return false; // camelCase key
  if (/^[a-z0-9]+(?:[-_][a-z0-9]+)+$/.test(t)) return false;         // kebab-case / snake_case key
  return true;
}

/** The static string literals of a JavaScript source ('...', "...", and the fixed parts of `...`). */
export function stringLiterals(src: string): string[] {
  const out: string[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === '"' || c === "'") {
      let s = '';
      i++;
      while (i < n && src[i] !== c && src[i] !== '\n') {
        if (src[i] === '\\' && i + 1 < n) { s += unescape1(src[i + 1]); i += 2; continue; }
        s += src[i++];
      }
      i++;
      out.push(s);
      continue;
    }
    if (c === '`') {
      let s = '';
      i++;
      while (i < n && src[i] !== '`') {
        if (src[i] === '\\' && i + 1 < n) { s += unescape1(src[i + 1]); i += 2; continue; }
        if (src[i] === '$' && src[i + 1] === '{') {
          // The fixed text so far is one piece; skip the expression (nested braces counted).
          if (s) out.push(s);
          s = '';
          let depth = 1;
          i += 2;
          while (i < n && depth > 0) { if (src[i] === '{') depth++; else if (src[i] === '}') depth--; i++; }
          continue;
        }
        s += src[i++];
      }
      i++;
      if (s) out.push(s);
      continue;
    }
    i++;
  }
  return out;
}

function unescape1(ch: string): string {
  return ch === 'n' ? '\n' : ch === 't' ? '\t' : ch;
}
