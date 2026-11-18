import type { SupabaseClient } from '@supabase/supabase-js';
import type { QueuedReport, ReportsSync } from '../moderation/reports';
import { iso, writeTolerant, type RowError } from './rows';
import type { CloudUser } from './session';

/**
 * Reports against Supabase (step 23): the `ReportsSync` of `moderation/reports.ts` on the `reports`
 * table. `push(owner, reports)` inserts the device's whole report queue in one request, keyed on each
 * report's random id (`ON CONFLICT (id) DO NOTHING`), so a queue sent again is stored once; the store
 * then drops what was sent, the note with it. The row's reporter is the session's user (the column's
 * default) and its status `open`: the review of step 33 works on the server, and only the reporter
 * can read its own reports back. A report the table refuses for good is dropped (`rows.ts`).
 */
export const REPORTS_TABLE = 'reports';

/** One row of `public.reports` as the client writes it. */
export interface ReportRow {
  id: string;
  game: string;
  reason: string;
  note: string | null;
  created_at: string;
}

export const reportRow = (report: QueuedReport): ReportRow => ({
  id: report.id,
  game: report.game,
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
