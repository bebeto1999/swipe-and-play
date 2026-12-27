// Background music for house games (2026-12-27): one looped file beside each game of apps/games/music/tracks.json (seconds: start, from, to).
//   node scripts/game-music.mjs          puts tracks and player under hashed names in apps/games/public/assets/ and names them in each game's page
// A game of our own engine gets the small player apps/games/music/sap-music.js after sap-sdk.js. A Unity game plays the track itself (unity-games/Shell/shell.js:
// data-music, data-loop). The own-engine games named in apps/games/music/effects.json also get the Bright effects (sap-effects.js, one file for all of them).
// apps/games/music/kits/<game>.mp3 and .json: recorded instruments in place of the sounds a Unity game computes (shell.js: data-kit).
// Running it twice changes nothing. Files that a live page may still name are never deleted here.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MUSIC = path.join(ROOT, 'apps', 'games', 'music');
const PUBLIC = path.join(ROOT, 'apps', 'games', 'public');
const VOLUME = 0.35; // the tracks are all at -16 LUFS; the games' effects stay in front

const host = (bytes, name, ext) => {
  const url = `/assets/${name}-${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.${ext}`;
  if (!existsSync(path.join(PUBLIC, url))) writeFileSync(path.join(PUBLIC, url), bytes);
  return url;
};
const player = host(readFileSync(path.join(MUSIC, 'sap-music.js')), 'sap-music', 'js');
const shell = readFileSync(path.join(ROOT, 'unity-games', 'Shell', 'shell.js'));

for (const [id, t] of Object.entries(JSON.parse(readFileSync(path.join(MUSIC, 'tracks.json'), 'utf8')))) {
  const dir = path.join(PUBLIC, 'builds', id);
  const page = path.join(dir, 'index.html');
  const track = host(readFileSync(path.join(MUSIC, 'tracks', `${id}.mp3`)), `music-${id}`, 'mp3');
  let html = readFileSync(page, 'utf8');
  if (html.includes('<div id="load"')) {
    html = html.replace(/ data-(music|loop)="[^"]*"/g, '').replace('<div id="load"', `<div id="load" data-music="${track}" data-loop="${t.start},${t.from},${t.to}"`);
    writeFileSync(path.join(dir, 'shell.js'), shell);
  } else {
    html = html.replace(/<script src="\/assets\/sap-music-[^>]*><\/script>\r?\n?/g, '');
    const sdk = '<script src="sap-sdk.js"></script>';
    if (html.split(sdk).length !== 2) throw new Error(`${id}: no single ${sdk}`);
    html = html.replace(sdk, `${sdk}\n<script src="${player}" data-src="${track}" data-start="${t.start}" data-from="${t.from}" data-to="${t.to}" data-volume="${VOLUME}"></script>`);
  }
  writeFileSync(page, html);
  console.log(id, track);
}

const fx = JSON.parse(readFileSync(path.join(MUSIC, 'effects.json'), 'utf8'));
const fxPlayer = host(readFileSync(path.join(MUSIC, 'sap-effects.js')), 'sap-effects', 'js');
const fxFile = host(readFileSync(path.join(MUSIC, 'effects-bright.mp3')), 'effects-bright', 'mp3');
const at = Object.entries(fx.at).map(([name, [start, length]]) => `${name}:${start}:${length}`).join(',');
for (const id of fx.games) {
  const page = path.join(PUBLIC, 'builds', id, 'index.html');
  const sdk = '<script src="sap-sdk.js"></script>';
  const html = readFileSync(page, 'utf8').replace(/<script src="\/assets\/sap-effects-[^>]*><\/script>\r?\n?/g, '');
  if (html.split(sdk).length !== 2 || !/mminer-runtime/.test(html)) throw new Error(`${id}: not a page of our own engine`);
  writeFileSync(page, html.replace(sdk, `${sdk}\n<script src="${fxPlayer}" data-src="${fxFile}" data-at="${at}"></script>`));
  console.log(id, fxFile);
}

const KITS = path.join(MUSIC, 'kits');
for (const file of existsSync(KITS) ? readdirSync(KITS).filter((name) => name.endsWith('.json')) : []) {
  const id = path.basename(file, '.json');
  const kit = host(readFileSync(path.join(KITS, `${id}.mp3`)), `kit-${id}`, 'mp3');
  const { at: places } = JSON.parse(readFileSync(path.join(KITS, file), 'utf8'));
  const page = path.join(PUBLIC, 'builds', id, 'index.html');
  const html = readFileSync(page, 'utf8').replace(/ data-kit(-at)?="[^"]*"/g, '');
  if (html.split('<div id="load"').length !== 2) throw new Error(`${id}: not a Unity game's page`);
  writeFileSync(page, html.replace('<div id="load"', `<div id="load" data-kit="${kit}" data-kit-at="${places}"`));
  writeFileSync(path.join(PUBLIC, 'builds', id, 'shell.js'), shell);
  console.log(id, kit);
}
