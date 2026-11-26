import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MANIFESTS, randomGame, type Game } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import { deckReading, spawnerSentence } from '../src/cards';
import { deckTemplateKey } from '../src/deck';
import { describeIssues } from '../src/validation';
import { CONVERTED_TEMPLATES, convertGame, isConvertible } from './index';

const CATALOG = join(__dirname, '../../../apps/web/public/catalog');
const index = JSON.parse(readFileSync(join(CATALOG, 'index.json'), 'utf8')) as { games: Array<{ id: string; source?: string }> };
const catalog = index.games.map((g) => JSON.parse(readFileSync(join(CATALOG, `${g.id}.json`), 'utf8')) as Game);

/** A deck's every sentence reads in plain words: a capital, a full stop, no id, slot or hole left. */
function readsPlainly(json: Game): void {
  const r = convertGame(json);
  if (!r.ok) throw new Error(`${json.id}: ${describeIssues(r.issues)}`);
  const reading = deckReading(r.deck);
  expect(reading.cards).toHaveLength(r.deck.cards.length);
  for (const c of reading.cards) {
    expect(c.sentence, `${json.id} ${c.id}`).toMatch(/^[A-Z“][^]*\.$/);
    expect(c.sentence, `${json.id} ${c.id}`).not.toMatch(/undefined|\{|\}|NaN|pack:|\/library\//);
    for (const e of c.exits) expect(e.when, `${json.id} ${c.id}`).not.toMatch(/undefined|\{/);
  }
  for (const card of r.deck.cards) for (const s of card.spawners ?? []) expect(spawnerSentence(s, r.deck)).toMatch(/^[A-Z][^]*\.$/);
  for (const note of r.notes) expect(note.text, note.key).toMatch(/^[A-Z0-9“"][^]*\.$/);
}

describe('the converter (v2.0 step 13): every v1 game becomes a deck under the same id', () => {
  it('takes every engine template, never Pop Parade (the SDK’s third-party build) nor a deck', () => {
    expect([...CONVERTED_TEMPLATES].sort()).toEqual(MANIFESTS.map((m) => m.id).sort());
    const parade = JSON.parse(readFileSync(join(CATALOG, 'pop-parade.json'), 'utf8')) as unknown;
    expect(isConvertible(parade)).toBe(false);
    expect(isConvertible({ v: 2, template: 'runner' })).toBe(false);
    expect(convertGame(parade).ok).toBe(false);
  });

  it('converts every engine game of the catalog: valid (validateDeck, the fits and the names), the same id and header, read in plain words', () => {
    const engine = catalog.filter((g) => isConvertible(g));
    expect(engine).toHaveLength(25);
    for (const game of engine) {
      const r = convertGame(game);
      if (!r.ok) throw new Error(`${game.id}: ${describeIssues(r.issues)}`);
      const d = r.deck;
      expect(d.id).toBe(game.id);
      expect({ title: d.title, creator: d.creator, tags: d.tags, length: d.length, source: d.source }).toEqual({ title: game.title, creator: game.creator, tags: game.tags, length: game.length, source: 'engine' });
      expect(d.preview).toEqual(game.preview);
      expect(d.lite).toEqual({ template: game.template, version: game.version });
      // The feed's grouping key is the template's, so a converted game keeps its place in the order.
      expect(deckTemplateKey(d)).toBe(game.template);
      expect(d.seed).toBe(game.levels[0]?.seed);
      expect(d.tier).toBeUndefined();
      readsPlainly(game);
    }
  });

  it('is pure: the same game, the same deck', () => {
    for (const game of catalog.filter((g) => isConvertible(g))) expect(JSON.stringify(convertGame(game))).toBe(JSON.stringify(convertGame(structuredClone(game))));
  });

  it('converts creator games as a code path: 40 random games per template (every variant, painted level and rule card the drafts draw)', () => {
    for (const manifest of MANIFESTS) {
      for (let seed = 1; seed <= 40; seed += 1) readsPlainly(randomGame(manifest, seed));
    }
  });

  it('refuses what is not a valid v1 game, with the template’s own words', () => {
    const bad = { ...catalog.find((g) => g.template === 'runner'), levels: [] };
    const r = convertGame(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(describeIssues(r.issues)).toContain('levels');
  });

  it('only the converter reads @sap/templates: the deck package’s own source never does', () => {
    const src = join(__dirname, '../src');
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));
    for (const file of files(src)) expect(readFileSync(file, 'utf8'), file).not.toMatch(/from '@sap\/templates'|from '\.\.\/convert/);
  });
});
