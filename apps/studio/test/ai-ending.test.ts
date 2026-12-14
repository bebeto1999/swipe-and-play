/**
 * A game the AI makes always has an ending (the owner, 2026-12-14: "One of the games that I made using the
 * AI had no end. ... Because the game is made by an AI this should not be happening."):
 *
 *   the builder   wires the plan's results scene for both worlds: it is the feed's "Run ends on" scene
 *                 (settings.feed.results.scenes) and stays the game's own results scene with Play again;
 *   the maker     treats "no ending" as a must-fix: one extra round aimed at exactly that, a version that
 *                 ends goes before one that does not, and a game that still has no ending says so;
 *   on open       a game the AI made before this gets its "Run ends on" scene from its kept plan, once;
 *   a change      carries the ending over to the rebuilt game.
 *
 * Claude is the fake pass-through (test/helpers/fake-claude.ts): the real AI is never called.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GamePlan } from '@/ai/game-plan';
import type { Project } from '@sap/mminer/core/schema';

// The router and the session read location.hash: a stand-in for Node.
(globalThis as { location?: { hash: string } }).location ??= { hash: '' };

const { buildProjectFromPlan, resultsScenesOfPlan, NO_ENDING, planScene, planRule, planElement, step } = await import('@/ai/game-plan');
const { offlineChoice, offlinePlan } = await import('@/ai/offline-games');
const { makeGame, hasNoEnding, ENDING_PROBLEM, PLAN_TOKENS } = await import('@/ai/game-maker');
await import('@/ai/client'); // the x-ai-left listener
const { SYSTEM_BUILD, REVIEW_RULES } = await import('@/ai/prompts');
const { API_DOC } = await import('@/ai/api-doc.js');
const { fingerprintOf, rememberAiVersion } = await import('@/ai/plan-record');
const { endsRuns, sapChecks } = await import('@sap/mminer/export/swipeandplay');
const { resultsScenes } = await import('@sap/mminer/runtime/feed');
const { clone } = await import('@sap/mminer/core/defaults');
const { listProjects, loadProject, deleteProject, saveProject } = await import('@sap/mminer/storage/db');
const store = await import('@/studio/store');
const change = await import('@/studio/change');
const { stubClaude, systemText } = await import('./helpers/fake-claude');
type Posted = import('./helpers/fake-claude').Posted;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(ok: () => boolean, what = 'condition') {
  for (let i = 0; i < 200 && !ok(); i++) await wait(5);
  if (!ok()) throw new Error(`timed out waiting for ${what}`);
}

const planA = offlinePlan(offlineChoice('a fishing game', []));
const resultsName = planA.scenes.find((s) => s.role === 'results')!.name;
const playName = planA.scenes.find((s) => s.role === 'play')!.name;

/** The same plan with every way to its results scene taken out: a game with no ending, as the owner's was. */
function withoutEnding(plan: GamePlan, title = 'Endless'): GamePlan {
  const p = JSON.parse(JSON.stringify(plan)) as GamePlan;
  p.title = title;
  const goes = (s: { type: string; params: Array<{ key: string; value: unknown }> }) => s.type === 'goToScene' && s.params.some((x) => x.key === 'scene' && x.value === resultsName);
  for (const sc of p.scenes) sc.rules = sc.rules.map((r) => ({ ...r, then: r.then.filter((s) => !goes(s)) })).filter((r) => r.then.length > 0);
  for (const sc of p.screens) sc.elements = sc.elements.map((e) => ({ ...e, actions: (e.actions ?? []).filter((s) => !goes(s)) })).filter((e) => e.type !== 'button' || (e.actions ?? []).length > 0);
  p.scripts = [];
  return p;
}
const planEndless = withoutEnding(planA);
const planMended: GamePlan = { ...planA, title: 'Mended', pitch: 'now it ends' };

const isReview = (p: Posted) => /REVIEWER and POLISHER/.test(systemText(p.body));
const userText = (p: Posted) => {
  const c = (p.body.messages as Array<{ content: unknown }>)[0].content;
  return typeof c === 'string' ? c : (c as Array<{ type: string; text?: string }>).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
};
const isEndingFix = (p: Posted) => !isReview(p) && userText(p).includes('MUST FIX: the game has no ending');
const happy = { score: 9, verdict: 'Good.', problems: [], changed: false, plan: null, improvements: '' };
const shot = (label: string) => ({ label, scene: 'Play', dataUrl: 'data:image/jpeg;base64,AAAA' });
const looker = async () => ({ shots: [shot('Start'), shot('Play')], findings: [] as string[] });
const tester = async () => ({ ok: true, errors: [] as string[], summary: 'played', findings: [] as string[] });

beforeEach(async () => {
  store.aiMode.value = 'claude';
  change.closeChange();
  store.closeProject();
  for (const s of await listProjects()) await deleteProject(s.id);
  await wait(20);
});
afterEach(() => {
  change.closeChange();
  vi.unstubAllGlobals();
  store.aiMode.value = 'unknown';
  store.aiTokensLeft.value = null;
});

describe('buildProjectFromPlan wires the ending for both worlds', () => {
  it('the results scene is the feed\'s "Run ends on" scene, and stays the game\'s own results scene with Play again', () => {
    const built = buildProjectFromPlan(planA);
    const p = built.project;
    const results = p.scenes.find((s) => s.name === resultsName)!;
    // The feed: the run ends on the results scene, by id (a rename keeps it), with no script.
    expect(p.settings.feed?.results?.scenes).toEqual([results.id]);
    expect(resultsScenes(p)).toEqual([results]);
    expect(endsRuns(p)).toBe(true);
    expect(hasNoEnding(built)).toBe(false);
    expect(built.issues.some((i) => i.includes(NO_ENDING))).toBe(false);
    expect(sapChecks(p).some((c) => /never ends|Run ends on/.test(c.text))).toBe(false);
    // Anywhere else: the play scene goes to the results scene, and the results scene has a way back.
    const play = p.scenes.find((s) => s.name === 'Play')!;
    expect(play.rules.some((r) => r.then.some((a) => a.type === 'goToScene' && a.params.scene === resultsName))).toBe(true);
    const buttons = results.hud.flatMap((id) => p.screens.find((s) => s.id === id)?.elements ?? []).filter((e) => e.type === 'button');
    expect(buttons.some((b) => (b.actions ?? []).some((a) => a.type === 'goToScene' && a.params.scene === 'Play'))).toBe(true);
    // Nothing in the game needs a feed: no script, no rule, no button names one.
    expect(JSON.stringify(p.scenes) + JSON.stringify(p.screens) + JSON.stringify(p.scripts)).not.toMatch(/feed\.over|endRun/);
  });

  it('keeps it out of what "edited by hand" looks at, and builds it the same on every build', () => {
    const a = buildProjectFromPlan(planA).project, b = clone(a);
    delete b.settings.feed;
    expect(fingerprintOf(a)).toBe(fingerprintOf(b));
  });

  it('adds Play again where the plan forgot it, and still names the results scene for the feed', () => {
    const plan: GamePlan = { ...planA, scenes: [
      planScene('Menu', 'menu'),
      planScene('Play', 'play', { rules: [planRule('Out', [step('varChanged', { name: 'lives' }), step('varCompare', { name: 'lives', op: 'lte', value: 0 })], [step('goToScene', { scene: 'Game over' })])] }),
      planScene('Game over', 'results'),
    ], screens: [], scripts: [], variables: [{ name: 'lives', value: 3, saved: false }, { name: 'score', value: 0, saved: false }] };
    const built = buildProjectFromPlan(plan);
    const over = built.project.scenes.find((s) => s.name === 'Game over')!;
    expect(built.project.settings.feed?.results?.scenes).toEqual([over.id]);
    expect(built.fixes).toContain('Added a Play again button to Game over.');
    expect(hasNoEnding(built)).toBe(false);
    expect(resultsScenesOfPlan(plan, built.project)).toEqual([over]);
  });

  it('a plan nothing leads to the results scene in has no ending: an issue, and endsRuns is false', () => {
    const built = buildProjectFromPlan(planEndless);
    expect(built.issues).toContain(`Nothing ever goes to the ${resultsName} scene: the game has no ending.`);
    // The scene is still named for the feed (the fix is then only a rule away), but the run never ends.
    expect(built.project.settings.feed?.results?.scenes).toHaveLength(1);
    expect(endsRuns(built.project)).toBe(false);
    expect(hasNoEnding(built)).toBe(true);
  });

  it('a plan with no results scene at all has no ending either', () => {
    const plan: GamePlan = { ...planA, scenes: [planScene('Menu', 'menu'), planScene('Play', 'play')], screens: [planA.screens[0] ? { ...planA.screens[0], elements: [planElement('text', { text: 'Hi' })] } : planA.screens[0]].filter(Boolean), scripts: [] };
    const built = buildProjectFromPlan(plan);
    expect(built.issues.some((i) => /no results scene: the game has no ending/.test(i))).toBe(true);
    expect(built.project.settings.feed?.results?.scenes).toBeUndefined();
    expect(hasNoEnding(built)).toBe(true);
  });
});

describe('the AI is told: every run reaches the results scene, and the platform ends the run there', () => {
  it('in the build rules, the review rules and the script API', () => {
    expect(SYSTEM_BUILD).toMatch(/THE ENDING IS REQUIRED: every run must reach the "results" scene, whether the player wins or loses/);
    expect(SYSTEM_BUILD).toMatch(/the platform ends the run by itself the moment the game goes to the results scene/);
    expect(SYSTEM_BUILD).toMatch(/game\.feed\.over\(\) as well is allowed and harmless/);
    expect(REVIEW_RULES).toMatch(/MUST FIX/);
    expect(API_DOC).toMatch(/THE ENDING needs no feed code/);
    expect(API_DOC).toContain('game.feed.over(score?)');   // still documented, still allowed
  });
});

describe('makeGame: a game with no ending is a must-fix', () => {
  it('runs one extra round aimed at exactly that, and keeps the version that ends', async () => {
    const posted = stubClaude((_b, p) => isReview(p) ? { text: JSON.stringify(happy) } : isEndingFix(p) ? { text: JSON.stringify(planMended) } : { text: JSON.stringify(planEndless) });
    const stages: string[] = [];
    const r = await makeGame('a fishing game', [], null, { tester, looker, onProgress: (p) => stages.push(p.stage) });
    // The design, one review (happy: it stops polishing), then the extra round for the ending: three requests.
    expect(posted.map((p) => (isReview(p) ? 'review' : isEndingFix(p) ? 'ending' : 'design'))).toEqual(['design', 'review', 'ending']);
    // The review was told first, in capitals; the extra round is the repair request: the plan and its problems.
    const reviewText = userText(posted[1]);
    expect(reviewText.indexOf(ENDING_PROBLEM)).toBeGreaterThan(-1);
    expect(reviewText.indexOf(ENDING_PROBLEM)).toBeLessThan(reviewText.indexOf(`Nothing ever goes to the ${resultsName} scene`));
    const fix = userText(posted[2]);
    expect(fix).toContain('Your previous plan:');
    expect(fix).toContain('"title":"Endless"');
    expect(fix).toContain(ENDING_PROBLEM);
    expect(fix).toContain(`Nothing ever goes to the ${resultsName} scene: the game has no ending.`);
    expect(fix).toContain('Return the whole corrected plan.');
    expect(posted[2].body.max_tokens).toBe(PLAN_TOKENS);
    // The mended version is the game: it ends, and it keeps what the review said about the game it mended.
    expect(r.plan.title).toBe('Mended');
    expect(r.noEnding).toBe(false);
    expect(endsRuns(r.project)).toBe(true);
    expect(r.repaired).toBe(true);
    expect(r.rounds).toBe(1);
    expect(r.review?.score).toBe(9);
    expect(stages).toContain('ending');
    expect(stages.at(-1)).toBe('done');
  }, 30000);

  it('says so when the game still has no ending after that round (one round, not a loop)', async () => {
    const posted = stubClaude((_b, p) => isReview(p) ? { text: JSON.stringify(happy) } : { text: JSON.stringify(planEndless) });
    const r = await makeGame('a fishing game', [], null, { tester, looker });
    expect(posted.filter(isEndingFix)).toHaveLength(1);
    expect(posted).toHaveLength(3);
    expect(r.noEnding).toBe(true);
    expect(hasNoEnding(r)).toBe(true);
  }, 30000);

  it('asks for nothing extra when the game ends', async () => {
    const posted = stubClaude((_b, p) => isReview(p) ? { text: JSON.stringify(happy) } : { text: JSON.stringify(planA) });
    const r = await makeGame('a fishing game', [], null, { tester, looker });
    expect(posted).toHaveLength(2);
    expect(posted.some(isEndingFix)).toBe(false);
    expect(userText(posted[1])).not.toContain('MUST FIX');
    expect(r.noEnding).toBe(false);
  }, 30000);

  it('prefers a version that ends over a polish that lost the ending, whatever the scores say', async () => {
    // The first version ends (5/10); its polish, which would count as 6, has no ending.
    const posted = stubClaude((_b, p) => isReview(p)
      ? { text: JSON.stringify({ score: 5, verdict: 'Plain.', problems: ['dull'], changed: true, plan: planEndless, improvements: 'prettier' }) }
      : { text: JSON.stringify(planA) });
    const r = await makeGame('a fishing game', [], null, { tester, looker, rounds: 1 });
    expect(r.plan.title).toBe(planA.title);
    expect(r.noEnding).toBe(false);
    expect(r.review?.score).toBe(5);
    expect(posted.some(isEndingFix)).toBe(false);   // the kept version ends: no extra round
  }, 30000);

  it('drops a fix that breaks the game, and then says the game does not end yet', async () => {
    stubClaude((_b, p) => isReview(p) ? { text: JSON.stringify(happy) } : isEndingFix(p) ? { text: JSON.stringify(planMended) } : { text: JSON.stringify(planEndless) });
    let calls = 0;
    const flaky = async () => (++calls === 1 ? { ok: true, errors: [] as string[], summary: 'played', findings: [] as string[] } : { ok: false, errors: ['boom'], summary: 'broke', findings: [] as string[] });
    const r = await makeGame('a fishing game', [], null, { tester: flaky, looker });
    expect(r.plan.title).toBe('Endless');
    expect(r.test.ok).toBe(true);
    expect(r.noEnding).toBe(true);
  }, 30000);

  it('skips the extra round when today\'s AI has no room for a plan, and says the game does not end yet', async () => {
    // The design leaves plenty; the review's answer says less than a plan is left, and so does the settled figure.
    const posted = stubClaude((_b, p) => isReview(p) ? { text: JSON.stringify(happy), left: String(PLAN_TOKENS - 1) } : { text: JSON.stringify(planEndless), left: '400000' });
    store.aiTokensLeft.value = 500000;
    const r = await makeGame('a fishing game', [], null, { tester, looker });
    expect(posted).toHaveLength(2);
    expect(r.noEnding).toBe(true);
  }, 30000);

  it('a failed extra round leaves the game as it is, and says so', async () => {
    stubClaude((_b, p) => isReview(p) ? { text: JSON.stringify(happy) } : isEndingFix(p) ? { status: 500 } : { text: JSON.stringify(planEndless) });
    const r = await makeGame('a fishing game', [], null, { tester, looker });
    expect(r.plan.title).toBe('Endless');
    expect(r.noEnding).toBe(true);
  }, 30000);

  it('Change with AI goes through the same must-fix', async () => {
    const posted = stubClaude((_b, p) => isReview(p) ? { text: JSON.stringify(happy) } : isEndingFix(p) ? { text: JSON.stringify(planMended) } : { text: JSON.stringify(planEndless) });
    const r = await makeGame('a fishing game', [], null, { tester, looker, change: { plan: planA, request: 'Remove the timer' } });
    expect(userText(posted[0])).toContain('Remove the timer');
    expect(posted.filter(isEndingFix)).toHaveLength(1);
    expect(r.noEnding).toBe(false);
  }, 30000);
});

// ---------- games the AI already made on this device ----------

const idea = { description: 'a fishing game', answers: [] };
/** A game as the AI made it before 2026-12-14: no "Run ends on" scene. Saved, with its plan kept beside it. */
async function oldAiGame(edit: (p: Project) => void = () => undefined): Promise<Project> {
  const p = buildProjectFromPlan(planA).project;
  delete p.settings.feed;
  edit(p);
  await saveProject(p);
  await rememberAiVersion(p, planA, planA.pitch, idea);
  return p;
}

describe('a game the AI made before: its "Run ends on" scene is set from its plan when it is opened', () => {
  it('once, as a normal saved edit, and the run then ends in the feed', async () => {
    const p = await oldAiGame();
    expect(endsRuns(p)).toBe(false);
    store.openProject(p);
    await until(() => !!store.project.peek()?.settings.feed?.results?.scenes, 'the mended ending');
    const open = store.project.peek()!;
    const results = open.scenes.find((s) => s.name === resultsName)!;
    // ...and, in the feed, the run starts straight in the play scene (mendStart; the owner, 2026-12-14).
    const play = open.scenes.find((s) => s.name === playName)!;
    expect(play.id).not.toBe(open.start);
    expect(open.settings.feed).toEqual({ results: { scenes: [results.id] }, play: { scene: play.id } });
    expect(endsRuns(open)).toBe(true);
    // A normal edit: one Undo step, autosaved like any other; not "edited by hand" for Change with AI.
    expect(store.canUndo.peek()).toBe(true);
    expect(change.editedSinceAi()).toBe(false);
    await until(() => store.saved.peek() === 'saved', 'the autosave');
    await wait(750);
    expect((await loadProject(p.id))!.settings.feed?.results?.scenes).toEqual([results.id]);

    // Opened again: nothing more to do.
    const again = (await loadProject(p.id))!;
    store.closeProject();
    store.openProject(again);
    await until(() => !!change.aiRecord.peek(), 'the record');
    await wait(30);
    expect(store.canUndo.peek()).toBe(false);
    expect(store.project.peek()).toBe(again);
  }, 30000);

  it('keeps the creator\'s other feed settings', async () => {
    const p = await oldAiGame((d) => { d.settings.feed = { length: 'medium', moods: ['chill'], results: { screens: [], addUp: true } }; });
    store.openProject(p);
    await until(() => !!store.project.peek()?.settings.feed?.results?.scenes, 'the mended ending');
    const open = store.project.peek()!;
    expect(open.settings.feed).toMatchObject({ length: 'medium', moods: ['chill'], results: { screens: [], addUp: true } });
    expect(open.settings.feed!.results!.scenes).toHaveLength(1);
  }, 30000);

  it('leaves alone a game that already ends, one whose "Run ends on" was set (even to nothing), and a game made by hand', async () => {
    // It already ends in the feed: the AI happened to write the feed call.
    const scripted = await oldAiGame((d) => { d.settings.feed = { play: { scene: d.start } }; d.scripts.push({ id: 's_end', name: 'End', from: 'ai', lang: 'js', source: 'behaviour("End", { update(me, game) { if (game.get("lives") <= 0) game.feed.over(); } });' } as Project['scripts'][number]); });
    store.openProject(scripted);
    await until(() => !!change.aiRecord.peek(), 'the record');
    await wait(30);
    expect(store.project.peek()).toBe(scripted);
    expect(store.canUndo.peek()).toBe(false);

    // The creator cleared "Run ends on": that is their choice.
    store.closeProject();
    const cleared = await oldAiGame((d) => { d.settings.feed = { results: { scenes: [] }, play: { scene: d.start } }; });
    store.openProject(cleared);
    await until(() => !!change.aiRecord.peek(), 'the record');
    await wait(30);
    expect(store.project.peek()!.settings.feed).toEqual({ results: { scenes: [] }, play: { scene: cleared.start } });
    expect(store.canUndo.peek()).toBe(false);

    // No kept plan: not the AI's game, nothing is touched.
    store.closeProject();
    const mine = buildProjectFromPlan(planA).project;
    delete mine.settings.feed;
    store.openProject(mine);
    await wait(60);
    expect(change.aiRecord.peek()).toBeNull();
    expect(store.project.peek()).toBe(mine);
  }, 30000);

  it('mendEnding does nothing for a record of another game', async () => {
    const p = await oldAiGame();
    store.openProject(p);
    await until(() => !!store.project.peek()?.settings.feed?.results?.scenes, 'the mended ending');
    const r = change.aiRecord.peek()!;
    expect(change.mendEnding({ ...r, id: 'someone-else' })).toBe(false);
    expect(change.mendEnding(r)).toBe(false);   // already set
  }, 30000);
});

describe('a change carries the ending to the rebuilt game', () => {
  it('the rebuilt game\'s results scene, or the scene the creator chose when the new game still has it', () => {
    const cur = buildProjectFromPlan(planA).project;
    cur.settings.feed = { ...cur.settings.feed, length: 'medium' };
    const built = buildProjectFromPlan({ ...planA, title: 'Changed' }).project;
    const newResults = built.scenes.find((s) => s.name === resultsName)!;
    const next = change.mergeChange(cur, built);
    const newPlay = built.scenes.find((s) => s.name === playName)!;
    expect(next.settings.feed).toEqual({ length: 'medium', results: { scenes: [newResults.id] }, play: { scene: newPlay.id } });   // new ids, same scenes
    expect(endsRuns(next)).toBe(true);

    // The creator had chosen the Menu scene under "Run ends on": the rebuilt game's Menu keeps the job.
    const chose = clone(cur);
    chose.settings.feed = { results: { scenes: [chose.scenes.find((s) => s.name === 'Menu')!.id] } };
    expect(change.mergeChange(chose, built).settings.feed?.results?.scenes).toEqual([built.scenes.find((s) => s.name === 'Menu')!.id]);

    // A game from before (no setting) gets the rebuilt game's; a rebuilt game with no results scene clears a stale one.
    const old = clone(cur); delete old.settings.feed;
    expect(change.mergeChange(old, built).settings.feed?.results?.scenes).toEqual([newResults.id]);
    const none = clone(built); delete none.settings.feed; none.scenes = none.scenes.filter((s) => s.name !== resultsName);
    expect(change.mergeChange(cur, none).settings.feed).toEqual({ length: 'medium', results: {}, play: { scene: none.scenes.find((s) => s.name === playName)!.id } });
  });
});

describe('in the feed an AI game starts straight in the game (the owner, 2026-12-14)', () => {
  it('the builder names the play scene as the feed\'s "Play in" scene; the game itself still opens on its menu', () => {
    const p = buildProjectFromPlan(planA).project;
    const play = p.scenes.find((s) => s.name === playName)!;
    expect(p.start).not.toBe(play.id);                       // the plain HTML game opens on the menu
    expect(p.settings.feed?.play).toEqual({ scene: play.id });   // a feed run and the card's preview start in the game
    expect(SYSTEM_BUILD).toMatch(/inside the Swipe & Play feed a run starts straight in the play scene/);
  });

  it('a game the AI made before gets it when it is opened, once; a "Play in" the creator chose is kept', async () => {
    store.closeProject();
    const p = await oldAiGame();
    store.openProject(p);
    await until(() => !!store.project.peek()?.settings.feed?.play, 'the mended start');
    const open = store.project.peek()!;
    expect(open.settings.feed!.play).toEqual({ scene: open.scenes.find((s) => s.name === playName)!.id });
    expect(change.editedSinceAi()).toBe(false);
    expect(change.mendStart(change.aiRecord.peek()!)).toBe(false);   // already set

    store.closeProject();
    const chosen = await oldAiGame((d) => { d.settings.feed = { play: { scene: d.start } }; });
    store.openProject(chosen);
    await until(() => !!store.project.peek()?.settings.feed?.results?.scenes, 'the mended ending');
    expect(store.project.peek()!.settings.feed!.play).toEqual({ scene: chosen.start });
  }, 30000);

  it('a change keeps the scene the creator chose when the new game still has it, else takes the rebuilt game\'s', () => {
    const cur = buildProjectFromPlan(planA).project;
    const built = buildProjectFromPlan({ ...planA, title: 'Changed' }).project;
    const menuOf = (p: Project) => p.scenes.find((s) => s.id === p.start)!;
    const chose = clone(cur);
    chose.settings.feed = { ...chose.settings.feed, play: { scene: menuOf(chose).name, set: { level: 2 } } };
    expect(change.mergeChange(chose, built).settings.feed?.play).toEqual({ scene: menuOf(built).id, set: { level: 2 } });
    const stale = clone(cur);
    stale.settings.feed = { ...stale.settings.feed, play: { scene: 'a scene that is gone' } };
    expect(change.mergeChange(stale, built).settings.feed?.play?.scene).toBe(built.scenes.find((s) => s.name === playName)!.id);
  });
});
