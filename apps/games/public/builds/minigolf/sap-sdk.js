/*! @sap/sdk 1.1.0: the Swipe And Play game SDK (classic script: window.SAP). Developer guide: https://play.sholagames.com/sdk/guide.html One file, no dependencies.
 * Generated from packages/sdk/src/sdk.ts by `npm run sdk`: do not edit. */
(function () {
  'use strict';
  var exports = {};
  /**
   * @sap/sdk: the Swipe And Play game SDK (step 40), the game side of the platform bridge for
   * third-party HTML5 games. One small file, no dependencies; the developer guide is `SDK_GUIDE_URL`
   * (its source in this repo: `docs/sdk.md`).
   *
   * Your game runs in an iframe of the feed, sandboxed with `allow-scripts` alone: its document has an
   * opaque origin ("null"), no storage, no cookies, no popups. It talks to the feed (the host) only by
   * postMessage, flat objects whose `type` starts with `sap:` (the protocol of `@sap/engine` bridge.ts):
   *
   *   game to host: `sap:ready {needsVerticalInput?, rewards?}`, `sap:score {score}`,
   *                 `sap:over {score, seconds, rewards?}`, `sap:event {name, data?}`
   *   host to game: `sap:mode {mode: 'preview' | 'play'}`, `sap:pause`, `sap:resume`, `sap:restart`,
   *                 `sap:sound {on}`, `sap:reward {reward}`
   *
   * The SDK posts to the parent window only (with `'*'` until the host has spoken: a sandboxed page
   * cannot know the feed's origin; then to the host's own origin) and takes messages from the parent
   * window only. It also does three things for you: it sends `sap:event first-frame {mode}` on the
   * first animation frame after each start (the card reveals your game on it), `sap:event finger
   * {down}` on every touch start and end (the feed's swipe settles after the finger lifts), and it keeps
   * the play clock for `sap:over` (seconds played, pauses left out).
   *
   * The same code ships as an ES module (`import { SAP } from '@sap/sdk'`) and as one classic script
   * (`bundle/sap-sdk.js`, `<script src="sap-sdk.js"></script>`, `window.SAP`), served from your own build:
   * the game origin's Content-Security-Policy allows scripts from that origin only.
   */
  var _a;
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.SAP = exports.SDK_LISTENER_MARK = exports.SAFE_AREA_TOP_PX = exports.SDK_HOST_TYPES = exports.REWARD_KINDS = exports.SDK_GUIDE_URL = exports.SDK_VERSION = void 0;
  exports.readHostMessage = readHostMessage;
  exports.createSdk = createSdk;
  /**
   * The SDK's version (semver). The protocol it speaks is the bridge of step 21 and step 34's ad hook.
   * 1.1.0 (2026-12-22): drag mode is a normal choice. `ready({ needsVerticalInput: true })` now also hands
   * every touch on the page to the game (`touch-action: none`), and `safeArea()` keeps the top band only:
   * the feed's Skip button sits in that band, so the strip on the right edge is the game's again.
   */
  exports.SDK_VERSION = '1.1.0';
  /** The guide for game makers, a public page next to the SDK file on the app's own address. */
  exports.SDK_GUIDE_URL = 'https://play.sholagames.com/sdk/guide.html';
  exports.REWARD_KINDS = ['continue'];
  /** The host messages the SDK handles (every host type of the bridge but `sap:game`, the engine's inline route). */
  exports.SDK_HOST_TYPES = ['sap:mode', 'sap:pause', 'sap:resume', 'sap:restart', 'sap:sound', 'sap:reward'];
  /**
   * The band at the top of the frame the feed may cover while a game plays: its live score sticker sits
   * at the top right of it and, while a drag game plays, the Skip button beside the score. Nothing else
   * of the frame is covered during play (until 1.1.0 a drag game also lost a 48px strip on the right edge).
   */
  exports.SAFE_AREA_TOP_PX = 64;
  const isRecord = (value) => typeof value === 'object' && value !== null;
  const isReward = (value) => typeof value === 'string' && exports.REWARD_KINDS.includes(value);
  /** The host messages the SDK acts on, checked field by field (anything else is ignored unread). */
  function readHostMessage(value) {
      if (!isRecord(value) || typeof value.type !== 'string')
          return null;
      switch (value.type) {
          case 'sap:mode':
              return value.mode === 'preview' || value.mode === 'play' ? { type: 'sap:mode', mode: value.mode } : null;
          case 'sap:pause':
          case 'sap:resume':
          case 'sap:restart':
              return { type: value.type };
          case 'sap:sound':
              return typeof value.on === 'boolean' ? { type: 'sap:sound', on: value.on } : null;
          case 'sap:reward':
              return isReward(value.reward) ? { type: 'sap:reward', reward: value.reward } : null;
          default:
              return null;
      }
  }
  /** A listener the SDK adds itself (its touch reports): marked so the checker does not count it as the game's own. */
  exports.SDK_LISTENER_MARK = '__sapSdk';
  const rewardList = (list) => [...new Set((list !== null && list !== void 0 ? list : []).filter(isReward))];
  const round1 = (value) => Math.round(value * 10) / 10;
  /**
   * Makes an SDK bound to a window. `window.SAP` (the one most games use) is made by this module on
   * load; call this only to bind another window (tests). Without a host (Node) the SDK does nothing.
   */
  function createSdk(host) {
      const self = host;
      const framed = !!host && host.parent !== undefined && host.parent !== self;
      const handlers = {
          mode: new Set(),
          pause: new Set(),
          resume: new Set(),
          sound: new Set(),
          reward: new Set(),
      };
      let hostOrigin = '*';
      let mode = null;
      let paused = false;
      let sound = true;
      let declared = [];
      let firstFrameMode = 'auto';
      let start = 0; // when the current run started (ms, the host's performance clock)
      let stoppedMs = 0; // time held still in this run (pauses, and the wait at a game over before a continue)
      let stoppedAt = null;
      let firstFrameSent = true;
      let overSent = false;
      let offer = [];
      let pending = [];
      let warned = false;
      let dragPage = false;
      const now = () => { var _a, _b; return (_b = (_a = host === null || host === void 0 ? void 0 : host.performance) === null || _a === void 0 ? void 0 : _a.now()) !== null && _b !== void 0 ? _b : Date.now(); };
      // Always to the parent window: the feed when framed; the page itself when opened on its own (harmless,
      // and a developer can watch the messages there).
      const post = (message) => {
          host === null || host === void 0 ? void 0 : host.parent.postMessage(message, hostOrigin);
      };
      const call = (set, ...args) => {
          for (const handler of [...set]) {
              try {
                  handler(...args);
              }
              catch (error) {
                  // One failing handler must not keep the others (or the SDK) from running.
                  setTimeoutOf(host)(() => {
                      throw error;
                  });
              }
          }
      };
      const settle = (reward) => {
          const waiting = pending;
          pending = [];
          for (const resolve of waiting)
              resolve(reward);
      };
      const subscribe = (set, handler) => {
          set.add(handler);
          return () => void set.delete(handler);
      };
      const playedSeconds = () => {
          const held = stoppedMs + (stoppedAt === null ? 0 : now() - stoppedAt);
          return Math.max(0, round1((now() - start - held) / 1000));
      };
      const sendFirstFrame = () => {
          if (firstFrameSent || mode === null)
              return;
          firstFrameSent = true;
          post({ type: 'sap:event', name: 'first-frame', data: { mode } });
      };
      const begin = (next, restart) => {
          var _a;
          mode = next;
          paused = false;
          start = now();
          stoppedMs = 0;
          stoppedAt = null;
          overSent = false;
          offer = [];
          firstFrameSent = false;
          settle(null);
          call(handlers.mode, next, { restart });
          if (firstFrameMode === 'auto') {
              const frame = (_a = host === null || host === void 0 ? void 0 : host.requestAnimationFrame) === null || _a === void 0 ? void 0 : _a.bind(host);
              if (frame)
                  frame(() => sendFirstFrame());
              else
                  sendFirstFrame();
          }
      };
      const playing = (what) => {
          if (mode === 'preview') {
              if (!warned) {
                  warned = true;
                  console.warn(`SAP.${what}: dropped in preview mode (the preview never scores or ends)`);
              }
              return false;
          }
          return true;
      };
      const onMessage = (event) => {
          const { data, source, origin } = event;
          if (!host || source !== host.parent)
              return;
          const message = readHostMessage(data);
          if (!message)
              return;
          if (typeof origin === 'string' && origin !== '' && origin !== 'null')
              hostOrigin = origin;
          switch (message.type) {
              case 'sap:mode':
                  begin(message.mode, false);
                  break;
              case 'sap:restart':
                  if (mode !== null)
                      begin(mode, true);
                  break;
              case 'sap:pause':
                  if (!paused && mode !== null) {
                      paused = true;
                      if (stoppedAt === null)
                          stoppedAt = now();
                      call(handlers.pause);
                  }
                  break;
              case 'sap:resume':
                  if (paused) {
                      paused = false;
                      if (stoppedAt !== null && !overSent) {
                          stoppedMs += now() - stoppedAt;
                          stoppedAt = null;
                      }
                      call(handlers.resume);
                  }
                  break;
              case 'sap:sound':
                  sound = message.on;
                  call(handlers.sound, message.on);
                  break;
              case 'sap:reward':
                  if (mode !== 'play' || !overSent || !offer.includes(message.reward))
                      break;
                  overSent = false;
                  offer = [];
                  if (stoppedAt !== null) {
                      stoppedMs += now() - stoppedAt;
                      stoppedAt = null;
                  }
                  settle(message.reward);
                  call(handlers.reward, message.reward);
                  break;
          }
      };
      if (host) {
          host.addEventListener('message', onMessage);
          // The feed's swipe settles once every finger is up; a touch over the game is only seen in here.
          const finger = (event) => {
              var _a;
              const touches = event.touches;
              post({ type: 'sap:event', name: 'finger', data: { down: event.type === 'touchstart' || ((_a = touches === null || touches === void 0 ? void 0 : touches.length) !== null && _a !== void 0 ? _a : 0) > 0 } });
          };
          finger[exports.SDK_LISTENER_MARK] = true;
          for (const type of ['touchstart', 'touchend', 'touchcancel'])
              host.addEventListener(type, finger, { passive: true });
      }
      const sdk = {
          version: exports.SDK_VERSION,
          get mode() {
              return mode;
          },
          get paused() {
              return paused;
          },
          get sound() {
              return sound;
          },
          framed,
          ready(options = {}) {
              var _a, _b, _c, _d, _e;
              // Drag mode: every touch on the page is the game's (the feed holds still while it plays), so the browser must not
              // keep a finger that sets off up or down for a pan. CSSOM, not a style attribute: the game origin's CSP refuses those.
              const root = (_a = host === null || host === void 0 ? void 0 : host.document) === null || _a === void 0 ? void 0 : _a.documentElement;
              if (options.needsVerticalInput === true) {
                  (_b = root === null || root === void 0 ? void 0 : root.style) === null || _b === void 0 ? void 0 : _b.setProperty('touch-action', 'none');
                  dragPage = true;
              }
              else if (dragPage) {
                  // Only what the SDK set itself is taken back: a page's own rule is never touched.
                  (_c = root === null || root === void 0 ? void 0 : root.style) === null || _c === void 0 ? void 0 : _c.removeProperty('touch-action');
                  dragPage = false;
              }
              declared = rewardList(options.rewards);
              firstFrameMode = options.firstFrame === 'manual' ? 'manual' : 'auto';
              const message = { type: 'sap:ready', needsVerticalInput: options.needsVerticalInput === true };
              if (declared.length)
                  message.rewards = [...declared];
              post(message);
              // Opened on its own (no feed around it), like the engine's player page: `?mode=play` or
              // `?mode=preview` in the page's address starts that mode by itself, so the page can be tried by hand.
              if (!framed && host) {
                  const wanted = new URLSearchParams((_e = (_d = host.location) === null || _d === void 0 ? void 0 : _d.search) !== null && _e !== void 0 ? _e : '').get('mode');
                  if (wanted === 'play' || wanted === 'preview')
                      setTimeoutOf(host)(() => begin(wanted, false), 0);
              }
          },
          onMode: (handler) => subscribe(handlers.mode, handler),
          onPause: (handler) => subscribe(handlers.pause, handler),
          onResume: (handler) => subscribe(handlers.resume, handler),
          onSound: (handler) => subscribe(handlers.sound, handler),
          onReward: (handler) => subscribe(handlers.reward, handler),
          score(score) {
              if (typeof score !== 'number' || !Number.isFinite(score)) {
                  console.warn('SAP.score wants a finite number');
                  return;
              }
              if (!playing('score'))
                  return;
              post({ type: 'sap:score', score });
          },
          over(score, options = {}) {
              if (typeof score !== 'number' || !Number.isFinite(score)) {
                  console.warn('SAP.over wants a finite number');
                  return;
              }
              if (!playing('over'))
                  return;
              const seconds = typeof options.seconds === 'number' && Number.isFinite(options.seconds) && options.seconds >= 0 ? round1(options.seconds) : playedSeconds();
              offer = options.rewards === undefined ? [...declared] : rewardList(options.rewards).filter((r) => declared.includes(r));
              overSent = true;
              if (stoppedAt === null)
                  stoppedAt = now();
              const message = { type: 'sap:over', score, seconds };
              if (options.rewards !== undefined)
                  message.rewards = [...offer];
              post(message);
          },
          event(name, data) {
              if (typeof name !== 'string' || name === '') {
                  console.warn('SAP.event wants a name');
                  return;
              }
              if (name === 'first-frame') {
                  sendFirstFrame();
                  return;
              }
              post(data === undefined ? { type: 'sap:event', name } : { type: 'sap:event', name, data });
          },
          firstFrame: () => sendFirstFrame(),
          rewarded() {
              if (declared.length === 0 || mode !== 'play')
                  return Promise.resolve(null);
              return new Promise((resolve) => void pending.push(resolve));
          },
          safeArea() {
              const inset = envInsets(host);
              return { top: inset.top + exports.SAFE_AREA_TOP_PX, right: inset.right, bottom: inset.bottom, left: inset.left };
          },
      };
      return sdk;
  }
  function setTimeoutOf(host) {
      var _a, _b;
      const timer = (_b = (_a = host === null || host === void 0 ? void 0 : host.setTimeout) === null || _a === void 0 ? void 0 : _a.bind(host)) !== null && _b !== void 0 ? _b : (typeof setTimeout === 'function' ? setTimeout : undefined);
      return (callback, ms) => void (timer ? timer(callback, ms) : callback());
  }
  /** The device's own safe-area insets inside the frame (`env(safe-area-inset-*)`, usually 0 in a frame). */
  function envInsets(host) {
      const none = { top: 0, right: 0, bottom: 0, left: 0 };
      const doc = host === null || host === void 0 ? void 0 : host.document;
      if (!(doc === null || doc === void 0 ? void 0 : doc.body) || !(host === null || host === void 0 ? void 0 : host.getComputedStyle))
          return none;
      const probe = doc.createElement('div');
      // CSSOM, not a style attribute: the game origin's CSP refuses inline style attributes.
      probe.style.setProperty('position', 'fixed');
      probe.style.setProperty('visibility', 'hidden');
      probe.style.setProperty('pointer-events', 'none');
      for (const side of ['top', 'right', 'bottom', 'left'])
          probe.style.setProperty(`padding-${side}`, `env(safe-area-inset-${side}, 0px)`);
      doc.body.appendChild(probe);
      try {
          const style = host.getComputedStyle(probe);
          const read = (side) => Number.parseFloat(style.getPropertyValue(`padding-${side}`)) || 0;
          return { top: read('top'), right: read('right'), bottom: read('bottom'), left: read('left') };
      }
      finally {
          probe.remove();
      }
  }
  /** The SDK on this page: `window.SAP`, shared by the classic script and the module (made once). */
  const scope = globalThis;
  exports.SAP = (_a = scope.SAP) !== null && _a !== void 0 ? _a : createSdk(typeof window === 'undefined' ? undefined : window);
  if (typeof window !== 'undefined' && !scope.SAP)
      scope.SAP = exports.SAP;
})();
