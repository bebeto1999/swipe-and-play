import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FIXTURES_DIR, TOO_BIG_ZIP } from './fixtures';
import { engineOf, idFrom, readBuild } from './input';
import { writeZip } from './zip';

const made: string[] = [];
function folder(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'sap-input-'));
  made.push(dir);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
  return dir;
}
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('what the checker was given', () => {
  it('an HTML5 build folder, with its SDK version', () => {
    const build = readBuild(join(FIXTURES_DIR, 'good'));
    expect(build).toMatchObject({ kind: 'html5', from: 'folder', files: 4, sdk: '1.0.0' });
  });

  it('a zip, unpacked into a temp folder and entered when it wraps one folder; disposed after', () => {
    const build = readBuild(TOO_BIG_ZIP);
    expect(build.kind).toBe('html5');
    if (build.kind !== 'html5') return;
    expect(build.from).toBe('zip');
    expect(build.dir.replace(/\\/g, '/')).toMatch(/\/too-big$/);
    build.dispose();
  });

  it('a zip that climbs out is refused, not unpacked', () => {
    const dir = folder({});
    const zip = join(dir, 'evil.zip');
    const bytes = Uint8Array.from(writeZip([{ name: 'index.html', data: new TextEncoder().encode('x') }]));
    // Rename the entry to "../x.html" in both headers (same length as "index.html": 10 bytes).
    const name = new TextEncoder().encode('../xx.html');
    bytes.set(name, 30);
    bytes.set(name, bytes.length - 22 - 46 - 10 + 46);
    writeFileSync(zip, bytes);
    expect(readBuild(zip)).toMatchObject({ kind: 'unknown', reason: expect.stringContaining('unsafe path') });
  });

  it('native games get the export-to-web guidance', () => {
    expect(readBuild(join(FIXTURES_DIR, 'native'))).toMatchObject({ kind: 'native', what: 'windows', evidence: 'MyGame.exe' });
    const apk = join(folder({ 'game.apk': 'PK' }), 'game.apk');
    expect(readBuild(apk)).toMatchObject({ kind: 'native', what: 'android', guidance: expect.stringContaining('Export it to the web first') });
    expect(readBuild(folder({ 'Assets/Scenes/Main.unity': 'x', 'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 6000.0' }))).toMatchObject({ kind: 'native', what: 'unity-project' });
    expect(readBuild(folder({ 'project.godot': '[application]' }))).toMatchObject({ kind: 'native', what: 'godot-project' });
    expect(readBuild(folder({ 'Game_Data/data.unity3d': 'x', 'UnityPlayer.dll': 'MZ' }))).toMatchObject({ kind: 'native', what: 'unity-desktop' });
    expect(readBuild(folder({ 'game.pck': 'GDPC', 'game.x86_64': 'ELF' }))).toMatchObject({ kind: 'native', what: 'linux' });
  });

  it('a web export with an exe beside it is still a web build', () => {
    expect(readBuild(folder({ 'index.html': '<!doctype html>', 'tools/packer.exe': 'MZ' })).kind).toBe('html5');
  });

  it('something else is explained', () => {
    expect(readBuild(folder({ 'game.html': '<!doctype html>' }))).toMatchObject({ kind: 'unknown', reason: expect.stringContaining('index.html') });
    expect(readBuild(folder({}))).toMatchObject({ kind: 'unknown', reason: 'the folder is empty' });
    expect(readBuild(join(tmpdir(), 'no-such-build-here'))).toMatchObject({ kind: 'unknown' });
  });

  it('recognises the engine of a web export', () => {
    expect(engineOf(['index.html', 'Build/game.loader.js', 'Build/game.wasm'], () => '')).toBe('Unity WebGL');
    expect(engineOf(['index.html', 'game.pck', 'game.wasm', 'game.js'], () => '')).toBe('Godot (web export)');
    expect(engineOf(['index.html', 'scripts/c3main.js'], () => '')).toBe('Construct');
    expect(engineOf(['index.html', 'main.js'], () => '<script src="phaser.min.js">')).toBe('Phaser');
    expect(engineOf(['index.html'], () => '')).toBeNull();
  });

  it('makes an id from the name', () => {
    expect(idFrom('C:/x/My Game_v2.zip')).toBe('my-game-v2');
    expect(idFrom('/x/2048/')).toBe('game-2048');
    expect(idFrom('pop-parade')).toBe('pop-parade');
  });
});
