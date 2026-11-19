// A checker fixture (step 41): the good build's game, loaded the way Unity WebGL and Godot web exports load
// theirs: a MODULE script (a CORS request from the sandboxed page's opaque origin) that streams and compiles
// a WebAssembly module (`add.wasm`, 41 bytes: `add(a, b)`) before it says ready. Every point is added by the
// WebAssembly code. On a game origin without 'wasm-unsafe-eval' or CORS on /builds/* it never says ready.
const { instance } = await WebAssembly.instantiateStreaming(fetch(new URL('./add.wasm', import.meta.url)));
const add = /** @type {(a: number, b: number) => number} */ (instance.exports.add);

const RUN_SECONDS = 4;
const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('stage'));
const ctx = canvas.getContext('2d');
let mode = null;
let running = false;
let over = false;
let t = 0;
let score = 0;
let last = 0;
let frame = 0;

function draw() {
  const w = (canvas.width = canvas.clientWidth);
  const h = (canvas.height = canvas.clientHeight);
  ctx.fillStyle = '#1f3a2a';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#7cf29a';
  ctx.beginPath();
  ctx.arc(w * (0.5 + 0.35 * Math.sin(t * 3)), h * 0.5, Math.min(w, h) * 0.08, 0, Math.PI * 2);
  ctx.fill();
  if (mode === 'play') {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(score), w / 2, 120);
  }
}

function tick(now) {
  if (!running) return;
  t += Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  if (mode === 'play' && t >= RUN_SECONDS) {
    running = false;
    over = true;
    draw();
    SAP.over(score);
    return;
  }
  draw();
  frame = requestAnimationFrame(tick);
}

function run() {
  cancelAnimationFrame(frame);
  running = true;
  last = performance.now();
  frame = requestAnimationFrame(tick);
}

canvas.addEventListener(
  'pointerdown',
  () => {
    if (mode !== 'play' || !running) return;
    score = add(score, 1);
    SAP.score(score);
  },
  { passive: true },
);

SAP.onMode((next) => {
  mode = next;
  t = 0;
  score = 0;
  over = false;
  run();
});
SAP.onPause(() => {
  running = false;
  cancelAnimationFrame(frame);
});
SAP.onResume(() => {
  if (mode && !over) run();
});
draw();
SAP.ready({ needsVerticalInput: false });
