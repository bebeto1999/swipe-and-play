/**
 * Export size budget: what an exported HTML file weighs, by kind, and what is unused.
 * Pure: the screen passes in the engine size (runtimeSize()) and reads the report.
 */
import type { Asset, Project } from '../core/schema';
import { songInfo } from '../library/song-info';
import { songsNamedIn } from '../library/songs';
import { usedAssetIds } from './assets';
import { SONGS_IN_DOWNLOADS } from './song-files';

export type SegmentKey = 'characters' | 'models' | 'sounds' | 'images' | 'other' | 'engine' | 'project';

export interface SizeSegment {
  key: SegmentKey;
  label: string;
  color: string;
  bytes: number;
  /** Procedural content that ships inside the engine: shown as "built in" instead of a size. */
  builtIn?: boolean;
}

export interface UnusedAsset { asset: Asset; bytes: number }

export interface SizeReport {
  total: number;
  budget: number;
  over: boolean;
  segments: SizeSegment[];
  unused: UnusedAsset[];
  engineBytes: number;
  projectBytes: number;
}

/** Colours from the Export artboard. */
export const SEGMENT_COLORS: Record<SegmentKey, string> = {
  characters: '#F2B33D', models: '#58A77D', sounds: '#8B6FE8', images: '#4C8DFF', other: '#BDF3FA', engine: '#A6ACB8', project: '#F2F3F5',
};

const SEGMENT_LABELS: Record<SegmentKey, string> = {
  characters: 'Characters', models: 'Models', sounds: 'Sounds', images: 'Images', other: 'Other files', engine: 'Engine', project: 'Game data',
};

function segmentOf(kind: Asset['kind']): SegmentKey {
  switch (kind) {
    case 'character': return 'characters';
    case 'model': return 'models';
    case 'audio': return 'sounds';
    case 'image': case 'spritesheet': return 'images';
    default: return 'other';
  }
}

/** Bytes an imported file takes once inlined as a base64 data URL (what the export really weighs). */
export function inlineBytes(fileBytes: number): number {
  if (!fileBytes) return 0;
  return Math.ceil(fileBytes / 3) * 4 + 32;
}

export function jsonBytes(value: unknown): number {
  const text = JSON.stringify(value);
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
  return text.length;
}

export function computeSizes(project: Project, engineBytes: number, songsInside = SONGS_IN_DOWNLOADS): SizeReport {
  const used = usedAssetIds(project);
  const byKey: Record<SegmentKey, number> = { characters: 0, models: 0, sounds: 0, images: 0, other: 0, engine: engineBytes, project: 0 };
  const unused: UnusedAsset[] = [];
  let hasCharacters = project.scenes.some((s) => s.objects.some((o) => o.kind === 'character'));
  for (const a of project.assets) {
    const bytes = inlineBytes(a.bytes || 0);
    if (a.kind === 'character') hasCharacters = true;
    if (!used.has(a.id)) {
      if (a.source === 'import' && bytes > 0) unused.push({ asset: a, bytes });
      continue;
    }
    byKey[segmentOf(a.kind)] += bytes;
  }
  if (songsInside) for (const id of songsNamedIn(project)) byKey.sounds += inlineBytes(songInfo(id)?.bytes ?? 0);
  byKey.project = jsonBytes(project);
  const segments: SizeSegment[] = [];
  if (hasCharacters || byKey.characters > 0) segments.push({ key: 'characters', label: SEGMENT_LABELS.characters, color: SEGMENT_COLORS.characters, bytes: byKey.characters, builtIn: byKey.characters === 0 });
  for (const key of ['models', 'sounds', 'images', 'other'] as const) {
    if (byKey[key] > 0) segments.push({ key, label: SEGMENT_LABELS[key], color: SEGMENT_COLORS[key], bytes: byKey[key] });
  }
  segments.push({ key: 'engine', label: SEGMENT_LABELS.engine, color: SEGMENT_COLORS.engine, bytes: byKey.engine });
  segments.push({ key: 'project', label: SEGMENT_LABELS.project, color: SEGMENT_COLORS.project, bytes: byKey.project });
  unused.sort((a, b) => b.bytes - a.bytes);
  const total = segments.reduce((n, s) => n + s.bytes, 0);
  const budget = Math.max(1, project.settings.budgetMB || 10) * 1024 * 1024;
  return { total, budget, over: total > budget, segments, unused, engineBytes, projectBytes: byKey.project };
}

/** "6.8 MB", "0.4 MB", "<0.1 MB". */
export function formatMB(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (bytes > 0 && mb < 0.05) return '<0.1 MB';
  return `${(Math.round(mb * 10) / 10).toFixed(1)} MB`;
}

/** Rough load time over 4G (about 3 MB/s after latency), as a sentence. */
export function loadTimeTip(bytes: number): string {
  const seconds = Math.max(1, Math.round(bytes / (3 * 1024 * 1024) + 0.5));
  return seconds <= 3 ? 'Under 10 MB opens in about 3 s on 4G.' : `Opens in about ${seconds} s on 4G.`;
}

/** "Shuttle Rush!" → "shuttle-rush". */
export function slugify(name: string): string {
  const s = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s || 'game';
}
