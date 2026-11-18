import { THIRD_PARTY_TEMPLATE } from '@sap/shared';
import { describe, expect, it } from 'vitest';
import { EngineGameSchema, GameEntrySchema, ThirdPartyGameSchema, entryTemplate, isThirdPartyGame, validateEntry, type GameEntry, type ThirdPartyGame } from './entry';
import { PREVIEW_SECONDS, validateGame } from './game';
import { MANIFESTS, tapTiming } from './manifests/index';
import { randomGame } from './random';

// Step 21: one entry format for the three ways a game enters the feed, discriminated on `source`.

const build = (): ThirdPartyGame => ({
  id: 'pop-parade',
  source: 'submitted',
  title: 'Pop Parade',
  creator: 'Kite Lab',
  category: 'timing',
  tags: ['quick-reflex', 'silly'],
  length: 'short',
  build: '/builds/pop-parade/',
  preview: { poster: '/catalog/assets/pop-parade/poster.svg' },
});
const engine = () => randomGame(tapTiming, 7);
const issues = (input: unknown) => {
  const v = validateEntry(input);
  return v.ok ? [] : v.issues;
};
const paths = (input: unknown) => issues(input).map((i) => i.path);

describe('the entry union (step 21)', () => {
  it('validates an engine game exactly as validateGame does, defaults filled', () => {
    const game = engine();
    const checked = validateEntry(game);
    expect(checked).toEqual(validateGame(tapTiming, game));
    expect(checked.ok && isThirdPartyGame(checked.value)).toBe(false);
    expect(checked.ok && entryTemplate(checked.value)).toBe('tap-timing');
    // An engine game's issues come from its manifest, as before.
    expect(paths({ ...game, params: { bpm: 999 } })).toEqual(['params.bpm']);
    expect(paths({ ...game, template: 'pinball' })).toEqual(['template']);
  });

  it('validates a submitted or licensed build: metadata plus a build path, no template, assets, params or levels', () => {
    for (const source of ['submitted', 'licensed'] as const) {
      const checked = validateEntry({ ...build(), source });
      expect(checked.ok, source).toBe(true);
      if (!checked.ok) continue;
      expect(isThirdPartyGame(checked.value)).toBe(true);
      expect(entryTemplate(checked.value), 'the one third-party key').toBe(THIRD_PARTY_TEMPLATE);
      expect(checked.value).toEqual({ ...build(), source });
    }
    const handled = validateEntry({ ...build(), source: 'licensed', handleMode: true });
    expect(handled.ok && handled.value.handleMode).toBe(true);
  });

  it('refuses engine fields on a build and build fields on an engine game (the union is strict per branch)', () => {
    expect(paths({ ...build(), template: 'tap-timing' })).toEqual(['']);
    expect(issues({ ...build(), template: 'tap-timing' })[0]?.message).toMatch(/template/);
    expect(issues({ ...build(), assets: {} })[0]?.message).toMatch(/assets/);
    expect(issues({ ...engine(), build: '/builds/x/' })[0]?.message).toMatch(/build/);
    // A template-shaped game that says it was submitted is a build with stray fields, not an engine game.
    expect(validateEntry({ ...engine(), source: 'submitted' }).ok).toBe(false);
  });

  it('needs a source it knows', () => {
    const { source: _source, ...unsourced } = build();
    expect(issues(unsourced)).toEqual([{ path: 'source', message: expect.stringMatching(/engine, submitted, licensed/) }]);
    expect(paths({ ...build(), source: 'portal' })).toEqual(['source']);
    expect(paths(null)).toEqual(['source']);
  });

  it('checks a build’s vocabulary like an engine game’s: moods, a declared category, a length band', () => {
    expect(paths({ ...build(), tags: ['neon'] })).toEqual(['tags[0]']);
    expect(paths({ ...build(), tags: ['chill', 'aim', 'silly', 'brainy'] })).toEqual(['tags']);
    expect(paths({ ...build(), category: 'puzzle' })).toEqual(['category']);
    expect(paths({ ...build(), length: 'long' })).toEqual(['length']);
    const { category: _category, ...uncategorised } = build();
    expect(paths(uncategorised), 'no manifest to take it from: the build declares it').toEqual(['category']);
    // No pacing to check: a declared length is trusted (step 40's checker measures real runs).
    expect(validateEntry({ ...build(), length: 'medium' }).ok).toBe(true);
  });

  it('keeps every build on the game origin: a root-relative path, never another site or the engine player', () => {
    for (const bad of ['https://evil.test/game/', '//evil.test/game/', 'builds/pop-parade/', '/play/?game=x', '']) {
      expect(paths({ ...build(), build: bad }), bad).toEqual(['build']);
    }
    expect(issues({ ...build(), build: 'https://evil.test/' })[0]?.message).toMatch(/game origin/);
    expect(validateEntry({ ...build(), build: '/builds/pop-parade/index.html?v=2' }).ok).toBe(true);
  });

  it('takes the same preview block, and fills a clip’s missing seconds', () => {
    const clip = validateEntry({ ...build(), preview: { clip: 'preview.mp4', poster: 'poster.svg' } });
    expect(clip.ok && clip.value.preview).toEqual({ clip: 'preview.mp4', poster: 'poster.svg', seconds: PREVIEW_SECONDS.default });
    expect(paths({ ...build(), preview: { clip: 'preview.gif' } })).toEqual(['preview.clip']);
    const bare: Partial<ThirdPartyGame> = build();
    delete bare.preview;
    const none = validateEntry(bare);
    expect(none.ok && 'preview' in none.value).toBe(false);
  });

  it('exposes the branches as schemas, and the union survives a JSON round trip', () => {
    expect(ThirdPartyGameSchema.safeParse(build()).success).toBe(true);
    expect(EngineGameSchema.safeParse(engine()).success).toBe(true);
    expect(EngineGameSchema.safeParse({ ...engine(), source: 'licensed' }).success).toBe(false);
    const entries: GameEntry[] = [validateEntry(engine()), validateEntry(build())].flatMap((v) => (v.ok ? [v.value] : []));
    expect(entries).toHaveLength(2);
    for (const entry of entries) expect(GameEntrySchema.safeParse(JSON.parse(JSON.stringify(entry))).success).toBe(true);
  });

  it('reserves the third-party key: no engine template takes it', () => {
    expect(MANIFESTS.map((m) => m.id)).not.toContain(THIRD_PARTY_TEMPLATE);
  });
});
