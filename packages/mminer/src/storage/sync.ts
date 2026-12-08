/**
 * Cloud sync adapter: off until an endpoint is configured (VITE_SYNC_ENDPOINT at build time, or
 * `localStorage.mminer:sync` = { endpoint, token } at runtime). Local-first always: the device copy is
 * the truth; the cloud copy is a backup keyed by project id and device token.
 *
 * Protocol (any small server can speak it):
 *   PUT  <endpoint>/projects/<id>   body: project JSON, header Authorization: Bearer <token>
 *   GET  <endpoint>/projects/<id>   -> project JSON (404 when missing)
 *   GET  <endpoint>/projects        -> [{ id, name, updatedAt }]
 * Asset blobs are not synced in this build (they stay on the device); the project JSON references them.
 */
import type { Project } from '../core/schema';

interface SyncConfig { endpoint: string; token: string; }

function config(): SyncConfig | null {
  const env = (import.meta.env.VITE_SYNC_ENDPOINT as string | undefined) ?? '';
  try {
    const raw = localStorage.getItem('mminer:sync');
    if (raw) { const c = JSON.parse(raw) as Partial<SyncConfig>; if (c.endpoint) return { endpoint: c.endpoint, token: c.token ?? deviceToken() }; }
  } catch { /* no storage */ }
  if (env) return { endpoint: env, token: deviceToken() };
  return null;
}

function deviceToken(): string {
  try {
    let t = localStorage.getItem('mminer:device');
    if (!t) { t = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('mminer:device', t); }
    return t;
  } catch { return 'anonymous'; }
}

export const cloudSync = {
  get enabled(): boolean { return !!config(); },
  async push(project: Project): Promise<boolean> {
    const c = config();
    if (!c) return false;
    try {
      const r = await fetch(`${c.endpoint.replace(/\/$/, '')}/projects/${encodeURIComponent(project.id)}`, {
        method: 'PUT', headers: { 'content-type': 'application/json', authorization: `Bearer ${c.token}` }, body: JSON.stringify(project),
      });
      return r.ok;
    } catch { return false; }
  },
  async pull(id: string): Promise<Project | null> {
    const c = config();
    if (!c) return null;
    try {
      const r = await fetch(`${c.endpoint.replace(/\/$/, '')}/projects/${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${c.token}` } });
      if (!r.ok) return null;
      return (await r.json()) as Project;
    } catch { return null; }
  },
  async list(): Promise<Array<{ id: string; name: string; updatedAt: number }>> {
    const c = config();
    if (!c) return [];
    try {
      const r = await fetch(`${c.endpoint.replace(/\/$/, '')}/projects`, { headers: { authorization: `Bearer ${c.token}` } });
      return r.ok ? ((await r.json()) as Array<{ id: string; name: string; updatedAt: number }>) : [];
    } catch { return []; }
  },
  configure(endpoint: string, token?: string) {
    try { if (endpoint) localStorage.setItem('mminer:sync', JSON.stringify({ endpoint, token })); else localStorage.removeItem('mminer:sync'); } catch { /* ignore */ }
  },
};
