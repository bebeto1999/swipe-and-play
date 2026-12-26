// node Shell/pack.mjs <Game> <out folder> : Unity's web output -> a Swipe And Play build (gzip files, the page, the SDK, the manifest)
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), [game, out, sdk] = process.argv.slice(2);
const src = path.join(here, '..', 'Builds', game, 'Build'), m = JSON.parse(fs.readFileSync(path.join(here, game + '.json'), 'utf8'));
const f = (end) => { const n = fs.readdirSync(src).find((x) => x.endsWith(end)); if (!n) throw new Error('no ' + end + ' in ' + src); return fs.readFileSync(path.join(src, n)); };
fs.mkdirSync(out, { recursive: true }); const put = (n, d) => { fs.writeFileSync(path.join(out, n), d); return [n, d.length]; };
const gz = (d) => zlib.gzipSync(d, { level: 9, memLevel: 9 }); const text = (n) => fs.readFileSync(path.join(here, n), 'utf8');
const fill = (s) => s.replaceAll('__TITLE__', m.manifest.title).replaceAll('__BG__', m.background).replaceAll('__VOLUME__', m.volume ?? 1).replaceAll('__TOUCH__', m.manifest.needsVerticalInput ? 'none' : 'pan-y');
const code = f('.wasm'), data = f('.data'), packed = { code: gz(code), data: gz(data) };
const list = [put('index.html', fill(text('index.html')).replace('__BYTES__', packed.code.length + packed.data.length).replace('<div id="load"', m.song ? '<div id="load" data-song="song.mp3"' : '<div id="load"')), put('game.css', fill(text('game.css'))), put('shell.js', text('shell.js')), put('sap-sdk.js', fs.readFileSync(sdk)), put('loader.js', f('.loader.js')), put('framework.js', f('.framework.js')), put('code.bin', packed.code), put('data.bin', packed.data), put('swipeandplay.json', JSON.stringify(m.manifest, null, 2) + '\n')];
if (m.song) list.push(put('song.mp3', fs.readFileSync(path.join(here, m.song)))); const kb = (n) => (n / 1024).toFixed(0).padStart(6) + ' KB'; for (const [n, s] of list) console.log(kb(s), n); console.log(kb(list.reduce((a, b) => a + b[1], 0)), 'TOTAL', '(code unpacked' + kb(code.length) + ', data' + kb(data.length) + ')');
