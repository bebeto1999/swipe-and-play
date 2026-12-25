/*
 * The page around a Unity game on Swipe And Play: it starts Unity, hands the feed's messages (through the SDK) and the finger
 * to the game as a queue of small events, plays the sounds the game made, and stops the frame loop while the game is held.
 * Nothing here depends on the game.
 */
(function () {
  'use strict';
  var SAP = window.SAP, canvas = document.getElementById('game'), touch = document.getElementById('touch'), load = document.getElementById('load'), bar = document.getElementById('bar');
  var EV = { preview: 1, play: 2, pause: 3, resume: 4, soundOn: 5, soundOff: 6, down: 10, move: 11, up: 12, cancel: 13 };
  var queue = [], engine = null, held = false, idle = false, t0 = performance.now();

  // ---- files: code and data are gzip files of the build, unpacked here (the host packs neither of them for us)
  var realFetch = window.fetch.bind(window), came = 0, all = Number(load.dataset.bytes) || 7e6;
  window.fetch = function (url, init) {
    if (typeof url !== 'string' || !/(code|data)\.bin$/.test(url)) return realFetch(url, init);
    return realFetch(url, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error(url + ': ' + r.status);
      var counted = r.body.pipeThrough(new TransformStream({ transform: function (part, to) { came += part.byteLength; bar.style.transform = 'translateX(' + (Math.min(1, came / all) * 96 - 100) + '%)'; to.enqueue(part); } }));
      return new Response(counted.pipeThrough(new DecompressionStream('gzip')), { headers: { 'Content-Type': /code/.test(url) ? 'application/wasm' : 'application/octet-stream' } });
    });
  };

  // ---- the frame loop: none while the feed holds the game still, or before its turn once everything is loaded
  function loop() { return engine && (engine.SapLoop || null); }
  function run(on) {
    if (!engine) return;
    if (on && engine.sapStopped) { engine.sapStopped = false; engine.resumeMainLoop && engine.resumeMainLoop(); }
    else if (!on && !engine.sapStopped) { engine.sapStopped = true; engine.pauseMainLoop && engine.pauseMainLoop(); }
  }
  function push(type, x, y) {
    if (!engine && type >= EV.down) return;
    if (type === EV.move && queue.length && queue[queue.length - 1][0] === EV.move) { queue[queue.length - 1] = [type, x, y]; return; }
    if (queue.length < 256) queue.push([type, x || 0, y || 0]);
  }

  // ---- the feed
  SAP.onMode(function (mode) {
    queue.length = 0; held = false; idle = false; finger = null;
    push(mode === 'play' ? EV.play : EV.preview); if (mode === 'play') sound.wake(); else sound.hush(); run(true);
  });
  SAP.onPause(function () { held = true; finger = null; push(EV.pause); sound.hold(true); setTimeout(function () { if (held) run(false); }, 40); });
  SAP.onResume(function () { held = false; push(EV.resume); sound.hold(false); run(true); });
  SAP.onSound(function (on) { sound.on(on); });

  // ---- one finger; positions as on a screen 412 wide, y up from the bottom. Listeners are passive: the browser keeps its swipe.
  var finger = null;
  function at(e, type) { var b = touch.getBoundingClientRect(), k = 412 / (b.width || 1); push(type, (e.clientX - b.left) * k, (b.bottom - e.clientY) * k); }
  var passive = { passive: true };
  touch.addEventListener('pointerdown', function (e) { if (e.button > 0) return; finger = e.pointerId; try { touch.setPointerCapture(e.pointerId); } catch (_) {} at(e, EV.down); if (SAP.mode === 'play') sound.wake(); }, passive);
  touch.addEventListener('pointermove', function (e) { if (e.pointerId === finger) at(e, EV.move); }, passive);
  touch.addEventListener('pointerup', function (e) { if (e.pointerId === finger) { finger = null; at(e, EV.up); } if (SAP.mode === 'play') sound.wake(); }, passive);
  touch.addEventListener('pointercancel', function (e) { if (e.pointerId === finger) { finger = null; at(e, EV.cancel); } }, passive);

  // ---- sound: the game computes its samples, the page plays them; nothing starts before the player pressed Play
  var sound = (function () {
    var ctx = null, master, bufs = {}, loops = {}, wanted = {}, voices = 0, on = SAP.sound, full = Number(load.dataset.volume) || 1;
    function make() {
      if (ctx) return; var C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      ctx = new C({ latencyHint: 'interactive' }); master = ctx.createGain(); master.gain.value = on ? 1 : 0; var c = ctx.createDynamicsCompressor(), out = ctx.createGain(); c.threshold.value = -10; c.ratio.value = 5; c.attack.value = .003; c.release.value = .18; out.gain.value = full; master.connect(c); c.connect(out); out.connect(ctx.destination);
    }
    function start(id, w) {
      var l = loops[id]; if (!ctx || !bufs[id]) return; if (l) l.src.stop();
      var src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = bufs[id].b; src.loop = true; src.playbackRate.value = w.pitch; g.gain.value = 0; g.gain.linearRampToValueAtTime(w.vol, ctx.currentTime + .25); src.connect(g); g.connect(master); src.start(); loops[id] = { src: src, g: g };
    }
    return {
      wake: function () { make(); if (ctx && ctx.state !== 'running' && !held) ctx.resume().catch(function () {}); },
      hold: function (still) { if (!ctx) return; if (still) ctx.suspend().catch(function () {}); else if (SAP.mode === 'play') ctx.resume().catch(function () {}); },
      hush: function () { for (var id in loops) { try { loops[id].src.stop(); } catch (_) {} } loops = {}; wanted = {}; if (ctx) ctx.suspend().catch(function () {}); },
      on: function (v) { on = v; if (ctx) master.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, .03); },
      load: function (id, data, rate) { var b = new AudioBuffer({ length: data.length, numberOfChannels: 1, sampleRate: rate }); b.copyToChannel(data, 0); bufs[id] = { b: b }; if (wanted[id]) start(id, wanted[id]); },
      play: function (id, vol, pitch, pan) {
        if (!ctx || !on || !bufs[id] || ctx.state !== 'running' || voices > 22 || SAP.mode !== 'play') return;
        var src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = bufs[id].b; src.playbackRate.value = pitch; g.gain.value = vol; src.connect(g);
        if (pan && ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(master); } else g.connect(master);
        voices++; src.onended = function () { voices--; }; src.start();
      },
      loop: function (id, vol, pitch) { if (SAP.mode !== 'play') return; make(); wanted[id] = { vol: vol, pitch: pitch }; start(id, wanted[id]); },
      fade: function (id, vol, pitch, secs) { var l = loops[id]; if (wanted[id]) wanted[id] = { vol: vol, pitch: pitch }; if (!l) return; var t = ctx.currentTime; [[l.g.gain, vol], [l.src.playbackRate, pitch]].forEach(function (a) { a[0].cancelScheduledValues(t); a[0].setTargetAtTime(a[1], t, Math.max(.01, secs / 3)); }); }
    };
  })();

  // The feed gives a page 10 seconds to say ready. On a slow connection the page says it before Unity is there: the card keeps
  // its clip (or this page's loading bar, after Play), and the game starts from the queue as soon as it is loaded.
  var told = false;
  function tell() { if (told) return; told = true; SAP.ready({ needsVerticalInput: getComputedStyle(touch).touchAction === 'none', firstFrame: 'manual' }); }
  setTimeout(tell, 5000);

  window.SapShell = {
    poll: function (heap, o, max) { var n = Math.min(max, queue.length); for (var i = 0; i < n; i++) { var e = queue[i]; heap[o + i * 3] = e[0]; heap[o + i * 3 + 1] = e[1]; heap[o + i * 3 + 2] = e[2]; } queue.splice(0, n); return n; },
    ready: function (drag, module) { engine = module; window.SapShell.readyMs = Math.round(performance.now() - t0); load.className = 'done'; tell(); },
    idle: function () { if (SAP.mode === null || held) run(false); },
    score: function (n) { SAP.score(n); },
    over: function (n) { SAP.over(n); },
    firstFrame: function () { requestAnimationFrame(function () { SAP.firstFrame(); }); },
    safeTop: function () { return SAP.safeArea().top * 412 / (touch.clientWidth || 412); },
    sndLoad: sound.load, sndPlay: sound.play, sndLoop: sound.loop, sndFade: sound.fade
  };

  // ---- start
  function fail(e) { console.error(String(e)); load.className = 'done'; }
  if (typeof DecompressionStream === 'undefined') { fail('This game needs a newer browser.'); return; }
  window.createUnityInstance(canvas, {
    dataUrl: 'data.bin', frameworkUrl: 'framework.js', codeUrl: 'code.bin', streamingAssetsUrl: 'StreamingAssets', companyName: 'Shola Games', productName: document.title, productVersion: '1.0',
    devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2), arguments: []
  }, function () {}).catch(fail);
})();
