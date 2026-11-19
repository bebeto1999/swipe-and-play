// A checker fixture (step 40): the good build plus what an ad or analytics script would do: a tracking
// pixel and a beacon to other origins. The game origin's policy blocks both; the checker fails it.
(function () {
  'use strict';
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
    ctx.fillStyle = '#12324a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffd34d';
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
    function () {
      if (mode !== 'play' || !running) return;
      score += 1;
      SAP.score(score);
    },
    { passive: true },
  );

  SAP.onMode(function (next) {
    mode = next;
    t = 0;
    score = 0;
    over = false;
    run();
  });
  SAP.onPause(function () {
    running = false;
    cancelAnimationFrame(frame);
  });
  SAP.onResume(function () {
    if (mode && !over) run();
  });
  const pixel = new Image();
  pixel.src = 'https://tracker.example.com/pixel.gif?game=fixture';
  fetch('https://analytics.example.net/collect', { method: 'POST', body: 'hello' }).catch(function () {});
  draw();
  SAP.ready({ needsVerticalInput: false });
})();
