// The game's side of the page: everything real happens in shell.js (window.SapShell), which also runs before Unity does.
mergeInto(LibraryManager.library, {
  SapPoll: function (buf, max) { return window.SapShell.poll(HEAPF32, buf >> 2, max); },
  SapAges: function (buf, max) { window.SapShell.ages(HEAPF32, buf >> 2, max); },
  SapSongNow: function () { return window.SapShell.songNow(); },
  SapSongAt: function (id, when, vol, pitch, bus, pan) { window.SapShell.songAt(id, when, vol, pitch, bus, pan); },
  SapSongBus: function (bus, vol, secs) { window.SapShell.songBus(bus, vol, secs); },
  SapSongCut: function () { window.SapShell.songCut(); },
  SapReady: function (drag) { window.SapShell.ready(!!drag, Module); },
  SapIdle: function () { window.SapShell.idle(); },
  SapScore: function (n) { window.SapShell.score(n); },
  SapOver: function (n) { window.SapShell.over(n); },
  SapFirstFrame: function () { window.SapShell.firstFrame(); },
  SapSafeTop: function () { return window.SapShell.safeTop(); },
  SapSndLoad: function (id, data, len, rate, loop) { window.SapShell.sndLoad(id, HEAPF32.slice(data >> 2, (data >> 2) + len), rate, !!loop); },
  SapSndPlay: function (id, vol, pitch, pan) { window.SapShell.sndPlay(id, vol, pitch, pan); },
  SapSndLoop: function (id, vol, pitch) { window.SapShell.sndLoop(id, vol, pitch); },
  SapSndFade: function (id, vol, pitch, secs) { window.SapShell.sndFade(id, vol, pitch, secs); },
});
