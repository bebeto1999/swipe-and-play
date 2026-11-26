import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RUNTIME, apexOf, convertGame } from '@sap/deck/convert';
import { AIM_PULL_MAX, BEAT_LEAD_SECONDS, GRAVITY, GROUND_H, POWER, SPEED_PACE, Sim, TIMER_SECONDS, VERB_RULES, WEIGHT_VERB } from '@sap/runtime';
import { describe, expect, it } from 'vitest';
import { catalogGames, deckOf } from './diff';

describe('the converter lays its things by the runtime’s own numbers', () => {
  it('RUNTIME (the deck package’s mirror) equals @sap/runtime’s tables', () => {
    expect(RUNTIME.pace).toEqual(SPEED_PACE);
    expect(RUNTIME.gravity).toEqual(GRAVITY);
    expect(RUNTIME.jumpSpeed).toBe(VERB_RULES.jump.speed);
    expect(RUNTIME.weightVerb).toEqual(WEIGHT_VERB);
    expect(RUNTIME.groundH).toBe(GROUND_H);
    expect(RUNTIME.beatLead).toBe(BEAT_LEAD_SECONDS);
    expect(RUNTIME.askTimer).toEqual(TIMER_SECONDS);
    expect(RUNTIME.power).toEqual(POWER);
    expect(RUNTIME.pullMax).toBe(AIM_PULL_MAX);
  });

  it('a converted runner’s jump apex is the runtime’s (`jumpApex`), so a laid hazard’s middle is under it', () => {
    for (const game of catalogGames().filter((g) => g.template === 'runner')) {
      const deck = deckOf(game);
      const sim = new Sim(deck);
      sim.start();
      const weight = deck.things.find((t) => t.id === 'runner')?.body.weight === 'feather' ? 'feather' : 'normal';
      expect(sim.jumpApex(), game.id).toBeCloseTo(apexOf(weight), 9);
    }
  });

  it('the player page’s route: a catalog file converts as it is served, under the play rules too', () => {
    const json: unknown = JSON.parse(readFileSync(join(__dirname, '../../../apps/web/public/catalog/dune-dash.json'), 'utf8'));
    const play = convertGame(json, { play: true });
    const full = convertGame(json);
    expect(play.ok && full.ok).toBe(true);
    if (play.ok && full.ok) expect(play.deck).toEqual(full.deck);
  });
});
