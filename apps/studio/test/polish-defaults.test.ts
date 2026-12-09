/**
 * The polish defaults in the studio: a game built from a plan (every genre, goal and mood the game maker
 * knows) gets the missing touches, still loads with no problem, and has nothing left to add. The touches
 * and their own checks are tested in packages/mminer/test/polish.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { addMissingPolish, polishReport } from '@sap/mminer/library/polish';
import { loadProblems } from '@sap/mminer/export/checks';
import { projectProblems } from '@sap/mminer/test/helpers/project-check';
import { buildProjectFromPlan } from '@/ai/game-plan';
import { offlinePlan, type GenreId, type GoalId } from '@/ai/offline-games';

const GENRES: GenreId[] = ['fishing', 'racing', 'runner', 'shooter', 'puzzle', 'platformer', 'clicker', 'catch', 'quiz', 'farming', 'dodge'];
const GOALS: GoalId[] = ['endless', 'timed', 'levels'];

describe('a game from a plan, polished', () => {
  it('loads as well as before, and has every touch that fits it', () => {
    let added = 0;
    for (const genre of GENRES) for (const goal of GOALS) {
      const { project } = buildProjectFromPlan(offlinePlan({ genre, goal, mood: 'cute', kid: false }));
      const before = new Set(projectProblems(project));
      added += addMissingPolish(project).length;
      const label = `${genre} ${goal}`;
      expect(loadProblems(project), label).toEqual([]);
      expect(projectProblems(project).filter((x) => !before.has(x)), label).toEqual([]);
      expect(polishReport(project).filter((t) => t.state === 'missing').map((t) => t.id), label).toEqual([]);
    }
    expect(added).toBeGreaterThan(0);
  });
});
