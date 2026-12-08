/**
 * Local metrics: counts that stay on this device (no network). Shown under Help › Stats.
 * Activation (first export), retention days, and AI script quality (kept first time, rewrites).
 */
import { getMeta, setMeta } from '@sap/mminer/storage/db';

export interface Metrics {
  firstOpenAt: number | null;
  firstExportAt: number | null;
  activeDays: string[];          // YYYY-MM-DD
  exports: number;
  projects: number;
  aiAsked: number;               // behaviours described
  aiKeptFirstTime: number;       // kept without a rewrite
  aiRewrites: number;            // rewrites before keep
  aiEditCode: number;            // "Edit code" opened on an AI behaviour
  aiOffline: number;             // written by the offline writer
  events: Record<string, number>;
}

const KEY = 'metrics';
let cache: Metrics | null = null;
let pending: Promise<void> | null = null;

function empty(): Metrics {
  return { firstOpenAt: null, firstExportAt: null, activeDays: [], exports: 0, projects: 0, aiAsked: 0, aiKeptFirstTime: 0, aiRewrites: 0, aiEditCode: 0, aiOffline: 0, events: {} };
}

export async function metrics(): Promise<Metrics> {
  if (!cache) cache = { ...empty(), ...(await getMeta<Partial<Metrics>>(KEY, {})) };
  return cache;
}

async function persist() {
  if (!cache) return;
  await setMeta(KEY, cache);
}

export function track(event: string, data: Record<string, unknown> = {}) {
  pending = (pending ?? Promise.resolve()).then(async () => {
    const m = await metrics();
    const day = new Date().toISOString().slice(0, 10);
    if (!m.firstOpenAt) m.firstOpenAt = Date.now();
    if (!m.activeDays.includes(day)) m.activeDays.push(day);
    m.events[event] = (m.events[event] ?? 0) + 1;
    switch (event) {
      case 'export': m.exports++; if (!m.firstExportAt) m.firstExportAt = Date.now(); break;
      case 'project_created': m.projects++; break;
      case 'ai_asked': m.aiAsked++; if (data.offline) m.aiOffline++; break;
      case 'ai_kept': if (data.rewrites === 0) m.aiKeptFirstTime++; m.aiRewrites += Number(data.rewrites ?? 0); break;
      case 'ai_edit_code': m.aiEditCode++; break;
    }
    await persist();
  }).catch(() => undefined);
}

export async function resetMetrics() { cache = empty(); await persist(); }
