/**
 * "Change with AI" (the owner, 2026-12-09: "Games should be editable by the AI maker, in case the user
 * that made a game using the AI has feedback"): the AI's plan, kept with the game it made.
 *
 * Where: IndexedDB's meta store under `ai:<project id>`, beside the project's thumbnail, never inside the
 * project. The id never changes from draft to My projects, so the record follows the game through the
 * draft slot, a reload, keepProject and its autosaves. And it can never reach an export, a published build
 * or the review: every one of those is made from the project alone. It stays on this device (cloud sync,
 * off in Swipe & Play, would carry the project only).
 *
 * A record keeps the last few AI versions, newest last, so Undo after a change lands on a version the AI
 * still knows. Each version keeps its plan, the AI's pitch (a later part pre-fills a game description
 * with it) and the fingerprint of the project as the AI left it: a hash of what a change replaces, so a
 * different fingerprint later means the creator edited the game by hand since.
 */
import type { Project } from '@sap/mminer/core/schema';
import { getMeta, setMeta } from '@sap/mminer/storage/db';
import type { GamePlan } from './game-plan';
import type { ClarifyAnswer } from './game-types';

export interface AiVersion {
  plan: GamePlan;
  /** The AI's one-line pitch for this version. */
  pitch: string;
  /** fingerprintOf the project as the AI left it. */
  fingerprint: string;
  at: number;
}

export interface AiRecord {
  v: 1;
  id: string;
  /** What the creator first asked for: every change is sent with it. */
  idea: { description: string; answers: ClarifyAnswer[] };
  /** Newest last; at most AI_VERSIONS_KEPT. */
  versions: AiVersion[];
}

/** Versions kept: the newest and two before it (each Undo of a change goes one back). */
export const AI_VERSIONS_KEPT = 3;

export const aiRecordKey = (projectId: string) => `ai:${projectId}`;

/** A 64-bit hash of a string (cyrb53's two halves), as 16 hex digits. */
export function hash64(text: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

/**
 * The fingerprint of what a change replaces: the mode, the start scene, scenes, screens, variables,
 * assets, scripts (not their last test result) and the UI theme. The id, the name, the times and the
 * other settings (developer mode, the feed listing, the icon, the music) are kept across a change, so editing them
 * is not "editing the game".
 */
export function fingerprintOf(p: Project): string {
  const scripts = p.scripts.map(({ test: _test, ...s }) => s);
  return hash64(JSON.stringify([p.mode, p.start, p.scenes, p.screens, p.variables, p.assets, scripts, p.settings.ui ?? null]));
}

export async function loadAiRecord(projectId: string): Promise<AiRecord | null> {
  try {
    const r = await getMeta<AiRecord | null>(aiRecordKey(projectId), null);
    return r && r.v === 1 && Array.isArray(r.versions) && r.versions.length ? r : null;
  } catch { return null; }
}

/**
 * Keeps a new AI version of the game: its plan and pitch, fingerprinted from the project as it is now
 * (call it once the AI's version is the open game). `idea` starts a record; a change keeps the record's.
 */
export async function rememberAiVersion(p: Project, plan: GamePlan, pitch: string, idea?: AiRecord['idea']): Promise<AiRecord> {
  const before = await loadAiRecord(p.id);
  const version: AiVersion = { plan, pitch: String(pitch ?? ''), fingerprint: fingerprintOf(p), at: Date.now() };
  const record: AiRecord = {
    v: 1, id: p.id,
    idea: idea ?? before?.idea ?? { description: '', answers: [] },
    versions: [...(before && !idea ? before.versions : []), version].slice(-AI_VERSIONS_KEPT),
  };
  try { await setMeta(aiRecordKey(p.id), record); } catch { /* storage full: the button lasts until a reload */ }
  return record;
}

/** Drops a game's record (the game was deleted or its draft dropped): a null stays under the key, a few bytes. */
export async function forgetAiRecord(projectId: string): Promise<void> {
  try { await setMeta(aiRecordKey(projectId), null); } catch { /* nothing kept */ }
}

/** A duplicated game gets the same record under its new id (same content, same fingerprints). */
export async function copyAiRecord(fromId: string, toId: string): Promise<void> {
  const r = await loadAiRecord(fromId);
  if (!r) return;
  try { await setMeta(aiRecordKey(toId), { ...r, id: toId }); } catch { /* no copy */ }
}

/**
 * The AI version the open game comes from and whether it was edited by hand since. The version whose
 * fingerprint the game has now wins (after an Undo, the one before); else `base`, the fingerprint the
 * game last matched; else the newest.
 */
export function versionFor(record: AiRecord, p: Project, base?: string | null): { version: AiVersion; edited: boolean } {
  const now = fingerprintOf(p);
  const list = record.versions;
  const exact = [...list].reverse().find((v) => v.fingerprint === now);
  if (exact) return { version: exact, edited: false };
  const from = (base ? [...list].reverse().find((v) => v.fingerprint === base) : undefined) ?? list[list.length - 1];
  return { version: from, edited: true };
}
