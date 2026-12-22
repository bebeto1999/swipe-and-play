/**
 * Moderation and minors (step 32, `wuu4zho`): the closed vocabularies the web app's report sheet and
 * settings screen use, the events carry (`report`, `settings` in `events.ts`) and step 33's review
 * queue will read. Plain TS (the web bundle imports it). `docs/safety.md` says what is decided here and
 * what waits for the server.
 */

import { t } from './i18n';

/**
 * Why a player reports a game: a closed list, append only (the review queue of step 33 counts by
 * it). The report's optional note stays on the device in the report queue, never in an event.
 */
export const REPORT_REASONS = ['broken', 'scary', 'hateful', 'sexual', 'copied', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** What the report sheet's select says for each reason (sentence case, plain words). */
export const REPORT_REASON_LABELS: Readonly<Record<ReportReason, string>> = {
  broken: t('Broken or won’t load'),
  scary: t('Scary or violent'),
  hateful: t('Rude or hateful'),
  sexual: t('Sexual'),
  copied: t('Copies someone else’s game'),
  other: t('Something else'),
};

export const isReportReason = (value: unknown): value is ReportReason => typeof value === 'string' && (REPORT_REASONS as readonly string[]).includes(value);

/** The optional note's limit, in characters (UTF-16 code units, what a `maxLength` counts). Never shown to anyone else. */
export const REPORT_NOTE_MAX = 200;

/** A note as it is kept: trimmed, at most `REPORT_NOTE_MAX` characters; undefined when nothing is left. */
export function reportNote(text: string | null | undefined): string | undefined {
  const trimmed = (text ?? '').trim().slice(0, REPORT_NOTE_MAX).trim();
  return trimmed ? trimmed : undefined;
}

/**
 * The settings a player can change (step 32), as the `settings` event names them: `personalized`
 * (the feed may use the player's picks and play history on this device), `sound` (game sound) and
 * `reduce-motion` (the app's own animations end at once). Append only.
 */
// v2.0 step 30: `remix-open` (new games may be remixed) and `open-in-studio` (a Lite game's row opens Studio), the Creator group.
// Part 5b (2026-12-09): `save-data` (previews show their still until tapped: the players' mobile data).
export const SETTING_KEYS = ['personalized', 'sound', 'reduce-motion', 'remix-open', 'open-in-studio', 'save-data', 'keep-clip'] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];
/** A setting's new value in the `settings` event. */
export const SETTING_VALUES = ['on', 'off'] as const;
export type SettingValue = (typeof SETTING_VALUES)[number];

/** The value word for a switch. */
export const settingValue = (on: boolean): SettingValue => (on ? 'on' : 'off');
