/**
 * LIVE: runs the game maker's own steps through the real AI pass-through (npm run dev:ai on
 * http://localhost:8787, Claude mode): the prompts, the streamed answers and their checks.
 * Skipped unless MMINER_LIVE_AI=1 (it costs money). MMINER_LIVE_BUILD=1 also builds a whole game
 * (about $0.5-2) and writes the plan to $TEMP/mminer-live-plan.json for a browser check.
 *
 *   MMINER_LIVE_AI=1 npx vitest run test/game-maker.live.test.ts
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { buildPlanOnline, buildRequest, clarify } from '@/ai/game-maker';
import { setAiBase, setAiModel } from '@/ai/claude';
import { aiMode } from '@/studio/store';
import { buildProjectFromPlan, type GamePlan } from '@/ai/game-plan';
import type { ClarifyAnswer } from '@/ai/game-types';
import { projectProblems } from '@sap/mminer/test/helpers/project-check';

const LIVE = process.env.MMINER_LIVE_AI === '1';
const BUILD = process.env.MMINER_LIVE_BUILD === '1';
const BASE = process.env.MMINER_AI_URL ?? 'http://localhost:8787/api/ai';

describe.skipIf(!LIVE)('live game maker', () => {
  beforeAll(async () => {
    setAiBase(BASE);
    const h = (await (await fetch(`${BASE}/health`)).json()) as { mode: 'claude' | 'offline'; model: string | null };
    setAiModel(h.model);
    aiMode.value = h.mode;
    expect(h.mode).toBe('claude');
  });

  it('asks about "make me fishing game", then builds it with the recommended answers', async () => {
    const description = 'make me fishing game';
    const first = await clarify(description, [], false);
    console.log(JSON.stringify(first, null, 2));
    expect(first.ready).toBe(false);
    expect(first.questions.length).toBeGreaterThan(0);
    expect(first.questions.length).toBeLessThanOrEqual(3);
    const answers: ClarifyAnswer[] = first.questions.map((q) => {
      const o = q.options.find((x) => x.id === q.recommended)!;
      return { id: q.id, question: q.question, optionId: o.id, answer: o.label };
    });
    const second = await clarify(description, answers, true);
    console.log(JSON.stringify(second.outline, null, 2));
    expect(second.ready).toBe(true);
    expect(second.outline?.title).toBeTruthy();
    writeFileSync(`${process.env.TEMP ?? '.'}/mminer-live-answers.json`, JSON.stringify({ description, answers, outline: second.outline }, null, 2));
    if (!BUILD) return;
    const t0 = Date.now();
    const plan: GamePlan = await buildPlanOnline(buildRequest(description, answers, second.outline), (p) => console.log(p.stage, p.chars));
    console.log(`built in ${Math.round((Date.now() - t0) / 1000)} s`);
    writeFileSync(`${process.env.TEMP ?? '.'}/mminer-live-plan.json`, JSON.stringify(plan, null, 2));
    const { project, issues, fixes } = buildProjectFromPlan(plan);
    console.log('issues', issues, 'fixes', fixes);
    expect(projectProblems(project)).toEqual([]);
  }, 900_000);

  it('does not ask about a detailed description', async () => {
    const description = 'A 2D portrait endless runner: a fox runs right on its own, tap to jump over logs and rocks, collect berries for points, three lives, it speeds up every 15 seconds, bright cartoon forest look with a candy UI, menu, play and results screens with stars and a saved best score.';
    const r = await clarify(description, [], false);
    console.log(JSON.stringify(r, null, 2));
    expect(r.ready).toBe(true);
    expect(r.outline?.scenes.length).toBeGreaterThan(1);
  }, 300_000);
});
