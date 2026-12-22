import { t } from '@sap/shared/i18n';
import { useContext, useSyncExternalStore } from 'react';
import { appSettings } from '../settings/prefs';
import { SettingsContext, useSettings } from '../settings/useSettings';

/**
 * Part 6, "Share my run": whether the game's frame keeps the run's last 10 seconds (`GameHost` `keep`, `sap:keep`).
 *
 * The recorder itself lives on the game origin (`packages/mminer/src/play/keep-clip.ts`): two MediaRecorders on the game
 * canvas's captured stream (and the game's sound where its audio graph can be tapped), started 10 s apart and each
 * restarted every 20 s, so the older one always holds between 10 and 20 s of whole, playable video; at game over the older
 * one stops and its file is the clip, at 24 fps and at most 360 px wide. Memory stays bounded (two segments of at most
 * 20 s at about 0.66 Mb/s: under 4 MB).
 *
 * It runs only during a run of play, and only where the device can: MediaRecorder and `captureStream` present, a device
 * memory above 2 GB where the browser says (`navigator.deviceMemory`), Save data off, and the player's "Keep my last 10
 * seconds" on (Settings; on by default).
 *
 * The adaptive stop (2026-12-10): when the game ran too slowly while a run was kept (the frame's `PaceWatch`: below
 * 50 fps for 3 s in a row, or a streak of long tasks), the frame stops and posts `sap:event` `KEEP_SLOW_EVENT`; the feed
 * then keeps no clips for the rest of this app session (`noteKeepSlow`, held in memory only), so that run and the ones
 * after it get no "Share my run". The next app start tries again. A Studio game could post the same event: all it can do
 * is turn the keeping off for the session.
 */
export interface KeepEnv {
  MediaRecorder?: unknown;
  HTMLCanvasElement?: { prototype?: { captureStream?: unknown } };
  navigator?: { deviceMemory?: number };
}

/** The device memory (GB) a phone needs above for the recorder, when the browser says it. */
export const KEEP_MIN_DEVICE_MEMORY_GB = 2;

/** Whether this browser can keep a clip at all (the same browser runs the game's frame). */
export function keepCapable(env: KeepEnv | undefined = typeof window === 'undefined' ? undefined : (window as unknown as KeepEnv)): boolean {
  if (!env) return false;
  if (typeof env.MediaRecorder !== 'function') return false;
  if (typeof env.HTMLCanvasElement?.prototype?.captureStream !== 'function') return false;
  const memory = env.navigator?.deviceMemory;
  return !(typeof memory === 'number' && memory <= KEEP_MIN_DEVICE_MEMORY_GB);
}

/** Why the switch cannot be on here, or null (it can). */
export type KeepBlock = 'device' | 'save-data' | null;

export function keepBlock(capable: boolean, saveData: boolean): KeepBlock {
  if (!capable) return 'device';
  return saveData ? 'save-data' : null;
}

/** The setting's line when it cannot be on. */
export const KEEP_BLOCK_LINE: Readonly<Record<Exclude<KeepBlock, null>, string>> = {
  device: t('This device can’t keep clips while you play.'),
  'save-data': t('Off while Save data is on.'),
};

/** The Settings line while the keeping is stopped for this session. */
export const KEEP_SLOW_LINE = t('Paused until you open the app again: games ran slowly while keeping.');

// ---------- the adaptive stop, for this app session ----------

let slowed = false;
const slowListeners = new Set<() => void>();

/** A game's frame said it was too slow to keep (`sap:event` `keep-slow`): no more clips until the app starts again. */
export function noteKeepSlow(): void {
  if (slowed) return;
  slowed = true;
  for (const listener of [...slowListeners]) listener();
}

export function keepSlowed(): boolean {
  return slowed;
}

function onSlowChange(listener: () => void): () => void {
  slowListeners.add(listener);
  return () => slowListeners.delete(listener);
}

/** Tests: a fresh app start. */
export function resetKeepSlowForTests(): void {
  slowed = false;
}

/** Whether the keeping stopped for the game's pace in this session (re-renders when it does). */
export function useKeepSlowed(): boolean {
  return useSyncExternalStore(onSlowChange, keepSlowed, keepSlowed);
}

/** Whether the card's game frame keeps clips now (the setting, Save data, the device and this session's pace). */
export function useKeepClips(capable: boolean = keepCapable()): boolean {
  const provided = useContext(SettingsContext);
  const { keepClip, saveData } = useSettings(provided ?? appSettings());
  const slow = useKeepSlowed();
  return keepClip && !slow && keepBlock(capable, saveData) === null;
}
