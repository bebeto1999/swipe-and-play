/**
 * Creator milestones (part 4b, "fame Phase 1", the owner's decisions of 2026-12-09): a creator's game reaching 100, 1,000 or
 * 10,000 plays, or the creator reaching 100, 1,000 or 10,000 followers. The server records each step once
 * (`supabase/migrations/20261210080000_milestones.sql`, `private.creator_milestones`) and hands it to its creator through
 * `public.my_creator_activity` (kind `milestone`); Activity shows a row with Share, which for 16 and over offers a picture
 * made on the phone (`apps/web/src/activity/milestonePicture.ts`). Under 16 the row shows and Share hands on the plain link:
 * no picture with numbers (`docs/safety.md`).
 */

import { num, t } from './i18n';
export const MILESTONE_KINDS = ['plays', 'followers'] as const;
export type MilestoneKind = (typeof MILESTONE_KINDS)[number];

/** The steps, as the server's check holds them. */
export const MILESTONE_STEPS = [100, 1000, 10000] as const;
export type MilestoneStep = (typeof MILESTONE_STEPS)[number];

/** One milestone as Activity reads it. `game` and `title` only for plays. */
export interface Milestone {
  kind: MilestoneKind;
  step: MilestoneStep;
  game: string | null;
  title: string | null;
  /** When it was reached (epoch ms). */
  at: number;
}

/** A step as the app writes it: "100", "1,000", "10,000" (whole, en-US grouping: a milestone says the number in full). */
export const milestoneNumber = (step: number): string => num(Math.round(step));

/** The row's words: "Your game Hoop Hero reached 1,000 plays", "You reached 100 followers". */
export function milestoneLine(milestone: Pick<Milestone, 'kind' | 'step' | 'title'>): string {
  const n = milestoneNumber(milestone.step);
  if (milestone.kind === 'followers') return t`You reached ${n} followers`;
  return t`Your game ${milestone.title ?? t('a game')} reached ${n} plays`;
}

/** The picture's word under the number: "plays" or "followers". */
export const milestoneUnit = (kind: MilestoneKind): string => (kind === 'followers' ? t('followers') : t('plays'));

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isKind = (value: unknown): value is MilestoneKind => typeof value === 'string' && (MILESTONE_KINDS as readonly string[]).includes(value);
const isStep = (value: unknown): value is MilestoneStep => typeof value === 'number' && (MILESTONE_STEPS as readonly number[]).includes(value);

/**
 * One `my_creator_activity` row of kind `milestone` ({kind, milestone, step, game, title, at}), or null when it does not read: a
 * plays milestone needs its game and title, a followers milestone has neither.
 */
export function parseMilestone(row: unknown): Milestone | null {
  if (!isRecord(row) || row.kind !== 'milestone' || !isKind(row.milestone) || !isStep(row.step)) return null;
  const at = typeof row.at === 'string' ? Date.parse(row.at) : Number.NaN;
  if (!Number.isFinite(at)) return null;
  if (row.milestone === 'followers') return { kind: 'followers', step: row.step, game: null, title: null, at };
  if (typeof row.game !== 'string' || !row.game || typeof row.title !== 'string' || !row.title) return null;
  return { kind: 'plays', step: row.step, game: row.game, title: row.title, at };
}

/** A milestone's own key (one row per kind, step and game). */
export const milestoneKey = (milestone: Pick<Milestone, 'kind' | 'step' | 'game'>): string => `${milestone.kind}:${milestone.step}:${milestone.game ?? ''}`;
