/* Ad / portal abstraction for Meldrop.
   Providers: CrazyGames SDK v3, Poki SDK, demo (?ads=demo), or none (default, no ads).
   The game only talks to window.MeldropAds. */
(function (global) {
  'use strict';
  var params = new URLSearchParams(location.search);
  var provider = 'none';
  var onPause = function () {}, onResume = function () {}, onMute = function () {}, gpActive = false;
  var ready = Promise.resolve();
  var loadingOpen = false, cloudReady = false;

  function cg() { return global.CrazyGames && global.CrazyGames.SDK; }

  function detect() {
    if (cg()) return 'crazygames';
    if (global.PokiSDK) return 'poki';
    if (params.get('ads') === 'demo') return 'demo';
    return 'none';
  }

  function demoAd() {
    return new Promise(function (resolve) {
      var el = document.getElementById('adOverlay'), cnt = document.getElementById('adCount');
      var left = 3; el.hidden = false; cnt.textContent = left;
      var t = setInterval(function () {
        left--; cnt.textContent = left;
        if (left <= 0) { clearInterval(t); el.hidden = true; resolve(true); }
      }, 1000);
    });
  }

  function cgCall(fn) { try { if (provider === 'crazygames') return fn(cg()); } catch (e) {} }

  var Ads = {
    init: function (hooks) {
      onPause = hooks.onPause || onPause; onResume = hooks.onResume || onResume; onMute = hooks.onMute || onMute;
      provider = detect();
      if (provider === 'crazygames') {
        ready = Promise.resolve().then(function () { return cg().init(); }).then(function () {
          // on domains other than CrazyGames/localhost the v3 SDK is 'disabled' and every call throws
          if (cg().environment === 'disabled') { provider = 'none'; return; }
          cloudReady = true;
          // portal mute button: read the setting now and follow changes (CrazyGames 'muting audio through SDK')
          try {
            var g = cg().game, apply = function () { try { onMute(!!g.settings.muteAudio); } catch (e) {} };
            apply();
            if (g.addSettingsChangeListener) g.addSettingsChangeListener(apply);
          } catch (e) {}
          cgCall(function (s) { s.game.loadingStart(); loadingOpen = true; });
        }).catch(function () { provider = 'none'; });
      } else if (provider === 'poki') {
        ready = global.PokiSDK.init().then(function () { global.PokiSDK.gameLoadingFinished(); }).catch(function () {});
      }
      return ready;
    },
    provider: function () { return provider; },
    hasRewarded: function () { return true; },   // 'none' grants the reward directly (no ad network yet)
    cloudOn: function () { return provider === 'crazygames' && cloudReady; },
    cloudGet: function (key) { try { return Ads.cloudOn() ? cg().data.getItem(key) : null; } catch (e) { return null; } },
    cloudSet: function (key, val) { try { if (Ads.cloudOn()) cg().data.setItem(key, val); } catch (e) {} },
    loadingDone: function () {
      ready.then(function () { if (loadingOpen) { loadingOpen = false; cgCall(function (s) { s.game.loadingStop(); }); } });
    },
    muted: function () {
      try { return provider === 'crazygames' && !!cg().game.settings.muteAudio; } catch (e) { return false; }
    },
    happy: function () { cgCall(function (s) { s.game.happytime(); }); },
    gameplayStart: function () {
      if (gpActive) return; gpActive = true;
      try {
        if (provider === 'crazygames') cg().game.gameplayStart();
        else if (provider === 'poki') global.PokiSDK.gameplayStart();
      } catch (e) {}
    },
    gameplayStop: function () {
      if (!gpActive) return; gpActive = false;
      try {
        if (provider === 'crazygames') cg().game.gameplayStop();
        else if (provider === 'poki') global.PokiSDK.gameplayStop();
      } catch (e) {}
    },
    showInterstitial: function () {
      return ready.then(function () {
        onPause();
        var p;
        if (provider === 'crazygames') {
          p = new Promise(function (res) {
            try { cg().ad.requestAd('midgame', { adStarted: function () {}, adFinished: res, adError: res }); } catch (e) { res(); }
          });
        } else if (provider === 'poki') {
          p = Promise.resolve(global.PokiSDK.commercialBreak()).catch(function () {});
        } else if (provider === 'demo') {
          p = demoAd();
        } else { p = Promise.resolve(); }
        return p.then(function () { onResume(); });
      });
    },
    /* resolves true when the reward should be granted */
    showRewarded: function () {
      return ready.then(function () {
        onPause();
        var p;
        if (provider === 'crazygames') {
          p = new Promise(function (res) {
            try {
              cg().ad.requestAd('rewarded', {
                adStarted: function () {},
                adFinished: function () { res(true); },
                // Basic Launch has ads disabled and an unfilled request is not the player's fault: grant the (free) revive.
                // Ad-blocker or other failures: no reward.
                adError: function (err) { var c = err && err.code; res(c === 'adsDisabledBasicLaunch' || c === 'unfilled'); }
              });
            } catch (e) { res(false); }
          });
        } else if (provider === 'poki') {
          p = Promise.resolve(global.PokiSDK.rewardedBreak()).then(function (ok) { return !!ok; }).catch(function () { return false; });
        } else if (provider === 'demo') {
          p = demoAd();
        } else { p = Promise.resolve(true); }
        return p.then(function (ok) { onResume(); return ok; });
      });
    }
  };
  global.MeldropAds = Ads;
})(window);
