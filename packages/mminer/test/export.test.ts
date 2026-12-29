import { afterEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { badmintonProject } from '../src/examples/badminton';
import { newAsset, newProject, newObject, newScreen } from '../src/core/defaults';
import type { Project } from '../src/core/schema';
import { assembleHtml, buildHtml, escapeScriptText, exportOptions, jsonForScript, projectForExport } from '../src/export/bundle';
import { runChecks, loadProblems, networkUses } from '../src/export/checks';
import { SONGS_IN_DOWNLOADS } from '../src/export/song-files';
import { computeSizes, formatMB, inlineBytes, slugify } from '../src/export/sizes';
import { appIdFor, buildStorePackage, capacitorConfig, storePackageJson } from '../src/export/store-package';
import { applyScriptFiles, assetFileNames, scriptFileNames, scriptHeader, scriptIdOf, stripScriptHeader } from '../src/export/sync';
import { songInfo } from '../src/library/song-info';
import { songById, songPath, SONGS } from '../src/library/songs';
import type { AudioEngine } from '../src/runtime/audio';
import { Music, type MusicOptions } from '../src/runtime/music';

const FAKE_RUNTIME = 'window.mminer={boot(){}};/* a string with </script> inside */console.log("<\\/script>");';

describe('bundle', () => {
  it('escapes JSON and script text for an HTML page', () => {
    expect(jsonForScript({ a: '</script><b>' })).toBe('{"a":"\\u003c/script>\\u003cb>"}');
    expect(jsonForScript(`line${String.fromCharCode(0x2028)}sep`)).toBe('"line\\u2028sep"');
    expect(escapeScriptText('x="</script>";y="</SCRIPT >"')).toBe('x="<\\/script>";y="<\\/SCRIPT >"');
  });

  it('assembles one self-contained HTML file in the documented order', () => {
    const p = badmintonProject();
    p.name = 'Shuttle <Rush> & co';
    const html = assembleHtml(p, { runtime: FAKE_RUNTIME, blobs: { a_1: 'data:image/png;base64,AAAA' }, options: { splash: true, quality: 'medium' } });
    expect(html.startsWith('<!doctype html>\n<html lang="en">')).toBe(true);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1, user-scalable=no">');
    expect(html).toContain('<meta name="theme-color" content="#14161B">');
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes">');
    expect(html).toContain('<title>Shuttle &lt;Rush&gt; &amp; co</title>');
    expect(html).toContain('<link rel="icon" href="data:image/svg+xml,');
    expect(html).toContain('overscroll-behavior:none');
    const data = html.indexOf('<script>window.__MMINER_PROJECT__=');
    const runtime = html.indexOf(`<script>${FAKE_RUNTIME.replace('</script>', '<\\/script>')}</script>`);
    expect(data).toBeGreaterThan(0);
    expect(runtime).toBeGreaterThan(data);
    expect(html).toContain('window.__MMINER_OPTIONS__={"splash":true,"quality":"medium"}');
    expect(html).toContain('window.__MMINER_BLOBS__={"a_1":"data:image/png;base64,AAAA"}');
    // Only our two script blocks close a script.
    expect(html.match(/<\/script>/g)?.length).toBe(2);
    // The project JSON round-trips.
    const m = /window\.__MMINER_PROJECT__=(.*?);window\.__MMINER_OPTIONS__/s.exec(html)!;
    expect(JSON.parse(m[1]).name).toBe('Shuttle <Rush> & co');
    expect(html.endsWith('</body>\n</html>\n')).toBe(true);
  });

  it('uses the icon data URL when given and the free plan forces the splash', () => {
    const p = badmintonProject();
    p.settings.splash = false;
    const html = assembleHtml(p, { runtime: '', blobs: {}, options: {}, iconDataUrl: 'data:image/png;base64,ICON' });
    expect(html).toContain('<link rel="apple-touch-icon" href="data:image/png;base64,ICON">');
    expect(projectForExport(p, 'free').settings.splash).toBe(true);
    expect(projectForExport(p, 'creator').settings.splash).toBe(false);
    expect(exportOptions(p, 'free').splash).toBe(true);
    expect(exportOptions(p, 'creator').splash).toBe(false);
    p.settings.quality = { mode: 'fixed', tier: 'low' };
    expect(exportOptions(p, 'creator').quality).toBe('low');
    p.settings.quality = { mode: 'auto-cap', tier: 'high' };
    expect(exportOptions(p, 'creator').quality).toBeUndefined();
  });
});

describe('checks', () => {
  it('passes the reference game', () => {
    const p = badmintonProject();
    const r = runChecks(p, true);
    expect(loadProblems(p)).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.items[0]).toMatchObject({ kind: 'ok', title: 'Every scene loads and every rule compiles' });
    expect(r.items[1]).toMatchObject({ kind: 'ok', title: 'Works offline, no network calls inside' });
    expect(r.items.find((i) => i.fix === 'icon')).toMatchObject({ kind: 'warn', title: 'No icon yet.' });
  });

  it('finds missing cameras, refs, scenes and bad scripts', () => {
    const p = newProject('Test');
    const s = p.scenes[0];
    s.objects = s.objects.filter((o) => o.kind !== 'camera');
    s.rules.push({ id: 'r1', on: true, when: [{ type: 'tap', params: { target: 'Ghost' } }], then: [{ type: 'goToScene', params: { scene: 'Nowhere' } }, { type: 'addVar', params: { name: 'score', value: 1 } }] });
    p.scripts.push({ id: 'scr_1', name: 'Broken', from: 'ai', lang: 'js', source: 'behaviour("x", { update() { fetch("http://x") } })', settings: [], createdAt: 0, updatedAt: 0 });
    p.scripts.push({ id: 'scr_2', name: 'Syntax', from: 'developer', lang: 'js', source: 'behaviour("x", {', settings: [], createdAt: 0, updatedAt: 0 });
    const problems = loadProblems(p);
    expect(problems.some((x) => x.includes('has no camera'))).toBe(true);
    expect(problems.some((x) => x.includes('"Ghost"'))).toBe(true);
    expect(problems.some((x) => x.includes('no scene called Nowhere'))).toBe(true);
    expect(problems.some((x) => x.includes('no variable called score'))).toBe(true);
    expect(problems.some((x) => x.startsWith('Broken uses'))).toBe(true);
    expect(problems.some((x) => x.startsWith('Syntax does not compile'))).toBe(true);
    const r = runChecks(p, true);
    expect(r.ok).toBe(false);
    expect(r.items[0].kind).toBe('bad');
    expect(runChecks(newProject('Fine'), false).items[0].text).toContain('engine bundle');
  });

  it('accepts tags, markers, wildcards and context refs', () => {
    const p = newProject('Refs');
    const s = p.scenes[0];
    const m = newObject('marker', 'Serve spot'); m.marker = { tag: 'serve' };
    const ball = newObject('primitive', 'Ball'); ball.tags = ['ball'];
    s.objects.push(m, ball);
    s.rules.push({ id: 'r', on: true, when: [{ type: 'collide', params: { a: 'tag:ball', b: '*' } }], then: [{ type: 'teleport', params: { target: '$a', to: 'serve' } }, { type: 'playSound', params: { preset: 'pop' } }, { type: 'launch', params: { target: 'ball', direction: 'towards:Serve spot' } }] });
    expect(loadProblems(p)).toEqual([]);
  });

  it('flags developer scripts that import or call the network, as a warning', () => {
    const p = newProject('Net');
    p.scripts.push({ id: 'scr_3', name: 'Online', from: 'developer', lang: 'js', source: 'import x from "https://cdn.example/x.js";\nbehaviour("x", { start() { fetch("/a"); } })', settings: [], createdAt: 0, updatedAt: 0 });
    expect(networkUses(p)).toEqual(['Online imports https://cdn.example/x.js', 'Online calls the network']);
    const r = runChecks(p, true);
    expect(r.ok).toBe(true);
    expect(r.items[1].kind).toBe('warn');
    expect(r.items[1].title).toContain('loads a library / calls the network');
  });
});

describe('sizes', () => {
  it('reports engine, data and assets, and the unused ones', () => {
    const p = badmintonProject();
    p.assets = p.assets.filter((x) => x.source !== 'library'); // the bundled art is tested elsewhere
    p.assets.push({ id: 'a_knight', name: 'Knight', kind: 'model', source: 'import', bytes: 1_000_000, blobKey: 'x', meta: {}, createdAt: 0 });
    p.assets.push({ id: 'a_hit', name: 'hit.mp3', kind: 'audio', source: 'import', bytes: 30_000, blobKey: 'y', meta: {}, createdAt: 0 });
    const snd = newObject('sound', 'Hit sound'); snd.sound = { asset: 'a_hit', volume: 1, loop: false, autoplay: false };
    p.scenes[0].objects.push(snd);
    const r = computeSizes(p, 2_000_000);
    expect(r.engineBytes).toBe(2_000_000);
    expect(r.segments.find((s) => s.key === 'characters')?.builtIn).toBe(true);
    expect(r.segments.find((s) => s.key === 'sounds')?.bytes).toBe(inlineBytes(30_000));
    expect(r.segments.find((s) => s.key === 'models')).toBeUndefined();
    expect(r.unused.map((u) => u.asset.name)).toEqual(['Knight']);
    expect(r.total).toBe(2_000_000 + inlineBytes(30_000) + r.projectBytes);
    expect(r.budget).toBe(10 * 1024 * 1024);
    expect(r.over).toBe(false);
  });

  it('formats and slugs', () => {
    expect(formatMB(6.8 * 1024 * 1024)).toBe('6.8 MB');
    expect(formatMB(10)).toBe('<0.1 MB');
    expect(formatMB(0)).toBe('0.0 MB');
    expect(slugify('Shuttle Rush!')).toBe('shuttle-rush');
    expect(slugify('  Crème Brûlée 2 ')).toBe('creme-brulee-2');
    expect(slugify('***')).toBe('game');
  });
});

describe('the music of a game in a file somebody downloads', () => {
  const [own, other] = SONGS.map((s) => s.id);
  const BYTES: Record<string, Uint8Array> = Object.fromEntries(SONGS.map((s, i) => [songPath(s), new Uint8Array([0x49, 0x44, 0x33, i, 250, 251])]));
  const dataUrl = (id: string) => `data:audio/mpeg;base64,${Buffer.from(BYTES[songPath(songById(id)!)]).toString('base64')}`;

  /** A game whose own song is `own`, and a rule that changes to `other`. */
  function musical(): Project {
    const p = newProject('Tune Town', '2d');
    p.settings.music = { song: own };
    p.scenes[0].rules.push({ id: 'r', on: true, when: [{ type: 'sceneStart', params: {} }], then: [{ type: 'playMusic', params: { song: other } }] });
    return p;
  }

  /** Builds the file as Export does, against a stand-in for the network; `asked` holds every song file it asked for. */
  async function download(p: Project, inside?: boolean, answer: (path: string) => Response = (path) => new Response(BYTES[path] as Uint8Array<ArrayBuffer>, { headers: { 'content-type': 'audio/mpeg' } })) {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.endsWith('mminer-runtime.js')) return new Response(FAKE_RUNTIME);
      const path = new URL(url).pathname;
      asked.push(path);
      return answer(path);
    });
    const built = await buildHtml(p, inside);
    const options = JSON.parse(/window\.__MMINER_OPTIONS__=(.*?);window\.__MMINER_BLOBS__/s.exec(built.html)![1]) as { songs?: Record<string, string> };
    return { ...built, asked, options };
  }
  afterEach(() => vi.unstubAllGlobals());

  it('holds the bytes of every song the game names, by song id and apart from the creator\'s files', async () => {
    const p = musical();
    // An imported sound that calls itself one of our songs stays among the blobs, whatever its id.
    const forged = { ...newAsset('Not ours', 'audio', 'import', 9), id: own };
    p.assets.push(forged);
    const r = await download(p, true);
    expect(r.options.songs).toEqual({ [own]: dataUrl(own), [other]: dataUrl(other) });
    expect(r.asked.sort()).toEqual([own, other].map((id) => songPath(songById(id)!)).sort());
    expect(r.warnings).toEqual([]);
  });

  it('a song that cannot be read is left out and said: a page instead of the file, an error, no connection', async () => {
    const answers: Array<(path: string) => Response> = [
      () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html; charset=utf-8' } }),
      () => new Response('', { status: 404 }),
      () => { throw new TypeError('Failed to fetch'); },
    ];
    for (const answer of answers) {
      const r = await download(musical(), true, answer);
      expect(r.options.songs).toEqual({});
      expect(r.warnings).toEqual([expect.stringMatching(/plays only in Swipe And Play/)]);
    }
  });

  it('switched off, the file is the one without songs, and the checks say so once', async () => {
    expect(SONGS_IN_DOWNLOADS).toBe(false); // on only after the licence of the music model is read (scripts/songs/README.md)
    const p = musical();
    const r = await download(p);
    expect(r.options).not.toHaveProperty('songs');
    expect(r.asked).toEqual([]);
    expect(r.warnings).toEqual([]);

    const said = (q: Project, songsInside?: boolean) => runChecks(q, true, { songsInside }).items.filter((i) => /Swipe And Play/.test(i.title));
    expect(said(p)).toEqual([expect.objectContaining({ kind: 'warn', title: 'The music plays only in Swipe And Play.' })]);
    expect(said(p, true)).toEqual([]);
    expect(said(newProject('Quiet', '2d'))).toEqual([]);
    expect(runChecks(p, true).items.some((i) => i.kind === 'ok' && i.title === 'Works offline, no network calls inside')).toBe(true);
  });

  it('played outside the app, a file asks the network for no song: with its songs inside, without one of them, without any', async () => {
    const p = musical();
    const files = [await download(p), await download(p, true, () => new Response('', { status: 404 }))];
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { asked.push(url); return new Response('', { status: 404 }); });
    const sound = { ctx: { state: 'running', currentTime: 0 }, master: {}, muted: false, output() { return this; } } as unknown as AudioEngine;
    const play = async (options: MusicOptions) => {
      const music = new Music(sound, p, options);
      music.begin('play');
      for (let i = 0; i < 10; i++) music.tick(1 / 60, false);
      await new Promise((r) => setTimeout(r, 20));
    };
    for (const { options } of files) await play(options);
    expect(asked).toEqual([]);
    const { options } = await download(p, true);
    vi.stubGlobal('fetch', async (url: string) => { asked.push(url); return new Response('', { status: 404 }); });
    await play(options);
    expect(asked).toEqual([dataUrl(own)]);
  });

  it('a game without music makes the file it made before', async () => {
    const p = newProject('Quiet', '2d');
    for (const inside of [false, true]) {
      const r = await download(p, inside);
      expect(r.asked).toEqual([]);
      const shipped = projectForExport(p);
      expect(r.html).toBe(assembleHtml(shipped, { runtime: FAKE_RUNTIME, blobs: {}, options: exportOptions(shipped) }));
    }
  });

  it('the size list counts the songs under Sounds when they are in the file, and adds up', () => {
    const p = musical();
    const outside = computeSizes(p, 2_000_000, false);
    expect(outside.segments.some((s) => s.key === 'sounds')).toBe(false);
    const inside = computeSizes(p, 2_000_000, true);
    const songs = inlineBytes(songInfo(own)!.bytes) + inlineBytes(songInfo(other)!.bytes);
    expect(inside.segments.find((s) => s.key === 'sounds')?.bytes).toBe(songs);
    expect(inside.total).toBe(outside.total + songs);
    expect(inside.total).toBe(inside.segments.reduce((n, s) => n + s.bytes, 0));
    p.settings.music = { song: 'no-such-song' };
    p.scenes[0].rules = [];
    expect(computeSizes(p, 2_000_000, true).segments.some((s) => s.key === 'sounds')).toBe(false);
  });

  it('a rule or a button that names a song we do not have is a problem', () => {
    const p = musical();
    p.screens.push({ ...newScreen('Pause'), elements: [{ id: 'b', type: 'button', anchor: 'center', actions: [{ type: 'playMusic', params: { song: own } }, { type: 'playMusic', params: { song: '' } }] }] });
    expect(loadProblems(p)).toEqual([]);
    p.scenes[0].rules[0].then[0].params.song = 'kite-whether';
    p.screens[0].elements[0].actions![0].params.song = 'my-own-song';
    expect(loadProblems(p)).toEqual([expect.stringMatching(/: no song called kite-whether\.$/), 'Pause: a button plays a song that does not exist (my-own-song).']);
  });
});

describe('store package', () => {
  it('zips the Capacitor scaffold with the listed files', () => {
    const p = badmintonProject();
    const zip = buildStorePackage(p, { html: '<!doctype html><title>x</title>', iconPng: new Uint8Array([137, 80, 78, 71]) });
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual(['.gitignore', 'README-STORE.md', 'capacitor.config.json', 'icon.png', 'package.json', 'www/index.html']);
    expect(strFromU8(files['www/index.html'])).toBe('<!doctype html><title>x</title>');
    const cap = JSON.parse(strFromU8(files['capacitor.config.json']));
    expect(cap).toMatchObject({ appId: 'com.mminer.shuttlerush', appName: 'Shuttle Rush', webDir: 'www' });
    const pkg = JSON.parse(strFromU8(files['package.json']));
    expect(Object.keys(pkg.scripts)).toEqual(['cap:add:android', 'cap:add:ios', 'cap:sync', 'cap:open:android', 'cap:open:ios']);
    expect(pkg.devDependencies['@capacitor/cli']).toBe('^6');
    expect(pkg.dependencies['@capacitor/core']).toBe('^6');
    expect(pkg.dependencies['@capacitor/android']).toBe('^6');
    expect(pkg.dependencies['@capacitor/ios']).toBe('^6');
    const readme = strFromU8(files['README-STORE.md']);
    for (const step of ['npm install', 'npx cap add android', 'npx cap sync', 'npx cap open android', 'npx cap add ios', 'npx cap open ios']) expect(readme).toContain(step);
    expect(readme).toContain('fee');
    expect(capacitorConfig(p).appId).toBe(appIdFor('Shuttle Rush'));
    expect(storePackageJson(p).name).toBe('shuttle-rush');
  });

  it('makes store-safe app ids', () => {
    expect(appIdFor('Shuttle Rush')).toBe('com.mminer.shuttlerush');
    expect(appIdFor('2048 clone')).toBe('com.mminer.g2048clone');
    expect(appIdFor('')).toBe('com.mminer.game');
  });

  it('leaves the icon out when there is none', () => {
    const files = unzipSync(buildStorePackage(badmintonProject(), { html: 'x' }));
    expect(files['icon.png']).toBeUndefined();
    expect(strFromU8(files['README-STORE.md'])).toContain('no icon yet');
  });
});

describe('sync files', () => {
  it('names script and asset files stably and round-trips the header', () => {
    const p = badmintonProject();
    const names = scriptFileNames(p);
    expect([...names.values()].map((n) => n.source)).toEqual(['scripts/return-the-shuttle.js', 'scripts/stamina.js', 'scripts/wear-the-chosen-character.js', 'scripts/slow-camera-orbit.js', 'scripts/feed-swing.js', 'scripts/court-view.js']);
    const s = p.scripts[0];
    const text = scriptHeader(s) + s.source;
    expect(scriptIdOf(text)).toBe(s.id);
    expect(stripScriptHeader(text)).toBe(s.source);
    p.assets.push({ id: 'a_1', name: 'hit.mp3', kind: 'audio', source: 'import', mime: 'audio/mpeg', bytes: 1, blobKey: 'k', meta: {}, createdAt: 0 });
    p.assets.push({ id: 'a_2', name: 'hit', kind: 'audio', source: 'import', mime: 'audio/mpeg', bytes: 1, blobKey: 'k2', meta: {}, createdAt: 0 });
    p.assets.push({ id: 'a_3', name: 'Striker', kind: 'character', source: 'library', bytes: 0, meta: {}, createdAt: 0 });
    const an = assetFileNames(p);
    expect(an.get('a_1')).toBe('assets/hit.mp3');
    expect(an.get('a_2')).toBe('assets/hit-2.mp3');
    expect(an.has('a_3')).toBe(false);
  });

  it('applies edited script files back by id', () => {
    const p = badmintonProject();
    const s = p.scripts[1];
    const edited = scriptHeader(s) + 'behaviour("Stamina", { update(me, game) { me.speedScale = 0.5; } });\n';
    const changed = applyScriptFiles(p, [{ path: 'scripts/stamina.js', text: edited }, { path: 'scripts/unknown.js', text: '// no header\nbehaviour("x", {})' }]);
    expect(changed).toEqual(['Stamina']);
    expect(p.scripts[1].source).toContain('me.speedScale = 0.5');
    expect(applyScriptFiles(p, [{ path: 'scripts/stamina.js', text: edited }])).toEqual([]);
  });
});
