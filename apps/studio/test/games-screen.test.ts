import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { EXAMPLES } from '@sap/mminer/examples';
import { EXAMPLE_IMAGES } from '@sap/mminer/examples/images';
import { SECTIONS } from '@sap/mminer/examples/types';
import { categoriesOf, filterCounts, filterExamples, groupBySection, sectionOf, initials, inkOn, ago, searchProjects, deleteProjectQuestion } from '@/studio/screens/games/model';
import { copyOfProject } from '@sap/mminer/storage/db';
import { newProject } from '@sap/mminer/core/defaults';
import { toThumb, THUMB_W, THUMB_H } from '../scripts/capture-thumbs-server.mjs';

describe('first screen: example gallery', () => {
  const list = [
    { name: 'Rail Rush', blurb: 'run', mode: '3d' as const, section: 'runner' as const },
    { name: 'Block Drop', blurb: 'blocks', mode: '2d' as const, section: 'puzzle' as const },
    { name: 'Parcel', blurb: 'mini-games', mode: '2d' as const, category: ['collection' as const] },
    { name: 'Odd one', blurb: 'no section', mode: '3d' as const },
  ];
  it('treats an example without category as a game, and without section as Arcade (or Collections)', () => {
    expect(categoriesOf({})).toEqual(['game']);
    expect(sectionOf(list[3])).toBe('arcade');
    expect(sectionOf(list[2])).toBe('collection');
  });
  it('filters by section, 2D / 3D and search, and counts each chip with the other filters on', () => {
    expect(filterExamples(list, { section: 'all' })).toHaveLength(4);
    expect(filterExamples(list, { section: 'puzzle' }).map((e) => e.name)).toEqual(['Block Drop']);
    expect(filterExamples(list, { mode: '3d' })).toHaveLength(2);
    expect(filterExamples(list, { q: 'run' }).map((e) => e.name)).toEqual(['Rail Rush']);
    expect(filterExamples(list, { q: 'platformer' }).map((e) => e.name)).toEqual(['Rail Rush']); // section label
    const c = filterCounts(list, { mode: '2d' });
    expect(c.all).toBe(2); expect(c.puzzle).toBe(1); expect(c.runner).toBe(0);
  });
  it('groups in gallery order and leaves empty sections out', () => {
    expect(groupBySection(list).map((g) => g.section.id)).toEqual(['puzzle', 'arcade', 'runner', 'collection']);
  });
  it('every example has a known section and a unique id', () => {
    const ids = new Set<string>();
    for (const ex of EXAMPLES) {
      expect(SECTIONS.some((s) => s.id === sectionOf(ex)), ex.id).toBe(true);
      expect(ids.has(ex.id), `duplicate id ${ex.id}`).toBe(false);
      ids.add(ex.id);
    }
  });
  it('every picture in the generated map exists and belongs to an example', () => {
    for (const [id, path] of Object.entries(EXAMPLE_IMAGES)) {
      expect(existsSync(join(fileURLToPath(new URL('../public/', import.meta.url)), path.replace(/\?.*$/, '')))).toBe(true);
      expect(EXAMPLES.some((e) => e.id === id), `${id} is not an example`).toBe(true);
    }
  });
  it('merges the pictures into EXAMPLES', () => {
    for (const ex of EXAMPLES) if (EXAMPLE_IMAGES[ex.id]) expect(ex.image).toBeTruthy();
  });
});

describe('first screen: helpers', () => {
  it('initials, ink and age labels', () => {
    expect(initials('Hole Muncher')).toBe('HM');
    expect(initials('Sky')).toBe('SK');
    expect(initials('  ')).toBe('?');
    expect(inkOn('#F2B33D')).toBe('#1A0B07');
    expect(inkOn('#3D3DAA')).toBe('#FFFFFF');
    expect(ago(1000, 1000 + 5 * 3_600_000)).toBe('5 h ago');
    expect(ago(0, 86_400_000)).toBe('yesterday');
  });
  it('searches projects by name', () => {
    const l = [{ name: 'Sky Runner' }, { name: 'Block Burst' }];
    expect(searchProjects(l, 'run')).toEqual([{ name: 'Sky Runner' }]);
    expect(searchProjects(l, ' ')).toHaveLength(2);
  });
  it('a duplicated project gets a new id, name and blob keys', () => {
    const p = newProject('Mine');
    p.assets.push({ id: 'a1', name: 'pic', kind: 'image', source: 'import', bytes: 1, meta: {}, createdAt: 0, blobKey: `${p.id}/a1` } as never);
    const c = copyOfProject(p);
    expect(c.id).not.toBe(p.id);
    expect(c.name).toBe('Mine copy');
    expect(c.assets[0].blobKey).toBe(`${c.id}/a1`);
    expect(p.assets[0].blobKey).toBe(`${p.id}/a1`);
  });
});

describe('My projects: Delete', () => {
  it('asks once; a project with a game on Swipe & Play says the game stays', () => {
    expect(deleteProjectQuestion('Sky Runner', false)).toBe('Delete "Sky Runner"? This cannot be undone.');
    expect(deleteProjectQuestion('Sky Runner', true)).toBe('Delete "Sky Runner"? This cannot be undone. Your game on Swipe & Play stays: hide or delete it from Your games there.');
  });
});

describe('capture-thumbs', () => {
  it('crops a portrait frame to a 4:5 WebP around the focus', async () => {
    const frame = await sharp({ create: { width: 390, height: 844, channels: 3, background: '#336699' } }).png().toBuffer();
    const out = await toThumb(frame, 0.9);
    const meta = await sharp(out).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', THUMB_W, THUMB_H]);
  });
});
