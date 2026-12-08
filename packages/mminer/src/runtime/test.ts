/**
 * Headless test play: runs a scene for N simulated seconds without rendering, so a freshly
 * written behaviour is checked for errors (and for whether it does anything) before it lands.
 */
import type { Project } from '../core/schema';
import { Game } from './game';
import type { LogEntry } from './bridge';
import type { PosLike } from './api';

export interface ScriptTestResult {
  ok: boolean;
  errors: string[];
  frames: number;
  moved: number;
  hits: number;
  serves: number;
  logs: LogEntry[];
  summary: string;
}

/** `blobs`: asset id to data URL, for art the frame cannot fetch itself (the studio's own pictures). */
export async function runScriptTest(project: Project, sceneId: string, focusObjectId: string | null, seconds = 20, blobs?: Record<string, string>): Promise<ScriptTestResult> {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-9999px;top:0;width:64px;height:64px;opacity:0;pointer-events:none';
  document.body.appendChild(host);
  const logs: LogEntry[] = [];
  const game = new Game(host, project, { headless: true, sceneId, blobs, onMessage: (m) => { if (m.type === 'log') logs.push(m.entry); } });
  const errors: string[] = [];
  let frames = 0, moved = 0, hits = 0, serves = 0;
  try {
    await game.start();
    const focus = focusObjectId ? game.byId.get(focusObjectId) ?? null : null;
    const ball = game.actors.find((a) => a.getBehaviour('projectile')) ?? null;
    const court = game.actors.find((a) => a.getBehaviour('court')) ?? null;
    if (ball) ball.on('hit', (by) => { if (!focus || by === focus) hits++; });
    let last = focus?.position ?? [0, 0, 0];
    let nextServe = 0.5;
    const dt = 1 / 60;
    const total = Math.round(seconds / dt);
    for (let i = 0; i < total; i++) {
      // A test serve toward the focused side every few seconds keeps rallies going.
      if (ball && court && game.time >= nextServe && !(ball['inFlight'] as boolean)) {
        const serve = ball['serve'] as ((from: PosLike | string, towards: PosLike | string, speed?: number) => void) | undefined;
        const target = focus ?? game.actors.find((a) => a.getBehaviour('mover')) ?? null;
        if (serve && target) {
          const spot = (court['randomSpotOn'] as (side: 'player' | 'opponent') => [number, number, number])(target.side === 'opponent' ? 'player' : 'opponent');
          serve([spot[0], 0, spot[2]], target, 0.95);
          serves++;
        }
        nextServe = game.time + 3;
      }
      game.tick(dt);
      frames++;
      if (focus) {
        const p = focus.position;
        moved += Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]);
        last = p;
      }
      if (game.destroyed) break;
    }
  } catch (e) {
    errors.push((e as Error).message);
  } finally {
    try { game.destroy(); } catch { /* ignore */ }
    host.remove();
  }
  for (const l of logs) if (l.kind === 'error') errors.push(l.text);
  const ok = errors.length === 0;
  const parts: string[] = [];
  if (ok) parts.push('No errors.');
  else parts.push(`${errors.length} error${errors.length > 1 ? 's' : ''}.`);
  parts.push(`${Math.round(frames / 60)} s played.`);
  if (focusObjectId) parts.push(`Object moved ${moved.toFixed(1)} m.`);
  if (serves > 0) parts.push(`${serves} test rallies, ${hits} returns.`);
  return { ok, errors: [...new Set(errors)].slice(0, 5), frames, moved, hits, serves, logs, summary: parts.join(' ') };
}
