import { describe, expect, it } from 'vitest';
import { PREVIEW_SECONDS, clipExtension, isClipUrl, previewClips, validateGame, withDefaults, type Game } from './game';
import type { TemplateManifest } from './manifest';
import { MANIFESTS, runner, tapTiming } from './manifests/index';
import { randomGame } from './random';
import { describeIssues } from './validation';

const issuesOf = (manifest: TemplateManifest, game: unknown) => {
  const v = validateGame(manifest, game);
  return v.ok ? [] : v.issues;
};
const paths = (manifest: TemplateManifest, game: unknown) => issuesOf(manifest, game).map((i) => i.path);
const base = (): Game =>
  randomGame(tapTiming, 1, { overrides: { params: { bpm: 120 }, texts: { title: 'Beat It' } } });

describe('randomGame', () => {
  it('makes a valid game for every manifest and seed', () => {
    for (const m of MANIFESTS) {
      for (let seed = 0; seed < 40; seed += 1) {
        const v = validateGame(m, randomGame(m, seed));
        expect(v.ok, `${m.id} seed ${seed}: ${v.ok ? '' : describeIssues(v.issues)}`).toBe(true);
      }
    }
  });

  it('is the same game for the same seed and another for the next', () => {
    expect(randomGame(runner, 7)).toEqual(randomGame(runner, 7));
    expect(randomGame(runner, 7)).not.toEqual(randomGame(runner, 8));
  });

  it('survives a JSON round trip', () => {
    const game: unknown = JSON.parse(JSON.stringify(randomGame(runner, 3)));
    expect(validateGame(runner, game).ok).toBe(true);
  });
});

describe('validateGame', () => {
  it('fills missing params and defaulted texts from the manifest', () => {
    const v = validateGame(tapTiming, base());
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    // v1.2 step 3: the variants' defaults too (one lane, no hold notes).
    expect(v.value.params).toEqual({ bpm: 120, 'hit-window': 120, lives: 3, mirror: false, beat: 'pulse', lanes: 'one', holds: false });
    expect(v.value.texts).toEqual({ title: 'Beat It', cheer: 'Nice!' });
  });

  it('points at a missing required asset and ignores a missing optional one', () => {
    const g = base();
    delete g.assets['backdrop'];
    delete g.assets['hero'];
    expect(issuesOf(tapTiming, g)).toEqual([{ path: 'assets.hero', message: 'missing image for slot "Hero"' }]);
  });

  it('rejects unknown asset slots, text slots and params', () => {
    const g = base();
    g.assets['sky'] = '/x.svg';
    g.texts['motto'] = 'hi';
    g.params['speed'] = 3;
    expect(paths(tapTiming, g)).toEqual(['assets.sky', 'texts.motto', 'params.speed']);
  });

  it('checks number params against the range and the step', () => {
    const g = base();
    g.params['bpm'] = 999;
    expect(issuesOf(tapTiming, g)).toEqual([{ path: 'params.bpm', message: '"Beats per minute" must be between 60 and 180' }]);
    g.params['bpm'] = 102;
    expect(issuesOf(tapTiming, g)).toEqual([{ path: 'params.bpm', message: '"Beats per minute" moves in steps of 5' }]);
  });

  it('checks boolean and choice params', () => {
    const g = base();
    g.params['mirror'] = 'yes';
    g.params['beat'] = 'disco';
    expect(issuesOf(tapTiming, g)).toEqual([
      { path: 'params.mirror', message: '"Mirror the targets" expects true or false' },
      { path: 'params.beat', message: '"Beat style" must be one of pulse, ring, bounce' },
    ]);
  });

  it('checks text length', () => {
    const g = base();
    g.texts['title'] = 'x'.repeat(30);
    expect(issuesOf(tapTiming, g)).toEqual([{ path: 'texts.title', message: '"Title on the start card" is 30 characters, max 24' }]);
  });

  it('checks the level count and the pattern ids', () => {
    const g = base();
    g.levels = [];
    expect(paths(tapTiming, g)).toEqual(['levels']);
    g.levels = Array.from({ length: 7 }, () => ({ pattern: 'steady' }));
    expect(issuesOf(tapTiming, g)[0]?.message).toBe('needs between 1 and 6 levels, has 7');
    g.levels = [{ pattern: 'waltz' }];
    expect(issuesOf(tapTiming, g)).toEqual([{ path: 'levels[0].pattern', message: 'unknown level pattern "waltz"' }]);
  });

  it('refuses a game made for another template or another major version', () => {
    expect(paths(tapTiming, { ...base(), template: 'runner' })).toEqual(['template']);
    expect(paths(tapTiming, { ...base(), version: '2.0.0' })).toEqual(['version']);
    expect(validateGame(tapTiming, { ...base(), version: '1.3.0' }).ok).toBe(true);
  });

  it('reports schema errors with readable paths', () => {
    const p = paths(tapTiming, { ...base(), title: '', levels: [{ pattern: 'steady', speed: 9 }] });
    expect(p).toEqual(expect.arrayContaining(['title', 'levels[0].speed']));
  });

  it('withDefaults leaves given values alone', () => {
    const g = withDefaults(tapTiming, base());
    expect(g.params['bpm']).toBe(120);
    expect(g.texts['title']).toBe('Beat It');
  });
});

describe('the preview block (step 12)', () => {
  it('is optional, and every field in it is optional', () => {
    expect(validateGame(tapTiming, base()).ok).toBe(true);
    expect(validateGame(tapTiming, { ...base(), preview: {} }).ok).toBe(true);
    expect(validateGame(tapTiming, { ...base(), preview: { poster: 'poster.svg' } }).ok).toBe(true);
    expect(validateGame(tapTiming, { ...base(), preview: { clip: '/catalog/assets/x/preview.webm', poster: 'poster.svg', seconds: 7 } }).ok).toBe(true);
  });

  it('takes only MP4 and WebM clips, by the path extension, ignoring a query string', () => {
    expect(clipExtension('clip.MP4?v=2#t')).toBe('mp4');
    expect(clipExtension('/a.b/clip')).toBeNull();
    expect(clipExtension('')).toBeNull();
    expect(isClipUrl('https://cdn.example/x/preview.webm?v=3')).toBe(true);
    expect(isClipUrl('preview.gif')).toBe(false);
    expect(isClipUrl('preview.m3u8')).toBe(false);
    const issues = issuesOf(tapTiming, { ...base(), preview: { clip: 'preview.m3u8' } });
    expect(issues).toEqual([{ path: 'preview.clip', message: 'a clip is a .mp4 or .webm file' }]);
  });

  it('keeps seconds between 1 and 30 and refuses unknown fields', () => {
    expect(paths(tapTiming, { ...base(), preview: { seconds: 0 } })).toEqual(['preview.seconds']);
    expect(paths(tapTiming, { ...base(), preview: { seconds: 31 } })).toEqual(['preview.seconds']);
    const unknown = issuesOf(tapTiming, { ...base(), preview: { thumbnail: 'x.png' } });
    expect(unknown).toEqual([{ path: 'preview', message: expect.stringMatching(/thumbnail/) }]);
    expect([...new Set(paths(tapTiming, { ...base(), preview: { clip: '' } }))]).toEqual(['preview.clip']);
  });

  it('fills a clip’s missing seconds with the default and leaves the rest alone', () => {
    expect(PREVIEW_SECONDS.default).toBeGreaterThanOrEqual(PREVIEW_SECONDS.min);
    const clip = validateGame(tapTiming, { ...base(), preview: { clip: 'preview.mp4' } });
    expect(clip.ok && clip.value.preview).toEqual({ clip: 'preview.mp4', seconds: PREVIEW_SECONDS.default });
    const timed = validateGame(tapTiming, { ...base(), preview: { clip: 'preview.mp4', seconds: 6.5 } });
    expect(timed.ok && timed.value.preview).toEqual({ clip: 'preview.mp4', seconds: 6.5 });
    const posterOnly = validateGame(tapTiming, { ...base(), preview: { poster: 'p.svg' } });
    expect(posterOnly.ok && posterOnly.value.preview).toEqual({ poster: 'p.svg' }); // no clip: no seconds to default
    const none = validateGame(tapTiming, base());
    expect(none.ok && 'preview' in none.value).toBe(false);
  });

  it('survives a JSON round trip with a preview', () => {
    const game: unknown = JSON.parse(JSON.stringify({ ...randomGame(runner, 3), preview: { clip: 'c.webm', poster: 'p.svg', seconds: 8 } }));
    expect(validateGame(runner, game).ok).toBe(true);
  });
});

describe('two encodings and a still (step 22)', () => {
  const both = { clip: 'preview.webm', clips: ['preview.mp4', 'preview.webm'], still: 'preview.webp', poster: 'poster.svg', seconds: 7 };

  it('takes every encoding in `clips`, with `clip` one of them, and a still', () => {
    const checked = validateGame(tapTiming, { ...base(), preview: both });
    expect(checked.ok && checked.value.preview).toEqual(both);
    expect(validateGame(tapTiming, { ...base(), preview: { clip: 'a.mp4', clips: ['a.mp4'] } }).ok).toBe(true);
    expect(previewClips(both)).toEqual(['preview.mp4', 'preview.webm']);
    expect(previewClips({ clip: 'a.webm' }), 'a step 12 preview').toEqual(['a.webm']);
    expect(previewClips({ poster: 'p.svg' })).toEqual([]);
    expect(previewClips(undefined)).toEqual([]);
  });

  it('refuses a second file of one format, a clip outside the list, a list without a clip, and non-clip files', () => {
    expect(paths(tapTiming, { ...base(), preview: { clip: 'a.mp4', clips: ['a.mp4', 'b.mp4'] } })).toEqual(['preview.clips[1]']);
    expect(paths(tapTiming, { ...base(), preview: { clip: 'c.webm', clips: ['a.mp4', 'b.webm'] } })).toEqual(['preview.clip']);
    expect(paths(tapTiming, { ...base(), preview: { clips: ['a.mp4'] } })).toEqual(['preview.clip']);
    expect(paths(tapTiming, { ...base(), preview: { clip: 'a.mp4', clips: ['a.mp4', 'a.gif'] } })).toContain('preview.clips[1]');
    expect(paths(tapTiming, { ...base(), preview: { clip: 'a.mp4', clips: [] } })).toEqual(['preview.clips']);
  });
});

describe('handleMode (step 13)', () => {
  it('is an optional boolean: missing means no vertical input, true marks a handle-mode game', () => {
    const none = validateGame(tapTiming, base());
    expect(none.ok && 'handleMode' in none.value).toBe(false);
    const handled = validateGame(tapTiming, { ...base(), handleMode: true });
    expect(handled.ok && handled.value.handleMode).toBe(true);
    const plain = validateGame(tapTiming, { ...base(), handleMode: false });
    expect(plain.ok && plain.value.handleMode).toBe(false);
    expect(paths(tapTiming, { ...base(), handleMode: 'yes' })).toEqual(['handleMode']);
    expect(paths(tapTiming, { ...base(), handleMode: 1 })).toEqual(['handleMode']);
  });
});
