/*
 * A game's own pictures on iPhones (Swipe And Play, 2026-12-29). Every game runs in a sandboxed frame, an opaque origin, where its own files count as
 * another site's. Chrome gives a game's engine its pictures through fetch; in Safari engines use <img>, and one asked for without CORS may be shown but
 * not drawn with WebGL or read from a canvas ("The operation is insecure"): the game had white squares for pictures. So a picture of the page's own site is
 * asked for with CORS, which this site answers for every file. Pictures from elsewhere, data: and blob: stay as the game asked. Outside a sandbox: nothing.
 *
 * And its sound (the same day): Safari lets a page start sound only in a tap, and the tap on Play lands on the app's page, not in the game's. But a message
 * sent inside a tap counts as the tap where it arrives, for `suspend()` alone: it frees a sound context for good, `resume()` does not (WebKit's
 * AudioContext.cpp). So the app sends `sap:wake` as Play is tapped, often before the game has loaded, and this helper frees what the game has made and the first
 * two it will make.
 */
(function () {
  'use strict';
  if (self.origin !== 'null') return;
  var image = HTMLImageElement.prototype, src = Object.getOwnPropertyDescriptor(image, 'src'), set = Element.prototype.setAttribute;
  if (!src || !src.set) return;
  function own(url) { try { return new URL(url, document.baseURI).origin === new URL(document.URL).origin; } catch (_) { return false; } }
  function ask(img, url) { if (img.crossOrigin === null && own(url)) img.crossOrigin = 'anonymous'; }
  Object.defineProperty(image, 'src', { configurable: true, enumerable: src.enumerable, get: src.get, set: function (url) { ask(this, url); src.set.call(this, url); } });
  image.setAttribute = function (name, value) { if (String(name).toLowerCase() === 'src') ask(this, value); set.call(this, name, value); };
})();
(function () {
  'use strict';
  var AC = self.AudioContext || self.webkitAudioContext;
  if (self.origin !== 'null' || !AC || !/^Apple/.test(navigator.vendor || '')) return;
  var proto = AC.prototype, made = [], ready = [];
  function nothing() { /* refused: the next lifted finger asks again */ }
  /* resume() asks for a tap in this very page; suspend() also takes the tap that came with the message, and frees the context for good. */
  function free(it) {
    if (it.ctx.state === 'running' || it.ctx.state === 'closed') return;
    try { proto.suspend.call(it.ctx).catch(nothing); if (!it.asleep) proto.resume.call(it.ctx).catch(nothing); } catch (_) { /* an old Safari */ }
  }
  function all() { made.forEach(free); ready.forEach(free); }
  function Sound(options) {
    var it = ready.length && !(options && options.sampleRate) ? ready.shift() : { ctx: new AC(options), asleep: false }, ctx = it.ctx;
    ctx.suspend = function () { it.asleep = true; return proto.suspend.call(ctx); };
    ctx.resume = function () { it.asleep = false; return proto.resume.call(ctx); };
    made.push(it);
    return ctx;
  }
  Sound.prototype = proto;
  self.AudioContext = Sound;
  if (self.webkitAudioContext) self.webkitAudioContext = Sound;
  /* A tenth of a second of silence, as a WAV file. */
  function hush() { var n = 800, b = new Uint8Array(44 + n), v = new DataView(b.buffer); b.fill(128, 44); [[0, 0x52494646], [8, 0x57415645], [12, 0x666d7420], [36, 0x64617461]].forEach(function (p) { v.setUint32(p[0], p[1]); }); [[4, 36 + n], [16, 16], [24, 8000], [28, 8000], [40, n]].forEach(function (p) { v.setUint32(p[0], p[1], true); }); [[20, 1], [22, 1], [32, 1], [34, 8]].forEach(function (p) { v.setUint16(p[0], p[1], true); }); return new Blob([b], { type: 'audio/wav' }); }
  addEventListener('message', function (e) {
    if (e.source !== parent || !e.data || e.data.type !== 'sap:wake') return;
    try { while (made.length + ready.length < 2) ready.push({ ctx: new AC(), asleep: false }); } catch (_) { /* no more sound to be had */ }
    all();
    /* Safari 27.3 looks only after the message is over. A sound that was started in the tap and has ended gives the page one more second in which it may ask. */
    try { var quiet = new Audio(URL.createObjectURL(hush())); quiet.onended = all; quiet.play().catch(nothing); } catch (_) { /* no media */ }
  });
})();
