import { rng } from '@sap/deck';
import { BODY_KINDS, CONTROL_VERBS, COUNT_ROLES, EFFECT_KINDS, MOVE_KINDS, OTHER_FATES, TRIGGER_KINDS } from '@sap/deck/vocabulary';
import { describe, expect, it } from 'vitest';
import { Random, seedOf, utcDay } from './random';
import {
  BODY_RULES,
  BOUNCE_LIFT,
  CHAOS_JITTER,
  COVERED,
  DRIFT_BAND,
  DRIFT_STEP,
  EFFECT_STATUS,
  FADE_SECONDS,
  HOP_SHARE,
  FATE_RULES,
  GAP_HEROES,
  GRAVITY,
  JOINT_LENGTH,
  MOVE_RULES,
  PACE,
  POWER,
  REACH_UNITS,
  RHYTHM_SECONDS,
  ROLE_RULES,
  SPEED_PACE,
  TIMER_SECONDS,
  TRIGGER_STATUS,
  VERB_RULES,
  WEIGHT_MASS,
  WINDOW_SECONDS,
  sizeOf,
} from './stickers';

/** The table test the box asks for: every word of the vocabulary the runtime reads has a behaviour. */
describe('the sticker tables cover the vocabulary', () => {
  const covers = <K extends string>(table: Readonly<Record<K, unknown>>, list: ReadonlyArray<string>, name: string) => {
    expect(Object.keys(table).sort(), name).toEqual([...list].sort());
  };
  it('every Body word', () => covers(BODY_RULES, COVERED.bodies, 'bodies'));
  it('every weight', () => covers(WEIGHT_MASS, COVERED.weights, 'weights'));
  it('every Moves word and pace', () => {
    covers(MOVE_RULES, COVERED.moves, 'moves');
    covers(PACE, COVERED.paces, 'paces');
  });
  it('every Control verb, each with a sound', () => {
    covers(VERB_RULES, COVERED.verbs, 'verbs');
    for (const verb of CONTROL_VERBS) expect(VERB_RULES[verb].sound.length).toBeGreaterThan(0);
  });
  it('every Touch fate and Counts role', () => {
    covers(FATE_RULES, COVERED.fates, 'fates');
    covers(ROLE_RULES, COVERED.roles, 'roles');
  });
  it('every effect and trigger kind runs or names the step that finishes it', () => {
    covers(EFFECT_STATUS, COVERED.effects, 'effects');
    covers(TRIGGER_STATUS, COVERED.triggers, 'triggers');
    for (const kind of EFFECT_KINDS) expect(EFFECT_STATUS[kind]).toMatch(/^(runs|deferred:step \d+)/);
    for (const kind of TRIGGER_KINDS) expect(TRIGGER_STATUS[kind]).toMatch(/^(runs|deferred:step \d+)/);
    expect(TRIGGER_STATUS.best).toBe('runs');
    expect(Object.values(TRIGGER_STATUS).filter((s) => s === 'runs')).toHaveLength(TRIGGER_KINDS.length);
    expect(Object.values(EFFECT_STATUS).filter((s) => s === 'runs')).toHaveLength(EFFECT_KINDS.length);
  });
  it('every dial word and the spawner, joint, power, timer, window and reach words', () => {
    covers(GRAVITY, COVERED.gravity, 'gravity');
    covers(SPEED_PACE, COVERED.speed, 'speed');
    covers(BOUNCE_LIFT, COVERED.bounce, 'bounce');
    covers(CHAOS_JITTER, COVERED.chaos, 'chaos');
    covers(RHYTHM_SECONDS, COVERED.rhythms, 'rhythms');
    covers(GAP_HEROES, COVERED.gaps, 'gaps');
    covers(JOINT_LENGTH, COVERED.lengths, 'lengths');
    covers(POWER, COVERED.powers, 'powers');
    covers(TIMER_SECONDS, COVERED.timers, 'timers');
    covers(WINDOW_SECONDS, COVERED.windows, 'windows');
    covers(REACH_UNITS, COVERED.reaches, 'reaches');
    // v2.0 step 19: a light-up's fade, a spawner's drift (its step and its band), a hop's share by pace.
    covers(FADE_SECONDS, COVERED.fades, 'fades');
    covers(DRIFT_STEP, COVERED.drifts, 'drifts');
    covers(DRIFT_BAND, COVERED.drifts, 'drift bands');
    covers(HOP_SHARE, COVERED.paces, 'hops');
  });
  it('the lists the tables name are the vocabulary itself', () => {
    expect(COVERED.bodies).toBe(BODY_KINDS);
    expect(COVERED.moves).toBe(MOVE_KINDS);
    expect(COVERED.verbs).toBe(CONTROL_VERBS);
    expect(COVERED.fates).toBe(OTHER_FATES);
    expect(COVERED.roles).toBe(COUNT_ROLES);
  });
  it('the README table in numbers: still is static, ghost collides with nothing, bounces springs, slides keeps its speed, rolls spins', () => {
    expect(BODY_RULES.still.dynamic).toBe(false);
    expect(BODY_RULES.ghost.collides).toBe(false);
    expect(BODY_RULES.floats.gravity).toBe(false);
    expect(BODY_RULES.bounces.restitution).toBeGreaterThan(BODY_RULES.falls.restitution);
    expect(BODY_RULES.slides.friction).toBeGreaterThan(BODY_RULES.falls.friction);
    expect(BODY_RULES.rolls.spin).toBe('rolls');
    expect(BODY_RULES.spins.spin).toBe('turns');
  });
  it('a huge still box is a ground strip two screens wide; everything else is its size word square', () => {
    expect(sizeOf('huge', 'still', 'box')).toEqual({ w: 720, h: 40 });
    expect(sizeOf('huge', 'falls', undefined)).toEqual({ w: 160, h: 160 });
    expect(sizeOf(undefined, 'falls', undefined)).toEqual({ w: 64, h: 64 });
    expect(sizeOf('small', 'ghost', undefined)).toEqual({ w: 40, h: 40 });
  });
});

describe('the random stream', () => {
  it('is mulberry32, the same numbers as @sap/deck rng for a seed', () => {
    const ours = new Random(1234);
    const theirs = rng(1234);
    for (let i = 0; i < 20; i += 1) expect(ours.next()).toBe(theirs());
  });
  it('seeds from the deck, or from the UTC day and the id when daily', () => {
    expect(seedOf({ id: 'a', seed: 7 })).toBe(7);
    expect(seedOf({ id: 'a' })).toBe(0);
    const day = utcDay(new Date('2026-11-24T23:59:00Z'));
    expect(day).toBe('2026-11-24');
    expect(seedOf({ id: 'a', seed: 7, daily: true }, day)).toBe(seedOf({ id: 'a', seed: 9, daily: true }, day));
    expect(seedOf({ id: 'a', daily: true }, day)).not.toBe(seedOf({ id: 'b', daily: true }, day));
    expect(seedOf({ id: 'a', daily: true }, day)).not.toBe(seedOf({ id: 'a', daily: true }, '2026-11-25'));
    // Without a day a daily deck plays its own seed (the harness).
    expect(seedOf({ id: 'a', seed: 3, daily: true })).toBe(3);
  });
});
