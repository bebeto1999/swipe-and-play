/** The AI game maker's play check: pure analysis of what the bots saw, and the static checks. */
import { describe, expect, it } from 'vitest';
import { analysePlay, playerOf, playSceneOf, resultsSceneOf, scoreVariable, staticFindings, threeStarThreshold, type BotRun, type PlayInfo, type PlaySample } from '@sap/mminer/play/play-check';
import { buildProjectFromPlan, planElement, planObject, planRule, planScene, step, type GamePlan } from '@/ai/game-plan';
import { offlineChoice, offlinePlan } from '@/ai/offline-games';

const info: PlayInfo = { playScene: 'Play', resultsScene: 'Results', playerName: 'Hero', scoreVar: 'score', floorY: 0, threeStars: null };
function run(bot: BotRun['bot'], f: (t: number) => Partial<PlaySample>, secs = 30, extra: Partial<BotRun> = {}): BotRun {
  const samples: PlaySample[] = [];
  for (let t = 0; t <= secs; t += 0.1) samples.push({ t, scene: 'Play', player: { alive: true, visible: true, onScreen: true, y: 0 }, score: 0, actors: 10, biggest: { name: 'Coin', count: 3 }, ...f(t) });
  return { bot, samples, resultsAt: null, loseAt: null, finalScore: samples.at(-1)!.score, ...extra };
}

describe('analysePlay', () => {
  it('a healthy round has no findings', () => {
    expect(analysePlay(info, [run('idle', () => ({}), 20, { resultsAt: 20, loseAt: 12 }), run('random', (t) => ({ score: Math.floor(t) }), 40, { resultsAt: 40, loseAt: 30, finalScore: 40 })])).toEqual([]);
  });

  it('finds a player falling through the floor and one out of view', () => {
    const out = analysePlay(info, [run('idle', (t) => ({ player: { alive: true, visible: true, onScreen: t < 0.5, y: -t * 5 } }), 30, { resultsAt: 9, loseAt: 9 })]);
    expect(out.some((s) => /falls through the floor/.test(s))).toBe(true);
    expect(out.some((s) => /outside the camera view/.test(s))).toBe(true);
  });

  it('finds score growing while the player is gone', () => {
    const out = analysePlay(info, [run('idle', () => ({}), 20, { resultsAt: 20, loseAt: 10 }), run('random', (t) => (t > 5 ? { player: { alive: false, visible: false, onScreen: false, y: 0 }, score: Math.floor(t) } : {}), 30, { resultsAt: 30, loseAt: 30 })]);
    expect(out.some((s) => /keeps growing while Hero is gone/.test(s))).toBe(true);
  });

  it('a round that never ends, or never loses when idle', () => {
    expect(analysePlay(info, [run('idle', () => ({})), run('random', () => ({}), 60)]).some((s) => /never reached|neither/i.test(s))).toBe(true);
    const idleForever = analysePlay(info, [run('idle', () => ({})), run('random', () => ({}), 60, { resultsAt: 50, loseAt: 50 })]);
    expect(idleForever.some((s) => /loses anything within 30 s \(the first loss came after 50 s\)/.test(s))).toBe(true);
  });

  it('copies piling up and stars out of line', () => {
    const pile = analysePlay({ ...info, threeStars: 5 }, [run('idle', (t) => ({ biggest: { name: 'Rock', count: Math.round(t * 10) } }), 30, { resultsAt: 30, loseAt: 20 }), run('random', () => ({}), 30, { resultsAt: 30, loseAt: 20, finalScore: 8 })]);
    expect(pile.some((s) => /copies of Rock/.test(s))).toBe(true);
    expect(pile.some((s) => /earns 3 stars/.test(s))).toBe(true);
    const hard = analysePlay({ ...info, threeStars: 5000 }, [run('random', () => ({}), 30, { resultsAt: 30, loseAt: 20, finalScore: 10 })]);
    expect(hard.some((s) => /out of reach/.test(s))).toBe(true);
  });
});

function gamePlan(resetScore: boolean): GamePlan {
  return {
    title: 'Check', pitch: '', howToPlay: [], mode: '2d', ui: { theme: 'clean', primary: null, accent: null },
    variables: [{ name: 'score', value: 0, saved: false }, { name: 'best', value: 0, saved: true }, { name: 'stars', value: 0, saved: false }],
    screens: [
      { name: 'Menu HUD', kind: 'hud', pausesGame: false, background: null, elements: [planElement('button', { text: 'Play', actions: [step('goToScene', { scene: 'Arena' })] })] },
      { name: 'Results HUD', kind: 'hud', pausesGame: false, background: null, elements: [
        planElement('text', { text: 'NEW BEST!', showWhen: { name: 'score', op: 'gte', value: 'best' } }),
        planElement('button', { text: 'Try again', actions: [step('goToScene', { scene: 'Arena' })] }),
      ] },
    ],
    scenes: [
      planScene('Menu', 'menu', { hud: ['Menu HUD'] }),
      planScene('Arena', 'play', {
        objects: [planObject('Hero', 'sprite', { asset: 'hero', tags: ['player'] }), planObject('Coin', 'sprite', { asset: 'coin' })],
        rules: [
          ...(resetScore ? [planRule('Reset', [step('sceneStart')], [step('setVar', { name: 'score', value: 0 })])] : []),
          planRule('End', [step('every', { seconds: 30 })], [step('goToScene', { scene: 'Results' })]),
        ],
      }),
      planScene('Results', 'results', { hud: ['Results HUD'], rules: [planRule('Three', [step('sceneStart'), step('varCompare', { name: 'score', op: 'gte', value: 40 })], [step('setVar', { name: 'stars', value: 3 })])] }),
    ],
    scripts: [], notes: [],
  };
}

describe('static play checks and finders', () => {
  it('finds the play, results, player, score and 3-star threshold', () => {
    const p = buildProjectFromPlan(gamePlan(true)).project;
    const play = playSceneOf(p)!;
    expect(play.name).toBe('Arena');
    expect(resultsSceneOf(p, play)?.name).toBe('Results');
    expect(playerOf(play)?.name).toBe('Hero');
    expect(scoreVariable(p)).toBe('score');
    expect(threeStarThreshold(p, 'score')).toBe(40);
  });

  it('Play again that keeps the score, and NEW BEST on a tie', () => {
    const bad = staticFindings(buildProjectFromPlan(gamePlan(false)).project);
    expect(bad.some((s) => /not reset when Arena starts/.test(s))).toBe(true);
    expect(bad.some((s) => /also shows on a tie/.test(s))).toBe(true);
    const good = staticFindings(buildProjectFromPlan(gamePlan(true)).project);
    expect(good.some((s) => /not reset/.test(s))).toBe(false);
  });

  it('offline templates pass the static checks', () => {
    for (const d of ['make me fishing game', 'a racing game', 'a space shooter']) {
      const p = buildProjectFromPlan(offlinePlan(offlineChoice(d, []))).project;
      expect(staticFindings(p), d).toEqual([]);
    }
  });
});
