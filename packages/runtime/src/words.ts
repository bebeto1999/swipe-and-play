/**
 * The vocabulary types the runtime reads, re-exported from `@sap/deck`'s zod-free door so the runtime's own
 * modules import one place (the full `@sap/deck`, with zod, is imported by `load.ts` alone, where a deck is
 * checked). The hit types come from `@sap/shared`, as in the v1 engine.
 */
export type { HitBox, HitTarget } from '@sap/shared';
export type {
  BodyKind,
  BounceWord,
  CardKind,
  ChaosWord,
  ControlVerb,
  CountRole,
  DarknessWord,
  Dial,
  EffectKind,
  GravityWord,
  LengthWord,
  LightAim,
  LightColour,
  LightKind,
  MoveKind,
  OtherFate,
  PaceWord,
  PathPlay,
  PowerWord,
  ReachWord,
  RhythmWord,
  Scroll,
  SizeWord,
  SpeedWord,
  TimeOfDayWord,
  TimerWord,
  TriggerKind,
  WeightWord,
  WindowWord,
} from '@sap/deck/vocabulary';
export { CAPS, DIAL_DEFAULTS, RETURN_SECONDS, SIZE_UNITS, TICK_HZ, TICK_MS, WORLD } from '@sap/deck/vocabulary';
