/**
 * A game's description (2026-12-09): it rides in the feed settings, tidied as typed; a game the AI maker made starts with
 * the AI's pitch fitted to the rule, once, and a description the creator cleared is never filled again.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { GamePlan } from '@/ai/game-plan';

// The router and the session read location.hash: a stand-in for Node.
(globalThis as { location?: { hash: string } }).location ??= { hash: '' };

const { buildProjectFromPlan } = await import('@/ai/game-plan');
const { offlineChoice, offlinePlan } = await import('@/ai/offline-games');
const { rememberAiVersion } = await import('@/ai/plan-record');
const { newProject } = await import('@sap/mminer/core/defaults');
const { sapListing } = await import('@sap/mminer/export/swipeandplay');
const store = await import('@/studio/store');
const { pitchDescription, prefillDescription, setDescription } = await import('@/studio/description');

const LONG_PITCH = 'Cast your line from the old pier, reel in silver fish before the tide turns, and dodge the grumpy crab who wants your bait for himself.';

async function aiGame(pitch: string) {
  const plan: GamePlan = { ...offlinePlan(offlineChoice('a fishing game', [])), pitch };
  const p = buildProjectFromPlan(plan).project;
  store.openProject(p, { draft: true, worth: true });
  await rememberAiVersion(p, plan, pitch, { description: 'a fishing game', answers: [] });
  return p;
}
const described = () => store.project.peek()?.settings.feed?.description;

beforeEach(() => store.closeProject());

describe('the description in the studio', () => {
  it('starts an AI-made game with its pitch, fitted to one or two lines of at most 120 characters', async () => {
    const p = await aiGame(LONG_PITCH);
    expect(await pitchDescription(p)).toMatch(/…$/);
    expect(await prefillDescription(p)).toBe(true);
    const text = described()!;
    expect([...text].length).toBeLessThanOrEqual(120);
    expect(text.startsWith('Cast your line from the old pier')).toBe(true);
    expect(sapListing(store.project.peek()!).description).toBe(text);
    // Once: a second visit leaves it as the creator has it.
    setDescription('Reel in the big one.');
    expect(await prefillDescription(store.project.peek()!)).toBe(false);
    expect(described()).toBe('Reel in the big one.');
  });

  it('never fills one the creator cleared, nor a game with no AI pitch', async () => {
    const p = await aiGame('Catch the big one.');
    setDescription('   ');
    expect(described()).toBe('');
    expect(await prefillDescription(store.project.peek()!)).toBe(false);
    expect(described()).toBe('');
    expect('description' in sapListing(store.project.peek()!)).toBe(false);
    expect(p.id).toBeTruthy();

    const blank = newProject('Blank', '2d');
    store.openProject(blank, { draft: true });
    expect(await prefillDescription(blank)).toBe(false);
    expect(described()).toBeUndefined();
  });

  it('gives no pre-fill for a pitch that carries a way to reach someone', async () => {
    const p = await aiGame('More levels at fishgames.com');
    expect(await prefillDescription(p)).toBe(false);
    expect(described()).toBeUndefined();
  });

  it('keeps what is typed tidied, one undo step for a run of typing', async () => {
    // Edits with one label 800 ms apart are separate steps: let the other tests' edits age.
    await new Promise((r) => setTimeout(r, 850));
    const p = newProject('Sky Hop', '2d');
    store.openProject(p);
    setDescription('Hop  ');
    setDescription('Hop the   clouds.\r\n\r\n  Mind the gaps. ');
    expect(described()).toBe('Hop the clouds.\nMind the gaps.');
    store.undo();
    expect(described()).toBeUndefined();
  });
});
