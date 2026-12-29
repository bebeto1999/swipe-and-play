/*
 * A game's own pictures on iPhones (Swipe And Play, 2026-12-29). Every game runs in a sandboxed frame, an opaque origin, where its own files count as
 * another site's. Chrome gives a game's engine its pictures through fetch; in Safari engines use <img>, and one asked for without CORS may be shown but
 * not drawn with WebGL or read from a canvas ("The operation is insecure"): the game had white squares for pictures. So a picture of the page's own site is
 * asked for with CORS, which this site answers for every file. Pictures from elsewhere, data: and blob: stay as the game asked. Outside a sandbox: nothing.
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
