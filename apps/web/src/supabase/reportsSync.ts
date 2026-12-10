import type { SupabaseClient } from '@supabase/supabase-js';
import { reportedMoment } from '@sap/shared/moments';
import { reportedTeaser } from '@sap/shared/teasers';
import { reportedCreator, type QueuedReport, type ReportsSync } from '../moderation/reports';
import { iso, writeTolerant, type RowError } from './rows';
import type { CloudUser } from './session';

/**
 * Reports against Supabase (step 23): the `ReportsSync` of `moderation/reports.ts` on the `reports`
 * table. `push(owner, reports)` inserts the device's whole report queue in one request, keyed on each
 * report's random id (`ON CONFLICT (id) DO NOTHING`), so a queue sent again is stored once; the store
 * then drops what was sent, the note with it. The row's reporter is the session's user (the column's
 * default) and its status `open`: the review of step 33 works on the server, and only the reporter
 * can read its own reports back. A report the table refuses for good is dropped (`rows.ts`).
 * Part 6 (2026-12-10): a report on a player's moment (the target `moment:<id>`) goes in `reports.moment`
 * (`20261210090000_moments.sql`: exactly one of game, creator and moment). Part 2, teasers (2026-12-10): a report on a
 * creator's teaser (`teaser:<id>`) goes in `reports.teaser` (`20261210110000_teasers.sql`: exactly one of the four).
 */
export const REPORTS_TABLE = 'reports';

/** One row of `public.reports` as the client writes it. */
export interface ReportRow {
  id: string;
  /** The game reported, or null for a creator's report (v1.1 step 3: `creator` names the handle). */
  game: string | null;
  creator?: string;
  /** Part 6: the moment reported (its id), with no game and no creator. */
  moment?: string;
  /** Part 2: the teaser reported (its id), with no game, creator or moment. */
  teaser?: string;
  reason: string;
  note: string | null;
  created_at: string;
}

export const reportRow = (report: QueuedReport): ReportRow => ({
  id: report.id,
  ...(reportedCreator(report.game)
    ? { game: null, creator: reportedCreator(report.game) ?? '' }
    : reportedMoment(report.game)
      ? { game: null, moment: reportedMoment(report.game) ?? '' }
      : reportedTeaser(report.game)
        ? { game: null, teaser: reportedTeaser(report.game) ?? '' }
        : { game: report.game }),
  reason: report.reason,
  note: report.note ?? null,
  created_at: iso(report.at),
});

export interface SupabaseReportsSyncOptions {
  client: () => Promise<SupabaseClient>;
  ready: () => Promise<CloudUser>;
  onDrop?: (row: ReportRow, error: RowError) => void;
}

export function createSupabaseReportsSync(options: SupabaseReportsSyncOptions): ReportsSync {
  return {
    async push(_owner, reports) {
      if (reports.length === 0) return;
      await options.ready();
      const client = await options.client();
      await writeTolerant(
        reports.map(reportRow),
        async (rows) => {
          const { error, status } = await client.from(REPORTS_TABLE).upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
          return { error, status };
        },
        options.onDrop,
      );
    },
  };
}
