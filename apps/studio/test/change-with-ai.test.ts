/**
 * "Change with AI" (the owner, 2026-12-09: "Games should be editable by the AI maker, in case the user
 * that made a game using the AI has feedback"): the AI's plan kept beside the game (never in it) from
 * draft to My projects, the warning when the game was edited by hand, the change as one undo step, and
 * the change request as the AI receives it. Claude is the fake pass-through (test/helpers/fake-claude.ts).
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GamePlan } from '@/ai/game-plan';

// The router and the session read location.hash: a stand-in for Node.
(globalThis as { location?: { hash: string } }).location ??= { hash: '' };

const { buildProjectFromPlan } = await import('@/ai/game-plan');
const { offlineChoice, offlinePlan } = await import('@/ai/offline-games');
const { buildPrompt, buildRequest, PLAN_TOKENS } = await import('@/ai/game-maker');
const { fingerprintOf, loadAiRecord, rememberAiVersion, versionFor, AI_VERSIONS_KEPT } = await import('@/ai/plan-record');
const { getMeta, listProjects, loadProject, deleteProject } = await import('@sap/mminer/storage/db');
const { projectForExport } = await import('@sap/mminer/export/bundle');
const store = await import('@/studio/store');
const change = await import('@/studio/change');
const { readyToLeave, savePrompt } = await import('@/studio/leave');
const { createEmpty, openDraft } = await import('@/studio/screens/games/actions');
const { restoreLastProject, openGameById } = await import('@/studio/session');
const { stubClaude, systemText } = await import('./helpers/fake-claude');
type Posted = import('./helpers/fake-claude').Posted;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(ok: () => boolean, what = 'condition') {
  for (let i = 0; i < 100 && !ok(); i++) await wait(5);
  if (!ok()) throw new Error(`timed out waiting for ${what}`);
}
const listed = async () => (await listProjects()).map((s) => s.id);

const planA = offlinePlan(offlineChoice('a fishing game', []));
/** The AI's changed plan: the same game with a timer. */
const planTimer: GamePlan = { ...planA, title: 'Timed fishing', pitch: 'Fish against the clock.', variables: [...planA.variables, { name: 'timeLeft', value: 60, saved: false }] };
const idea = { description: 'a fishing game', answers: [] };

/** A game the AI just made: opened as a draft worth keeping, its plan kept beside it. */
async function aiGame(plan: GamePlan = planA, opts: { worth?: boolean } = {}) {
  const built = buildProjectFromPlan(plan).project;
  if (opts.worth === false) { built.settings.developer = true; store.openProject(built, { draft: true }); } else openDraft(built, true);
  await change.keepAiVersion(built, plan, idea);
  return built;
}

const isReview = (p: Posted) => /REVIEWER and POLISHER/.test(systemText(p.body));
const userText = (p: Posted) => {
  const c = (p.body.messages as Array<{ content: unknown }>)[0].content;
  return typeof c === 'string' ? c : (c as Array<{ type: string; text?: string }>).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
};
/** The AI designs `plan`, and its review is happy with it (one round). */
function fakeServer(plan: GamePlan = planTimer) {
  return stubClaude((_body, p) => isReview(p)
    ? { text: JSON.stringify({ score: 9, verdict: 'Good.', problems: [], changed: false, plan: null, improvements: '' }) }
    : { text: JSON.stringify(plan) });
}
const shot = (label: string) => ({ label, scene: 'Play', dataUrl: 'data:image/jpeg;base64,AAAA' });
const make = {
  tester: async () => ({ ok: true, errors: [] as string[], summary: 'played', findings: [] as string[] }),
  looker: async () => ({ shots: [shot('Start'), shot('Play')], findings: [] as string[] }),
};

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

describe('the AI’s plan stays with the game it made', () => {
  it('follows it through the draft slot, a reload, Save and a reload of the saved game, and never goes into it', async () => {
    const marker = 'only-in-the-plan-7f3a';
    const plan: GamePlan = { ...planA, notes: [marker], pitch: 'Catch the big one.' };
    const p = await aiGame(plan);
    expect(change.changeShown.peek()).toBe(true);

    // A changed draft goes to the draft slot: the project there, the plan beside it.
    store.update((d) => { d.name = 'Fisher'; });
    await wait(700);
    const slot = await getMeta<{ project: { id: string } } | null>('draft', null);
    expect(slot?.project.id).toBe(p.id);
    expect(JSON.stringify(slot)).not.toContain(marker);

    // The page reloads: the draft comes back, and so does its plan.
    store.project.value = null;
    expect(change.changeShown.peek()).toBe(false);
    await restoreLastProject();
    expect(store.project.peek()?.id).toBe(p.id);
    await until(() => change.changeShown.peek(), 'the plan after a reload');
    const kept = change.aiRecord.peek()!;
    expect(kept.versions).toHaveLength(1);
    expect(kept.versions[0].plan.notes).toEqual([marker]);
    expect(kept.versions[0].pitch).toBe('Catch the big one.');
    expect(kept.idea.description).toBe('a fishing game');

    // Saved to My projects: the same id, so the same plan.
    expect(await store.keepProject()).toBe(true);
    expect(await listed()).toEqual([p.id]);
    expect(JSON.stringify(await loadProject(p.id))).not.toContain(marker);
    store.project.value = null;
    await openGameById(p.id);
    expect(store.kept.peek()).toBe(true);
    await until(() => change.changeShown.peek(), 'the plan of a saved game');

    // Every export and published build is made from the project: the plan is not in it.
    expect(JSON.stringify(projectForExport(store.project.peek()!))).not.toContain(marker);
    expect(JSON.stringify(store.project.peek())).not.toContain(marker);
  });

  it('is dropped with a draft the creator does not save', async () => {
    const p = await aiGame();
    const leaving = readyToLeave();
    await until(() => !!savePrompt.peek(), 'the save prompt');
    savePrompt.peek()!.answer('discard');
    expect(await leaving).toBe(true);
    expect(await loadAiRecord(p.id)).toBeNull();
    expect(change.changeShown.peek()).toBe(false);
  });

  it('keeps the newest versions only', async () => {
    const p = buildProjectFromPlan(planA).project;
    await rememberAiVersion(p, planA, 'one', idea);
    for (const pitch of ['two', 'three', 'four']) await rememberAiVersion(p, { ...planA, pitch }, pitch);
    const r = (await loadAiRecord(p.id))!;
    expect(r.versions.map((v) => v.pitch)).toEqual(['two', 'three', 'four'].slice(-AI_VERSIONS_KEPT));
    expect(r.idea.description).toBe('a fishing game');
  });
});

describe('the Change with AI button', () => {
  it('is offered only for a game with a kept plan', async () => {
    await createEmpty('2d');
    await wait(10);
    expect(change.changeShown.peek()).toBe(false);
    expect(change.openChange()).toBe(false);
    expect(change.changeFlow.peek()).toBeNull();

    await aiGame();
    expect(change.changeShown.peek()).toBe(true);
    expect(change.openChange()).toBe(true);
    expect(change.changeFlow.peek()?.phase).toBe('ask');
    expect(change.CHANGE_EXAMPLES).toEqual(['Make it easier', 'Add a timer', 'Faster enemies', 'Change the colors']);
  });
});

describe('a game edited by hand since the AI’s version', () => {
  it('counts changes to the game, not its name, developer mode or listing', async () => {
    await aiGame();
    expect(change.editedSinceAi()).toBe(false);
    store.update((d) => { d.name = 'Renamed'; d.settings.developer = false; d.settings.feed = { length: 'short' }; });
    expect(change.editedSinceAi()).toBe(false);
    store.update((d) => { d.scenes[0].objects[0].position = [9, 9, 9]; });
    expect(change.editedSinceAi()).toBe(true);
  });

  it('warns before sending: Cancel sends nothing, Continue sends the change', async () => {
    expect(change.CHANGE_WORDS.replace).toBe('Your own changes since the AI’s last version will be replaced. You can undo afterwards.');
    const posted = fakeServer();
    await aiGame();
    store.update((d) => { d.scenes[0].objects[0].position = [9, 9, 9]; });
    const edited = store.project.peek()!;

    change.openChange({ make });
    await change.sendChange('Make it easier');
    expect(change.changeFlow.peek()?.phase).toBe('confirm');
    expect(change.changeFlow.peek()?.words).toBe('Make it easier');
    change.closeChange();
    expect(change.changeFlow.peek()).toBeNull();
    expect(posted).toHaveLength(0);
    expect(store.project.peek()).toBe(edited);

    change.openChange({ make });
    await change.sendChange('Make it easier');
    expect(change.changeFlow.peek()?.phase).toBe('confirm');
    await change.sendChange('Make it easier', { confirmed: true });
    expect(posted.length).toBeGreaterThan(0);
    expect(change.changeFlow.peek()).toBeNull();
    expect(store.project.peek()!.variables.some((v) => v.name === 'timeLeft')).toBe(true);
  }, 30000);
});

describe('the change', () => {
  it('replaces a saved game’s content as ONE undo step, keeping its id, name, settings and saved state', async () => {
    fakeServer();
    const p = await aiGame();
    expect(await store.keepProject()).toBe(true);
    store.update((d) => { d.name = 'My fishing'; d.settings.feed = { length: 'medium' }; });
    const before = store.project.peek()!;
    let done = 0;

    change.openChange({ make, onDone: () => { done++; } });
    await change.sendChange('Add a timer');
    expect(change.changeFlow.peek()).toBeNull();
    expect(done).toBe(1);
    const after = store.project.peek()!;
    expect(after.id).toBe(p.id);
    expect(after.name).toBe('My fishing');
    expect(after.settings.developer).toBe(true);
    // The creator's feed settings stay; the rebuilt game's results scene is its "Run ends on" scene (the ending is never lost).
    // In the feed the run starts in the rebuilt game's play scene (not its menu).
    const playIn = after.scenes.find((s) => s.id === after.settings.feed?.play?.scene)!;
    expect(playIn.id).not.toBe(after.start);
    expect(after.settings.feed).toEqual({ length: 'medium', results: { scenes: [after.scenes.find((s) => s.name === 'Results')!.id] }, play: { scene: playIn.id } });
    expect(store.kept.peek()).toBe(true);
    expect(after.variables.some((v) => v.name === 'timeLeft')).toBe(true);
    expect(before.variables.some((v) => v.name === 'timeLeft')).toBe(false);

    // The new plan and its fingerprint are kept; the game matches it.
    const r = change.aiRecord.peek()!;
    expect(r.versions.map((v) => v.pitch)).toEqual([planA.pitch, 'Fish against the clock.']);
    expect(r.versions[1].fingerprint).toBe(fingerprintOf(after));
    expect(change.editedSinceAi()).toBe(false);

    // A saved game autosaves the change.
    await wait(700);
    expect((await loadProject(p.id))!.variables.some((v) => v.name === 'timeLeft')).toBe(true);

    // One undo brings back the game as it was, and the AI's version before it is the one it matches.
    store.undo();
    expect(store.project.peek()).toBe(before);
    expect(change.editedSinceAi()).toBe(false);
    expect(versionFor(r, before).version.pitch).toBe(planA.pitch);
    store.redo();
    expect(store.project.peek()!.variables.some((v) => v.name === 'timeLeft')).toBe(true);
  }, 30000);

  it('makes an unchanged draft worth keeping', async () => {
    fakeServer();
    await aiGame(planA, { worth: false });
    expect(store.draftWorth.peek()).toBe(false);
    change.openChange({ make });
    await change.sendChange('Add a timer');
    expect(store.kept.peek()).toBe(false);
    expect(store.draftWorth.peek()).toBe(true);
    expect(store.canUndo.peek()).toBe(true);
  }, 30000);

  it('Cancel while the AI works stops it and leaves the game as it was', async () => {
    let asked = 0;
    // A request that answers only by breaking off when it is stopped (as fetch does, at once if already stopped).
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => new Promise((_, reject) => {
      asked++;
      const stop = () => reject(new DOMException('aborted', 'AbortError'));
      if (init?.signal?.aborted) stop(); else init?.signal?.addEventListener('abort', stop);
    })));
    await aiGame();
    const before = store.project.peek();
    change.openChange({ make });
    const sending = change.sendChange('Faster enemies');
    await until(() => asked > 0, 'the request to the AI');
    expect(change.changeFlow.peek()?.phase).toBe('working');
    change.closeChange();
    await sending;
    expect(change.changeFlow.peek()).toBeNull();
    expect(store.project.peek()).toBe(before);
    expect(change.aiRecord.peek()!.versions).toHaveLength(1);
  }, 10000);

  it('says so when the day’s AI is used up or the sign-in ran out, and changes nothing', async () => {
    const posted = fakeServer();
    await aiGame();
    const before = store.project.peek();
    store.aiTokensLeft.value = PLAN_TOKENS - 1;
    change.openChange({ make });
    await change.sendChange('Add a timer');
    expect(change.changeFlow.peek()?.phase).toBe('error');
    expect(change.changeFlow.peek()?.error?.title).toBe('No AI left today');
    expect(change.changeFlow.peek()?.error?.text).toMatch(/a change needs/);
    expect(posted).toHaveLength(0);
    store.aiTokensLeft.value = null;

    vi.unstubAllGlobals();
    stubClaude(() => ({ status: 401, error: { error: 'session', message: '' } }));
    await change.sendChange('Add a timer', { confirmed: true });
    expect(change.changeFlow.peek()?.phase).toBe('error');
    expect(change.changeFlow.peek()?.error?.title).toMatch(/Sign in/);
    expect(store.project.peek()).toBe(before);
  }, 30000);
});

describe('the change request as the AI gets it', () => {
  it('buildPrompt sends the current plan with the creator’s words, not a repair', () => {
    const user = buildPrompt(buildRequest('a fishing game', [], null, { plan: planA, problems: [], change: 'Add a timer' }));
    expect(user).toContain('Your current plan (the game as it is now)');
    expect(user).toContain(JSON.stringify(planA).slice(0, 300));
    expect(user).toContain('The creator played it and asks for this change:\n"""Add a timer"""');
    expect(user).toMatch(/Return the whole plan with that change made\. Keep everything else as it is\./);
    expect(user).not.toMatch(/Problems the studio found/);
    // A repair still reads as before.
    const repair = buildPrompt(buildRequest('a fishing game', [], null, { plan: planA, problems: ['too hard'] }));
    expect(repair).toMatch(/Problems the studio found when it built and test-played it:\n- too hard\n\nReturn the whole corrected plan\./);
  });

  it('goes through the fake client: the design gets the plan and the words, the review keeps the change', async () => {
    const posted = fakeServer();
    await aiGame();
    change.openChange({ make });
    await change.sendChange('Faster enemies');
    expect(posted.map(isReview)).toEqual([false, true]);
    const design = posted[0];
    expect(design.body.max_tokens).toBe(PLAN_TOKENS);
    expect(systemText(design.body)).toMatch(/your current plan and the creator's change request are given/);
    const user = userText(design);
    expect(user).toContain('The creator\'s idea: """a fishing game"""');
    expect(user).toContain('"""Faster enemies"""');
    expect(user).toContain(JSON.stringify(planA).slice(0, 300));
    expect(user).not.toContain('The outline you agreed on');
    expect(userText(posted[1])).toMatch(/asked for this change, which this version should have[^]*"""Faster enemies"""/);
  }, 30000);
});
