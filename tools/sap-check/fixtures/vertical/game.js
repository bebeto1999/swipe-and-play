// A checker fixture (step 40): a game that needs vertical drags, like a licensed build that cannot be
// changed. Drag the paddle up and down to keep the ball in play. It claims the gesture (touch-action:
// none, preventDefault on touchmove) and does not declare it (needsVerticalInput stays false): the
// checker must find it, tag it handle mode and NOT fail it.
(function () {
  'use strict';
  const RUN_SECONDS = 4;
  const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('stage'));
  const ctx = canvas.getContext('2d');
  let mode = null;
  let running = false;
  let over = false;
  let t = 0;
  let last = 0;
  let frame = 0;
  let paddle = 0.5; // 0..1 of the height
  let score = 0;

  function draw() {
    const w = (canvas.width = canvas.clientWidth);
    const h = (canvas.height = canvas.clientHeight);
    ctx.fillStyle = '#2a1440';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#43e0ff';
    ctx.fillRect(w * 0.08, h * paddle - h * 0.08, w * 0.05, h * 0.16);
    ctx.fillStyle = '#ffe66d';
    ctx.beginPath();
    ctx.arc(w * (0.5 + 0.3 * Math.sin(t * 2)), h * (0.5 + 0.3 * Math.cos(t * 1.3)), Math.min(w, h) * 0.04, 0, Math.PI * 2);
    ctx.fill();
  }

  function tick(now) {
    if (!running) return;
    t += Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (mode === 'preview') paddle = 0.5 + 0.3 * Math.cos(t * 1.3);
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

  function follow(event) {
    event.preventDefault();
    const touch = event.touches[0];
    if (!touch || mode !== 'play' || !running) return;
    paddle = Math.min(1, Math.max(0, touch.clientY / canvas.clientHeight));
    score += 1;
    SAP.score(score);
  }
  canvas.addEventListener('touchstart', follow, { passive: false });
  canvas.addEventListener('touchmove', follow, { passive: false });

  SAP.onMode(function (next) {
    mode = next;
    t = 0;
    score = 0;
    paddle = 0.5;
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
  draw();
  SAP.ready({ needsVerticalInput: false });
})();
