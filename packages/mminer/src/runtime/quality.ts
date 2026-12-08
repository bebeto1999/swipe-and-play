import type { ProjectSettings, QualityTier } from '../core/schema';

export interface QualityProfile {
  tier: QualityTier;
  pixelRatio: number;        // cap on devicePixelRatio
  shadows: boolean;
  shadowResolution: number;
  shadowDistance: number;
  fog: boolean;
  effects: boolean;          // particles on
  maxTextureSize: number;    // import cap
  antialias: boolean;
}

export const PROFILES: Record<QualityTier, QualityProfile> = {
  low: { tier: 'low', pixelRatio: 1, shadows: false, shadowResolution: 512, shadowDistance: 20, fog: false, effects: false, maxTextureSize: 512, antialias: false },
  medium: { tier: 'medium', pixelRatio: 1.5, shadows: true, shadowResolution: 1024, shadowDistance: 35, fog: true, effects: true, maxTextureSize: 1024, antialias: true },
  high: { tier: 'high', pixelRatio: 2, shadows: true, shadowResolution: 2048, shadowDistance: 60, fog: true, effects: true, maxTextureSize: 2048, antialias: true },
};

const ORDER: QualityTier[] = ['low', 'medium', 'high'];

/** Guesses a tier from the device. Cheap heuristics; the runtime can lower it after an fps probe. */
export function detectTier(): QualityTier {
  if (typeof navigator === 'undefined') return 'medium';
  const nav = navigator as Navigator & { deviceMemory?: number; hardwareConcurrency?: number };
  const mem = nav.deviceMemory ?? 4;
  const cores = nav.hardwareConcurrency ?? 4;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const area = typeof window !== 'undefined' ? window.innerWidth * window.innerHeight * dpr * dpr : 1e6;
  let score = 0;
  if (mem >= 6) score += 2; else if (mem >= 4) score += 1;
  if (cores >= 8) score += 2; else if (cores >= 6) score += 1;
  if (area > 4e6) score -= 1; // very dense screens cost more per frame
  const ua = nav.userAgent || '';
  if (/Android [4-8]\b/.test(ua)) score -= 2;
  if (score >= 3) return 'high';
  if (score >= 1) return 'medium';
  return 'low';
}

export function pickTier(settings: ProjectSettings['quality'], override?: QualityTier): QualityTier {
  if (override) return override;
  if (settings.mode === 'fixed') return settings.tier;
  const auto = detectTier();
  if (settings.mode === 'auto-cap') {
    return ORDER.indexOf(auto) < ORDER.indexOf(settings.tier) ? settings.tier : auto;
  }
  return auto;
}

export function lowerTier(t: QualityTier): QualityTier {
  const i = ORDER.indexOf(t);
  return ORDER[Math.max(0, i - 1)];
}

export function profileFor(tier: QualityTier): QualityProfile {
  return PROFILES[tier];
}
