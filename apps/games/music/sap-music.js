/*! Background music for a Swipe And Play house game: one looped file beside the game, by the SDK's own messages.
 * <script src="/assets/sap-music-<hash>.js" data-src="/assets/music-<game>-<hash>.mp3" data-start="0" data-from="0" data-to="30" data-volume="0.4"></script>, after sap-sdk.js.
 * Nothing is fetched before a run starts, nor with the sound off or the phone's data saver on. Without the file the game sounds as it always did. */
(function () {
  'use strict';
  var me = document.currentScript, SAP = window.SAP, AC = window.AudioContext || window.webkitAudioContext;
  if (!me || !SAP || !AC || !window.fetch) return;
  var url = me.dataset.src, first = +me.dataset.start || 0, from = +me.dataset.from || 0, to = +me.dataset.to || 0, full = +me.dataset.volume || 0.4;
  var ctx = null, gain = null, src = null, buf = null, raw = null, coming = null, on = SAP.sound !== false, playing = false, held = false;
  function saving() { var c = navigator.connection; return !!(c && c.saveData); }
  function wake() {
    if (!playing) return;
    if (!ctx) { ctx = new AC(); gain = ctx.createGain(); gain.gain.value = 0; gain.connect(ctx.destination); }
    if (!held && on && !document.hidden) { if (ctx.state !== 'running') ctx.resume().catch(function () {}); } else if (ctx.state === 'running') ctx.suspend().catch(function () {});
  }
  function load() {
    if (buf || coming || !on || saving()) return;
    raw = raw || fetch(url).then(function (r) { if (!r.ok) throw new Error('music ' + r.status); return r.arrayBuffer(); });
    var mine = coming = raw.then(function (b) { return new Promise(function (ok, no) { ctx.decodeAudioData(b.slice(0), ok, no); }); });
    mine.then(function (b) { if (coming !== mine) return; coming = null; if (playing) { buf = b; begin(); } }, function () { raw = null; if (coming === mine) coming = null; });
  }
  function level(v, secs) { var t = ctx.currentTime; gain.gain.cancelScheduledValues(t); gain.gain.setTargetAtTime(v, t, secs / 3); }
  function begin() {
    if (!playing || !buf || src || !ctx) return;
    src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = from; src.loopEnd = to || buf.duration; src.connect(gain); src.start(0, first); level(full, 0.8);
  }
  function end(secs) {
    playing = false; if (!src) { return; }
    var s = src; src = null; level(0, secs); try { s.stop(ctx.currentTime + secs * 1.5); } catch (_) { /* it had ended */ }
  }
  SAP.onMode(function (mode) {
    if (mode !== 'play') { end(0.05); if (ctx) ctx.suspend().catch(function () {}); buf = null; coming = null; return; }
    if (src) { try { src.stop(); } catch (_) { /* it had ended */ } src = null; }
    playing = true; held = false; wake(); if (buf) begin(); else load();
  });
  SAP.onPause(function () { held = true; wake(); });
  SAP.onResume(function () { held = false; wake(); });
  SAP.onSound(function (v) { on = v; if (!v && ctx) ctx.suspend().catch(function () {}); wake(); if (v && playing) { if (buf) begin(); else load(); } });
  if (typeof SAP.onReward === 'function') SAP.onReward(function () { playing = true; held = false; wake(); if (buf) begin(); else load(); }); // the same run goes on after a reward
  var over = SAP.over; if (typeof over === 'function') { try { SAP.over = function () { end(0.9); return over.apply(SAP, arguments); }; } catch (_) { /* the music then goes on until the next start */ } }
  document.addEventListener('visibilitychange', wake);
  ['pointerdown', 'pointerup', 'touchend', 'keydown'].forEach(function (n) { window.addEventListener(n, wake, true); });
})();
