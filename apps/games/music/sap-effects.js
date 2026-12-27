/*! The Bright effects for a Swipe And Play house game of our own engine: one small file in place of the engine's computed ones, by the same names.
 * <script src="/assets/sap-effects-<hash>.js" data-src="/assets/effects-bright-<hash>.mp3" data-at="name:start:length,..."></script>, after sap-sdk.js and before the runtime.
 * The file is fetched with the first run, not for a preview, nor with the sound off or the phone's data saver on. Until it is there the engine's own effects play. */
(function () {
  'use strict';
  var me = document.currentScript, SAP = window.SAP, OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!me || !SAP || !OAC || !window.fetch) return;
  var at = {}, buf = null, coming = false, last = {}, step = 0, STEPS = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2];
  me.dataset.at.split(',').forEach(function (s) { var p = s.split(':'); at[p[0]] = [+p[1], +p[2]]; });
  // Another decoder may place an MP3 a few hundredths of a second later: each sound begins where it is first heard.
  function trim(b) {
    var d = b.getChannelData(0), r = b.sampleRate;
    Object.keys(at).forEach(function (k) { var i = Math.max(0, Math.floor((at[k][0] - 0.05) * r)), e = Math.min(d.length, i + Math.floor(0.2 * r)); while (i < e && Math.abs(d[i]) < 0.004) i++; if (i < e) at[k][0] = Math.max(0, i / r - 0.002); });
  }
  function load() {
    var net = navigator.connection; if (buf || coming || SAP.sound === false || (net && net.saveData)) return; coming = true;
    fetch(me.dataset.src).then(function (r) { if (!r.ok) throw new Error('effects ' + r.status); return r.arrayBuffer(); })
      .then(function (raw) { return new Promise(function (ok, no) { new OAC(1, 1, 48000).decodeAudioData(raw, ok, no); }); })
      .then(function (b) { trim(b); buf = b; }).catch(function () { coming = false; });
  }
  function patch() {
    var game = window.mminer && window.mminer.game, audio = game && game.audio; if (!audio || typeof audio.synth !== 'function' || typeof audio.ensure !== 'function') return false;
    var proto = Object.getPrototypeOf(audio), old = proto.synth;
    proto.synth = function (name, volume) {
      if (!buf || !at[name]) return old.apply(this, arguments);
      if (this.muted) return; var ctx = this.ensure(); if (!ctx || !this.master) return;
      var t = ctx.currentTime, gone = t - (last[name] === undefined ? -9 : last[name]); if (gone >= 0 && gone < 0.03) return; last[name] = t; // twenty at once are one, not twenty times as loud
      var src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf; g.gain.value = volume === undefined ? 1 : volume;
      if (name === 'pop') { step = gone < 0.45 ? Math.min(STEPS.length - 1, step + 1) : 0; src.playbackRate.value = STEPS[step]; } // quick pops climb up the notes
      src.connect(g); g.connect(this.master); src.start(0, at[name][0], at[name][1] + 0.01);
    };
    return true;
  }
  var tries = 0, timer = setInterval(function () { if (patch() || ++tries > 300) clearInterval(timer); }, 50);
  SAP.onMode(function (mode) { if (mode === 'play') load(); });
  SAP.onSound(function (on) { if (on && SAP.mode === 'play') load(); });
})();
