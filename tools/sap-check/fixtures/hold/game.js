// A checker fixture: a hold-to-steer game on the SDK, like a driving game where holding steers. While a
// finger is down the dot slides right; lifting it, or the browser cancelling it (what the game sees when
// the feed takes a vertical swipe), stops it. Vertical moves are never read: passive pointer listeners,
// and the canvas lets vertical pans through to the feed. The run ends by itself after four seconds; the
// preview swings the dot forever. The checker must not tag it handle mode: in a swipe, the browser
// cancels the finger at the first move, and the still finger it compares against is cancelled then too.
(function () {
  'use strict';
  const RUN_SECONDS = 4;
  const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('stage'));
  const ctx = canvas.getContext('2d');
  let mode = null;
  let running = false;
  let over = false;
  let holding = false;
  let x = 0.2;
  let t = 0;
  let last = 0;
  let frame = 0;

  function draw() {
    const w = (canvas.width = canvas.clientWidth);
    const h = (canvas.height = canvas.clientHeight);
    ctx.fillStyle = '#1d2a12';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#9fe870';
    const cx = mode === 'play' ? w * x : w * (0.5 + 0.35 * Math.sin(t * 3));
    ctx.beginPath();
    ctx.arc(cx, h * 0.5, Math.min(w, h) * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }

  function tick(now) {
    if (!running) return;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    t += dt;
    if (mode === 'play' && holding) x = Math.min(0.9, x + dt * 0.5);
    if (mode === 'play' && t >= RUN_SECONDS) {
      running = false;
      over = true;
      draw();
      SAP.over(Math.round(x * 100));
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

  const release = function () {
    holding = false;
  };
  canvas.addEventListener(
    'pointerdown',
    function () {
      if (mode === 'play' && running) holding = true;
    },
    { passive: true },
  );
  canvas.addEventListener('pointerup', release, { passive: true });
  canvas.addEventListener('pointercancel', release, { passive: true });

  SAP.onMode(function (next) {
    mode = next;
    t = 0;
    x = 0.2;
    holding = false;
    over = false;
    run();
  });
  SAP.onPause(function () {
    running = false;
    holding = false;
    cancelAnimationFrame(frame);
  });
  SAP.onResume(function () {
    if (mode && !over) run();
  });
  draw();
  SAP.ready({ needsVerticalInput: false });
})();
