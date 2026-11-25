import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { packSlotIds, validateAtlasManifest } from '../atlas';
import { validateDeck } from '../validate';
import { PACK_SLOT_IDS, isPackIndex, packIssues } from './packs';

// The fixtures against the packs on disk (v2.0 step 7): every fixture names a pack that exists under
// apps/web/public/packs, every `pack:` slot it names is a slot of that pack, every pack holds the fixed manifest,
// and the index lists them all. Since v2.0 step 8 the generated packs (packages/packs/sheets/<id>/) are among them
// and the Aim fixture wears one (`stone-keep`). (The packs' pixels are checked by `npm run packs:check` and the builder's own test.)

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const PACKS = `${ROOT}apps/web/public/packs/`;
const FIXTURES = `${ROOT}packages/deck/fixtures/`;
const SHEETS = `${ROOT}packages/packs/sheets/`;

const manifestOf = (id: string) => {
  const v = validateAtlasManifest(readFileSync(`${PACKS}${id}/pack.json`, 'utf8'));
  if (!v.ok) throw new Error(`${id}: ${v.issues.map((i) => `${i.path}: ${i.message}`).join('; ')}`);
  return v.deck;
};

describe('the fixtures wear real packs', () => {
  const packs = readdirSync(PACKS).filter((name) => existsSync(`${PACKS}${name}/pack.json`));

  it('the eight library packs and the generated ones (v2.0 step 8: a recipe folder each) are on disk, each with the fixed manifest, and the index names them', () => {
    const generated = readdirSync(SHEETS).filter((name) => existsSync(`${SHEETS}${name}/recipe.json`));
    // v2.0 step 10: derived packs (a `derive.json`: slots beside a base pack) are packs on disk too.
    const derived = readdirSync(SHEETS).filter((name) => existsSync(`${SHEETS}${name}/derive.json`));
    expect(generated.length).toBeGreaterThanOrEqual(10);
    expect(derived.sort()).toEqual(['buggy-hills', 'glow-coils', 'neon-pulse', 'night-road', 'owlet-keep', 'puff-sky']);
    expect(packs.sort()).toEqual(['beach', 'candy', 'desert', 'ember', 'ice', 'jungle', 'neon', 'night-city', ...generated, ...derived].sort());
    for (const id of [...generated, ...derived]) expect(manifestOf(id).slots.find((s) => s.id === 'hero')?.license, id).toBe('generated');
    for (const id of packs) {
      const m = manifestOf(id);
      expect(m.pack).toBe(id);
      expect(packIssues(m), id).toEqual([]);
      for (const slot of PACK_SLOT_IDS) expect(packSlotIds(m), `${id} ${slot}`).toContain(slot);
    }
    const index: unknown = JSON.parse(readFileSync(`${PACKS}packs.json`, 'utf8'));
    expect(isPackIndex(index)).toBe(true);
    if (isPackIndex(index)) expect(index.packs.map((p) => p.id).sort()).toEqual(packs.sort());
  });

  it('every fixture names a pack on disk and only its slots', () => {
    for (const file of readdirSync(FIXTURES).filter((f) => f.endsWith('.json'))) {
      const json = JSON.parse(readFileSync(`${FIXTURES}${file}`, 'utf8')) as { pack?: string };
      expect(json.pack, file).toBeDefined();
      expect(packs, `${file} wears ${json.pack}`).toContain(json.pack);
      const v = validateDeck(json, { packSlots: packSlotIds(manifestOf(json.pack ?? '')) });
      expect(v.ok ? [] : v.issues, file).toEqual([]);
    }
  });
});
