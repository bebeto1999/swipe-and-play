import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { badmintonProject } from '../src/examples/badminton';
import { newProject, newObject } from '../src/core/defaults';
import { assembleHtml, escapeScriptText, exportOptions, jsonForScript, projectForExport } from '../src/export/bundle';
import { runChecks, loadProblems, networkUses } from '../src/export/checks';
import { computeSizes, formatMB, inlineBytes, slugify } from '../src/export/sizes';
import { appIdFor, buildStorePackage, capacitorConfig, storePackageJson } from '../src/export/store-package';
import { applyScriptFiles, assetFileNames, scriptFileNames, scriptHeader, scriptIdOf, stripScriptHeader } from '../src/export/sync';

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
