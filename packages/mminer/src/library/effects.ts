import type { EffectDef } from '../core/schema';

export interface LibraryEffect { id: EffectDef['type']; name: string; blurb: string; def: EffectDef; }

/** Particle presets with sensible defaults; the Inspector tunes them afterwards. */
export const EFFECTS: LibraryEffect[] = [
  { id: 'trail', name: 'Trail', blurb: 'A glowing streak behind something that moves.', def: { type: 'trail', color: '#FFD27A', color2: '#F2B33D', rate: 40, count: 20, size: 0.08, life: 0.6, speed: 0.5, autoplay: true } },
  { id: 'burst', name: 'Burst', blurb: 'One bang of sparks. Play it from a rule.', def: { type: 'burst', color: '#F2B33D', color2: '#E05A5A', rate: 1, count: 40, size: 0.1, life: 0.8, speed: 4, autoplay: false, gravity: 4 } },
  { id: 'confetti', name: 'Confetti', blurb: 'Coloured flakes tumbling down. Wins and goals.', def: { type: 'confetti', color: '#F2B33D', color2: '#4C8DFF', rate: 1, count: 80, size: 0.07, life: 2, speed: 3, autoplay: false, gravity: 2 } },
  { id: 'sparkle', name: 'Sparkle', blurb: 'Soft twinkles that never stop. Pickups and magic.', def: { type: 'sparkle', color: '#FFD27A', color2: '#FFFFFF', rate: 20, count: 30, size: 0.08, life: 1, speed: 1.5, autoplay: true } },
  { id: 'smoke', name: 'Smoke', blurb: 'Slow grey puffs drifting up. Chimneys and engines.', def: { type: 'smoke', color: '#A6ACB8', color2: '#5A6070', rate: 12, count: 20, size: 0.25, life: 2.5, speed: 0.8, autoplay: true } },
];

export function libraryEffect(id: string): LibraryEffect | undefined {
  return EFFECTS.find((e) => e.id === id);
}
