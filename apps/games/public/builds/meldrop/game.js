/* Meldrop - drop, merge, climb. */
(function () {
  'use strict';

  // ---------- constants ----------
  var W = 360, H = 620;
  var JAR = { l: 30, r: 330, b: 560 }, JAR_TOP = 136;
  var DANGER_Y = 150, SPAWN_Y = 130, OVER_TIME = 3.0, DROP_CD = 0.4, SHAKE_CD = 35;
  var DAY0 = Date.UTC(2026, 9, 24);               // Daily Jar #1
  var SITE_URL = 'https://meldrop.example';       // TODO: replace with the real address before publishing
  var TIERS = [
    { n: 'Droplet', r: 14, s: 1 }, { n: 'Bubble', r: 20, s: 3 }, { n: 'Pebble', r: 27, s: 6 },
    { n: 'Pip', r: 35, s: 10 }, { n: 'Puff', r: 44, s: 15 }, { n: 'Plum', r: 54, s: 21 },
    { n: 'Pudge', r: 65, s: 28 }, { n: 'Orb', r: 78, s: 36 }, { n: 'Moon', r: 93, s: 45 },
    { n: 'Mega Meld', r: 110, s: 55 }
  ];
  var TOP = TIERS.length - 1;
  var WEIGHTS = [30, 27, 22, 14, 7];
  // Quest levels. goal: tier (make that tier), score, melt (thaw n ice blobs). drops = limit. stars = [3-star max drops, 2-star max drops].
  // pre = [tier, x 0..1 across the jar, ice?] blobs already in the jar. w = drop weights for tiers 0..4.
  var LEVELS = [
    { id: 1, name: 'First Pip', goal: { type: 'tier', tier: 3 }, drops: 14, stars: [7, 10], seed: 11, tip: 'Merge two twins to grow a blob!', w: [40, 40, 20, 0, 0], pre: [] },
    { id: 2, name: 'Warm Up', goal: { type: 'score', n: 75 }, drops: 18, stars: [13, 16], seed: 22, tip: 'Chains score more. Keep merging!', w: [34, 32, 22, 12, 0], pre: [] },
    { id: 3, name: 'Frozen Friends', goal: { type: 'melt', n: 3 }, drops: 14, stars: [8, 11], seed: 33, tip: 'Merge next to ice to melt it!', w: [38, 34, 20, 8, 0], pre: [[1, 0.12, true], [2, 0.5, true], [1, 0.88, true], [0, 0.31], [0, 0.69]] }
  ];
  // Levels 4..GEN_MAX are generated from the level number (same level every time). CAL holds drops/stars measured with a
  // bot so each generated level is winnable: CAL[id] = [drops, drops for 3 stars, drops for 2 stars].
  var GEN_MAX = 60, CAL = {"4":[12,7,11],"5":[25,17,22],"6":[26,15,19],"7":[8,6,7],"8":[25,19,24],"9":[45,12,21],"10":[12,7,9],"11":[24,19,23],"12":[26,15,21],"13":[16,12,15],"14":[27,22,26],"15":[8,4,6],"16":[14,7,9],"17":[30,21,26],"18":[26,20,25],"19":[22,15,21],"20":[34,24,29],"21":[11,5,9],"22":[13,9,12],"23":[33,26,31],"24":[17,6,15],"25":[22,17,20],"26":[26,18,23],"27":[20,6,10],"28":[13,8,12],"29":[28,21,26],"30":[51,14,25],"31":[13,9,11],"32":[36,24,31],"33":[12,9,11],"34":[43,21,29],"35":[27,20,26],"36":[13,9,11],"37":[49,30,39],"38":[33,24,29],"39":[13,7,9],"40":[57,26,34],"41":[32,21,27],"42":[13,11,12],"43":[35,23,28],"44":[39,17,33],"45":[12,10,11],"46":[35,21,30],"47":[10,7,9],"48":[17,10,16],"49":[33,23,29],"50":[32,24,30],"51":[21,8,17],"52":[32,20,28],"53":[32,22,27],"54":[19,11,15],"55":[38,25,32],"56":[30,24,28],"57":[16,8,11],"58":[41,26,32],"59":[34,23,29],"60":[32,22,28]}, EASE = { 27: 1, 28: 2, 30: 1, 45: 1, 54: 2, 57: 1 }, BOMBOFF = { 34: 1, 40: 1, 44: 1, 49: 1, 52: 1, 55: 1, 58: 1 };
  var ADJ = ['Wobbly', 'Zesty', 'Frosty', 'Jolly', 'Sparkly', 'Bouncy', 'Gummy', 'Fizzy', 'Cheeky', 'Dreamy'];
  var NOUN = ['Splash', 'Stack', 'Mix', 'Rush', 'Pop', 'Swirl', 'Jam', 'Drift', 'Bounce', 'Melt'];
  function genLevel(id, calib) {
    var rg = mulberry32(id * 7919 + 13), k = id - 3, d = Math.min(1, k / 45);
    var types = ['tier', 'score', 'melt'], type = types[(id - 4) % 3];
    if (k > 12 && rg() < 0.25) type = types[Math.floor(rg() * 3)];
    var w = [Math.round(34 - 10 * d), Math.round(30 - 6 * d), 22, Math.round(10 + 8 * d)]; w.push(100 - w[0] - w[1] - w[2] - w[3]);
    var nIce = type === 'melt' ? Math.min(4, 2 + Math.floor(k / 12)) : (k >= 10 ? (rg() < 0.5 ? 1 : 0) + (k >= 30 ? 1 : 0) : 0);
    if (EASE[id] && type === 'melt') nIce = Math.max(2, nIce - EASE[id]);
    var nNorm = Math.min(7 - nIce, Math.floor(k / 5) + Math.floor(rg() * 3)), slots = nIce + nNorm, iceAt = {}, pre = [], prev = -1, placed = 0;
    while (placed < nIce && slots > 0) { var si = Math.floor(rg() * slots); if (!iceAt[si]) { iceAt[si] = 1; placed++; } }
    for (var i = 0; i < slots; i++) {
      var x = slots === 1 ? 0.5 : 0.08 + 0.84 * (i / (slots - 1)) + (rg() - 0.5) * 0.04, t = Math.floor(rg() * 3);
      if (t === prev) t = (t + 1) % 3; prev = t;
      pre.push(iceAt[i] ? [1 + Math.floor(rg() * 2), x, true] : [t, x]);
    }
    var goal, drops, tip;
    if (type === 'tier') { var T = Math.min(6, 3 + Math.floor(k / 10)); goal = { type: 'tier', tier: T }; drops = 10 + (T - 2) * 5; tip = 'Aim for the ' + TIERS[T].n + '!'; }
    else if (type === 'score') { var n = Math.min(200, Math.round((60 + k * 7) / 5) * 5); goal = { type: 'score', n: n }; drops = 12 + Math.round(n / 10); tip = 'Chain merges for big points!'; }
    else { goal = { type: 'melt', n: nIce }; drops = 10 + 2 * nIce; tip = 'Merge next to ice to melt it!'; }
    var c = CAL[id], stars;
    if (calib) { drops = 90; stars = [drops, drops]; }
    else if (c) { drops = c[0]; stars = [c[1], c[2]]; }
    else stars = [Math.round(drops * 0.58), Math.round(drops * 0.8)];
    var rb = mulberry32(id * 104729 + 5), bomb = (k >= 5 && rb() < 0.45 && !BOMBOFF[id]) ? Math.round((0.09 + 0.06 * d) * 100) / 100 : 0;
    if (bomb) tip = 'Bombs blast nearby blobs and melt ice!';
    return { bomb: bomb, id: id, name: ADJ[Math.floor(rg() * ADJ.length)] + ' ' + NOUN[Math.floor(rg() * NOUN.length)], goal: goal, drops: drops, stars: stars, seed: id * 1013 + 7, tip: tip, w: w, pre: pre, gen: true };
  }
  for (var gi = 4; gi <= GEN_MAX; gi++) LEVELS.push(genLevel(gi));
  var ACH = [
    { id: 'plum', t: 'Reach Plum', coins: 30, ok: function (g) { return g.topTier >= 5; } },
    { id: 'chain4', t: 'Chain x4', coins: 30, ok: function (g) { return g.bestChain >= 4; } },
    { id: 'orb', t: 'Reach Orb', coins: 60, ok: function (g) { return g.topTier >= 7; } },
    { id: 'lvl', t: 'Level up (make an Orb)', coins: 100, ok: function (g) { return g.level >= 1; } },
    { id: 'k1000', t: 'Score 1000', coins: 50, ok: function (g) { return g.score >= 1000; } },
    { id: 'runs5', t: 'Play 5 runs', coins: 40, ok: function (g, s) { return s.runs >= 5; } },
    { id: 'streak3', t: '3-day Daily streak', coins: 80, ok: function (g, s) { return s.streak >= 3; } }
  ];
  var LADDER_EMOJI = ['🌸', '🟠', '🟡', '🟢', '🍀', '🔷', '🔵', '🟣', '💜', '👑'];
  var PALS = {
    pastel: [[345, 78, 78], [22, 88, 75], [48, 92, 72], [88, 70, 60], [150, 58, 66], [182, 70, 66], [212, 85, 60], [262, 70, 84], [285, 66, 70], [312, 78, 78]],
    ocean: [[195, 78, 72], [170, 62, 48], [135, 50, 66], [250, 65, 76], [18, 85, 76], [225, 80, 64], [48, 90, 74], [268, 62, 82], [290, 58, 66], [335, 78, 84]],
    warm: [[50, 95, 76], [30, 92, 62], [8, 86, 72], [336, 76, 76], [280, 60, 76], [20, 92, 68], [350, 70, 66], [310, 68, 74], [235, 70, 68], [60, 90, 82]],
    cosmic: [[260, 70, 80], [310, 70, 58], [340, 72, 78], [280, 66, 62], [320, 70, 74], [215, 75, 62], [185, 70, 66], [135, 58, 58], [55, 92, 76], [30, 95, 62]],
    flatp: [[200, 85, 62], [236, 85, 74], [272, 85, 62], [308, 85, 74], [344, 85, 62], [20, 85, 74], [56, 85, 62], [92, 85, 74], [128, 85, 62], [164, 85, 74]]
  };
  var THEMES = {
    night: { top: '#3b2a73', bot: '#1c1540', ink: '#ffffff', sub: 'rgba(255,255,255,.72)', jar: 'rgba(255,255,255,.07)', rim: 'rgba(255,255,255,.38)', guide: 'rgba(255,255,255,.28)', bokeh: 'rgba(255,255,255,.035)', pageA: '#2a1d57', pageB: '#120d2a' },
    ocean: { top: '#1d6a8f', bot: '#0b2a4d', ink: '#ffffff', sub: 'rgba(255,255,255,.88)', jar: 'rgba(255,255,255,.08)', rim: 'rgba(255,255,255,.4)', guide: 'rgba(255,255,255,.3)', bokeh: 'rgba(255,255,255,.04)', pageA: '#134b6e', pageB: '#071a33' },
    day: { top: '#fff1f8', bot: '#dfe9ff', ink: '#3a2160', sub: 'rgba(58,33,96,.7)', jar: 'rgba(255,255,255,.55)', rim: 'rgba(90,60,150,.7)', guide: 'rgba(90,60,150,.3)', bokeh: 'rgba(255,255,255,.65)', pageA: '#ffe4f3', pageB: '#cfdcff' },
    sunset: { top: '#8a2f6e', bot: '#2c1442', ink: '#ffffff', sub: 'rgba(255,255,255,.75)', jar: 'rgba(255,255,255,.08)', rim: 'rgba(255,220,240,.4)', guide: 'rgba(255,255,255,.3)', bokeh: 'rgba(255,200,160,.07)', pageA: '#6b2459', pageB: '#1d0c30' },
    space: { top: '#171852', bot: '#05051c', ink: '#ffffff', sub: 'rgba(255,255,255,.72)', jar: 'rgba(255,255,255,.06)', rim: 'rgba(200,210,255,.4)', guide: 'rgba(255,255,255,.28)', bokeh: 'rgba(180,190,255,.06)', pageA: '#10113a', pageB: '#030312' }
  };
  var SKINS = [
    { id: 'classic', name: 'Soft Jelly', price: 0, style: 'jelly', pal: 'pastel', theme: 'night' },
    { id: 'flat', name: 'Simple', price: 0, style: 'flat', pal: 'flatp', theme: 'night' },
    { id: 'candy', name: 'Candy', price: 200, style: 'candy', pal: 'pastel', theme: 'night' },
    { id: 'ocean', name: 'Ocean', price: 400, style: 'jelly', pal: 'ocean', theme: 'ocean' },
    { id: 'day', name: 'Day', price: 600, style: 'jelly', pal: 'pastel', theme: 'day' },
    { id: 'sunset', name: 'Sunset', price: 900, style: 'candy', pal: 'warm', theme: 'sunset' },
    { id: 'space', name: 'Space', price: 1300, style: 'jelly', pal: 'cosmic', theme: 'space' }
  ];

  // ---------- storage ----------
  var mem = null;
  var KEY = 'meldrop.v1';
  function load() {
    var d = {};
    try { d = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { d = mem || {}; }
    return Object.assign({ coins: 0, best: 0, skin: 'classic', owned: ['classic'], sound: true, numbers: true,
      streak: 0, lastDay: 0, daily: { day: 0, score: 0, top: 0, chain: 0 }, runs: 0, ach: [], motion: !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches), tutorial: false, coach: false, quest: {}, freeze: 0, low: false }, d);
  }
  function save() {
    mem = SAVE; SAVE.ts = Date.now();
    var json = JSON.stringify(SAVE);
    try { localStorage.setItem(KEY, json); } catch (e) {}
    try { MeldropAds.cloudSet(KEY, json); } catch (e) {}
  }
  var SAVE = load();
  (function () {
    if (!SAVE.owned) SAVE.owned = ['classic'];
    ['classic', 'flat'].forEach(function (id) { if (SAVE.owned.indexOf(id) < 0) SAVE.owned.push(id); });
    var sk = SKINS.filter(function (k) { return k.id === SAVE.skin; })[0];
    if (!sk || SAVE.owned.indexOf(sk.id) < 0) SAVE.skin = 'classic';
  })();

  // ---------- cloud save (CrazyGames Data module; does nothing on other hosts) ----------
  function uniq(list) { var o = []; (list || []).forEach(function (x) { if (o.indexOf(x) < 0) o.push(x); }); return o; }
  function mergeSaves(local, cloud) {
    var newer = (cloud.ts || 0) > (local.ts || 0) ? cloud : local, older = newer === cloud ? local : cloud;
    var m = Object.assign({}, older, newer);
    m.coins = Math.max(local.coins || 0, cloud.coins || 0);
    m.best = Math.max(local.best || 0, cloud.best || 0);
    m.runs = Math.max(local.runs || 0, cloud.runs || 0);
    m.owned = uniq((local.owned || []).concat(cloud.owned || []));
    m.ach = uniq((local.ach || []).concat(cloud.ach || []));
    var l = local, c = cloud, lead = (c.lastDay || 0) > (l.lastDay || 0) ? c : l;
    m.streak = lead.streak || 0; m.lastDay = lead.lastDay || 0; m.freeze = Math.max(local.freeze || 0, cloud.freeze || 0);
    m.daily = ((c.daily && c.daily.day) || 0) > ((l.daily && l.daily.day) || 0) ? c.daily : l.daily;
    m.dailyStart = Math.max(local.dailyStart || 0, cloud.dailyStart || 0) || undefined;
    m.tutorial = !!(local.tutorial || cloud.tutorial); m.coach = !!(local.coach || cloud.coach);
    m.quest = Object.assign({}, cloud.quest || {}); Object.keys(local.quest || {}).forEach(function (k) { m.quest[k] = Math.max(m.quest[k] || 0, local.quest[k]); });
    return m;
  }
  function syncCloud() {
    if (!MeldropAds.cloudOn()) return;
    var raw = MeldropAds.cloudGet(KEY), cloud = null;
    try { cloud = raw ? JSON.parse(raw) : null; } catch (e) { cloud = null; }
    if (cloud) {
      var merged = mergeSaves(SAVE, cloud);
      Object.keys(SAVE).forEach(function (k) { delete SAVE[k]; });
      Object.assign(SAVE, merged);
      ['classic', 'flat'].forEach(function (id) { if (SAVE.owned.indexOf(id) < 0) SAVE.owned.push(id); });
      var sk = SKINS.filter(function (k) { return k.id === SAVE.skin; })[0];
      if (!sk || SAVE.owned.indexOf(sk.id) < 0) SAVE.skin = 'classic';
      spriteCache = {}; applyTheme(); prebuildSprites();
      if (G.state === 'menu') refreshMenu();
    }
    save();
  }

  // ---------- analytics ----------
  var debug = /[?&]debug/.test(location.search);
  function track(name, props) {
    if (debug) console.debug('[meldrop]', name, props || '');
    var url = window.MELDROP_ANALYTICS_URL;
    if (url && navigator.sendBeacon) {
      try { navigator.sendBeacon(url, JSON.stringify({ e: name, p: props || {}, t: Date.now() })); } catch (e) {}
    }
  }

  // ---------- rng ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function todayNum() {
    var n = new Date();
    return Math.floor((Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()) - DAY0) / 86400000) + 1;
  }

  // ---------- audio ----------
  var actx = null, shotMute = false;
  function audioOn() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; } }
    if (actx && actx.state === 'suspended') actx.resume();
  }
  function tone(freq, dur, type, gain, slide) {
    if (shotMute || !SAVE.sound || !actx || actx.state !== 'running' || (window.MeldropAds && MeldropAds.muted())) return;
    var t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime((gain || 0.15) * (SAVE.low ? 0.35 : 1), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  var PENT = [0, 2, 4, 7, 9];
  function noteFreq(i) { return 262 * Math.pow(2, (PENT[i % 5] + 12 * Math.floor(i / 5)) / 12); }
  // soft mallet (marimba-like): sine fundamental plus a short bright overtone
  function mallet(f, g, dur) { tone(f, dur || 0.42, 'sine', g); tone(f * 3.98, 0.09, 'sine', g * 0.3); }
  function buzz(ms) {
    // in the Swipe And Play feed: only in play, once the player has touched the game (the browser refuses it before)
    if (sapOn && (shotMute || !(navigator.userActivation && navigator.userActivation.hasBeenActive))) return;
    if (SAVE.motion && !SAVE.low && SAVE.sound && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} }
  }
  var sfx = {
    drop: function () { tone(210, 0.12, 'sine', 0.1, 0.62); },
    merge: function (tier, chain) { var f = noteFreq(Math.min(14, tier + chain - 1)); mallet(f, 0.2); if (tier >= 5) buzz(12); },
    thud: function (v) { tone(150 + Math.min(80, v * 0.03), 0.16, 'sine', Math.min(0.11, v / 4500), 0.55); },
    over: function () { tone(392, 0.4, 'triangle', 0.1, 0.8); setTimeout(function () { tone(294, 0.6, 'triangle', 0.1, 0.8); }, 220); },
    golden: function () { [0, 4, 7, 12, 16].forEach(function (s, i) { setTimeout(function () { mallet(392 * Math.pow(2, s / 12), 0.17, 0.5); }, i * 85); }); buzz(30); },
    boom: function () { tone(130, 0.35, 'triangle', 0.18, 0.35); tone(70, 0.4, 'sine', 0.16, 0.5); buzz(40); },
    click: function () { tone(740, 0.04, 'sine', 0.05); }
  };

  // ---------- canvas ----------
  var canvas = document.getElementById('c'), ctx = canvas.getContext('2d'), wrap = document.getElementById('wrap');
  var scale = 1, cssScale = 1;
  function resize() {
    var s = Math.min(window.innerWidth / W, window.innerHeight / H);
    s = Math.max(0.5, s);
    wrap.style.width = Math.floor(W * s) + 'px'; wrap.style.height = Math.floor(H * s) + 'px';
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(W * s * dpr); canvas.height = Math.floor(H * s * dpr);
    scale = s * dpr; cssScale = s;
    wrap.style.fontSize = (16 * s) + 'px';
    var screens = document.querySelectorAll('.screen');
    for (var i = 0; i < screens.length; i++) screens[i].style.zoom = Math.min(1.25, s);
    clearTimeout(resize.h); resize.h = setTimeout(function () { spriteCache = {}; layoutSide(); prebuildSprites(); }, 120);
  }
  window.addEventListener('resize', resize);

  // ---------- game state ----------
  var world = new MeldropPhysics.World(JAR);
  var G = {
    state: 'menu', mode: 'classic', rng: Math.random, score: 0, chain: 0, bestChain: 0, topTier: 0, lastMerge: -9,
    cur: 0, next: 0, aimX: W / 2, cd: 0, overT: 0, immune: 0, revived: false, t: 0, drops: 0, merges: 0,
    startedAt: 0, shake: 0, flash: 0, mood: 0, ended: false, level: 0, shakeCd: 0, hint: 3, curStar: false, nextStar: false, curBomb: false, nextBomb: false, culprit: null, paid: 0, counted: false, starSeen: false
  };
  var particles = [], floaters = [];
  var sessionRuns = 0, runsSinceAd = 0, lastAdTs = 0, keys = {}, quitArm = 0, restartArm = 0, playTime = 0, breakAt = 3600;

  function pick() {
    if (coach.on && coach.tut) return coach.step === 2 ? 1 : 0;
    var r = G.rng() * 100, acc = 0, WT = (G.q && G.q.w) || WEIGHTS;
    for (var i = 0; i < WT.length; i++) { acc += WT[i]; if (r < acc) return i; }
    return 0;
  }
  function article(n) { return /^[AEIOU]/i.test(n) ? 'an' : 'a'; }
  function rollStar() {
    if (G.q || (coach.on && coach.tut)) return false;
    var r = G.rng();
    var yes = !G.curStar && !G.nextStar && ((G.drops >= 8 && r < 0.03) || (G.drops >= 25 && !G.starSeen));
    if (yes) G.starSeen = true;
    return yes;
  }
  function rollBomb() { if (!G.q || !G.q.bomb || G.curBomb || G.curStar || G.drops < 3) return false; return G.rng() < G.q.bomb; }
  function advanceNext() { G.next = pick(); G.nextStar = rollStar(); G.nextBomb = !G.nextStar && rollBomb(); if (G.nextStar || G.nextBomb) G.next = 1; }
  function clampAim(x, tier) { var r = TIERS[tier].r; return Math.max(JAR.l + r, Math.min(JAR.r - r, x)); }

  // ---------- first-run coach (skippable, shown until finished or skipped; replay from "How to play") ----------
  var COACH = [
    'Aim, then let go!',
    'Drop it on its twin!',
    'Again! Match the pair!',
    'Stay under the line!',
    'Stuck? Tap SHAKE!'
  ];
  var coach = { on: false, step: 0, t0: 0, tut: false, pending: 'classic' };
  function coachShow() {
    var el = document.getElementById('coach'); if (!el) return;
    if (!coach.on) { el.hidden = true; var sb0 = document.getElementById('btnShake'); if (sb0) sb0.classList.remove('pulse'); return; }
    var dots = ''; for (var di = 0; di < COACH.length; di++) dots += di <= coach.step ? '\u25CF' : '\u25CB'; document.getElementById('coachStep').textContent = dots;
    var ct = document.getElementById('coachText');
    if (coach.step === 0 && !(window.matchMedia && matchMedia('(pointer: coarse)').matches)) ct.textContent = COACH[coach.step];
    else ct.textContent = COACH[coach.step];
    document.getElementById('coachSkip').textContent = 'Skip \u25B8';
    el.hidden = false;
    var sb = document.getElementById('btnShake'); if (sb) sb.classList.toggle('pulse', coach.step === 4);
  }
  function coachShow2(v) { var el = document.getElementById('coach'); if (el) el.hidden = !v; }
  function coachGo(n) {
    if (!coach.on) return; coach.step = n; coach.t0 = G.t;
    if (n === 1) { G.cur = 0; G.next = 0; } else if (n === 2) { G.cur = 1; G.next = 1; } else if (n === 4) G.shakeCd = 0;
    G.aimX = clampAim(G.aimX, G.cur); coachShow(); sfx.click();
  }
  function coachEnd(skipped) {
    if (!coach.on) return; coach.on = false; SAVE.coach = true; SAVE.tutorial = true; save(); coachShow();
    track('coach_end', { skipped: !!skipped, step: coach.step });
    if (coach.tut) { coach.tut = false; var p = coach.pending || 'classic'; startRun(p); if (!skipped) toast("You're ready. Your turn!", 2200); }
    else if (!skipped) toast("You're ready. Have fun!");
  }
  function coachMerged() {
    if (!coach.on) return;
    if (coach.step === 1 && G.topTier >= 1) coachGo(2);
    else if (coach.step === 2 && G.topTier >= 2) coachGo(3);
  }
  function coachTick() {
    if (!coach.on) return;
    if (coach.step === 3 && G.t - coach.t0 > 3.5) coachGo(4);
  }
  // guided visuals: a sliding finger, a gold drop column over the twin, the pulsing danger line
  function drawCoach(c, t) {
    if (!coach.on || G.state !== 'play') return;
    var pulse = 0.5 + 0.5 * Math.sin(t * 6);
    if (coach.step === 0) {
      var hx = W / 2 + Math.sin(t * 1.8) * 90, hy = 330;
      c.save(); c.strokeStyle = 'rgba(255,226,122,' + (0.5 + 0.4 * pulse) + ')'; c.lineWidth = 4; c.beginPath(); c.arc(hx, hy, 20 + 5 * pulse, 0, 6.2832); c.stroke();
      c.font = '38px Arial'; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText('\uD83D\uDC46', hx, hy + 38);
      c.setLineDash([3, 7]); c.strokeStyle = 'rgba(255,226,122,.5)'; c.beginPath(); c.moveTo(W / 2 - 90, hy); c.lineTo(W / 2 + 90, hy); c.stroke(); c.setLineDash([]);
      if (!(window.matchMedia && matchMedia('(pointer: coarse)').matches)) {
        var dir = Math.cos(t * 1.8), ky = hy + 78;
        [[W / 2 - 74, '\u25C0', dir < -0.3], [W / 2 - 34, '\u25B6', dir > 0.3]].forEach(function (k) {
          c.fillStyle = k[2] ? '#ffe27a' : 'rgba(255,255,255,.85)'; roundRect(c, k[0] - 15, ky - 15, 30, 30, 7); c.fill(); c.fillStyle = '#2a1458'; c.font = 'bold 15px Arial'; c.textAlign = 'center'; c.fillText(k[1], k[0], ky + 5);
        });
        var sp = pulse > 0.7; c.fillStyle = sp ? '#ffe27a' : 'rgba(255,255,255,.85)'; roundRect(c, W / 2 + 4, ky - 15, 86, 30, 7); c.fill();
        c.fillStyle = '#2a1458'; roundRect(c, W / 2 + 30, ky - 2, 34, 4, 2); c.fill();
      }
      c.restore();
    } else if (coach.step === 1 || coach.step === 2) {
      var want = coach.step === 1 ? 0 : 1, tb = null;
      world.bodies.forEach(function (b) { if (!b.dead && !b.ice && !b.bomb && b.tier === want && (!tb || b.y > tb.y)) tb = b; });
      if (!tb) return;
      c.save(); c.fillStyle = 'rgba(255,226,122,' + (0.10 + 0.10 * pulse) + ')'; c.fillRect(tb.x - tb.r, SPAWN_Y + 14, tb.r * 2, Math.max(0, tb.y - SPAWN_Y - 14));
      c.lineWidth = 3.5; c.strokeStyle = 'rgba(255,226,122,' + (0.6 + 0.4 * pulse) + ')'; c.beginPath(); c.arc(tb.x, tb.y, tb.r + 6 + 3 * pulse, 0, 6.2832); c.stroke();
      c.restore();
      fancyText(c, '\u25BC', tb.x, SPAWN_Y + 118 + 6 * pulse, 22, GOLD);
    } else if (coach.step === 4) {
      var sb = document.getElementById('btnShake'), wr = wrap.getBoundingClientRect(), br = sb.getBoundingClientRect(), kk = W / wr.width;
      var fx = (br.left + br.width / 2 - wr.left) * kk, fy = (br.top - wr.top) * kk - 10 - 6 * pulse;
      c.save(); c.font = '40px Arial'; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText('\uD83D\uDC47', fx, fy); c.restore();
    } else if (coach.step === 3) {
      c.save(); c.setLineDash([10, 8]); c.lineWidth = 4; c.strokeStyle = 'rgba(255,110,120,' + (0.45 + 0.55 * pulse) + ')';
      c.beginPath(); c.moveTo(JAR.l, DANGER_Y); c.lineTo(JAR.r, DANGER_Y); c.stroke(); c.setLineDash([]);
      c.font = '30px Arial'; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText('\u26A0\uFE0F', W / 2, DANGER_Y + 44 + 5 * pulse); c.restore();
    }
  }

  function startRun(mode) {
    if (!SAVE.coach && mode !== 'quest' && !coach.tut) { coach.pending = mode; coach.tut = true; mode = 'practice'; }
    world.bodies.length = 0; world.impacts.length = 0; particles.length = 0; floaters.length = 0;
    G.mode = mode;
    G.q = mode === 'quest' ? LEVELS[questIdx] : null; G.melted = 0; G.qWon = false; G.dropT = 0; G.qWinAt = 0;
    if (mode === 'classic') G.rng = Math.random;
    else if (G.q) G.rng = mulberry32(G.q.seed);
    else G.rng = mulberry32((todayNum() * 2654435761) >>> 0);
    G.score = 0; G.chain = 0; G.bestChain = 0; G.topTier = 0; G.lastMerge = -9; G.cd = 0.3; G.overT = 0; G.immune = 0;
    G.revived = false; G.t = 0; G.drops = 0; G.merges = 0; G.shake = 0; G.flash = 0; G.mood = 0; G.ended = false;
    dispScore = 0; lastScoreSeen = 0; scoreBump = 0;
    G.level = 0; G.shakeCd = 15; G.hint = SAVE.tutorial ? 3 : 0;
    coach.on = !SAVE.coach && mode !== 'quest'; if (!coach.on) coach.tut = false; if (coach.on) { G.hint = 3; coach.step = 0; coach.t0 = 0; } coachShow(); quitArm = 0; restartArm = 0;
    G.cur = pick(); G.next = pick(); G.curStar = false; G.nextStar = false; G.curBomb = false; G.nextBomb = false; G.culprit = null; G.paid = 0; G.counted = false; G.starSeen = false; G.aimX = clampAim(W / 2, G.cur);
    G.state = 'play'; G.startedAt = performance.now();
    G.dailyMarked = false;
    if (G.q) { prefill(G.q); if (G.q.tip) toast(G.q.tip, 4500); }
    hideAll(); document.getElementById('btnPause').hidden = false; document.getElementById('btnShake').hidden = false;
    MeldropAds.gameplayStart();
    track('run_start', { mode: mode });
  }

  function dropBlob() {
    if (G.state !== 'play' || G.cd > 0) return;
    if (performance.now() - G.startedAt < 250) return;
    if (G.q && G.drops >= G.q.drops) return;
    var t = G.cur, r = TIERS[t].r;
    var b = world.add(t, clampAim(G.aimX, t), SPAWN_Y, r);
    b.vy = 40; b.spawn = 1; if (G.curStar) b.star = true; if (G.curBomb) { b.bomb = true; b.fuse = 0; }
    if (G.mode === 'daily' && !G.dailyMarked) { G.dailyMarked = true; SAVE.dailyStart = todayNum(); save(); }
    G.drops++; G.dropT = G.t; G.cur = G.next; G.curStar = G.nextStar; G.curBomb = G.nextBomb; advanceNext(); G.cd = DROP_CD;
    if (G.hint < 2) G.hint = 2;
    if (coach.on && coach.step === 0) coachGo(1);
    G.aimX = clampAim(G.aimX, G.cur);
    sfx.drop(); track('drop', { tier: t });
  }

  function addFx(x, y, color, n, spd) {
    if (!SAVE.motion) n = Math.ceil(n / 3);
    n = Math.min(n, 28);
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.283, v = (0.4 + Math.random()) * spd;
      particles.push({ kind: i % 3 === 0 ? 'spark' : 'dot', x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: 0.6 + Math.random() * 0.3, max: 0.9, c: color, r: 2 + Math.random() * 3 });
    }
    if (SAVE.motion && n > 4) particles.push({ kind: 'ring', x: x, y: y, r: 8, vr: 150, life: 0.45, max: 0.45, c: color });
    if (particles.length > 160) particles.splice(0, particles.length - 160);
  }

  function merge(a, b) {
    var now = G.t, tier = a.star ? b.tier : a.tier, starUsed = !!(a.star || b.star);
    var linked = (a.born != null && now - a.born < 0.6) || (b.born != null && now - b.born < 0.6);
    G.chain = linked ? G.chain + 1 : 1;
    G.lastMerge = now; G.bestChain = Math.max(G.bestChain, G.chain);
    var mult = Math.min(3, 1 + 0.25 * (G.chain - 1)) * (1 + 0.25 * G.level);
    var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    var colors = skinColors(curSkin(), tier);
    meltNear(a, b);
    a.dead = b.dead = true; G.merges++; G.mood = 1;
    if (G.hint === 2) { G.hint = 3; SAVE.tutorial = true; save(); }
    if (tier === TOP) {
      var gain = Math.round(200 * mult); G.score += gain;
      floaters.push({ x: mx, y: my, text: 'GOLDEN +' + gain, life: 1.6, big: true });
      addFx(mx, my, '#ffd86b', 40, 320); G.shake = SAVE.motion ? 10 : 0; G.flash = SAVE.motion ? 0.8 : 0; sfx.golden();
      track('golden', {});
    } else {
      var nt = tier + 1, nb = world.add(nt, mx, my, TIERS[nt].r);
      nb.vx = (a.vx + b.vx) / 2; nb.vy = (a.vy + b.vy) / 2 - 70; nb.spawn = 0.12; nb.age = 0; nb.born = now;
      var gain2 = Math.round(TIERS[nt].s * mult); G.score += gain2;
      floaters.push({ x: mx, y: my - TIERS[nt].r * 0.6, text: '+' + gain2 + (mult > 1 ? ' x' + mult.toFixed(2).replace(/0$/, '').replace(/\.0$/, '') : ''), life: 0.9 });
      if (nt > G.topTier) {
        G.topTier = nt;
        if (nt >= 7 && nt < TOP) {
          G.level++; levelFx(mx, my, TIERS[nt].n + '!');
        } else if (nt >= 3 && nt < TOP) {
          floaters.push({ x: W / 2, y: JAR_TOP + 90, text: 'NEW: ' + TIERS[nt].n + '!', life: 1.4, big: true });
        }
      }
      if (nt === TOP) { G.score += Math.round(100 * mult); G.level++; levelFx(mx, my, 'MEGA MELD!'); }
      if (starUsed) floaters.push({ x: mx, y: my + 22, text: 'STAR!', life: 1, big: false });
      if (G.chain >= 4) floaters.push({ x: W / 2, y: JAR_TOP + 54, text: 'CHAIN x' + G.chain, life: 1.1, big: true });
      addFx(mx, my, colors.light, 8 + nt * 2, 140 + nt * 20);
      if (nt >= 8 && SAVE.motion) G.shake = Math.max(G.shake, 3 + nt * 0.5);
      sfx.merge(nt, G.chain);
      track('merge', { tier: nt, chain: G.chain }); coachMerged();
    }
  }

  function levelFx(mx, my, label) {
    floaters.push({ x: W / 2, y: JAR_TOP + 128, text: label + ' LEVEL ' + G.level + ' (x' + (1 + 0.25 * G.level).toFixed(2).replace(/0$/, '') + ')', life: 2.2, big: true });
    addFx(mx, my, '#ffd86b', 50, 360); G.shake = SAVE.motion ? 8 : 0; G.flash = SAVE.motion ? 0.8 : 0; sfx.golden(); track('level_up', { level: G.level });
    if (label.indexOf('MEGA') === 0) MeldropAds.happy();
  }

  function doMerges() {
    var B = world.bodies;
    for (var i = 0; i < B.length; i++) {
      var a = B[i]; if (a.dead) continue;
      for (var j = i + 1; j < B.length; j++) {
        var b = B[j]; if (a.dead) break;
        var okPair = (a.tier === b.tier && !a.star && !b.star) || ((!!a.star !== !!b.star) && (a.star ? b.tier : a.tier) < TOP);
        if (b.dead || !okPair || a.ice || b.ice || a.bomb || b.bomb || a.age < 0.05 || b.age < 0.05) continue;
        var dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r + 1.5;
        if (dx * dx + dy * dy <= rr * rr) merge(a, b);
      }
    }
    world.bodies = B.filter(function (x) { return !x.dead; });
  }

  function update(dt) {
    if (sapOn) sapStep();
    G.t += dt; playTime += dt;
    dispScore += (G.score - dispScore) * Math.min(1, dt * 9);
    if (G.score > lastScoreSeen && SAVE.motion) scoreBump = 1; lastScoreSeen = G.score; if (scoreBump > 0) scoreBump = Math.max(0, scoreBump - dt * 5);
    if (G.cd > 0) G.cd -= dt;
    if (G.shakeCd > 0) G.shakeCd -= dt;
    if (G.hint === 0 && G.t > 2.5) G.hint = 1;
    coachTick();
    if (G.shake > 0) G.shake = Math.max(0, G.shake - 30 * dt);
    if (G.flash > 0) G.flash = Math.max(0, G.flash - 1.5 * dt);
    if (G.mood > 0) G.mood = Math.max(0, G.mood - dt * 1.5);
    if (keys.ArrowLeft) G.aimX -= 190 * dt;
    if (keys.ArrowRight) G.aimX += 190 * dt;
    G.aimX = clampAim(G.aimX, G.cur);
    world.impacts.length = 0;
    world.step(dt);
    for (var k = 0; k < world.impacts.length && k < 2; k++) sfx.thud(world.impacts[k].speed);
    doMerges();
    questTick();
    bombTick(dt);
    // danger line
    var over = false, B = world.bodies;
    var worst = null;
    for (var i = 0; i < B.length; i++) if (B[i].age > 0.8 && B[i].y - B[i].r < DANGER_Y) { over = true; if (!worst || B[i].y - B[i].r > worst.y - worst.r) worst = B[i]; }
    if (worst) G.culprit = worst.id;
    if (G.immune > 0) { G.immune -= dt; G.overT = 0; }
    else if (over) { G.overT += dt; if (G.overT >= OVER_TIME) endRun(); }
    else G.overT = Math.max(0, G.overT - dt * 2);
    for (var p = particles.length - 1; p >= 0; p--) {
      var q = particles[p]; q.life -= dt; if (q.life <= 0) { particles.splice(p, 1); continue; }
      if (q.kind === 'ring') { q.r += q.vr * dt; continue; }
      q.vy += 500 * dt; q.x += q.vx * dt; q.y += q.vy * dt;
    }
    for (var f = floaters.length - 1; f >= 0; f--) { floaters[f].life -= dt; floaters[f].age = (floaters[f].age || 0) + dt; floaters[f].y -= 26 * dt; if (floaters[f].life <= 0) floaters.splice(f, 1); }
  }

  // ---------- skins, themes, sprites ----------
  var previewSkin = null;
  function curSkin() { var id = previewSkin || SAVE.skin; return SKINS.filter(function (s) { return s.id === id; })[0] || SKINS[0]; }
  function theme() { return THEMES[curSkin().theme] || THEMES.night; }
  function skinColors(skin, i) {
    var p = PALS[skin.pal][i];
    return { base: 'hsl(' + p[0] + ',' + p[1] + '%,' + p[2] + '%)', light: 'hsl(' + p[0] + ',' + p[1] + '%,' + Math.min(92, p[2] + 14) + '%)', dark: 'hsl(' + p[0] + ',' + Math.min(100, p[1] + 8) + '%,' + Math.max(20, p[2] - 30) + '%)' };
  }
  function fnt(px, bold, minCss) { return (bold ? 'bold ' : '') + Math.round(Math.max(px, (minCss || 12) / cssScale)) + 'px Trebuchet MS, Arial'; }
  function hsl(h, s, l, a) { return 'hsla(' + h + ',' + s + '%,' + l + '%,' + (a == null ? 1 : a) + ')'; }
  function ell(c, x, y, rx, ry, rot) { c.beginPath(); c.ellipse(x, y, rx, ry, rot || 0, 0, 6.2832); }
  function easeOutBack(x) { var c1 = 1.70158, c3 = c1 + 1, d = x - 1; return 1 + c3 * d * d * d + c1 * d * d; }
  function applyTheme() {
    var T = theme();
    document.body.style.background = 'radial-gradient(ellipse at 50% 28%, ' + T.pageA + ' 0%, ' + T.pageB + ' 75%)';
    var meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.setAttribute('content', T.pageB);
    document.body.setAttribute('data-theme', curSkin().theme);
  }

  function accessory(c, tier, r) {
    if (tier === 5) { // leaf
      c.save(); c.translate(r * 0.1, -r * 0.98); c.rotate(-0.55);
      c.fillStyle = '#86e06a'; c.strokeStyle = '#3f9a3a'; c.lineWidth = 1.5; ell(c, 0, -r * 0.1, r * 0.1, r * 0.2, 0.2); c.fill(); c.stroke();
      c.restore();
    } else if (tier === 6) { // bow
      c.save(); c.translate(0, -r * 0.93); c.fillStyle = '#ff8fb8'; c.strokeStyle = '#d0507e'; c.lineWidth = 1.5;
      ell(c, -r * 0.2, 0, r * 0.2, r * 0.1, 0.5); c.fill(); c.stroke(); ell(c, r * 0.2, 0, r * 0.2, r * 0.1, -0.5); c.fill(); c.stroke();
      c.fillStyle = '#ff5f9a'; ell(c, 0, 0, r * 0.07, r * 0.07); c.fill(); c.restore();
    } else if (tier === 7) { // sparkle clip
      c.save(); c.translate(r * 0.5, -r * 0.72); c.fillStyle = '#fff3a0'; c.strokeStyle = '#d9a400'; c.lineWidth = 1.2; var q = r * 0.16;
      c.beginPath(); c.moveTo(0, -q); c.lineTo(q * 0.3, -q * 0.3); c.lineTo(q, 0); c.lineTo(q * 0.3, q * 0.3); c.lineTo(0, q); c.lineTo(-q * 0.3, q * 0.3); c.lineTo(-q, 0); c.lineTo(-q * 0.3, -q * 0.3); c.closePath(); c.fill(); c.stroke(); c.restore();
    } else if (tier === 8) { // halo
      c.save(); c.strokeStyle = '#ffe27a'; c.lineWidth = Math.max(2, r * 0.045); ell(c, 0, -r * 1.04, r * 0.3, r * 0.075); c.stroke(); c.restore();
    } else if (tier === 9) { // crown
      c.save(); c.fillStyle = '#ffd24a'; c.strokeStyle = '#c98a00'; c.lineWidth = 1.6; c.beginPath();
      c.moveTo(-r * 0.3, -r * 0.84); c.lineTo(-r * 0.32, -r * 1.14); c.lineTo(-r * 0.15, -r * 0.98); c.lineTo(0, -r * 1.2); c.lineTo(r * 0.15, -r * 0.98); c.lineTo(r * 0.32, -r * 1.14); c.lineTo(r * 0.3, -r * 0.84); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#ff6f91'; ell(c, 0, -r * 0.95, r * 0.045, r * 0.045); c.fill(); c.restore();
    }
  }

  // glossy 3D ball: lit from the top left, bounce light at the bottom, rim shade, specular highlight, soft drop shadow
  function paint3D(c, h, s, l, r, hard) {
    c.save();
    c.shadowColor = 'rgba(20,5,50,.38)'; c.shadowBlur = r * 0.28 * scale; c.shadowOffsetY = r * 0.1 * scale;
    c.fillStyle = hsl(h, s + 8, l - 26); ell(c, 0, 0, r, r); c.fill();
    c.restore();
    c.save(); ell(c, 0, 0, r - 0.5, r - 0.5); c.clip();
    var g = c.createRadialGradient(-r * 0.32, -r * 0.38, r * 0.05, -r * 0.1, -r * 0.1, r * 1.25);
    g.addColorStop(0, hsl(h, s - 8, Math.min(95, l + 26))); g.addColorStop(0.35, hsl(h, s, Math.min(90, l + 9))); g.addColorStop(0.75, hsl(h, s + 4, l - 6)); g.addColorStop(1, hsl(h, s + 10, l - 24));
    c.fillStyle = g; ell(c, 0, 0, r, r); c.fill();
    var gb = c.createRadialGradient(r * 0.1, r * 0.92, 0, r * 0.1, r * 0.92, r * 0.8);
    gb.addColorStop(0, hsl((h + 12) % 360, s, Math.min(92, l + 24), 0.6)); gb.addColorStop(1, hsl(h, s, l, 0));
    c.fillStyle = gb; ell(c, 0, 0, r, r); c.fill();
    var gr = c.createRadialGradient(0, 0, r * 0.62, 0, 0, r);
    gr.addColorStop(0, 'rgba(30,5,60,0)'); gr.addColorStop(1, 'rgba(30,5,60,.30)');
    c.fillStyle = gr; ell(c, 0, 0, r, r); c.fill();
    c.restore();
    c.lineWidth = Math.max(1.6, r * 0.05); c.strokeStyle = hsl(h, s + 10, l - 34, 0.9); ell(c, 0, 0, r - c.lineWidth / 2, r - c.lineWidth / 2); c.stroke();
    var gs = c.createLinearGradient(0, -r * 0.8, 0, -r * 0.2); gs.addColorStop(0, 'rgba(255,255,255,' + (hard ? 0.95 : 0.85) + ')'); gs.addColorStop(1, 'rgba(255,255,255,.25)');
    c.fillStyle = gs; ell(c, -r * 0.33, -r * 0.52, r * (hard ? 0.38 : 0.32), r * (hard ? 0.19 : 0.15), -0.65); c.fill();
    c.fillStyle = 'rgba(255,255,255,.9)'; ell(c, -r * 0.62, -r * 0.2, r * 0.06, r * 0.06); c.fill(); ell(c, -r * 0.08, -r * 0.74, r * 0.06, r * 0.045); c.fill();
    c.fillStyle = 'rgba(255,255,255,.3)'; ell(c, r * 0.5, r * 0.52, r * 0.16, r * 0.06, -0.8); c.fill();
  }

  function paintBody(c, style, p, r, tier) {
    var h = p[0], s = p[1], l = p[2];
    if (style === 'flat') {
      var g = c.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r); g.addColorStop(0, hsl(h, s, 84)); g.addColorStop(1, hsl(h, s, l));
      c.fillStyle = g; ell(c, 0, 0, r, r); c.fill(); c.lineWidth = Math.max(1.5, r * 0.07); c.strokeStyle = hsl(h, s, 40); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.55)'; ell(c, -r * 0.35, -r * 0.45, r * 0.22, r * 0.12, -0.6); c.fill();
    } else if (style === 'jelly' || style === 'candy') {
      paint3D(c, h, s, l, r, style === 'candy');
    } else if (style === 'jelly_old') {
      var g1 = c.createRadialGradient(0, r * 0.25, r * 0.1, 0, 0, r);
      g1.addColorStop(0, hsl(h, s - 6, l + 10, 0.97)); g1.addColorStop(0.7, hsl(h, s, l, 0.95)); g1.addColorStop(1, hsl(h, s + 6, l - 10, 0.96));
      c.fillStyle = g1; ell(c, 0, 0, r, r); c.fill();
      var g2 = c.createRadialGradient(r * 0.1, r * 0.45, 0, r * 0.1, r * 0.45, r * 0.7); g2.addColorStop(0, 'rgba(255,255,255,.38)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g2; ell(c, 0, 0, r, r); c.fill();
      c.lineWidth = Math.max(1.6, r * 0.05); c.strokeStyle = hsl(h, s + 8, l - 18, 0.8); ell(c, 0, 0, r - c.lineWidth / 2, r - c.lineWidth / 2); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.82)'; ell(c, -r * 0.38, -r * 0.5, r * 0.24, r * 0.11, -0.7); c.fill(); ell(c, -r * 0.12, -r * 0.66, r * 0.07, r * 0.05); c.fill();
      c.fillStyle = 'rgba(255,255,255,.35)'; ell(c, r * 0.45, r * 0.5, r * 0.14, r * 0.06, -0.8); c.fill();
    } else { // candy
      var g3 = c.createLinearGradient(0, -r, 0, r); g3.addColorStop(0, hsl(h, s, l + 10)); g3.addColorStop(0.55, hsl(h, s + 4, l)); g3.addColorStop(1, hsl(h, s + 8, l - 16));
      c.fillStyle = g3; ell(c, 0, 0, r, r); c.fill();
      c.lineWidth = Math.max(1.8, r * 0.06); c.strokeStyle = hsl(h, s + 10, l - 26); ell(c, 0, 0, r - 1, r - 1); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = Math.max(1.2, r * 0.04); c.beginPath(); c.arc(0, 0, r * 0.88, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
      var g4 = c.createLinearGradient(0, -r, 0, -r * 0.1); g4.addColorStop(0, 'rgba(255,255,255,.85)'); g4.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g4; c.beginPath(); c.ellipse(0, -r * 0.5, r * 0.68, r * 0.38, 0, Math.PI, 2 * Math.PI); c.fill();
      c.fillStyle = 'rgba(255,255,255,.9)'; ell(c, -r * 0.5, -r * 0.42, r * 0.07, r * 0.07); c.fill();
    }
    if (tier === TOP) { c.lineWidth = 3; c.strokeStyle = '#ffd86b'; ell(c, 0, 0, r - 3, r - 3); c.stroke(); }
    accessory(c, tier, r);
  }

  var spriteCache = {};
  function getSprite(tier, r) {
    var sk = curSkin(), key = sk.id + '|' + tier + '|' + Math.round(r * scale);
    var s = spriteCache[key]; if (s) return s;
    var pad = r * 0.4 + 6, size = Math.max(4, Math.ceil((r * 2 + pad * 2) * scale));
    var cv = document.createElement('canvas'); cv.width = cv.height = size;
    var c = cv.getContext('2d'); c.setTransform(scale, 0, 0, scale, size / 2, size / 2);
    paintBody(c, sk.style, PALS[sk.pal][tier], r, tier);
    s = { cv: cv, half: size / 2 / scale }; spriteCache[key] = s; return s;
  }

  function drawFace(c, r, o) {
    var ex = r * 0.3, ey = -r * 0.04, er = Math.max(2.6, r * 0.19), ink = '#3a2160';
    c.lineCap = 'round';
    if (o.sleepy) {
      c.strokeStyle = ink; c.lineWidth = Math.max(1.4, r * 0.06);
      c.beginPath(); c.arc(-ex, ey, er * 0.8, 0.12 * Math.PI, 0.88 * Math.PI); c.stroke(); c.beginPath(); c.arc(ex, ey, er * 0.8, 0.12 * Math.PI, 0.88 * Math.PI); c.stroke();
    } else {
      c.fillStyle = '#fff'; ell(c, -ex, ey, er, o.blink ? er * 0.15 : er); c.fill(); ell(c, ex, ey, er, o.blink ? er * 0.15 : er); c.fill();
      if (!o.blink) {
        var lx = (o.lx || 0) * er * 0.4, ly = (o.ly == null ? 0.2 : o.ly) * er * 0.4 + (o.worried ? -er * 0.2 : 0);
        c.fillStyle = ink; ell(c, -ex + lx, ey + ly, er * 0.56, er * 0.6); c.fill(); ell(c, ex + lx, ey + ly, er * 0.56, er * 0.6); c.fill();
        c.fillStyle = '#fff'; ell(c, -ex + lx + er * 0.18, ey + ly - er * 0.15, er * 0.18, er * 0.18); c.fill(); ell(c, ex + lx + er * 0.18, ey + ly - er * 0.15, er * 0.18, er * 0.18); c.fill();
      }
    }
    c.strokeStyle = ink; c.lineWidth = Math.max(1.4, r * 0.06); c.beginPath();
    if (o.worried) ell(c, 0, r * 0.38, r * 0.1, r * 0.13);
    else if (o.sleepy) { c.moveTo(-r * 0.1, r * 0.3); c.lineTo(r * 0.1, r * 0.3); }
    else c.arc(0, r * 0.18, r * (o.happy ? 0.26 : 0.2), 0.12 * Math.PI, 0.88 * Math.PI);
    c.stroke();
    c.fillStyle = 'rgba(255,120,150,.35)'; ell(c, -r * 0.52, r * 0.22, r * 0.13, r * 0.08); c.fill(); ell(c, r * 0.52, r * 0.22, r * 0.13, r * 0.08); c.fill();
  }

  // chunky glossy lettering (outline, extruded shadow, gradient fill, top gloss)
  var GOLD = ['#fff7c2', '#ffd24a', '#ff9d2e'], WHITE = ['#ffffff', '#efe6ff', '#bba6f0'], RED = ['#ffd0d4', '#ff8b95', '#e0485a'];
  function fancyText(c, text, x, y, size, pal, align) {
    c.save();
    c.font = 'bold ' + size + 'px Trebuchet MS, Arial'; c.textAlign = align || 'center'; c.lineJoin = 'round'; c.miterLimit = 2;
    var w = c.measureText(text).width, lw = Math.max(3, size * 0.24), x0 = align === 'left' ? x : x - w / 2;
    c.lineWidth = lw; c.strokeStyle = 'rgba(15,3,40,.85)'; c.strokeText(text, x, y + size * 0.1);
    c.strokeStyle = '#3a1b6e'; c.strokeText(text, x, y);
    var gr = c.createLinearGradient(0, y - size * 0.8, 0, y + size * 0.1); gr.addColorStop(0, pal[0]); gr.addColorStop(0.5, pal[1]); gr.addColorStop(1, pal[2]);
    c.fillStyle = gr; c.fillText(text, x, y);
    c.beginPath(); c.rect(x0 - 2, y - size * 0.85, w + 4, size * 0.36); c.clip();
    c.fillStyle = 'rgba(255,255,255,.5)'; c.fillText(text, x, y);
    c.restore();
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  // static decoration positions
  var BOKEH = [], STARS = [];
  (function () { var r = mulberry32(7); for (var i = 0; i < 9; i++) BOKEH.push({ x: r() * W, y: r() * H, r: 22 + r() * 34, ph: r() * 6 }); for (var j = 0; j < 36; j++) STARS.push({ x: r() * W, y: r() * H, r: 0.6 + r() * 1.4, ph: r() * 6 }); })();

  var dispScore = 0, scoreBump = 0, lastScoreSeen = 0;

  function drawBody(c, b, t, twin) {
    if (b.bomb) { drawBombAt(c, b.x, b.y, b.r, t, b.fuse, b.spawn); return; }
    var motion = SAVE.motion, over = G.state === 'over';
    var br = motion ? 1 + 0.012 * Math.sin(t * 2 + b.id) : 1;
    var amp = motion ? b.wa * Math.exp(-5.5 * b.wt) * Math.cos(20 * b.wt) : 0;
    var pop = motion ? easeOutBack(Math.min(1, b.spawn)) : 1;
    var ax = (1 - amp) * br * pop, ay = (1 + 0.45 * Math.max(0, amp) + 0.9 * Math.min(0, amp)) * br * pop;
    if (over) { ay *= 0.96; ax *= 1.02; }
    var worried = !over && b.age > 0.8 && b.y - b.r < DANGER_Y + 26;
    var sx = 0; if (worried && motion) sx = Math.sin(t * 38 + b.id) * 0.9;
    var sp = getSprite(b.tier, b.r);
    c.save(); c.translate(b.x + sx, b.y); c.rotate(b.wang); c.scale(ax, ay); c.rotate(-b.wang);
    c.drawImage(sp.cv, -sp.half, -sp.half, sp.half * 2, sp.half * 2);
    var blink = motion && ((t * 1000 + b.id * 397) % 4300) < 120;
    var lx = motion ? Math.sin(t * 0.7 + b.id) * 0.6 : 0, ly = 0.2;
    if (twin) { lx = twin.x; ly = twin.y; }
    drawFace(c, b.r, { lx: lx, ly: ly, blink: blink, worried: worried, sleepy: over, happy: !!twin });
    if (b.ice) drawIce(c, b.r);
    if (b.star) { c.lineWidth = 3.5; c.strokeStyle = '#fff3a0'; ell(c, 0, 0, b.r - 2, b.r - 2); c.stroke(); }
    else if (SAVE.numbers && b.r >= 12) {
      c.font = 'bold ' + Math.round(Math.min(b.r * 0.55, Math.max(9, b.r * 0.3, 11 / cssScale))) + 'px Trebuchet MS, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 2.5; c.strokeStyle = 'rgba(255,255,255,.75)'; c.strokeText(String(b.tier + 1), 0, b.r * 0.7); c.fillStyle = 'rgba(40,15,70,.88)'; c.fillText(String(b.tier + 1), 0, b.r * 0.7); c.textBaseline = 'alphabetic';
    }
    c.restore();
    if (b.star) { c.save(); c.translate(b.x, b.y); c.font = 'bold ' + Math.round(b.r * 0.9) + 'px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff3a0'; c.strokeStyle = 'rgba(80,40,0,.7)'; c.lineWidth = 3; c.strokeText('★', 0, b.r * 0.52); c.fillText('★', 0, b.r * 0.52); c.restore(); }
  }

  function prebuildSprites() { for (var t = 0; t < TIERS.length; t++) { getSprite(t, TIERS[t].r); getSprite(t, 9.5); getSprite(t, Math.min(TIERS[t].r, 18)); } }

  function drawMini(c, tier, x, y, r, alpha) {
    var sp = getSprite(tier, r); c.save(); c.globalAlpha = alpha; c.drawImage(sp.cv, x - sp.half, y - sp.half, sp.half * 2, sp.half * 2); c.restore();
  }

  function draw() {
    var c = ctx, T = theme(), t = performance.now() / 1000, motion = SAVE.motion;
    c.setTransform(scale, 0, 0, scale, 0, 0);
    var bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, T.top); bg.addColorStop(1, T.bot);
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    if (curSkin().theme === 'space') { for (var si = 0; si < STARS.length; si++) { var st = STARS[si]; c.fillStyle = 'rgba(255,255,255,' + (0.35 + 0.35 * (motion ? Math.sin(t * 1.5 + st.ph) : 0)) + ')'; c.beginPath(); c.arc(st.x, st.y, st.r, 0, 6.2832); c.fill(); } }
    for (var bi = 0; bi < BOKEH.length; bi++) { var bk = BOKEH[bi]; c.fillStyle = T.bokeh; c.beginPath(); c.arc(bk.x + (motion ? Math.sin(t * 0.12 + bk.ph) * 8 : 0), bk.y + (motion ? Math.cos(t * 0.1 + bk.ph) * 6 : 0), bk.r, 0, 6.2832); c.fill(); }
    var ink = T.ink;

    // evolution strip (behind blobs)
    for (var ti = 0; ti < TIERS.length; ti++) {
      var lx = 20 + ti * 35, ly = 70, reached = ti <= G.topTier, isNext = ti === G.topTier + 1;
      if (reached) drawMini(c, ti, lx, ly, 9.5, 1);
      else {
        c.beginPath(); c.arc(lx, ly, 9, 0, 6.2832); c.fillStyle = isNext ? 'rgba(255,255,255,.14)' : (curSkin().theme === 'day' ? 'rgba(80,50,140,.12)' : 'rgba(255,255,255,.10)'); c.fill();
        if (isNext) { drawMini(c, ti, lx, ly, 9.5, 0.5 + (motion ? 0.15 * Math.sin(t * 4) : 0)); c.lineWidth = 2.2; c.strokeStyle = '#ffd86b'; c.beginPath(); c.arc(lx, ly, 11 + (motion ? Math.sin(t * 4) * 0.8 : 0), 0, 6.2832); c.stroke(); }
      }
      if (SAVE.numbers) { c.fillStyle = reached ? 'rgba(40,15,70,.7)' : T.sub; c.font = fnt(8, true, 10); c.textAlign = 'center'; c.fillText(String(ti + 1), lx, ly + 2.8); }
    }

    var sx = 0, sy = 0; if (G.shake > 0) { sx = (Math.random() - 0.5) * G.shake; sy = (Math.random() - 0.5) * G.shake; }
    c.save(); c.translate(sx, sy);
    // frosted jar
    var pulse = G.overT > 0 ? (0.5 + 0.5 * Math.sin(G.t * 14)) : 0;
    c.fillStyle = T.jar; roundRect(c, JAR.l - 4, JAR_TOP, JAR.r - JAR.l + 8, JAR.b - JAR_TOP + 4, 16); c.fill();
    var jg = c.createLinearGradient(0, JAR_TOP, 0, JAR_TOP + 90); jg.addColorStop(0, 'rgba(255,255,255,.10)'); jg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = jg; roundRect(c, JAR.l - 4, JAR_TOP, JAR.r - JAR.l + 8, 90, 16); c.fill();
    if (G.overT > 0) { c.fillStyle = 'rgba(255,90,100,' + (0.05 + 0.07 * pulse) + ')'; roundRect(c, JAR.l - 4, JAR_TOP, JAR.r - JAR.l + 8, JAR.b - JAR_TOP + 4, 16); c.fill(); }
    c.strokeStyle = G.overT > 0 ? 'rgba(255,120,130,' + (0.5 + 0.4 * pulse) + ')' : T.rim; c.lineWidth = 3.5; roundRect(c, JAR.l - 4, JAR_TOP, JAR.r - JAR.l + 8, JAR.b - JAR_TOP + 4, 16); c.stroke();
    // danger line
    c.setLineDash([8, 7]); c.lineWidth = 2;
    c.strokeStyle = G.overT > 0 ? 'rgba(255,' + Math.round(110 - 70 * pulse) + ',' + Math.round(120 - 70 * pulse) + ',1)' : (curSkin().theme === 'day' ? 'rgba(90,60,150,.75)' : 'rgba(255,255,255,.4)');
    c.beginPath(); c.moveTo(JAR.l, DANGER_Y); c.lineTo(JAR.r, DANGER_Y); c.stroke(); c.setLineDash([]);
    if (G.overT > 0) { c.fillStyle = 'rgba(255,100,110,.95)'; roundRect(c, JAR.l, DANGER_Y - 8, (JAR.r - JAR.l) * Math.min(1, G.overT / OVER_TIME), 5, 2.5); c.fill(); }
    // aim guide + preview
    if (G.state === 'play' || G.state === 'paused') {
      c.setLineDash([2, 8]); c.strokeStyle = T.guide; c.lineWidth = 2;
      c.beginPath(); c.moveTo(G.aimX, SPAWN_Y + TIERS[G.cur].r); c.lineTo(G.aimX, JAR.b); c.stroke(); c.setLineDash([]);
      var pr = TIERS[G.cur].r, psp = getSprite(G.cur, pr);
      c.save(); c.globalAlpha = G.cd > 0 ? 0.4 : 1; c.translate(G.aimX, SPAWN_Y);
      var bob = motion && G.cd <= 0 ? 1 + 0.02 * Math.sin(t * 5) : 1; c.scale(bob, 2 - bob);
      c.drawImage(psp.cv, -psp.half, -psp.half, psp.half * 2, psp.half * 2);
      drawFace(c, pr, { lx: 0, ly: 0.6, blink: motion && (t * 1000 % 4300) < 120, happy: true });
      if (G.curStar) { c.lineWidth = 3.5; c.strokeStyle = '#fff3a0'; ell(c, 0, 0, pr - 2, pr - 2); c.stroke(); }
      c.restore();
      if (G.curBomb) { c.save(); c.globalAlpha = G.cd > 0 ? 0.4 : 1; drawBombAt(c, G.aimX, SPAWN_Y, pr, t, 0, 1); c.restore(); }
      if (G.curStar) { c.save(); c.globalAlpha = G.cd > 0 ? 0.4 : 1; c.translate(G.aimX, SPAWN_Y); c.font = 'bold ' + Math.round(pr * 0.9) + 'px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff3a0'; c.strokeStyle = 'rgba(80,40,0,.7)'; c.lineWidth = 3; c.strokeText('★', 0, pr * 0.52); c.fillText('★', 0, pr * 0.52); c.restore(); }
    }
    // bodies (twin glance: same-tier neighbours look at each other)
    var B = world.bodies;
    c.save(); c.beginPath(); c.rect(JAR.l - 6, 0, JAR.r - JAR.l + 12, JAR.b + 6); c.clip();
    for (var i = 0; i < B.length; i++) {
      var b = B[i], twin = null;
      if (motion && G.state !== 'over' && !b.star) {
        for (var j = 0; j < B.length; j++) {
          var o2 = B[j]; if (o2 === b || o2.tier !== b.tier || o2.star) continue;
          var dx = o2.x - b.x, dy = o2.y - b.y, d = Math.sqrt(dx * dx + dy * dy);
          if (d < (b.r + o2.r) * 2.6 && d > 1) { twin = { x: dx / d, y: dy / d }; break; }
        }
      }
      drawBody(c, b, t, twin);
    }
    c.restore();
    if (false && G.state === 'over' && G.culprit) {
      var cb = B.filter(function (q2) { return q2.id === G.culprit; })[0];
      if (cb) {
        c.lineWidth = 4; c.strokeStyle = 'rgba(255,100,110,' + (0.55 + 0.45 * Math.sin(performance.now() / 120)) + ')';
        c.beginPath(); c.arc(cb.x, cb.y, cb.r + 6, 0, 6.2832); c.stroke();
        c.font = 'bold 14px Trebuchet MS, Arial'; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = 'rgba(30,10,60,.95)'; c.fillStyle = '#ffb0b0';
        var cly = cb.y + cb.r + 22; if (cly > DANGER_Y + 120) cly = cb.y - cb.r - 12;
        var clx = Math.max(52, Math.min(W - 52, cb.x));
        c.strokeText('THIS ONE', clx, cly); c.fillText('THIS ONE', clx, cly);
      }
    }
    // particles
    for (var p = 0; p < particles.length; p++) {
      var q = particles[p], a = Math.max(0, q.life / q.max);
      if (q.kind === 'ring') { c.globalAlpha = a * 0.8; c.lineWidth = 3 * a + 1; c.strokeStyle = q.c; c.beginPath(); c.arc(q.x, q.y, q.r, 0, 6.2832); c.stroke(); }
      else if (q.kind === 'spark') { c.globalAlpha = a; c.fillStyle = q.c; c.save(); c.translate(q.x, q.y); c.rotate(q.life * 4); c.beginPath(); c.moveTo(0, -q.r * 1.6); c.lineTo(q.r * 0.5, 0); c.lineTo(0, q.r * 1.6); c.lineTo(-q.r * 0.5, 0); c.closePath(); c.fill(); c.restore(); }
      else { c.globalAlpha = a; c.fillStyle = q.c; c.beginPath(); c.arc(q.x, q.y, q.r, 0, 6.2832); c.fill(); }
    }
    c.globalAlpha = 1;
    for (var f = 0; f < floaters.length; f++) {
      var fl = floaters[f]; c.globalAlpha = Math.min(1, fl.life * 1.5);
      var grow = fl.big && SAVE.motion ? 1 + 0.2 * Math.max(0, 1 - (fl.age || 0) * 6) : 1;
      var fx = Math.max(70, Math.min(W - 70, fl.x)); fancyText(c, fl.text, fx, fl.y, Math.round((fl.big ? 24 : 16) * grow), fl.big ? GOLD : WHITE);
    }
    c.globalAlpha = 1;
    c.restore();
    if (G.flash > 0) { c.fillStyle = 'rgba(255,236,160,' + (G.flash * 0.3) + ')'; c.fillRect(0, 0, W, H); }

    // HUD: score with count-up and bump
    var sc = Math.round(dispScore), bump = 1 + 0.18 * scoreBump;
    c.save(); c.translate(14, 32); c.scale(bump, bump); c.textAlign = 'left'; c.font = 'bold 30px Trebuchet MS, Arial'; var swid = c.measureText(String(sc)).width; fancyText(c, String(sc), 0, 0, 30, WHITE, 'left'); c.restore();
    c.font = fnt(12); c.fillStyle = T.sub; c.textAlign = 'left';
    c.fillText(G.q ? questText() : 'best ' + Math.max(SAVE.best, G.score) + (G.mode === 'daily' ? '  ·  Daily #' + todayNum() : G.mode === 'practice' ? '  ·  Practice' : ''), 14, 50);
    if (G.level > 0) {
      var lvt = 'LV ' + G.level + ' x' + (1 + 0.25 * G.level).toFixed(2).replace(/0$/, ''); c.font = fnt(12, true); var lw = c.measureText(lvt).width + 16, lxp = Math.min(14 + swid * bump + 10, W - 140 - lw);
      c.fillStyle = '#ffd86b'; roundRect(c, lxp, 14, lw, 20, 10); c.fill(); c.fillStyle = '#4a2a00'; c.textAlign = 'center'; c.fillText(lvt, lxp + lw / 2, 28);
    }
    // NEXT pill
    c.fillStyle = curSkin().theme === 'day' ? 'rgba(255,255,255,.7)' : 'rgba(255,255,255,.12)'; roundRect(c, W - 122, 8, 110, 54, 16); c.fill();
    c.textAlign = 'left'; c.fillStyle = T.sub; c.font = fnt(10, true); c.fillText('NEXT', W - 112, 24);
    c.font = fnt(10); c.fillStyle = ink; c.fillText(G.nextStar ? 'Star' : G.nextBomb ? 'Bomb' : TIERS[G.next].n, W - 112, 43);
    var nr = Math.min(TIERS[G.next].r, 18), nsp = getSprite(G.next, nr);
    c.drawImage(nsp.cv, W - 38 - nsp.half, 35 - nsp.half, nsp.half * 2, nsp.half * 2);
    if (G.nextBomb) drawBombAt(c, W - 38, 35, nr, 0, 0, 1);
    if (G.nextStar) { c.lineWidth = 2.5; c.strokeStyle = '#fff3a0'; c.beginPath(); c.arc(W - 38, 35, nr - 1, 0, 6.2832); c.stroke(); c.font = 'bold ' + Math.round(nr) + 'px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff3a0'; c.fillText('★', W - 38, 38); c.textBaseline = 'alphabetic'; }
    drawCoach(c, t);
    if (G.hint < 3 && G.state === 'play') {
      var ht = ['Move to aim', 'Release to drop', 'Match two of the same to merge!'][G.hint];
      c.font = 'bold 16px Trebuchet MS, Arial'; var tw = c.measureText(ht).width + 28;
      c.fillStyle = 'rgba(30,10,60,.7)'; roundRect(c, W / 2 - tw / 2, DANGER_Y + 36, tw, 34, 14); c.fill();
      fancyText(c, ht, W / 2, DANGER_Y + 58, 16, GOLD);
    }
    if (G.overT > 0 && G.state !== 'over') {
      fancyText(c, Math.max(0, OVER_TIME - G.overT).toFixed(1), W - 40, DANGER_Y - 14, 22, RED);
    }
  }

  function updateCulprit() {
    var el = document.getElementById('culprit'); if (!el) return;
    var cb = G.state === 'over' && G.culprit ? world.bodies.filter(function (q) { return q.id === G.culprit; })[0] : null;
    if (!cb) { if (!el.hidden) el.hidden = true; return; }
    var k = wrap.clientWidth / W, d = (cb.r + 6) * 2 * k;
    el.hidden = false; el.style.width = el.style.height = d + 'px'; el.style.left = (cb.x * k - d / 2) + 'px'; el.style.top = (cb.y * k - d / 2) + 'px';
    var lab = el.querySelector('b'); lab.style.fontSize = Math.max(11, 13 * k) + 'px';
    lab.style.top = (cb.y + cb.r < 200 ? d + 4 : -24 * k) + 'px';
  }

  // menu mascot (a living jelly on the menu)
  var mascot = { wa: 0.2, wt: 9 };
  function drawMascot(now) {
    var cv = document.getElementById('mascot'); if (!cv || cv.offsetParent === null) return;
    var c = cv.getContext('2d'), t = now / 1000, sk = curSkin();
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
    mascot.wt += 1 / 60;
    var amp = SAVE.motion ? mascot.wa * Math.exp(-5.5 * mascot.wt) * Math.cos(20 * mascot.wt) : 0;
    var bob = SAVE.motion ? Math.sin(t * 2.2) * 3 : 0, br = SAVE.motion ? 1 + 0.02 * Math.sin(t * 2.6) : 1;
    var r = 38, k = cv.width / 140;
    c.setTransform(k, 0, 0, k, cv.width / 2, cv.height / 2 + 6 + bob);
    c.save(); c.scale((1 + 0.9 * amp) * br, (1 - amp) * br);
    c.fillStyle = 'rgba(0,0,0,.18)'; ell(c, 0, r + 4, r * 0.8, 6); c.fill();
    paintBody(c, sk.style, PALS[sk.pal][6], r, 6);
    drawFace(c, r, { lx: Math.sin(t) * 0.7, ly: 0.2, blink: SAVE.motion && ((t * 1000) % 3900) < 130, happy: true });
    c.restore();
  }
  document.addEventListener('click', function (e) { if (e.target && e.target.id === 'mascot') { mascot.wt = 0; mascot.wa = 0.26; sfx.merge(3, 1); } });

  // desktop side panels (use the empty width next to the portrait game)
  var sideT = 0;
  function layoutSide() {
    var wr = wrap.getBoundingClientRect(), free = (window.innerWidth - wr.width) / 2 - 22, w = Math.min(230, free);
    var L = document.getElementById('sideL'), R = document.getElementById('sideR');
    if (w < 140) { L.hidden = true; R.hidden = true; return; }
    L.hidden = false; R.hidden = false;
    L.style.width = R.style.width = w + 'px';
    L.style.left = (wr.left - w - 14) + 'px'; R.style.left = (wr.right + 14) + 'px';
    L.style.top = R.style.top = (wr.top + 16) + 'px';
  }
  function updateSide(now) {
    if (now - sideT < 400) return; sideT = now;
    var L = document.getElementById('sideL'), R = document.getElementById('sideR'); if (L.hidden) return;
    var d = SAVE.daily, today = todayNum(), used = d.day === today || SAVE.dailyStart === today;
    var ms = 86400000 - (Date.now() % 86400000), hh = Math.floor(ms / 3600000), mm = Math.floor(ms % 3600000 / 60000);
    L.innerHTML = '<h3>Daily Jar #' + today + '</h3><p>' + (used ? (d.day === today ? 'Today: <b>' + d.score + '</b>' : 'Ranked try used') + '<br>Next jar in ' + hh + 'h ' + (mm < 10 ? '0' : '') + mm + 'm' : 'Your ranked try is ready.') + '</p>' +
      '<p>Streak: <b>' + SAVE.streak + '</b>' + (SAVE.freeze > 0 ? ' (+1 freeze)' : '') + '</p><p>Best: <b>' + ((G.state === 'play' || G.state === 'paused') && G.mode !== 'practice' ? Math.max(SAVE.best, G.score) : SAVE.best) + '</b><br>Coins: <b>' + SAVE.coins + '</b></p>';
    var sk = curSkin(), html = '<h3>Evolution</h3><ul class="evo">';
    for (var i = TIERS.length - 1; i >= 0; i--) {
      var col = skinColors(sk, i).base, st = i <= G.topTier ? 'got' : (i === G.topTier + 1 ? 'next' : '');
      html += '<li class="' + st + '"><i style="background:' + col + '"></i>' + (i + 1) + ' ' + TIERS[i].n + '</li>';
    }
    R.innerHTML = html + '</ul>';
  }

  // ---------- loop ----------
  var last = performance.now(), acc = 0, paused = false;
  var sapOn = false, sapHold = false;   // Swipe And Play: set by the block near the end of this file
  function frame(now) {
    if (sapHold) { last = now; requestAnimationFrame(frame); return; }   // the feed paused the game: hold every frame still
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (G.state === 'play' && !paused) {
      acc += dt;
      var steps = 0;
      while (acc >= 1 / 60 && steps < 4) { update(1 / 60); acc -= 1 / 60; steps++; if (G.state !== 'play') break; }
      if (steps === 4) acc = 0;
    } else acc = 0;
    var sb = document.getElementById('btnShake');
    if (!sb.hidden) { var lbl = G.shakeCd > 0 ? 'Shake ' + Math.ceil(G.shakeCd) : 'SHAKE'; if (sb.textContent !== lbl) { sb.textContent = lbl; sb.disabled = G.shakeCd > 0; } }
    drawMascot(now); updateSide(now); updateCulprit();
    draw();
    requestAnimationFrame(frame);
  }

  // ---------- run end ----------
  function checkAch() {
    var list = [];
    ACH.forEach(function (a) { if (SAVE.ach.indexOf(a.id) < 0 && a.ok(G, SAVE)) { SAVE.ach.push(a.id); SAVE.coins += a.coins; list.push({ t: a.t, coins: a.coins }); } });
    return list;
  }

  function endRun() {
    if (G.q && !G.ended) { endQuest(false, 'Jar full!'); return; }
    if (G.ended) return; G.ended = true;
    G.state = 'over'; coachShow2(false); sfx.over(); MeldropAds.gameplayStop(); floaters.length = 0;
    document.getElementById('btnPause').hidden = true;
    document.getElementById('btnAgain').textContent = 'Play again';
    var score = G.score, prevBest = SAVE.best, newBest = G.mode !== 'practice' && score > SAVE.best;
    if (newBest) SAVE.best = score;
    document.getElementById('btnShake').hidden = true;
    var raw = score > 0 ? Math.floor(score / 10) + 10 + (G.mode === 'daily' ? 20 : 0) : 0;
    var earn = Math.max(0, raw - G.paid); G.paid = raw;
    SAVE.coins += earn;
    if (!G.counted) { G.counted = true; SAVE.runs++; sessionRuns++; runsSinceAd++; }
    if (G.mode === 'daily') finalizeDaily(score, G.topTier, G.bestChain);
    var newAch = checkAch().map(function (a) { earn += a.coins; return a.t + ' +' + a.coins; });
    save();
    var counts = 0; world.bodies.forEach(function (b) { if (b.tier === G.topTier) counts++; });
    var tn = TIERS[G.topTier].n, msg = 'Top blob: ' + tn + (G.bestChain >= 2 ? ' \u00B7 best chain x' + G.bestChain : '');
    var cb = world.bodies.filter(function (q) { return q.id === G.culprit; })[0];
    if (cb) msg += '\nA ' + TIERS[cb.tier].n + ' stayed above the line.';
    var near = [];
    if (!newBest && SAVE.best > score && score >= SAVE.best * 0.7) near.push('Only ' + (SAVE.best - score) + ' points from your best!');
    if (G.topTier < TOP) {
      if (counts >= 2) near.push('You had two ' + tn + 's: merge them for ' + article(TIERS[G.topTier + 1].n) + ' ' + TIERS[G.topTier + 1].n + '!');
      else if (counts === 1) near.push('One more ' + tn + ' makes ' + article(TIERS[G.topTier + 1].n) + ' ' + TIERS[G.topTier + 1].n + '!');
    }
    if (score < 120 && G.drops < 30) near.push('Tip: spread your drops across the whole jar.');
    if (near.length) msg += '\n' + near[0];
    if (G.mode === 'daily' && score < 50) msg += '\nScore 50+ keeps your streak going.';
    if (playTime > breakAt) { breakAt += 3600; msg += '\nYou have been playing for an hour. A short break is a good idea!'; }
    var nextSkin = SKINS.filter(function (s) { return s.price > 0 && SAVE.owned.indexOf(s.id) < 0; })[0], skinNote = '';
    var bar = document.getElementById('ovBarWrap'), goal = document.getElementById('btnSkinGoal');
    bar.hidden = !nextSkin; goal.hidden = true;
    if (nextSkin) {
      var have = Math.min(SAVE.coins, nextSkin.price);
      document.getElementById('ovBar').style.width = Math.round(100 * have / nextSkin.price) + '%';
      skinNote = nextSkin.name + ' ' + have + '/' + nextSkin.price;
      if (SAVE.coins >= nextSkin.price) { goal.hidden = false; goal.textContent = 'Get ' + nextSkin.name + '!'; }
    }
    if (newAch.length) msg += '\nAchievement: ' + newAch.join(', ');
    if (newBest && prevBest > 0 && score >= 500) MeldropAds.happy();
    document.getElementById('ovTitle').textContent = newBest && prevBest > 0 ? 'New best!' : 'Jar full!';
    document.getElementById('ovScore').textContent = score;
    document.getElementById('ovBest').textContent = 'Best ' + SAVE.best + (G.mode === 'daily' ? ' · Daily #' + todayNum() + ' · streak ' + SAVE.streak : G.mode === 'practice' ? ' · practice (not ranked)' : '');
    document.getElementById('ovMsg').textContent = msg;
    document.getElementById('ovCoins').textContent = '+' + earn + ' coins' + (skinNote ? ' \u00B7 next skin ' + skinNote : '');
    document.getElementById('ovShared').textContent = '';
    var rev = document.getElementById('btnRevive');
    rev.hidden = G.revived || score < 150 || G.mode === 'daily';
    rev.disabled = false;
    rev.querySelector('small').textContent = MeldropAds.provider() === 'none' ? 'free for now' : 'watch a short video';
    document.getElementById('btnShare').hidden = !(G.mode === 'daily');
    var card = document.getElementById('ovCard'); card.hidden = G.mode !== 'daily'; if (G.mode === 'daily') card.textContent = shareText();
    show('over');
    track('run_end', { mode: G.mode, score: score, top: G.topTier, chain: G.bestChain, secs: Math.round((performance.now() - G.startedAt) / 1000), drops: G.drops });
    if (sapOn) sapOver(score);
  }

  function finalizeDaily(score, top, chain) {
    var day = todayNum();
    SAVE.daily = { day: day, score: score, top: top, chain: chain };
    if (score >= 50 && SAVE.lastDay !== day) {
      if (SAVE.lastDay === day - 1) SAVE.streak++;
      else if (SAVE.lastDay === day - 2 && SAVE.freeze > 0) { SAVE.freeze--; SAVE.streak++; toast('Streak freeze used!'); }
      else SAVE.streak = 1;
      SAVE.lastDay = day;
      if (SAVE.streak % 7 === 0) SAVE.freeze = Math.min(1, (SAVE.freeze || 0) + 1);
    }
    save();
  }

  function quitRun() {
    if (G.ended || (G.state !== 'play' && G.state !== 'paused')) return;
    if (G.mode === 'daily' && G.drops === 0) return;
    G.ended = true; var score = G.score;
    if (G.mode !== 'practice' && G.mode !== 'quest' && score > SAVE.best) SAVE.best = score;
    var raw = score > 0 ? Math.floor(score / 10) + 10 + (G.mode === 'daily' ? 20 : 0) : 0;
    SAVE.coins += Math.max(0, raw - G.paid); G.paid = raw;
    if (!G.counted) { G.counted = true; SAVE.runs++; }
    checkAch();
    if (G.mode === 'daily') finalizeDaily(score, G.topTier, G.bestChain); else save();
    MeldropAds.gameplayStop();
  }

  function doShake() {
    if (G.state !== 'play' || G.shakeCd > 0) return;
    G.shakeCd = SHAKE_CD;
    world.bodies.forEach(function (b) { b.vy -= 420 + Math.random() * 140; b.vx += (Math.random() - 0.5) * 220; b.age = Math.min(b.age, 0.4); });
    G.overT = Math.max(0, G.overT - 1.5); G.shake = SAVE.motion ? 8 : 0; G.cd = Math.max(G.cd, 0.2);
    sfx.thud(3000); track('shake', { score: G.score }); if (coach.on && coach.step === 4) coachEnd(false);
  }

  // ---------- quests ----------
  var questIdx = 0;
  // ---------- bomb blobs: fuse starts when it touches something, then it blasts nearby blobs and melts nearby ice ----------
  var BOMB_R = 95, BOMB_FUSE = 1.1;
  function drawBombAt(c, x, y, r, t, fuse, spawn) {
    var pulse = fuse > 0 ? 1 + 0.07 * Math.sin(fuse * 28) : 1, pop = SAVE.motion ? easeOutBack(Math.min(1, spawn == null ? 1 : spawn)) : 1, k = pulse * pop;
    c.save(); c.translate(x, y); c.scale(k, k);
    c.save(); c.shadowColor = 'rgba(20,5,50,.4)'; c.shadowBlur = r * 0.28 * scale; c.shadowOffsetY = r * 0.1 * scale;
    c.fillStyle = '#12101c'; ell(c, 0, 0, r, r); c.fill(); c.restore();
    var gr = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.05, 0, 0, r * 1.15); gr.addColorStop(0, '#8a86a6'); gr.addColorStop(0.35, '#4a4663'); gr.addColorStop(1, '#14121f');
    c.fillStyle = gr; ell(c, 0, 0, r - 0.6, r - 0.6); c.fill();
    if (fuse > 0) { var a = 0.25 + 0.25 * Math.sin(fuse * 30); c.fillStyle = 'rgba(255,70,60,' + a + ')'; ell(c, 0, 0, r - 0.6, r - 0.6); c.fill(); }
    c.lineWidth = Math.max(1.6, r * 0.06); c.strokeStyle = fuse > 0 ? '#ff6a5a' : '#0a0912'; ell(c, 0, 0, r - c.lineWidth / 2, r - c.lineWidth / 2); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.85)'; ell(c, -r * 0.34, -r * 0.5, r * 0.3, r * 0.14, -0.65); c.fill(); ell(c, -r * 0.62, -r * 0.18, r * 0.06, r * 0.06); c.fill();
    drawFace(c, r, { lx: 0, ly: 0.4, blink: false, worried: fuse > 0, happy: false });
    // fuse + spark
    c.lineCap = 'round'; c.strokeStyle = '#8a5a2b'; c.lineWidth = Math.max(2, r * 0.1);
    c.beginPath(); c.moveTo(0, -r * 0.92); c.quadraticCurveTo(r * 0.12, -r * 1.25, r * 0.38, -r * 1.3); c.stroke();
    var sp = SAVE.motion ? 0.7 + 0.3 * Math.sin((t || 0) * 18 + x) : 1, sx = r * 0.38, sy = -r * 1.3, sr = r * (fuse > 0 ? 0.3 : 0.2) * sp;
    c.fillStyle = '#ffd24a'; c.beginPath(); for (var i = 0; i < 8; i++) { var an = i * Math.PI / 4, rad = i % 2 ? sr * 0.45 : sr; c.lineTo(sx + Math.cos(an) * rad, sy + Math.sin(an) * rad); } c.closePath(); c.fill();
    c.fillStyle = '#fff6c8'; c.beginPath(); c.arc(sx, sy, sr * 0.3, 0, 6.2832); c.fill();
    c.restore();
  }
  function bombTick(dt) {
    var B = world.bodies, i, j, bm = null;
    for (i = 0; i < B.length; i++) {
      var b = B[i]; if (!b.bomb || b.dead) continue;
      if (!b.fuse) {
        var touch = b.y >= JAR.b - b.r - 1.5;
        for (j = 0; j < B.length && !touch; j++) { var o = B[j]; if (o === b || o.dead) continue; var dx = o.x - b.x, dy = o.y - b.y, rr = o.r + b.r + 2; if (dx * dx + dy * dy <= rr * rr) touch = true; }
        if (touch && b.age > 0.15) b.fuse = 0.001;
      } else { b.fuse += dt; if (b.fuse >= BOMB_FUSE && !bm) bm = b; }
    }
    if (bm) explodeBomb(bm);
  }
  function explodeBomb(bm) {
    var gain = 0, n = 0;
    world.bodies.forEach(function (o) {
      if (o === bm || o.dead) return;
      var dx = o.x - bm.x, dy = o.y - bm.y; if (dx * dx + dy * dy > (BOMB_R + o.r * 0.5) * (BOMB_R + o.r * 0.5)) return;
      if (o.bomb) { o.fuse = Math.max(o.fuse, BOMB_FUSE - 0.25); return; }   // chain reaction
      if (o.ice) { o.ice = false; o.age = Math.max(o.age, 0.06); G.melted++; addFx(o.x, o.y, '#bfefff', 14, 200); floaters.push({ x: o.x, y: o.y - o.r, text: 'MELTED', life: 1, big: false }); return; }
      o.dead = true; n++; gain += TIERS[o.tier].s; addFx(o.x, o.y, skinColors(curSkin(), o.tier).light, 8, 180);
    });
    bm.dead = true; G.score += gain;
    addFx(bm.x, bm.y, '#ffb347', 40, 380); particles.push({ kind: 'ring', x: bm.x, y: bm.y, r: 10, vr: 420, life: 0.4, max: 0.4, c: '#ffd24a' });
    floaters.push({ x: bm.x, y: bm.y - 20, text: n ? 'BOOM +' + gain : 'BOOM', life: 1.2, big: true });
    G.shake = SAVE.motion ? 12 : 0; G.flash = SAVE.motion ? 0.6 : 0; sfx.boom();
    world.bodies = world.bodies.filter(function (x) { return !x.dead; });
    track('bomb', { cleared: n });
  }

  function prefill(q) {
    (q.pre || []).forEach(function (p, i) {
      var rad = TIERS[p[0]].r, x = JAR.l + rad + (JAR.r - JAR.l - 2 * rad) * p[1];
      var b = world.add(p[0], x, JAR.b - rad - i * 2, rad); b.age = 1; b.spawn = 1; if (p[2]) b.ice = true;
    });
    for (var s = 0; s < 150; s++) world.step(1 / 60);
    world.impacts.length = 0; world.bodies.forEach(function (b) { b.wt = 9; b.vx = b.vy = 0; });
  }
  function meltNear(a, b) {
    world.bodies.forEach(function (o) {
      if (!o.ice) return;
      var near = [a, b].some(function (m) { var dx = o.x - m.x, dy = o.y - m.y, rr = o.r + m.r + 16; return dx * dx + dy * dy <= rr * rr; });
      if (!near) return;
      o.ice = false; o.age = Math.max(o.age, 0.06); G.melted++;
      addFx(o.x, o.y, '#bfefff', 14, 200); floaters.push({ x: o.x, y: o.y - o.r, text: 'MELTED', life: 1, big: false });
    });
  }
  function drawIce(c, r) {
    c.save(); c.fillStyle = 'rgba(120,200,255,.62)'; c.beginPath(); c.arc(0, 0, r, 0, 6.2832); c.fill();
    c.lineWidth = 3; c.strokeStyle = 'rgba(240,252,255,.95)'; c.stroke();
    c.lineWidth = 2.5; c.strokeStyle = '#ffffff'; c.beginPath(); for (var k = 0; k < 3; k++) { var an = k * 1.0472; c.moveTo(-Math.cos(an) * r * 0.38, -Math.sin(an) * r * 0.38 - r * 0.3); c.lineTo(Math.cos(an) * r * 0.38, Math.sin(an) * r * 0.38 - r * 0.3); } c.stroke(); c.lineWidth = 2; c.beginPath(); c.moveTo(-r * 0.55, -r * 0.3); c.lineTo(-r * 0.2, -r * 0.7); c.moveTo(r * 0.15, -r * 0.75); c.lineTo(r * 0.5, -r * 0.4); c.moveTo(r * 0.45, r * 0.15); c.lineTo(r * 0.7, r * 0.0); c.stroke();
    c.restore();
  }
  function questText() {
    var g = G.q.goal, left = Math.max(0, G.q.drops - G.drops);
    return (g.type === 'tier' ? 'Make a ' + TIERS[g.tier].n : g.type === 'score' ? 'Score ' + g.n : 'Melt ice ' + G.melted + '/' + g.n) + '  \u00B7  ' + left + ' drops left';
  }
  function questMet() {
    var g = G.q.goal;
    return g.type === 'tier' ? G.topTier >= g.tier : g.type === 'score' ? G.score >= g.n : G.melted >= g.n;
  }
  function questTick() {
    if (!G.q || G.ended) return;
    if (questMet()) { if (!G.qWinAt) G.qWinAt = G.t; if (G.t - G.qWinAt > 0.9) endQuest(true); return; }
    if (G.drops >= G.q.drops && G.t - G.dropT > 3 && G.t - G.lastMerge > 2.5) endQuest(false, 'Out of drops');
  }
  function endQuest(win, why) {
    if (G.ended) return; G.ended = true; G.qWon = win;
    G.state = 'over'; coachShow2(false); if (win) sfx.golden(); else sfx.over(); MeldropAds.gameplayStop(); floaters.length = 0;
    document.getElementById('btnPause').hidden = true; document.getElementById('btnShake').hidden = true;
    var q = G.q, used = G.drops, stars = win ? (used <= q.stars[0] ? 3 : used <= q.stars[1] ? 2 : 1) : 0, earn = 0;
    if (win) { var prev = SAVE.quest[q.id] || 0; earn = (prev === 0 ? 25 : 0) + 10 * Math.max(0, stars - prev); SAVE.quest[q.id] = Math.max(prev, stars); SAVE.coins += earn; }
    if (!G.counted) { G.counted = true; SAVE.runs++; sessionRuns++; runsSinceAd++; }
    save();
    var more = questIdx + 1 < LEVELS.length;
    document.getElementById('ovTitle').textContent = win ? 'Level complete!' : (why || 'Out of drops');
    document.getElementById('ovScore').textContent = win ? '\u2605'.repeat(stars) + '\u2606'.repeat(3 - stars) : '\u2606\u2606\u2606';
    document.getElementById('ovBest').textContent = 'Level ' + q.id + ': ' + q.name;
    document.getElementById('ovMsg').textContent = win ? 'Drops used: ' + used + ' of ' + q.drops + (stars < 3 ? '\nFewer drops earn more stars.' : '\nPerfect!')
      : 'Goal: ' + questText().split('  ')[0] + (why === 'Jar full!' ? '\nA blob stayed above the line.' : '\nYou ran out of drops. Try again!');
    document.getElementById('ovCoins').textContent = earn ? '+' + earn + ' coins' : '';
    document.getElementById('ovBarWrap').hidden = true; document.getElementById('btnSkinGoal').hidden = true;
    document.getElementById('btnRevive').hidden = true; document.getElementById('btnShare').hidden = true; document.getElementById('ovCard').hidden = true;
    document.getElementById('ovShared').textContent = '';
    document.getElementById('btnAgain').textContent = win && more ? 'Next level' : win ? 'Play again' : 'Try again';
    show('over');
    track('quest_end', { id: q.id, win: win, drops: used, stars: stars });
  }
  function renderQuests() {
    var list = document.getElementById('questList'); list.innerHTML = '';
    var firstOpen = 0;
    LEVELS.forEach(function (q, i) {
      var st = SAVE.quest[q.id] || 0, open = i === 0 || (SAVE.quest[LEVELS[i - 1].id] || 0) > 0;
      if (open && !st && !firstOpen) firstOpen = i + 1;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'qtile' + (open ? '' : ' locked') + (open && !st ? ' now' : ''); b.disabled = !open;
      var goal = q.goal.type === 'tier' ? 'Make a ' + TIERS[q.goal.tier].n : q.goal.type === 'score' ? 'Score ' + q.goal.n : 'Melt ' + q.goal.n + ' ice';
      b.title = q.name + ': ' + goal + ' in ' + q.drops + ' drops';
      b.innerHTML = '<b>' + q.id + '</b><i>' + (open ? '\u2605'.repeat(st) + '\u2606'.repeat(3 - st) : '\uD83D\uDD12') + '</i>';
      b.onclick = function () { sfx.click(); audioOn(); questIdx = i; startRun('quest'); };
      list.appendChild(b);
    });
    var cur = LEVELS[Math.max(0, (firstOpen || LEVELS.length) - 1)], info = document.getElementById('questInfo');
    var cg = cur.goal.type === 'tier' ? 'Make a ' + TIERS[cur.goal.tier].n : cur.goal.type === 'score' ? 'Score ' + cur.goal.n : 'Melt ' + cur.goal.n + ' ice blobs';
    if (info) info.textContent = 'Next: level ' + cur.id + ' \u00B7 ' + cg + ' \u00B7 ' + cur.drops + ' drops';
    setTimeout(function () { var n = list.querySelector('.now'); if (n && n.scrollIntoView) n.scrollIntoView({ block: 'center' }); }, 0);
  }

  function revive() {
    var btn = document.getElementById('btnRevive'); btn.disabled = true;
    track('ad_request', { type: 'rewarded' });
    MeldropAds.showRewarded().then(function (ok) {
      if (!ok) { btn.disabled = false; toast('Video not available'); return; }
      track('ad_reward', { type: 'rewarded' });
      var B = world.bodies.slice().sort(function (a, b) { return (a.y - a.r) - (b.y - b.r); });
      for (var i = 0; i < 3 && i < B.length; i++) { B[i].dead = true; addFx(B[i].x, B[i].y, '#fff', 16, 200); }
      world.bodies = world.bodies.filter(function (x) { return !x.dead; });
      G.revived = true; G.ended = false; G.overT = 0; G.immune = 3; G.cd = 0.5; G.state = 'play';
      hideAll(); document.getElementById('btnPause').hidden = false; document.getElementById('btnShake').hidden = false; MeldropAds.gameplayStart();
    });
  }

  function playAgain() {
    var mode = G.mode === 'daily' ? 'practice' : G.mode;
    if (mode === 'quest' && G.qWon && questIdx + 1 < LEVELS.length) questIdx++;
    var now = Date.now();
    if (sessionRuns >= 2 && runsSinceAd >= 3 && now - lastAdTs >= 90000) {
      runsSinceAd = 0; lastAdTs = now; track('ad_request', { type: 'interstitial' });
      MeldropAds.showInterstitial().then(function () { startRun(mode); });
    } else startRun(mode);
  }

  function shareText() {
    var d = SAVE.daily, top = d.top, ladder = '';
    for (var i = 0; i < TIERS.length; i++) ladder += i <= top ? LADDER_EMOJI[i] : '⬜';
    return 'Meldrop Daily #' + d.day + '\nScore ' + d.score + ' · Top: ' + LADDER_EMOJI[top] + ' ' + TIERS[top].n + ' · Best chain x' + Math.max(1, d.chain) + '\n' + ladder + (SAVE.streak > 0 ? '\nStreak ' + SAVE.streak + ' 🔥' : '') + (/example/.test(SITE_URL) ? '' : '\n' + SITE_URL);
  }
  function share() {
    var text = shareText(); track('share_click', {});
    var done = function (m) { document.getElementById('ovShared').textContent = m; };
    if (navigator.share) { navigator.share({ text: text }).then(function () { done('Shared!'); }).catch(function () {}); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done('Copied! Paste it anywhere.'); }, function () { done(text); });
    else done(text);
  }

  // ---------- UI ----------
  var SCREENS = ['menu', 'howto', 'skins', 'over', 'pause', 'quests'];
  function hideAll() { SCREENS.forEach(function (s) { document.getElementById(s).hidden = true; }); }
  function show(id) { hideAll(); document.getElementById(id).hidden = false; if (id === 'menu') refreshMenu(); if (id === 'skins') renderSkins(); if (id === 'quests') renderQuests(); }
  function toast(m, ms) { var t = document.getElementById('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(function () { t.classList.remove('show'); }, ms || 1800); }
  function refreshMenu() {
    document.getElementById('stCoins').textContent = SAVE.coins;
    document.getElementById('stBest').textContent = SAVE.best;
    document.getElementById('stStreak').textContent = SAVE.streak + (SAVE.freeze > 0 ? ' (+freeze)' : '');
    var d = SAVE.daily, today = todayNum();
    document.getElementById('dailyInfo').textContent = '#' + today + (d.day === today ? ' · done ' + d.score : SAVE.dailyStart === today ? ' · try used' : ' · try ready (counts from your first drop)');
    var used = d.day === today || SAVE.dailyStart === today;
    var msLeft = 86400000 - (Date.now() % 86400000), hLeft = Math.floor(msLeft / 3600000);
    if (!used && SAVE.streak > 0 && SAVE.lastDay === today - 1) document.getElementById('dailyInfo').textContent += ' · keep your ' + SAVE.streak + '-day streak (' + hLeft + 'h)';
    if (used) { var ms = 86400000 - (Date.now() % 86400000), hh = Math.floor(ms / 3600000), mm = Math.floor(ms % 3600000 / 60000); document.getElementById('dailyInfo').textContent += ' · next in ' + hh + 'h ' + (mm < 10 ? '0' : '') + mm + 'm'; }
    document.getElementById('btnSound').textContent = 'Sound: ' + (!SAVE.sound ? 'off' : SAVE.low ? 'low' : 'on');
    document.getElementById('btnMotion').textContent = 'Motion: ' + (SAVE.motion ? 'full' : 'reduced');
    document.getElementById('btnNumbers').textContent = 'Numbers: ' + (SAVE.numbers ? 'on' : 'off');
    G.state = 'menu'; document.getElementById('btnPause').hidden = true; document.getElementById('btnShake').hidden = true;
  }
  var confirmId = null;
  function renderSkins() {
    document.getElementById('skCoins').textContent = SAVE.coins;
    var list = document.getElementById('skinList'); list.innerHTML = '';
    SKINS.forEach(function (s) {
      var d = document.createElement('div'); d.className = 'skin' + (SAVE.skin === s.id ? ' on' : ''); d.style.background = 'linear-gradient(' + THEMES[s.theme].top + ',' + THEMES[s.theme].bot + ')'; d.style.color = THEMES[s.theme].ink;
      var dots = document.createElement('div'); dots.className = 'dots';
      for (var i = 0; i < 10; i++) { var e = document.createElement('i'); e.style.background = skinColors(s, i).base; dots.appendChild(e); }
      var nm = document.createElement('div'); nm.textContent = s.name;
      var b = document.createElement('button'); var owned = SAVE.owned.indexOf(s.id) >= 0 || s.price === 0;
      b.textContent = SAVE.skin === s.id ? 'Equipped' : owned ? 'Equip' : 'Buy ' + s.price;
      b.onclick = function () {
        sfx.click();
        if (owned) { SAVE.skin = s.id; spriteCache = {}; applyTheme(); prebuildSprites(); }
        else if (SAVE.coins >= s.price) { if (s.price >= 700 && confirmId !== s.id) { confirmId = s.id; b.textContent = 'Confirm ' + s.price + '?'; return; } confirmId = null; SAVE.coins -= s.price; SAVE.owned.push(s.id); SAVE.skin = s.id; spriteCache = {}; applyTheme(); prebuildSprites(); track('skin_unlock', { id: s.id }); }
        else { toast('Need ' + (s.price - SAVE.coins) + ' more coins'); return; }
        save(); renderSkins();
      };
      d.appendChild(dots); d.appendChild(nm); d.appendChild(b); list.appendChild(d);
    });
  }
  function pauseGame() { if (G.state !== 'play') return; coachShow2(false); paused = true; G.state = 'paused'; MeldropAds.gameplayStop(); quitArm = 0; document.getElementById('btnQuit').textContent = 'Quit to menu'; show('pause'); }
  function resumeGame() { if (G.state !== 'paused') return; coachShow(); paused = false; G.state = 'play'; hideAll(); G.startedAt = performance.now(); MeldropAds.gameplayStart(); }

  function $(id) { return document.getElementById(id); }
  $('btnPlay').onclick = function () { audioOn(); sfx.click(); startRun('classic'); };
  $('btnDaily').onclick = function () {
    audioOn(); sfx.click();
    if (SAVE.daily.day === todayNum() || SAVE.dailyStart === todayNum()) { toast('Daily try used - practice on the same jar'); startRun('practice'); } else startRun('daily');
  };
  $('btnSkins').onclick = function () { sfx.click(); show('skins'); };
  $('coachSkip').onclick = function () { sfx.click(); coachEnd(true); };
  $('btnReplayTut').onclick = function () { sfx.click(); audioOn(); SAVE.coach = false; save(); startRun('practice'); };
  $('btnQuests').onclick = function () { sfx.click(); show('quests'); };
  $('btnHow').onclick = function () { sfx.click(); show('howto'); };
  $('btnSound').onclick = function () { if (!SAVE.sound) { SAVE.sound = true; SAVE.low = false; } else if (!SAVE.low) SAVE.low = true; else SAVE.sound = false; save(); refreshMenu(); audioOn(); sfx.click(); };
  $('btnMotion').onclick = function () { SAVE.motion = !SAVE.motion; save(); refreshMenu(); };
  $('btnShake').onclick = doShake;
  $('btnSkinGoal').onclick = function () { sfx.click(); show('skins'); };
  $('btnSettings').onclick = function () { var r = $('settingsRow'); r.hidden = !r.hidden; $('menu').classList.toggle('compact', !r.hidden); sfx.click(); };
  $('btnNumbers').onclick = function () { SAVE.numbers = !SAVE.numbers; save(); refreshMenu(); };
  Array.prototype.forEach.call(document.querySelectorAll('.back'), function (b) { b.onclick = function () { sfx.click(); show('menu'); }; });
  $('btnRevive').onclick = revive;
  $('btnAgain').onclick = function () { audioOn(); playAgain(); };
  $('btnShare').onclick = share;
  $('btnMenu').onclick = function () { show('menu'); };
  $('btnPause').onclick = pauseGame;
  $('btnResume').onclick = resumeGame;
  $('btnQuit').onclick = function () {
    if (G.mode === 'daily' && G.drops > 0 && !quitArm) { quitArm = 1; $('btnQuit').textContent = 'Tap again: counts as your ranked try'; return; }
    quitRun();
    quitArm = 0; $('btnQuit').textContent = 'Quit to menu'; paused = false; G.state = 'menu'; coachShow2(false); show('menu');
  };

  // ---------- input ----------
  function toLogical(e) { var r = canvas.getBoundingClientRect(); return (e.clientX - r.left) / r.width * W; }
  canvas.addEventListener('pointerdown', function (e) { audioOn(); if (G.state === 'play') { G.aimX = clampAim(toLogical(e), G.cur); if (G.hint === 0) G.hint = 1; } });
  canvas.addEventListener('pointermove', function (e) { if (G.state === 'play') { G.aimX = clampAim(toLogical(e), G.cur); if (G.hint === 0) G.hint = 1; } });
  canvas.addEventListener('pointerup', function (e) { if (G.state === 'play') { G.aimX = clampAim(toLogical(e), G.cur); dropBlob(); } });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { keys[e.key] = true; e.preventDefault(); }
    else if (e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); if (G.state === 'play') dropBlob(); }
    else if (e.key === 'r' || e.key === 'R') {
      if (paused && G.state !== 'over') return;
      if (G.state === 'play' && G.mode !== 'daily') { var nw = performance.now(); if (nw - restartArm < 1500) startRun(G.mode); else { restartArm = nw; toast('Press R again to restart'); } }
      else if (G.state === 'over') playAgain();
    }
    else if (e.key === 's' || e.key === 'S') doShake();
    else if (e.key === 'p' || e.key === 'P') { if (G.state === 'play') pauseGame(); else if (G.state === 'paused') resumeGame(); }
  });
  window.addEventListener('keyup', function (e) { keys[e.key] = false; });
  window.addEventListener('pagehide', function () { quitRun(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && !sapOn) pauseGame(); });   // in the feed, the feed pauses

  // ---------- boot ----------
  MeldropAds.init({
    onPause: function () { paused = true; if (actx && actx.state === 'running') actx.suspend(); },
    onResume: function () { if (G.state !== 'paused') paused = false; if (actx && SAVE.sound) actx.resume(); },
    onMute: function (muted) { if (!actx) return; if (muted) { if (actx.state === 'running') actx.suspend(); } else if (SAVE.sound) actx.resume(); }
  }).then(function () { try { syncCloud(); } catch (e) {} });
  var skinParam = /[?&]skin=([a-z]+)/.exec(location.search); if (skinParam && SKINS.some(function (k) { return k.id === skinParam[1]; })) previewSkin = skinParam[1];
  applyTheme(); resize(); spriteCache = {}; layoutSide(); prebuildSprites(); show('menu'); MeldropAds.loadingDone(); track('session_start', { provider: MeldropAds.provider() });
  requestAnimationFrame(frame);
  if (/[?&]test=1/.test(location.search)) window.MELDROP_TEST = { G: G, coach: coach, world: world, LEVELS: LEVELS, TIERS: TIERS, SAVE: SAVE, genLevel: genLevel, CAL: CAL, GEN_MAX: GEN_MAX, startCustom: function (q) { LEVELS.push(q); questIdx = LEVELS.length - 1; startRun('quest'); LEVELS.pop(); }, step: function (n) { for (var k = 0; k < n && G.state === "play"; k++) update(1 / 60); }, startQuest: function (i) { questIdx = i; startRun('quest'); }, dropAt: function (x) { G.aimX = clampAim(x, G.cur); G.cd = 0; dropBlob(); } };

  // ---------- Swipe And Play (sap-sdk.js) ----------
  // In the feed the game has no menu: the feed starts 'preview' (a silent self-playing demo that never ends) or 'play'
  // (a classic run), pauses and resumes it, and shows its own result card when SAP.over() is called.
  var sapMode = null, sapSent = -1, sapSoundOn = true;
  function sapMute() {
    shotMute = sapMode !== 'play' || !sapSoundOn;
    if (!actx) return;
    try { if (shotMute || sapHold) { if (actx.state === 'running') actx.suspend(); } else if (actx.state === 'suspended' && SAVE.sound) actx.resume(); } catch (e) {}
  }
  function sapStart(mode) {
    sapOn = true; sapMode = mode === 'preview' ? 'preview' : 'play'; sapSent = -1; sapHold = false; paused = false;
    SAVE.coach = true;                       // no tutorial run inside the feed
    G.demo = false;
    sapMute();
    startRun('classic');
    document.getElementById('btnPause').hidden = true;   // the feed pauses the game, never the game's own pause screen
    if (sapMode === 'preview') {
      document.getElementById('btnShake').hidden = true;
      // lively from the first frame: drop a handful of blobs and let them settle before the first frame is shown
      G.immune = 99;
      for (var i = 0; i < 7; i++) {
        G.cd = 0; G.startedAt = -1e9; G.aimX = clampAim(60 + ((i * 97) % 240), G.cur); dropBlob();
        for (var s = 0; s < 40; s++) update(1 / 60);
      }
      G.startedAt = performance.now() - 1000; floaters.length = 0;
      G.demo = true; G.demoT = 0; G.demoNext = 0.25; G.demoAim = null; G.demoClr = 0; G.hint = 3;
    }
  }
  function sapStep() {
    if (G.demo) sapDemoStep();
    else if (sapMode === 'play' && G.state === 'play' && G.score !== sapSent) { sapSent = G.score; window.SAP.score(G.score); }
  }
  function sapDemoStep() {
    var dt = 1 / 60, B = world.bodies, i;
    G.immune = 1; G.hint = 3;                // the demo never ends and shows no hints
    G.demoClr = Math.max(0, G.demoClr - dt);
    var high = false;
    for (i = 0; i < B.length; i++) if (B[i].age > 0.8 && B[i].y - B[i].r < DANGER_Y + 36) { high = true; break; }
    if (high && G.demoClr <= 0) {            // keep looping: shake the jar, or pop the top blobs when the shake recharges
      G.demoClr = 1.5;
      if (G.shakeCd <= 0) doShake();
      else {
        var tops = B.slice().sort(function (a, b) { return (a.y - a.r) - (b.y - b.r); });
        for (i = 0; i < 4 && i < tops.length; i++) { tops[i].dead = true; addFx(tops[i].x, tops[i].y, '#fff', 14, 180); }
        world.bodies = world.bodies.filter(function (x) { return !x.dead; });
        B = world.bodies;
      }
    }
    if (G.demoAim == null) {                 // aim at the highest twin of the blob in hand, or somewhere in the jar
      var r = TIERS[G.cur].r, twin = null;
      for (i = 0; i < B.length; i++) if (B[i].tier === G.cur && (!twin || B[i].y < twin.y)) twin = B[i];
      G.demoAim = clampAim(twin && Math.random() < 0.8 ? twin.x + (Math.random() - 0.5) * 10 : JAR.l + r + Math.random() * (JAR.r - JAR.l - 2 * r), G.cur);
    }
    G.aimX += (G.demoAim - G.aimX) * Math.min(1, dt * 7);
    G.demoT += dt;
    if (G.cd <= 0 && G.demoT >= G.demoNext && Math.abs(G.demoAim - G.aimX) < 4) {
      G.aimX = G.demoAim; G.startedAt = Math.min(G.startedAt, performance.now() - 1000); dropBlob();
      G.demoAim = null; G.demoT = 0; G.demoNext = 0.45 + Math.random() * 0.45;
    }
  }
  function sapOver(score) {
    hideAll();                               // the feed shows its own result card (Play again, Next)
    if (sapSent !== score) { sapSent = score; window.SAP.score(score); }
    window.SAP.over(score);
  }
  if (window.SAP) {
    SAP.onMode(function (mode) { sapStart(mode); });
    SAP.onPause(function () { sapHold = true; sapMute(); });
    SAP.onResume(function () { sapHold = false; sapMute(); });
    SAP.onSound(function (on) { sapSoundOn = on; sapMute(); });
    if (SAP.framed) hideAll();               // framed by the feed: no menu while it waits to start a mode
    SAP.ready({ needsVerticalInput: false });
  }

  // store-asset scenes: ?shot=1|2 renders a frozen, deterministic mid-game picture
  (function () {
    var m = /[?&]shot=(\d)/.exec(location.search); if (!m) return;
    var n = m[1] === '1' ? 9 : 34;
    startRun('practice');
    for (var i = 0; i < n; i++) {
      G.cd = 0; G.startedAt = -1e9; G.aimX = clampAim(50 + ((i * 83) % 260), G.cur); dropBlob();
      for (var s = 0; s < 55; s++) update(1 / 60);
    }
    G.cd = 0; G.aimX = 205; G.hint = 3; floaters.length = 0; paused = true; shotMute = true;
    document.getElementById('btnPause').hidden = true;
  })();

  // debugging / test hooks
  window.__meldrop = {
    G: G, world: world, TIERS: TIERS, startRun: startRun, update: update, dropAt: function (x) { G.aimX = clampAim(x, G.cur); G.cd = 0; G.startedAt = 0; dropBlob(); },
    merge: doMerges, shareText: shareText, todayNum: todayNum, endRun: endRun, doShake: doShake, SAVE: SAVE, draw: draw, updateCulprit: updateCulprit, setSkin: function (id) { previewSkin = id; spriteCache = {}; applyTheme(); prebuildSprites(); }
  };
})();
