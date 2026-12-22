// Pure helpers for the first screen (gallery filters, project search, labels). Tested in test/games-screen.test.ts.
import { t as tr, tn } from '@sap/shared/i18n';
import { bothWords, named } from '@/i18n/say';
import { SECTIONS, type Example, type ExampleSection } from '@sap/mminer/examples/types';

export type GalleryFilter = 'all' | ExampleSection;
export type ModeFilter = 'any' | '2d' | '3d';
export interface GalleryQuery { section: GalleryFilter; mode: ModeFilter; q: string }

/** All, then one chip per section (sections with no examples are left out by the screen). */
export const GALLERY_FILTERS: Array<{ id: GalleryFilter; label: string; emoji?: string }> = [
  { id: 'all', label: tr('All') },
  ...SECTIONS.map((s) => ({ id: s.id, label: named(s.label, 'library'), emoji: s.emoji })),
];

/** An example with no category is listed as a game. */
export function categoriesOf(ex: Pick<Example, 'category'>): Array<'game' | 'collection' | 'showcase'> {
  return ex.category && ex.category.length ? ex.category : ['game'];
}

/** The gallery section of an example: its own, Collections for a mini-game collection, else Arcade. */
export function sectionOf(ex: Pick<Example, 'section' | 'category'>): ExampleSection {
  return ex.section ?? (categoriesOf(ex).includes('collection') ? 'collection' : 'arcade');
}

type Listed = Pick<Example, 'section' | 'category' | 'mode'> & { name?: string; blurb?: string; genre?: string };

export function matchesQuery(ex: Listed, f: Partial<GalleryQuery>): boolean {
  if (f.section && f.section !== 'all' && sectionOf(ex) !== f.section) return false;
  if (f.mode && f.mode !== 'any' && ex.mode !== f.mode) return false;
  const q = (f.q ?? '').trim().toLowerCase();
  if (q && ![ex.name, ex.blurb, ex.genre, SECTIONS.find((s) => s.id === sectionOf(ex))?.label].some((t) => bothWords(t, 'library').toLowerCase().includes(q))) return false;
  return true;
}

export function filterExamples<T extends Listed>(list: T[], f: Partial<GalleryQuery>): T[] {
  return list.filter((e) => matchesQuery(e, f));
}

/** How many examples each chip would show, with the current 2D/3D choice and search applied. */
export function filterCounts(list: Listed[], f: Partial<GalleryQuery> = {}): Record<GalleryFilter, number> {
  const out = {} as Record<GalleryFilter, number>;
  for (const c of GALLERY_FILTERS) out[c.id] = filterExamples(list, { ...f, section: c.id }).length;
  return out;
}

/** The list cut into sections in gallery order (empty sections left out). */
export function groupBySection<T extends Listed>(list: T[]): Array<{ section: (typeof SECTIONS)[number]; items: T[] }> {
  return SECTIONS.map((section) => ({ section, items: list.filter((e) => sectionOf(e) === section.id) })).filter((g) => g.items.length > 0);
}

/** "Hole Muncher" → "HM", "my game" → "MG", "Sky" → "SK". */
export function initials(name: string): string {
  const words = name.trim().split(/[\s_-]+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  if (!words.length) return '?';
  if (words.length === 1) return words[0].replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || '?';
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** Text colour that reads on a given hex background. */
export function inkOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '#1A0B07';
  const n = parseInt(m[1], 16);
  const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.22 ? '#1A0B07' : '#FFFFFF';
}

export function ago(t: number, now = Date.now()): string {
  const d = now - t;
  if (d < 60_000) return tr('just now');
  if (d < 3_600_000) return tr`${Math.round(d / 60_000)} min ago`;
  if (d < 86_400_000) return tr`${Math.round(d / 3_600_000)} h ago`;
  const days = Math.round(d / 86_400_000);
  return days === 1 ? tr('yesterday') : tn(days, '{n} day ago', '{n} days ago');
}

export function searchProjects<T extends { name: string }>(list: T[], q: string): T[] {
  const s = q.trim().toLowerCase();
  if (!s) return list;
  return list.filter((p) => p.name.toLowerCase().includes(s));
}

/** Show the search field once the list is longer than a phone screen. */
export const SEARCH_FROM = 6;

/**
 * My projects' Delete question. The project lives on this device only; a game it published lives on Swipe & Play,
 * and deleting the one never touches the other (2026-12-16: a creator hides or deletes a game from Your games there).
 */
export function deleteProjectQuestion(name: string, hasGame: boolean): string {
  const base = tr`Delete "${name}"? This cannot be undone.`;
  return hasGame ? `${base} ${tr('Your game on Swipe & Play stays: hide or delete it from Your games there.')}` : base;
}
