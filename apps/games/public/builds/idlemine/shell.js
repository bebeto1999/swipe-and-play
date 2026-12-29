/*
 * The page around a Unity game on Swipe And Play: it starts Unity, hands the feed's messages (through the SDK) and the finger
 * to the game as a queue of small events, plays the sounds the game made, and stops the frame loop while the game is held.
 * Nothing here depends on the game.
 */
(function () {
  'use strict';
  var SAP = window.SAP, canvas = document.getElementById('game'), touch = document.getElementById('touch'), load = document.getElementById('load'), bar = document.getElementById('bar');
  var EV = { preview: 1, play: 2, pause: 3, resume: 4, soundOn: 5, soundOff: 6, calm: 7, down: 10, move: 11, up: 12, cancel: 13 };
  var queue = [], ages = [], engine = null, held = false, idle = false, t0 = performance.now();

  // ---- files: code and data are gzip files of the build, unpacked here (the host packs neither of them for us). The live site has both a quarter
  // smaller as well (data-packed-code, data-packed-data: scripts/packed.mjs), which the browser unpacks itself. When one of those does not come as it
  // should, which its first letters show, the gzip file does.
  var realFetch = window.fetch.bind(window), came = 0, all = Number(load.dataset.bytes) || 7e6, here = 0, waits = [];
  function counted(body, of) { return body.pipeThrough(new TransformStream({ transform: function (part, to) { came += part.byteLength / of; bar.style.transform = 'translateX(' + (Math.min(1, came) * 96 - 100) + '%)'; to.enqueue(part); } })); }
  function plain(url) {
    return realFetch(url, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error(url + ': ' + r.status); return { read: counted(r.body, all).pipeThrough(new DecompressionStream('gzip')).getReader() }; });
  }
  function small(url, letters) {
    return realFetch(url, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error(url + ': ' + r.status); var read = counted(r.body, Number(load.dataset.packedBytes) || 2e7).getReader();
      return read.read().then(function (p) { if (p.done || p.value[0] !== letters[0] || p.value[1] !== letters[1]) { read.cancel().catch(function () {}); throw new Error(url + ' came packed'); } return { read: read, first: p.value }; });
    });
  }
  window.fetch = function (url, init) {
    if (typeof url !== 'string' || !/(code|data)[^/]*\.bin$/.test(url)) return realFetch(url, init);
    var code = /code/.test(url), packed = code ? load.dataset.packedCode : load.dataset.packedData;
    return (packed ? small(packed, code ? [0, 97] : [85, 110]).catch(function (e) { console.warn(String(e)); return plain(url); }) : plain(url)).then(function (f) {
      var whole = new ReadableStream({ start: function (to) { if (f.first) to.enqueue(f.first); }, pull: function (to) { return f.read.read().then(function (p) { if (p.done) { to.close(); arrived(1); } else to.enqueue(p.value); }, function (e) { fail(e); to.error(e); }); } });
      return new Response(whole, { headers: { 'Content-Type': code ? 'application/wasm' : 'application/octet-stream' } });
    }).catch(function (e) { fail(e); throw e; });
  };
  // Instruments and music wait until both files are in: beside them they took their share of a slow line, and the game came later. A song does not wait:
  // the games played to one give it 4 seconds once they run, so it has to be there with them.
  function arrived(n) { here += n; if (here >= 2) waits.splice(0).forEach(function (go) { go(); }); }
  function afterFiles(go) { if (here >= 2) go(); else waits.push(go); }

  // ---- the frame loop: none while the feed holds the game still, or before its turn once everything is loaded
  function loop() { return engine && (engine.SapLoop || null); }
  function run(on) {
    if (!engine) return;
    if (on && engine.sapStopped) { engine.sapStopped = false; engine.resumeMainLoop && engine.resumeMainLoop(); }
    else if (!on && !engine.sapStopped) { engine.sapStopped = true; engine.pauseMainLoop && engine.pauseMainLoop(); }
  }
  function push(type, x, y, when) {
    if (!engine && type >= EV.down) return;
    if (type === EV.move && queue.length && queue[queue.length - 1][0] === EV.move) { queue[queue.length - 1] = [type, x, y, when]; return; }
    if (queue.length < 256) queue.push([type, x || 0, y || 0, when || performance.now()]);
  }

  // ---- the feed
  SAP.onMode(function (mode) {
    clock.start(mode === 'play'); queue.length = 0; held = false; idle = false; finger = second = null; song.cut();
    push(EV.calm, window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0); push(mode === 'play' ? EV.play : EV.preview); if (mode === 'play') { sound.wake(); tune.fetch(); sound.record(); } else { sound.hush(); tune.drop(); sound.bare(); } run(true);
  });
  SAP.onPause(function () { held = true; clock.hold(true); finger = second = null; song.cut(); push(EV.pause); sound.hold(true); setTimeout(function () { if (held) run(false); }, 40); });
  SAP.onResume(function () { held = false; clock.hold(false); push(EV.resume); sound.hold(false); run(true); });
  SAP.onSound(function (on) { sound.on(on); if (on) tune.again(); });

  // The seconds of a run: from the moment the game is there (the wait for the download does not count), pauses left out.
  var clock = (function () {
    var since = null, sum = 0, playing = false;
    function go() { if (playing && engine && !held && since === null) since = performance.now(); }
    function stop() { if (since !== null) { sum += performance.now() - since; since = null; } }
    return { start: function (play) { since = null; sum = 0; playing = play; go(); }, hold: function (still) { if (still) stop(); else go(); }, go: go, end: function () { stop(); playing = false; return sum / 1000; } };
  })();

  // ---- one finger; positions as on a screen 412 wide, y up from the bottom. Listeners are passive: the browser keeps its swipe.
  // A second finger comes as the same events, 10 higher (20 to 23): only games that ask for it look at them.
  var finger = null, second = null, mouse = false;
  function at(e, type) { var b = touch.getBoundingClientRect(), k = 412 / (b.width || 1); push(type, (e.clientX - b.left) * k, (b.bottom - e.clientY) * k, Math.min(performance.now(), e.timeStamp || 1e15)); }
  var passive = { passive: true };
  touch.addEventListener('pointerdown', function (e) { if (e.button > 0) return; var two = finger !== null && finger !== e.pointerId; if (two && second !== null) return; if (two) second = e.pointerId; else { finger = e.pointerId; mouse = e.pointerType === 'mouse'; } try { touch.setPointerCapture(e.pointerId); } catch (_) {} at(e, EV.down + (two ? 10 : 0)); if (SAP.mode === 'play') sound.wake(); }, passive);
  touch.addEventListener('pointermove', function (e) { if (e.pointerId === finger) at(e, EV.move); else if (e.pointerId === second) at(e, EV.move + 10); }, passive);
  touch.addEventListener('pointerup', function (e) { if (e.pointerId === finger) { finger = null; at(e, EV.up); } else if (e.pointerId === second) { second = null; at(e, EV.up + 10); } if (SAP.mode === 'play') sound.wake(); }, passive);
  ['touchend', 'click'].forEach(function (name) { touch.addEventListener(name, function () { if (SAP.mode === 'play') sound.wake(); }, passive); }); // iPhones: the moment they let sound start
  touch.addEventListener('pointercancel', function (e) { if (e.pointerId === finger) { finger = null; at(e, EV.cancel); } else if (e.pointerId === second) { second = null; at(e, EV.cancel + 10); } }, passive);

  // ---- sound: the game computes its samples, the page plays them; nothing starts before the player pressed Play
  var sound = (function () {
    var ctx = null, master, bufs = {}, loops = {}, wanted = {}, voices = 0, on = SAP.sound, full = Number(load.dataset.volume) || 1;
    function make() {
      if (ctx) return; var C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      ctx = new C({ latencyHint: 'interactive' }); master = ctx.createGain(); master.gain.value = on ? 1 : 0; var c = ctx.createDynamicsCompressor(), out = ctx.createGain(); c.threshold.value = -10; c.ratio.value = 5; c.attack.value = .003; c.release.value = .18; out.gain.value = full; master.connect(c); c.connect(out); out.connect(ctx.destination);
    }
    function start(id, w) {
      var l = loops[id]; if (!ctx || !bufs[id]) return; if (l) l.src.stop();
      var src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = bufs[id].b; src.loop = true; if (bufs[id].to) { src.loopStart = bufs[id].from; src.loopEnd = bufs[id].to; } src.playbackRate.value = w.pitch; g.gain.value = 0; g.gain.linearRampToValueAtTime(w.vol, ctx.currentTime + .25); src.connect(g); g.connect(master); src.start(0, bufs[id].start || 0); loops[id] = { src: src, g: g };
    }
    // data-kit: recorded instruments in one file (data-kit-at="id:start:length,..." in seconds, the first one a sharp hit), each in place of the sound of
    // that number which the game computes, at the same pitch. It comes right after the game's own files. Without it the computed sounds play.
    var kit = null;
    if (load.dataset.kit && (window.OfflineAudioContext || window.webkitOfflineAudioContext)) afterFiles(function () { realFetch(load.dataset.kit, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('kit ' + r.status); return r.arrayBuffer(); })
      .then(function (raw) { return new Promise(function (ok, no) { new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 48000).decodeAudioData(raw, ok, no); }); })
      .then(function (b) {
        var d = b.getChannelData(0), r = b.sampleRate, all = load.dataset.kitAt.split(',').map(function (s) { return s.split(':').map(Number); });
        var from = Math.floor((all[0][1] - .06) * r), i = from; while (i < from + .2 * r && Math.abs(d[i]) < .02) i++; var late = i < from + .2 * r ? i - Math.round(all[0][1] * r) : 0; // another decoder may start an MP3 later
        kit = {}; all.forEach(function (k) { var n = Math.round(k[2] * r), s = Math.max(0, Math.round(k[1] * r) + late), one = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: r }); one.copyToChannel(d.subarray(s, s + n), 0); kit[k[0]] = { b: one }; if (bufs[k[0]]) bufs[k[0]] = kit[k[0]]; });
      }).catch(function (e) { console.warn('The instruments did not come: ' + e); }); });
    // data-music: a recorded track beside the game (data-loop="start,from,to" in seconds). It takes the place of the loop the game computes (id 0), about as loud
    // as that one, so volume, speed, pause and mute go on as the game asks. Fetched with a run, never for a preview, with the sound off or the phone's data saver on.
    // Without it, or until it is there, the computed loop plays.
    var own = null, file = null, coming = null, raw = null, music = load.dataset.music, at = (load.dataset.loop || '').split(',').map(Number);
    function power(b, from, to) { var d = b.getChannelData(0), s = 0, n = 0; for (var i = Math.floor(from * b.sampleRate), e = Math.min(d.length, Math.floor(to * b.sampleRate)); i < e; i += 3) { s += d[i] * d[i]; n++; } return Math.sqrt(s / Math.max(1, n)); }
    function swap() {
      if (!own || !file) return; var a = power(own.b, 0, own.b.duration), z = power(file, at[1], at[2]), top = 0, d0 = file.getChannelData(0); for (var q = 0; q < d0.length; q += 2) top = Math.max(top, Math.abs(d0[q]));
      var k = z > 0 ? Math.min(2.2 / Math.max(.1, top), 1.35 * a / z) : 1;
      if (!(k > 0)) return; for (var c = 0; c < file.numberOfChannels; c++) { var d = file.getChannelData(c); for (var i = 0; i < d.length; i++) d[i] *= k; }
      bufs[0] = { b: file, start: at[0], from: at[1], to: at[2] }; file = null; if (wanted[0]) start(0, wanted[0]);
    }
    function record() {
      var net = navigator.connection; if (here < 2 || !music || !on || coming || !ctx || (bufs[0] && bufs[0].to) || (net && net.saveData)) return;
      raw = raw || realFetch(music, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('music ' + r.status); return r.arrayBuffer(); });
      var me = coming = raw.then(function (b) { return new Promise(function (ok, no) { ctx.decodeAudioData(b.slice(0), ok, no); }); })
        .then(function (b) { if (coming !== me) return; coming = null; file = b; swap(); }, function () { raw = null; if (coming === me) coming = null; });
    }
    return {
      record: record, bare: function () { coming = null; file = null; if (own) bufs[0] = own; },
      wake: function () { make(); if (ctx && ctx.state !== 'running' && !held && !document.hidden) ctx.resume().catch(function () {}); },
      hold: function (still) { if (!ctx) return; if (still) ctx.suspend().catch(function () {}); else if (SAP.mode === 'play' && !document.hidden) ctx.resume().catch(function () {}); },
      get: function (id) { return bufs[id] && bufs[id].b; },
      graph: function () { return { ctx: ctx, master: master }; },
      hush: function () { for (var id in loops) { try { loops[id].src.stop(); } catch (_) {} } loops = {}; wanted = {}; if (ctx) ctx.suspend().catch(function () {}); },
      on: function (v) { on = v; if (v && SAP.mode === 'play') record(); if (ctx) master.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, .03); },
      load: function (id, data, rate) { var b = new AudioBuffer({ length: data.length, numberOfChannels: 1, sampleRate: rate }); b.copyToChannel(data, 0); bufs[id] = { b: b }; if (id === 0) { own = bufs[0]; if (file) swap(); } if (kit && kit[id]) bufs[id] = kit[id]; if (wanted[id]) start(id, wanted[id]); },
      play: function (id, vol, pitch, pan) {
        if (!ctx || !on || !bufs[id] || ctx.state !== 'running' || voices > 22 || SAP.mode !== 'play') return;
        var src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = bufs[id].b; src.playbackRate.value = pitch; g.gain.value = vol; src.connect(g);
        if (pan && ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(master); } else g.connect(master);
        voices++; src.onended = function () { voices--; }; src.start();
      },
      loop: function (id, vol, pitch) { if (SAP.mode !== 'play') return; make(); wanted[id] = { vol: vol, pitch: pitch }; start(id, wanted[id]); },
      fade: function (id, vol, pitch, secs) { var l = loops[id]; if (wanted[id]) wanted[id] = { vol: vol, pitch: pitch };
        // hush() forgets the loops when the card goes back to its preview, and a game starts its own only once: the first word about one in the next run
        // brings it back. Not the music (id 0), which the game starts with every run, and not while it is held, muted or a preview.
        if (!l) { if (id && vol > 0 && ctx && on && !held && bufs[id] && SAP.mode === 'play') { wanted[id] = { vol: vol, pitch: pitch }; start(id, wanted[id]); } return; }
        var t = ctx.currentTime; [[l.g.gain, vol], [l.src.playbackRate, pitch]].forEach(function (a) { a[0].cancelScheduledValues(t); a[0].setTargetAtTime(a[1], t, Math.max(.01, secs / 3)); }); }
    };
  })();

  // ---- recorded songs in files of their own (data-songs="name:url,name:url" in index.html, or data-song for a single one; most games have none). The first is
  // fetched when a run begins, the others when the game asks for them (want), one at a time; never for a preview, and not with the sound off or the phone's data
  // saver on. state(i): 0 none for now, 1 on its way, 2 ready, 3 it did not come. Unpacked a song is 9 to 15 MB: only the last one asked for and those that
  // still sound are kept, of the others the small file.
  var tune = (function () {
    var files = (load.dataset.songs ? load.dataset.songs.split(',').map(function (s) { return s.slice(s.indexOf(':') + 1); }) : load.dataset.song ? [load.dataset.song] : []).map(function (url) { return { url: url, raw: null, buf: null, state: 0, tried: 0 }; }), turn = 0, wish = [];
    function saving() { var c = navigator.connection; return !!(c && c.saveData); }
    function get(f) {
      var me = turn, ctx = sound.graph().ctx; if (f.buf) { f.state = 2; return; } if (f.state === 1 || !SAP.sound || !ctx || (saving() && !f.raw) || (f.state === 3 && performance.now() - f.tried < 3000)) return; f.state = 1; f.tried = performance.now();
      f.raw = f.raw || realFetch(f.url, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); });
      f.raw.then(function (raw) { return new Promise(function (yes, no) { ctx.decodeAudioData(raw.slice(0), yes, no); }); })
        .then(function (b) { if (me === turn && wish.indexOf(f) >= 0) { f.buf = b; f.state = 2; } }, function (e) { console.warn('The song did not come: ' + e); f.raw = null; if (me === turn) { f.state = 3; f.tried = performance.now(); } });
    }
    return {
      state: function (i) { var f = files[i || 0]; return !f || SAP.mode !== 'play' ? 0 : i === undefined && f.state === 3 ? 0 : f.state; },
      get: function (i) { return files[i || 0] && files[i || 0].buf; },
      want: function (i) { var f = files[i]; if (!f || SAP.mode !== 'play') return; if (wish[wish.length - 1] !== f) { wish = wish.filter(function (g) { return g !== f && song.uses(files.indexOf(g)); }).concat(f); files.forEach(function (g) { if (wish.indexOf(g) < 0) { g.buf = null; g.state = g.state === 3 ? 3 : 0; } }); } get(f); },
      fetch: function () { turn++; files.forEach(function (f) { f.state = f.buf ? 2 : 0; f.tried = -1e9; }); if (files[0]) { wish = [files[0]]; get(files[0]); } },
      again: function () { if (SAP.mode === 'play') wish.forEach(get); }, // the sound was switched on in the middle of a run
      drop: function () { turn++; wish = []; files.forEach(function (f) { f.buf = null; f.state = 0; }); }
    };
  })();

  afterFiles(function () { if (SAP.mode === 'play') sound.record(); }); // Play was tapped while the files still came

  // ---- a song on the audio clock, for games that are played to the beat. now() is the time of the song that is HEARD at this moment (the
  // context's time less the way to the loudspeaker), smoothed, because a context counts in jumps; a note given to at() for the time t is heard when
  // now() says t. While no sound runs (blocked, or still starting) the time simply goes on, and the sound joins it without a jump.
  var song = (function () {
    var s = 0, off = 0, last = 0, seen = -1, seenAt = 0, moving = false, buses = {}, played = [], wants = [];
    function now() { var t = tick(); if (wants.length) follow(); return t; }
    function tick() {
      var ctx = sound.graph().ctx, t = performance.now(), dt = Math.min(1, (t - last) / 1000); last = t; if (held) return s;
      var c = ctx && ctx.state === 'running' ? ctx.currentTime : -1; if (c !== seen) { if (c > 0 && seen > 0 && c > seen) { if (!moving) { moving = true; s += Math.min(dt, .1); off = c - way(ctx) - s; seen = c; seenAt = t; return s; } } seen = c; seenAt = t; }
      if (c <= 0 || t - seenAt > 200) moving = false;
      if (!moving) { s += Math.min(dt, .1); return s; }
      var to = c - way(ctx) - off + (t - seenAt) / 1000, guess = s + dt, miss = to - guess;
      s = Math.abs(miss) > .3 ? to : Math.max(s + dt * .5, guess + miss * (1 - Math.exp(-dt * 4))); return s;
    }
    function way(ctx) { var l = ctx.outputLatency; return l > 0 && l < 1 ? l : (ctx.baseLatency || 0) + .02; }
    function bus(n) { var g = sound.graph(); if (!n) return g.master; if (!buses[n]) { buses[n] = g.ctx.createGain(); buses[n].connect(g.master); if (n === 1 && load.dataset.kit) echo(g, buses[n]); } return buses[n]; }
    // with recorded instruments (data-kit) the melody, bus 1, rings on a little: two soft echoes, each darker
    function echo(g, from) { var d = g.ctx.createDelay(1), low = g.ctx.createBiquadFilter(), again = g.ctx.createGain(), out = g.ctx.createGain(); d.delayTime.value = .27; low.type = 'lowpass'; low.frequency.value = 2200; again.gain.value = .28; out.gain.value = .2; from.connect(d); d.connect(low); low.connect(out); out.connect(g.master); low.connect(again); again.connect(d); }
    // Recorded songs: every want says which second of which file is heard at which time of the clock, and maybe until when. It is started shortly before its time
    // or, late, from inside, and started again when the clock was put anew (the sound had stopped by itself for a while). Two may sound at once: one fades under the next.
    function follow() {
      var ctx = sound.graph().ctx; if (!moving || held || SAP.mode !== 'play') return;
      wants = wants.filter(function (w) {
        if (w.line && Math.abs(w.line.off - off) < .008) return true; var b = tune.get(w.i); if (!b) return true;
        var from = Math.max(0, w.from), c = w.at + off + from - w.from, now = ctx.currentTime + .01, late = now - c; if (late < -3) return true; hush(w); if (late > 0) { from += late; c = now; }
        if (from >= b.duration || (w.until !== null && c >= w.until + off + w.fade)) return false;
        var src = ctx.createBufferSource(), g = ctx.createGain(), me = { src: src, g: g, off: off, c: c, from: from }; src.buffer = b; src.connect(g); g.connect(bus(w.bus));
        if (from > 0) { g.gain.setValueAtTime(0, c); g.gain.linearRampToValueAtTime(w.vol, c + .015); } else g.gain.setValueAtTime(w.vol, c);
        src.onended = function () { if (w.line === me) { w.line = null; wants = wants.filter(function (x) { return x !== w; }); } }; src.start(c, from); w.line = me; if (w.until !== null) out(w); return true;
      });
    }
    /** From w.until on it fades for w.fade seconds and is over. */
    function out(w) { var g = w.line.g.gain, t = Math.max(w.until + off, w.line.c + .016, sound.graph().ctx.currentTime); g.setValueAtTime(w.vol, t); g.linearRampToValueAtTime(0, t + w.fade); w.line.src.stop(t + w.fade + .02); }
    function hush(w) { var ctx = sound.graph().ctx, x = w.line; w.line = null; if (x) try { x.g.gain.cancelScheduledValues(0); x.g.gain.setTargetAtTime(0, ctx.currentTime, .012); x.src.stop(ctx.currentTime + .06); } catch (_) {} }
    function silence() { wants.forEach(hush); wants = []; }
    return {
      now: now,
      track: function (at, from, vol, n) { silence(); wants = [{ i: 0, at: at, from: from, vol: vol, bus: n, until: null, fade: 0 }]; follow(); },
      add: function (i, at, from, vol) { wants.push({ i: i, at: at, from: from, vol: vol, bus: 0, until: null, fade: 0 }); follow(); },
      end: function (at, fade) { var w = wants[wants.length - 1]; if (!w || w.until !== null) return; w.until = at; w.fade = Math.max(.01, fade); if (w.line) out(w); }, // the last one added ends then
      uses: function (i) { return wants.some(function (w) { return w.i === i; }); },
      line: function () { for (var i = wants.length - 1; i >= 0; i--) if (wants[i].line) return wants[i].line; return null; }, wants: function () { return wants; },
      // while the clock does not run yet (the first frame after a pause) at() refuses every note: a lag of -1 tells the game to keep them
      lag: function () { var ctx = sound.graph().ctx; return !ctx ? 0 : moving ? way(ctx) : -1; },
      at: function (id, t, vol, pitch, n, pan) {
        var ctx = sound.graph().ctx, b = sound.get(id); if (!moving || !b || SAP.mode !== 'play' || held || played.length > 120) return; var c = t + off; if (c < ctx.currentTime - .06) return;
        var src = ctx.createBufferSource(), g = ctx.createGain(), me = { src: src, g: g }; src.buffer = b; src.playbackRate.value = pitch; g.gain.value = vol; src.connect(g);
        if (pan && ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(bus(n)); } else g.connect(bus(n));
        played.push(me); src.onended = function () { played = played.filter(function (x) { return x !== me; }); }; src.start(Math.max(c, ctx.currentTime));
      },
      bus: function (n, vol, secs) { var ctx = sound.graph().ctx; if (ctx) bus(n).gain.setTargetAtTime(vol, ctx.currentTime, Math.max(.005, secs / 3)); },
      cut: function () { var ctx = sound.graph().ctx; silence(); played.forEach(function (x) { try { x.g.gain.setTargetAtTime(0, ctx.currentTime, .012); x.src.stop(ctx.currentTime + .06); } catch (_) {} }); played = []; moving = false; seen = -1; }
    };
  })();

  // The phone was locked or another app is in front: the feed pauses a run, but not a game over with its music still on.
  document.addEventListener('visibilitychange', function () { if (document.hidden) sound.hold(true); else if (!held) sound.hold(false); });

  // The clip of a run ("Share my run", packages/mminer/src/play/keep-clip.ts) copies the picture right after each of Unity's
  // frames, before the browser clears it, and takes the sound here: the page offers both the way the feed's own engine does.
  var frameEnd = [];
  window.mminer = { game: { canvas: canvas,
    app: { on: function (name, f) { if (name === 'frameend') frameEnd.push(f); }, off: function (name, f) { frameEnd = frameEnd.filter(function (g) { return g !== f; }); } },
    audio: { get ctx() { return sound.graph().ctx; }, get master() { return sound.graph().master; } } } };
  function drawn() { for (var i = 0; i < frameEnd.length; i++) frameEnd[i](); }

  // The feed gives a page 10 seconds to say ready. On a slow connection the page says it before Unity is there: the card keeps
  // its clip (or this page's loading bar, after Play), and the game starts from the queue as soon as it is loaded.
  var told = false, failed = false, lost = false;
  function tell() { if (told) return; told = true; SAP.ready({ needsVerticalInput: getComputedStyle(touch).touchAction === 'none', firstFrame: 'manual' }); }
  // First it says that its files are still coming, and later that they are there: until then the feed starts no second game beside this one.
  var early = false, waiting = setTimeout(function () { if (told) return; early = true; SAP.event('files', { coming: true }); tell(); }, 5000);

  window.SapShell = {
    poll: function (heap, o, max) { var n = Math.min(max, queue.length), t = performance.now(); ages.length = n; for (var i = 0; i < n; i++) { var e = queue[i]; ages[i] = Math.max(0, (t - e[3]) / 1000); heap[o + i * 3] = e[0]; heap[o + i * 3 + 1] = e[1]; heap[o + i * 3 + 2] = e[2]; } queue.splice(0, n); return n; },
    ages: function (heap, o, max) { for (var i = 0; i < Math.min(max, ages.length); i++) heap[o + i] = ages[i]; }, // how long ago, in seconds, each of the events just taken happened
    ready: function (drag, module) { engine = module; arrived(2); window.SapShell.readyMs = Math.round(performance.now() - t0); load.className = 'done'; clock.go(); if (lost) return; if (failed) { failed = told = false; } tell(); if (early) { early = false; SAP.event('files', { coming: false }); } }, // after a broken download Unity tries once more by itself: when that works, the feed's error goes
    idle: function () { if (SAP.mode === null || held) run(false); },
    score: function (n) { SAP.score(n); },
    over: function (n) { SAP.over(n, { seconds: clock.end() }); },
    firstFrame: function () { requestAnimationFrame(function () { SAP.firstFrame(); }); },
    mouse: function () { return mouse ? 1 : 0; }, // a mouse hides nothing of the picture, a finger does
    safeTop: function () { return SAP.safeArea().top * 412 / (touch.clientWidth || 412); },
    sndLoad: sound.load, sndPlay: sound.play, sndLoop: sound.loop, sndFade: sound.fade,
    songNow: song.now, songAt: song.at, songBus: song.bus, songCut: song.cut, songLag: song.lag, songFile: tune.state, songWant: tune.want, songTrack: song.track, songAdd: song.add, songEnd: song.end, songLine: song.line, songWants: song.wants
  };

  // ---- start
  // A game that cannot start says so, and never says ready after it: the feed shows its error, not an empty game.
  function fail(e) { if (engine) { console.error(String(e)); return; } console.error(String(e)); clearTimeout(waiting); told = failed = true; load.className = 'done'; SAP.event('load-error', { message: String(e).slice(0, 200) }); }
  // The phone can take the picture away for good (its graphics memory ran out, or hours behind another app). Our own engine draws all of it again;
  // Unity cannot: the card stayed blank with the run still on. So the feed says that the game is not there, and its Try again brings a fresh page.
  canvas.addEventListener('webglcontextlost', function () { if (lost) return; lost = told = failed = true; clearTimeout(waiting); run(false); song.cut(); sound.hush(); load.className = 'done'; SAP.event('load-error', { message: 'The picture was lost.' }); });
  // Unity keeps a broken download to itself, so the downloads above say it; a script file that does not come says it here.
  window.addEventListener('error', function (e) { if (!engine && !/sap-keep/.test((e.target && e.target.src) || e.filename || '')) fail(e.message || 'A file of the game could not be downloaded.'); }, true);
  if (typeof DecompressionStream === 'undefined') { fail('This game needs a newer browser.'); return; }
  if (typeof window.createUnityInstance !== 'function') { fail('The game could not be downloaded.'); return; }
  window.createUnityInstance(canvas, {
    dataUrl: 'data.bin', frameworkUrl: load.dataset.framework || 'framework.js', codeUrl: load.dataset.code || 'code.bin', postMainLoop: drawn, showBanner: function (text, type) { if (type === 'error') fail(text); }, streamingAssetsUrl: 'StreamingAssets', companyName: 'Shola Games', productName: document.title, productVersion: '1.0',
    devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2), arguments: []
  }, function () {}).catch(fail);
})();
