/**
 * Settings a script exposes, read from its compiled behaviour("...", { settings }) so the Inspector
 * chips and sliders follow the code.
 */
import type { Script, SettingDef } from '@sap/mminer/core/schema';
import { checkScriptInFrame } from '../play/frame';

/** "smashChance" -> "Smash chance", "max_speed" -> "Max speed". */
export function labelFor(key: string): string {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
}

/** A slider step that fits the number's size: 0.01 for 0.25, 0.1 for 3, 1 for 120. */
export function stepFor(value: number): number {
  const a = Math.abs(value);
  if (a === 0) return 0.1;
  const magnitude = Math.pow(10, Math.floor(Math.log10(a)));
  return Math.min(1, Math.max(0.01, magnitude / 10));
}

/** Builds the SettingDef list for a settings object, keeping what the creator tuned on existing keys. */
export function settingsFrom(values: Record<string, number | string | boolean>, existing: SettingDef[] = []): SettingDef[] {
  const out: SettingDef[] = [];
  for (const [key, value] of Object.entries(values)) {
    if (typeof value !== 'number' && typeof value !== 'string' && typeof value !== 'boolean') continue;
    const prev = existing.find((s) => s.key === key);
    if (prev) {
      const def: SettingDef = { ...prev, value };
      if (typeof value === 'number') {
        if (def.max !== undefined && value > def.max) def.max = value > 0 ? value * 2 : 10;
        if (def.min !== undefined && value < def.min) def.min = value;
      }
      out.push(def);
      continue;
    }
    if (typeof value === 'number') {
      out.push({ key, label: labelFor(key), value, min: Math.min(0, value), max: value > 0 ? value * 2 : 10, step: stepFor(value) });
    } else {
      out.push({ key, label: labelFor(key), value });
    }
  }
  return out;
}

/** Compiles the script (in the play frame) and derives its settings; on a compile error the existing list is kept. */
export async function deriveSettings(script: Pick<Script, 'from' | 'lang' | 'source' | 'name' | 'settings'> & { imports?: string[]; compiled?: string }): Promise<SettingDef[]> {
  let check;
  try { check = await checkScriptInFrame(script); } catch { return script.settings ?? []; }
  if (!check.ok) return script.settings ?? [];
  return settingsFrom(check.settings, script.settings ?? []);
}
