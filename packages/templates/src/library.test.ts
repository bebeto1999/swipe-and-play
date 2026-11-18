import { describe, expect, it } from 'vitest';
import {
  LIBRARY_BUDGET_BYTES,
  LIBRARY_MIN_LOOKS,
  LIBRARY_URL_BASE,
  findLibraryEntry,
  isLibraryUrl,
  libraryEntries,
  libraryGaps,
  libraryId,
  libraryUrl,
  slotEntries,
  validateLibrary,
  type Library,
  type LibraryEntry,
} from './library';
import { MANIFESTS, getManifest } from './manifests/index';

const IMAGE_LOOKS = ['neon', 'desert', 'ice', 'candy'];
const SOUND_LOOKS = ['chip', 'soft', 'buzz'];

/** A library that covers every slot of every manifest with the minimum number of looks. */
function sample(): Library {
  const templates: Library['templates'] = {};
  for (const manifest of MANIFESTS) {
    const slots: Record<string, LibraryEntry[]> = {};
    for (const slot of manifest.assetSlots) {
      const looks = slot.kind === 'image' ? IMAGE_LOOKS : SOUND_LOOKS;
      slots[slot.id] = looks.map((look) => ({
        id: libraryId(manifest.id, slot.id, look),
        template: manifest.id,
        slot: slot.id,
        kind: slot.kind,
        look,
        tags: [look, slot.id],
        url: libraryUrl(manifest.id, slot.id, look, slot.kind),
        ...(slot.kind === 'image' ? { width: slot.size?.w ?? 128, height: slot.size?.h ?? 128 } : { seconds: 0.2 }),
        bytes: 1000,
      }));
    }
    templates[manifest.id] = slots;
  }
  return {
    version: 1,
    license: { kind: 'original', holder: 'Swipe And Play', terms: 'Original work of the project.' },
    looks: [...IMAGE_LOOKS.map((id) => ({ id, kind: 'image' as const, label: id, tags: [id] })), ...SOUND_LOOKS.map((id) => ({ id, kind: 'sound' as const, label: id, tags: [] }))],
    templates,
  };
}

const issuesOf = (input: unknown) => {
  const result = validateLibrary(input);
  return result.ok ? [] : result.issues;
};

describe('the library manifest schema (step 19)', () => {
  it('accepts a library that covers every slot of every template with enough looks', () => {
    const result = validateLibrary(sample());
    expect(result.ok, JSON.stringify(result.ok ? null : result.issues)).toBe(true);
    expect(libraryGaps(sample())).toEqual([]);
  });

  it('derives ids and URLs from template, slot and look', () => {
    expect(libraryId('tap-timing', 'hero', 'neon')).toBe('tap-timing/hero/neon');
    expect(libraryUrl('tap-timing', 'hero', 'neon', 'image')).toBe('/library/tap-timing/hero/neon.svg');
    expect(libraryUrl('runner', 'jump', 'chip', 'sound')).toBe('/library/runner/jump/chip.wav');
    expect(isLibraryUrl('/library/runner/jump/chip.wav')).toBe(true);
    expect(isLibraryUrl('/catalog/assets/x/hero.svg')).toBe(false);
    expect(isLibraryUrl('/library/../catalog/index.json')).toBe(false);
    expect(LIBRARY_URL_BASE).toBe('/library');
  });

  it('lists, finds and flattens entries', () => {
    const library = sample();
    expect(slotEntries(library, 'tap-timing', 'hero').map((e) => e.look)).toEqual(IMAGE_LOOKS);
    expect(slotEntries(library, 'tap-timing', 'sidekick')).toEqual([]);
    expect(findLibraryEntry(library, 'flick', 'puck', 'ice')?.url).toBe('/library/flick/puck/ice.svg');
    expect(findLibraryEntry(library, 'flick', 'puck', 'lava')).toBeUndefined();
    const slots = MANIFESTS.reduce((n, m) => n + m.assetSlots.length, 0);
    expect(libraryEntries(library).length).toBeGreaterThanOrEqual(slots * Math.min(LIBRARY_MIN_LOOKS.image, LIBRARY_MIN_LOOKS.sound));
  });

  it('names every slot short of looks, including a slot with none', () => {
    const library = sample();
    library.templates['tap-timing']!.hero = library.templates['tap-timing']!.hero!.slice(0, LIBRARY_MIN_LOOKS.image - 1);
    delete library.templates.runner!.crash;
    expect(issuesOf(library)).toEqual([
      { path: 'templates.tap-timing.hero', message: `has ${LIBRARY_MIN_LOOKS.image - 1} looks, needs at least ${LIBRARY_MIN_LOOKS.image}` },
      { path: 'templates.runner.crash', message: `has 0 looks, needs at least ${LIBRARY_MIN_LOOKS.sound}` },
    ]);
  });

  it('refuses entries that do not fit their slot: kind, box, URL, id, look, budget, length', () => {
    const library = sample();
    const hero = library.templates['tap-timing']!.hero!;
    hero[0] = { ...hero[0]!, width: 64 };
    hero[1] = { ...hero[1]!, url: '/library/tap-timing/hero/other.svg' };
    hero[2] = { ...hero[2]!, id: 'tap-timing/target/ice' };
    hero[3] = { ...hero[3]!, bytes: LIBRARY_BUDGET_BYTES.image + 1 };
    const hit = library.templates['tap-timing']!.hit!;
    hit[0] = { ...hit[0]!, seconds: undefined };
    hit[1] = { ...hit[1]!, look: 'neon', id: 'tap-timing/hit/neon', url: '/library/tap-timing/hit/neon.wav' };
    hit[2] = { ...hit[2]!, kind: 'image' };
    const paths = issuesOf(library).map((i) => i.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        'templates.tap-timing.hero[0].width',
        'templates.tap-timing.hero[1].url',
        'templates.tap-timing.hero[2].id',
        'templates.tap-timing.hero[3].bytes',
        'templates.tap-timing.hit[0].seconds',
        'templates.tap-timing.hit[1].look',
        'templates.tap-timing.hit[2].kind',
      ]),
    );
  });

  it('refuses a duplicate look in a slot, an unknown look, slot or template', () => {
    const library = sample();
    const target = library.templates['tap-timing']!.target!;
    target.push({ ...target[0]! });
    library.templates.flick!.puck!.push({ ...library.templates.flick!.puck![0]!, look: 'lava', id: 'flick/puck/lava', url: '/library/flick/puck/lava.svg' });
    library.templates.runner!.sidekick = [];
    library.templates.sudoku = {};
    expect(issuesOf(library)).toEqual(
      expect.arrayContaining([
        { path: 'templates.tap-timing.target[4].look', message: 'duplicate look "neon" in this slot' },
        { path: 'templates.flick.puck[4].look', message: '"lava" is not one of the library\'s looks' },
        { path: 'templates.runner.sidekick', message: 'not an asset slot of "runner"' },
        { path: 'templates.sudoku', message: 'not a template' },
      ]),
    );
  });

  it('refuses a damaged manifest by shape: version, licence, tags, ids', () => {
    expect(issuesOf({ ...sample(), version: 2 })[0]?.path).toBe('version');
    expect(issuesOf({ ...sample(), license: { kind: 'cc-by', holder: 'x', terms: 'y' } })[0]?.path).toBe('license.kind');
    const library = sample();
    library.templates.flick!.goal![0] = { ...library.templates.flick!.goal![0]!, tags: ['Not A Tag'] };
    expect(issuesOf(library)[0]?.path).toBe('templates.flick.goal[0].tags[0]');
    expect(validateLibrary(null).ok).toBe(false);
  });

  it('the 1.1.0 manifests add optional sounds: the game-over sting everywhere, the coin, the flick and the missed shot', () => {
    for (const id of ['tap-timing', 'runner', 'flick']) {
      const manifest = getManifest(id)!;
      expect(manifest.version).toBe('1.1.0');
      const over = manifest.assetSlots.find((s) => s.id === 'over');
      expect(over, `${id} has the game-over sting slot`).toMatchObject({ kind: 'sound', optional: true });
    }
    expect(getManifest('runner')!.assetSlots.find((s) => s.id === 'pickup')).toMatchObject({ kind: 'sound', optional: true });
    expect(getManifest('flick')!.assetSlots.filter((s) => s.id === 'launch' || s.id === 'miss').every((s) => s.optional)).toBe(true);
  });
});
