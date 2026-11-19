import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeZip, type ZipEntry } from './zip';

/**
 * The checker's fixture builds (step 40, `tools/sap-check/fixtures/`): `good`, `external` (a tracking
 * pixel and a beacon to other origins), `autoplay` (a tone before Play), `vertical` (a paddle dragged up
 * and down: handle mode), `native` (a Windows program), (step 41) `wasm` (a module script that streams and
 * compiles a WebAssembly file, as engine web exports do: it passes only under the builds' own policy) as folders, and `too-big.zip`, made here: a game
 * that speaks the raw protocol (no SDK) and loads a 16 MB script of blanks, which deflates to a few KB.
 * `SAP_WRITE_FIXTURES=1 npx vitest run --project sap-check src/fixtures.test.ts` rewrites the zip.
 */
export const FIXTURES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
export const TOO_BIG_ZIP = join(FIXTURES_DIR, 'too-big.zip');
export const PADDING_BYTES = 16 * 1024 * 1024;

const PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>Fixture: too big</title>
    <link rel="stylesheet" href="./style.css" />
  </head>
  <!-- A checker fixture (step 40, too-big.zip): fine in every way but its size (a 16 MB script). It speaks the bridge without the SDK. -->
  <body>
    <canvas id="stage"></canvas>
    <script src="./padding.js"></script>
    <script src="./game.js"></script>
  </body>
</html>
`;

const STYLE = `html, body { height: 100%; margin: 0; overflow: hidden; background: #3a2a10; }
canvas { display: block; width: 100%; height: 100%; touch-action: pan-y pinch-zoom; }
`;

const GAME = `// A checker fixture (step 40): the bridge spoken by hand, without the SDK: sap:ready to the parent with
// '*', host messages taken from the parent window only, first-frame, score, over with its seconds.
(function () {
  'use strict';
  var canvas = document.getElementById('stage');
  var ctx = canvas.getContext('2d');
  var mode = null, running = false, over = false, t = 0, last = 0, frame = 0, score = 0, firstSent = false;
  var post = function (message) { parent.postMessage(message, '*'); };
  function draw() {
    var w = (canvas.width = canvas.clientWidth), h = (canvas.height = canvas.clientHeight);
    ctx.fillStyle = '#3a2a10';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ff8f3f';
    ctx.fillRect(w * (0.4 + 0.3 * Math.sin(t * 2)), h * 0.45, w * 0.2, w * 0.2);
  }
  function tick(now) {
    if (!running) return;
    t += Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    draw();
    if (!firstSent) { firstSent = true; post({ type: 'sap:event', name: 'first-frame', data: { mode: mode } }); }
    if (mode === 'play' && t >= 4) { running = false; over = true; post({ type: 'sap:over', score: score, seconds: Math.round(t * 10) / 10 }); return; }
    frame = requestAnimationFrame(tick);
  }
  function run() { cancelAnimationFrame(frame); running = true; last = performance.now(); frame = requestAnimationFrame(tick); }
  canvas.addEventListener('pointerdown', function () {
    if (mode === 'play' && running) { score += 1; post({ type: 'sap:score', score: score }); }
  }, { passive: true });
  window.addEventListener('message', function (event) {
    if (event.source !== parent || !event.data) return;
    var type = event.data.type;
    if (type === 'sap:mode' || (type === 'sap:restart' && mode)) {
      if (type === 'sap:mode') mode = event.data.mode;
      t = 0; score = 0; over = false; firstSent = false; run();
    } else if (type === 'sap:pause') { running = false; cancelAnimationFrame(frame); }
    else if (type === 'sap:resume' && mode && !over) run();
  });
  draw();
  post({ type: 'sap:ready', needsVerticalInput: false });
})();
`;

/** The too-big build's files, in zip order. */
export function tooBigEntries(): ZipEntry[] {
  const text = (value: string) => new TextEncoder().encode(value);
  const padding = new Uint8Array(PADDING_BYTES).fill(0x20);
  padding.set(text('// padding: a checker fixture that is too big\n'), 0);
  padding[PADDING_BYTES - 1] = 0x0a;
  return [
    { name: 'too-big/index.html', data: text(PAGE) },
    { name: 'too-big/style.css', data: text(STYLE) },
    { name: 'too-big/game.js', data: text(GAME) },
    { name: 'too-big/padding.js', data: padding },
  ];
}

export const tooBigZip = (): Uint8Array => writeZip(tooBigEntries());

export function writeTooBigZip(): void {
  writeFileSync(TOO_BIG_ZIP, tooBigZip());
}

export const readTooBigZip = (): Uint8Array => readFileSync(TOO_BIG_ZIP);
