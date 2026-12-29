/**
 * The offline writer: when no AI service is reachable, sentences are matched against a library of
 * behaviour patterns. It covers the common things people ask for, and says so when it can't.
 */
import { t } from '@sap/shared/i18n';
import type { Action, Condition, Rule, SettingDef } from '@sap/mminer/core/schema';
import { uid } from '@sap/mminer/core/ids';
import { SONGS, songTitle } from '@sap/mminer/library/songs';
import type { BehaviourRequest, BehaviourResponse, RulesRequest, RulesResponse } from './types';

const num = (s: string | undefined, d: number) => { if (!s) return d; const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5, twice: 2 }; const v = parseFloat(s); return Number.isFinite(v) ? v : words[s.toLowerCase()] ?? d; };

function pickName(words: string, candidates: string[], exclude: string[] = []): string | null {
  const lower = words.toLowerCase();
  const sorted = [...candidates].filter((c) => !exclude.includes(c)).sort((a, b) => b.length - a.length);
  for (const c of sorted) if (lower.includes(c.toLowerCase())) return c;
  return null;
}

function nameOf(req: BehaviourRequest, hint: RegExp, fallback: string | null = null): string | null {
  const names = req.scene.objects.map((o) => o.name);
  const m = req.words.match(hint);
  if (m) { const n = pickName(m[1] ?? m[0], names, [req.object.name]); if (n) return n; }
  return fallback;
}

const ballName = (req: BehaviourRequest) => req.scene.objects.find((o) => o.builtins.includes('projectile'))?.name ?? pickName(req.words, ['shuttle', 'ball', 'puck', 'disc'])?.replace(/^./, (c) => c.toUpperCase()) ?? 'Shuttle';
const playerName = (req: BehaviourRequest) => req.scene.objects.find((o) => o.tags.includes('player'))?.name ?? 'Player';
const courtName = (req: BehaviourRequest) => req.scene.objects.find((o) => o.builtins.includes('court'))?.name ?? 'Court';

function parseChance(words: string): number | null {
  const w = words.toLowerCase();
  let m = w.match(/(\d+)\s*%/); if (m) return Number(m[1]) / 100;
  m = w.match(/(one|two|three|\d+)\s+(?:time|times)?\s*(?:out\s+of|in)\s+(\w+)/); if (m) return num(m[1], 1) / Math.max(1, num(m[2], 4));
  if (/\bhalf (of )?the time\b/.test(w)) return 0.5;
  if (/\bsometimes\b/.test(w)) return 0.3;
  if (/\brarely\b/.test(w)) return 0.1;
  if (/\boften\b/.test(w)) return 0.6;
  return null;
}

interface Pattern { test: RegExp; make(req: BehaviourRequest, m: RegExpMatchArray): BehaviourResponse; }

const S = (key: string, label: string, value: number, min: number, max: number, step = 0.1, unit?: string): SettingDef => ({ key, label, value, min, max, step, unit });

const PATTERNS: Pattern[] = [
  {
    test: /(run|go|move)s?\s+to\s+where\s+the\s+\w+\s+(will\s+)?land|returns?\s+the\s+(shuttle|ball)|hits?\s+(it|the\s+\w+)\s+(back|to\s+the)/i,
    make(req) {
      const ball = ballName(req), player = playerName(req), court = courtName(req);
      const chance = /smash/i.test(req.words) ? (parseChance(req.words.slice(req.words.toLowerCase().lastIndexOf('smash') - 40)) ?? parseChance(req.words) ?? 0.25) : 0;
      const miss = /not perfect|sometimes miss|misses a little|can miss/i.test(req.words) ? 0.3 : /never miss|perfect/i.test(req.words) ? 0 : 0.2;
      const far = /far|furthest|farthest|away from/i.test(req.words);
      const target = far ? `game.${court.replace(/\s+/g, '')}.farCornerFrom(game.${player.replace(/\s+/g, '')})` : `game.${court.replace(/\s+/g, '')}.randomSpotOn(me.side === "player" ? "opponent" : "player")`;
      const source = `behaviour("Return the ${ball.toLowerCase()}", {
  settings: { skill: ${1 - miss}, reach: 1.6, smashChance: ${chance} },
  update(me, game) {
    const ball = game.find("${ball}");
    const court = game.find("${court}");
    if (!ball || !court) return;
    if (!ball.inFlight) { me.walkTo(me.home); return; }
    const spot = ball.predictLanding();
    if (!court.isOnSide(spot, me.side)) { me.walkTo(me.home); return; }
    me.runTo(spot);
    if (me.distanceTo(ball) < this.reach && ball.lastHitBy !== me) {
      const smash = game.chance(this.smashChance);
      me.play(smash ? "smash" : "swing");
      ball.hitToward(${target}, { power: smash ? 1.35 : 1, miss: 1 - this.skill, arc: smash ? 0.35 : 0.6, by: me });
    }
  }
});
`;
      return {
        name: `Return the ${ball.toLowerCase()}`, source, from: 'offline',
        steps: [
          `Every frame, work out where ${ball} will land.`,
          `If that spot is on ${req.object.name}'s half, run there; if not, walk back home.`,
          `When ${ball} is closer than Reach, play "swing" and hit it ${far ? `to the corner furthest from ${player}` : 'to the other half'}.`,
          miss > 0 ? 'Aim is off by a small random amount; more when Skill is low.' : 'Aim is exact.',
          chance > 0 ? `${Math.round(chance * 100)}% of hits are smashes: faster and steeper.` : 'No smashes.',
        ].filter(Boolean),
        settings: [S('skill', 'Skill', 1 - miss, 0, 1, 0.05), S('reach', 'Reach', 1.6, 0.5, 3, 0.1, 'm'), S('smashChance', 'Smash', chance, 0, 1, 0.05)],
        notes: req.object.behaviours.some((b) => b.ref === 'mover') ? [] : [`${req.object.name} needs the Character mover built-in to run; it was added.`],
        needsBuiltins: ['mover', 'animator'],
      };
    },
  },
  {
    test: /(slower|tired|slow down)\s.*(rally|after|when|more than|over)\s+(\d+)/i,
    make(req, m) {
      const n = num(m[3], 12);
      const varName = req.scene.variables.find((v) => /rally|hits|count/i.test(v.name))?.name ?? 'rally';
      return {
        name: 'Stamina', from: 'offline',
        source: `behaviour("Stamina", {
  settings: { tiredAfter: ${n}, slowTo: 0.75 },
  update(me, game) {
    me.speedScale = Number(game.get("${varName}") ?? 0) > this.tiredAfter ? this.slowTo : 1;
  }
});
`,
        steps: [`Watch the ${varName} counter.`, `When it passes Tired after, move at Slow to of normal speed until it resets.`],
        settings: [S('tiredAfter', 'Tired after', n, 1, 50, 1, 'hits'), S('slowTo', 'Slow to', 0.75, 0.2, 1, 0.05)],
        notes: [],
      };
    },
  },
  {
    test: /\b(follow|chase|run after|go after)s?\b\s+(the\s+)?([\w ]+?)(\s+and|\s+when|[.,]|$)/i,
    make(req, m) {
      const target = pickName(m[3], req.scene.objects.map((o) => o.name), [req.object.name]) ?? playerName(req);
      const dist = num(req.words.match(/(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|half)\s*(m\b|metres?|meters?)/i)?.[1], 1.2);
      const touches = /touch|catch|reach/i.test(req.words);
      return {
        name: `Chase ${target}`, from: 'offline',
        source: `behaviour("Chase ${target}", {
  settings: { keepDistance: ${dist}, speed: 1 },
  update(me, game) {
    const target = game.find("${target}");
    if (!target) return;
    me.speedScale = this.speed;
    if (me.flatDistanceTo(target) > this.keepDistance) me.runTo(target.position); else me.stop();
  },${touches ? `
  on: {
    collide(me, game, other) { if (other.name === "${target}") { game.log(me.name + " caught " + other.name); me.play("cheer"); } }
  },` : ''}
});
`,
        steps: [`Run toward ${target} every frame.`, `Stop when closer than Keep distance.`, ...(touches ? [`When they touch, cheer.`] : [])],
        settings: [S('keepDistance', 'Keep distance', dist, 0.2, 10, 0.1, 'm'), S('speed', 'Speed', 1, 0.2, 3, 0.1)],
        notes: [], needsBuiltins: ['mover'],
      };
    },
  },
  {
    test: /\b(runs?|moves?|flees?|gets?)\s+away\s+from\s+(the\s+)?([\w ]+?)(\s+when|[.,]|$)/i,
    make(req, m) {
      const target = pickName(m[3], req.scene.objects.map((o) => o.name), [req.object.name]) ?? playerName(req);
      return {
        name: `Flee from ${target}`, from: 'offline',
        source: `behaviour("Flee from ${target}", {
  settings: { scaredWithin: 4, speed: 1 },
  update(me, game) {
    const t = game.find("${target}");
    if (!t) return;
    me.speedScale = this.speed;
    const d = me.flatDistanceTo(t);
    if (d < this.scaredWithin) {
      const p = me.position, q = t.position;
      me.runTo([p[0] + (p[0] - q[0]), p[1], p[2] + (p[2] - q[2])]);
    } else me.walkTo(me.home);
  }
});
`,
        steps: [`When ${target} comes within Scared within, run the other way.`, 'Otherwise walk back home.'],
        settings: [S('scaredWithin', 'Scared within', 4, 0.5, 20, 0.5, 'm'), S('speed', 'Speed', 1, 0.2, 3, 0.1)],
        notes: [], needsBuiltins: ['mover'],
      };
    },
  },
  {
    test: /\b(spin|rotate|turn)s?\b/i,
    make(req) {
      const speed = num(req.words.match(/(\d+)\s*(°|deg|degrees)?/)?.[1], 90) || 90;
      const fast = /fast|quick/i.test(req.words), slow = /slow/i.test(req.words);
      const s = fast ? 240 : slow ? 30 : speed;
      return {
        name: 'Spin', from: 'offline',
        source: `behaviour("Spin", {
  settings: { speed: ${s} },
  update(me, game, dt) { me.yaw = me.yaw + this.speed * dt; }
});
`,
        steps: [`Turn around the up axis at Speed degrees per second.`], settings: [S('speed', 'Speed', s, -720, 720, 10, '°/s')], notes: [],
      };
    },
  },
  {
    test: /\b(hover|float|bob|bounce)s?\b/i,
    make(req) {
      const h = num(req.words.match(/(\d+(?:\.\d+)?)\s*(m|cm)/i)?.[1], 0.25);
      return {
        name: 'Hover', from: 'offline',
        source: `behaviour("Hover", {
  settings: { height: ${h}, speed: 1.5 },
  start(me) { this.baseY = me.y; },
  update(me, game) { me.setPosition(me.x, this.baseY + Math.sin(game.time * this.speed * Math.PI * 2) * this.height, me.z); }
});
`,
        steps: ['Float up and down around the start height.'], settings: [S('height', 'Height', h, 0.02, 3, 0.02, 'm'), S('speed', 'Speed', 1.5, 0.1, 6, 0.1)], notes: [],
      };
    },
  },
  {
    test: /\bjump/i,
    make(req) {
      const power = num(req.words.match(/(\d+)\s*(m|high)/i)?.[1], 7);
      return {
        name: 'Jump on tap', from: 'offline',
        source: `behaviour("Jump on tap", {
  settings: { power: ${power} },
  on: {
    tapAnywhere(me, game) {
      if (!me.grounded) return;
      me.push(0, this.power, 0);
      me.play("jump");
      game.sound("jump", 0.5);
    }
  }
});
`,
        steps: ['When the player taps anywhere and the object stands on something, push it up with Power.'], settings: [S('power', 'Power', power, 1, 20, 0.5)],
        notes: req.object.physics === 'dynamic' ? [] : [`${req.object.name} needs a dynamic physics body to jump; set it in the Inspector › Physics.`],
      };
    },
  },
  {
    test: /\b(patrol|back and forth|left and right|side to side)\b/i,
    make(req) {
      const dist = num(req.words.match(/(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|half)\s*(m\b|metres?|meters?)/i)?.[1], 3);
      return {
        name: 'Patrol', from: 'offline',
        source: `behaviour("Patrol", {
  settings: { distance: ${dist}, speed: 2 },
  start(me) { this.dir = 1; },
  update(me, game, dt) {
    const x = me.x + this.dir * this.speed * dt;
    if (x > me.home[0] + this.distance) this.dir = -1;
    if (x < me.home[0] - this.distance) this.dir = 1;
    me.setPosition(x, me.y, me.z);
    me.faceTowards([me.x + this.dir, me.y, me.z]);
  }
});
`,
        steps: ['Walk left and right from the start point, turning around at Distance.'], settings: [S('distance', 'Distance', dist, 0.5, 30, 0.5, 'm'), S('speed', 'Speed', 2, 0.2, 15, 0.1, 'm/s')], notes: [],
      };
    },
  },
  {
    test: /\b(when|if)\s+(tapped|touched|the player taps|you tap)/i,
    make(req) {
      const w = req.words.toLowerCase();
      const body: string[] = [];
      const steps: string[] = [];
      if (/disappear|vanish|remove|destroy/.test(w)) { body.push('me.destroy();'); steps.push('Remove the object.'); }
      if (/grow|bigger/.test(w)) { body.push('me.setScale(me.scale[0] * 1.25);'); steps.push('Grow by a quarter.'); }
      if (/shrink|smaller/.test(w)) { body.push('me.setScale(me.scale[0] * 0.8);'); steps.push('Shrink a little.'); }
      if (/colou?r/.test(w)) { body.push('me.setColor(game.pick(["#F2B33D", "#8B6FE8", "#58A77D", "#E05A5A", "#4C8DFF"]));'); steps.push('Change to a random colour.'); }
      if (/point|score/.test(w)) { const v = req.scene.variables.find((x) => /score/i.test(x.name))?.name ?? 'score'; body.push(`game.add("${v}", 1);`); steps.push(`Add 1 to ${v}.`); }
      if (/sound|noise|beep|ding/.test(w)) { body.push('game.sound("pop");'); steps.push('Play a pop sound.'); }
      if (/jump/.test(w)) { body.push('me.push(0, 6, 0); me.play("jump");'); steps.push('Jump.'); }
      if (/cheer|celebrate|dance/.test(w)) { body.push('me.play("cheer");'); steps.push('Cheer.'); }
      if (/spin|turn/.test(w)) { body.push('me.yaw = me.yaw + 90;'); steps.push('Turn a quarter.'); }
      if (body.length === 0) { body.push('game.log(me.name + " was tapped");', 'me.play("hit");'); steps.push('Log the tap and play the hit animation.'); }
      return {
        name: 'On tap', from: 'offline',
        source: `behaviour("On tap", {
  settings: {},
  on: {
    tap(me, game) {
      ${body.join('\n      ')}
    }
  }
});
`,
        steps: [`When the player taps ${req.object.name}:`, ...steps], settings: [], notes: [],
      };
    },
  },
  {
    test: /every\s+(\d+(?:\.\d+)?|\w+)\s+seconds?,?\s+(spawn|make|add|drop|create)s?\s+(a\s+|an\s+)?([\w ]+?)(\s+at|[.,]|$)/i,
    make(req, m) {
      const every = num(m[1], 2);
      const tpl = pickName(m[4], req.scene.objects.map((o) => o.name)) ?? m[4].trim();
      return {
        name: `Spawn ${tpl}`, from: 'offline',
        source: `behaviour("Spawn ${tpl}", {
  settings: { every: ${every}, spread: 3 },
  start(me) { this.next = this.every; },
  update(me, game) {
    if (game.time < this.next) return;
    this.next = game.time + this.every;
    const p = me.position;
    game.spawn("${tpl}", [p[0] + game.random(-this.spread, this.spread), p[1] + 1, p[2] + game.random(-this.spread, this.spread)]);
  }
});
`,
        steps: [`Every ${every} s, spawn a copy of ${tpl} near ${req.object.name}.`], settings: [S('every', 'Every', every, 0.2, 30, 0.1, 's'), S('spread', 'Spread', 3, 0, 20, 0.5, 'm')], notes: [`${tpl} must exist in the scene as a template (it can be hidden).`],
      };
    },
  },
  {
    test: /\b(look at|face|watch)\s+(the\s+)?([\w ]+?)([.,]|$)/i,
    make(req, m) {
      const target = pickName(m[3], req.scene.objects.map((o) => o.name), [req.object.name]) ?? playerName(req);
      return {
        name: `Look at ${target}`, from: 'offline',
        source: `behaviour("Look at ${target}", {
  settings: {},
  update(me, game) { const t = game.find("${target}"); if (t) me.faceTowards(t); }
});
`,
        steps: [`Turn to face ${target} every frame.`], settings: [], notes: [],
      };
    },
  },
  {
    test: /\b(grow|shrink)s?\s+(over time|slowly|bigger and bigger|smaller and smaller)/i,
    make(req, m) {
      const grow = /grow/i.test(m[1]);
      return {
        name: grow ? 'Grow over time' : 'Shrink over time', from: 'offline',
        source: `behaviour("${grow ? 'Grow' : 'Shrink'} over time", {
  settings: { perSecond: ${grow ? 0.1 : -0.1}, max: 5, min: 0.1 },
  update(me, game, dt) {
    const s = Math.min(this.max, Math.max(this.min, me.scale[0] + this.perSecond * dt));
    me.setScale(s);
  }
});
`,
        steps: [`Change the size by Per second every second, between Min and Max.`], settings: [S('perSecond', 'Per second', grow ? 0.1 : -0.1, -2, 2, 0.05), S('max', 'Max', 5, 0.1, 50, 0.1), S('min', 'Min', 0.1, 0.01, 10, 0.05)], notes: [],
      };
    },
  },
  {
    test: /\b(move|fly|go|drift)s?\s+(forward|up|down|left|right|backward)/i,
    make(req, m) {
      const dir = m[2].toLowerCase();
      const v: Record<string, string> = { forward: 'const f = me.forward(); me.moveBy(f[0] * s, 0, f[2] * s);', up: 'me.moveBy(0, s, 0);', down: 'me.moveBy(0, -s, 0);', left: 'me.moveBy(-s, 0, 0);', right: 'me.moveBy(s, 0, 0);', backward: 'const f = me.forward(); me.moveBy(-f[0] * s, 0, -f[2] * s);' };
      const speed = num(req.words.match(/(\d+(?:\.\d+)?)\s*(m\/s|metres?|meters?)/i)?.[1], 2);
      return {
        name: `Move ${dir}`, from: 'offline',
        source: `behaviour("Move ${dir}", {
  settings: { speed: ${speed} },
  update(me, game, dt) { const s = this.speed * me.speedScale * dt; ${v[dir]} }
});
`,
        steps: [`Move ${dir} at Speed metres per second.`], settings: [S('speed', 'Speed', speed, 0.1, 30, 0.1, 'm/s')], notes: [],
      };
    },
  },
  {
    test: /\b(camera)\b.*\b(follow|track)s?\b/i,
    make(req) {
      const target = nameOf(req, /follows?\s+(the\s+)?([\w ]+)/i) ?? playerName(req);
      return {
        name: `Follow ${target}`, from: 'offline',
        source: `behaviour("Follow ${target}", {
  settings: { height: 5, back: 8, smooth: 6 },
  update(me, game, dt) {
    const t = game.find("${target}");
    if (!t) return;
    const want = [t.x, t.y + this.height, t.z + this.back];
    const p = me.position, k = Math.min(1, dt * this.smooth);
    me.setPosition(p[0] + (want[0] - p[0]) * k, p[1] + (want[1] - p[1]) * k, p[2] + (want[2] - p[2]) * k);
    me.entity.lookAt(t.x, t.y + 0.8, t.z);
  }
});
`,
        steps: [`Keep the camera Height above and Back behind ${target}, smoothly.`], settings: [S('height', 'Height', 5, 0, 30, 0.5, 'm'), S('back', 'Back', 8, 0, 40, 0.5, 'm'), S('smooth', 'Smoothing', 6, 1, 20, 0.5)], notes: [],
      };
    },
  },
  {
    test: /\b(count|counts) down from (\d+)/i,
    make(req, m) {
      const from = num(m[2], 30);
      const v = req.scene.variables.find((x) => /time|clock|count/i.test(x.name))?.name ?? 'timeLeft';
      return {
        name: 'Countdown', from: 'offline',
        source: `behaviour("Countdown", {
  settings: { from: ${from} },
  start(me, game) { game.set("${v}", this.from); this.acc = 0; },
  update(me, game, dt) {
    this.acc += dt;
    if (this.acc >= 1) { this.acc -= 1; const left = Math.max(0, Number(game.get("${v}")) - 1); game.set("${v}", left); if (left === 0) { game.log("Time is up"); me.emit("timeUp"); } }
  }
});
`,
        steps: [`Set ${v} to From, then take 1 off every second until 0.`], settings: [S('from', 'From', from, 1, 999, 1, 's')], notes: [`Show {${v}} on a HUD screen to see it. A rule "when ${v} is 0" can end the game.`],
      };
    },
  },
];

export function offlineBehaviour(req: BehaviourRequest): BehaviourResponse {
  for (const p of PATTERNS) {
    const m = req.words.match(p.test);
    if (m) {
      const r = p.make(req, m);
      r.notes = [...(r.notes ?? []), 'Written by the offline pattern writer (no AI service connected).'];
      return r;
    }
  }
  const safe = req.words.replace(/\*\//g, '* /');
  return {
    name: 'New behaviour', from: 'offline',
    source: `/* ${safe} */
behaviour("New behaviour", {
  settings: { speed: 1 },
  start(me, game) { game.log(me.name + ": behaviour started"); },
  update(me, game, dt) {
    // Offline writer: no pattern matched this sentence. Edit this code, or add an API key for full AI writing.
  }
});
`,
    steps: ['The offline writer did not understand this sentence.', 'A starting script was made so you can edit the code, or try different words.'],
    settings: [S('speed', 'Speed', 1, 0, 10, 0.1)],
    notes: [t('The AI was not there to help. When it answers, it can write any behaviour from words.')],
    understood: false,
  };
}

// ---------------- rules from a sentence ----------------

const cond = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
const action = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });

/** The scene variable with this name (any case), if there is one. */
function varNamed(req: RulesRequest, word: string): string | undefined {
  const lw = word.toLowerCase();
  return req.scene.variables.find((x) => x.name.toLowerCase() === lw)?.name;
}

/** "on the beat", "every 4 beats", "on every second beat", "twice a beat". */
const BEAT = /(?:\bright\s+)?(?:\bon\s+)?(?:\b(twice)\s+a|\b(?:every|each)(?:\s+(\d+(?:\.\d+)?|second|other|two|four|sixteen))?|\bon\s+the)\s+beats?\b/i;
const BEATS: Record<string, number> = { second: 2, other: 2, two: 2, four: 4, sixteen: 16 };
/** What the beat trigger has to choose from. */
const BEAT_STEPS = [0.5, 1, 2, 4, 16];

export function offlineRules(req: RulesRequest): RulesResponse {
  const w = req.words.trim();
  // "On the beat, every 4 beats: ..." says the beat twice.
  const text = w.replace(/^on\s+the\s+beat\s*[,:]\s*(?=(?:every|each|twice)\b)/i, '');
  const lower = text.toLowerCase();
  const names = req.scene.objects.map((o) => o.name);
  const findObj = (text: string) => pickName(text, names);
  const notes: string[] = [];
  const when: Condition[] = [];
  const then: Action[] = [];
  const steps: string[] = [];

  const splitAt = lower.search(/,|\bthen\b|→|->/);
  const starts = splitAt >= 0 ? text.slice(0, splitAt) : text;
  const beat = starts.match(BEAT);
  const whenText = beat ? starts.replace(BEAT, ' ') : starts;
  const thenText = splitAt >= 0 ? text.slice(splitAt + 1).replace(/^\s*then\s+/i, '') : '';

  let m: RegExpMatchArray | null;
  if ((m = whenText.match(/(every)\s+(\d+(?:\.\d+)?)\s*(s|sec|seconds?)/i))) { when.push(cond('every', { seconds: num(m[2], 1) })); steps.push(`Every ${m[2]} s`); }
  else if ((m = whenText.match(/(\w[\w ]*?)\s+(touches|hits|collides with|bumps into)\s+(the\s+)?(\w[\w ]*)/i))) { const a = findObj(m[1]) ?? m[1].trim(), b = findObj(m[4]) ?? m[4].trim(); when.push(cond('collide', { a, b })); steps.push(`When ${a} touches ${b}`); }
  else if ((m = whenText.match(/(\w[\w ]*?)\s+lands?\s+(on|in|outside)\s+(the\s+)?(player|opponent|cpu|own|other|far|near)?/i))) {
    const t = findObj(m[1]) ?? m[1].trim(); const sideWord = (m[4] ?? '').toLowerCase();
    const side = /opp|cpu|other|far/.test(sideWord) ? 'opponent' : /player|own|near/.test(sideWord) ? 'player' : 'any';
    when.push(cond('lands', { target: t, side, in: m[2].toLowerCase() === 'outside' ? 'out' : 'in' })); steps.push(`When ${t} lands ${m[2]} the ${side} side`);
  }
  else if ((m = whenText.match(/(player\s+)?(taps?|touches the screen|clicks?)\s*(on\s+)?(the\s+)?(\w[\w ]*)?/i)) && /tap|click|touches the screen/i.test(whenText)) { const t = m[5] ? findObj(m[5]) : null; when.push(cond('tap', { target: t ?? '*' })); steps.push(`When the player taps ${t ?? 'anywhere'}`); }
  else if (/swipe/i.test(whenText)) { when.push(cond('swipe', { target: 'anywhere' })); steps.push('When the player swipes'); }
  else if ((m = whenText.match(/(\w+)\s+(reaches|is over|passes|goes over|is more than|exceeds|beats|is under|is less than|is below)\s+(\w+)/i)) && varNamed(req, m[1]) && varNamed(req, m[3])) {
    const a = varNamed(req, m[1])!, b = varNamed(req, m[3])!;
    const op = /reaches/i.test(m[2]) ? 'gte' : /under|less|below/i.test(m[2]) ? 'lt' : 'gt';
    when.push(cond('varVsVar', { name: a, op, other: b })); steps.push(`When ${a} ${m[2].toLowerCase()} ${b}`);
  }
  else if ((m = whenText.match(/(\w+)\s+(reaches|is over|passes|goes over|is more than|exceeds|hits)\s+(\d+)/i))) { const v = req.scene.variables.find((x) => x.name.toLowerCase() === m![1].toLowerCase())?.name ?? m[1]; const op = /reaches|hits/.test(m[2]) ? 'gte' : 'gt'; when.push(cond('varCompare', { name: v, op, value: num(m[3], 0) })); steps.push(`When ${v} ${op === 'gte' ? 'reaches' : 'passes'} ${m[3]}`); }
  else if ((m = whenText.match(/(\w+)\s+(is|equals|becomes)\s+(\d+|true|false|\w+)/i))) { const v = m[1]; const raw = m[3]; const value = /^\d+$/.test(raw) ? Number(raw) : raw === 'true' ? true : raw === 'false' ? false : raw; when.push(cond('varCompare', { name: v, op: 'eq', value })); steps.push(`When ${v} is ${raw}`); }
  else if ((m = whenText.match(/(the\s+)?(scene|game|match)\s+starts?/i))) { when.push(cond('sceneStart')); steps.push('When the scene starts'); }
  else if ((m = whenText.match(/(\w[\w ]*?)\s+(enters|goes into|reaches)\s+(the\s+)?(\w[\w ]*)/i))) { const a = findObj(m[1]) ?? m[1].trim(), b = findObj(m[4]) ?? m[4].trim(); when.push(cond('enter', { a, b })); steps.push(`When ${a} enters ${b}`); }
  else if ((m = whenText.match(/(\w[\w ]*?)\s+(is near|gets close to|is within)\s+(the\s+)?(\w[\w ]*)/i))) { const a = findObj(m[1]) ?? m[1].trim(), b = findObj(m[4]) ?? m[4].trim(); when.push(cond('near', { a, b, distance: 1.5 })); steps.push(`When ${a} is near ${b}`); }
  else if ((m = whenText.match(/(\w[\w ]*?)\s+falls?\s+(below|off|under)/i))) { const a = findObj(m[1]) ?? m[1].trim(); when.push(cond('belowFloor', { target: a, y: -5 })); steps.push(`When ${a} falls below the floor`); }
  else if (beat) {
    const n = beat[1] ? 0.5 : beat[2] ? BEATS[beat[2].toLowerCase()] ?? Number(beat[2]) : 1;
    const every = BEAT_STEPS.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
    when.push(cond('beat', { every })); steps.push(every === 0.5 ? 'Twice a beat' : every === 1 ? 'Every beat' : `Every ${every} beats`);
  }
  else { notes.push('I could not read the "when" part offline. The rule was made with "scene starts"; change it step by step.'); when.push(cond('sceneStart')); steps.push('When the scene starts (guess)'); }
  if (beat && when[0].type !== 'beat') { when.push(cond('onBeat', { window: 'normal' })); steps.push('Right on the beat'); }
  if ((m = whenText.match(/(\d+(?:\.\d+)?)\s*(%|percent)/i))) { when.push(cond('chance', { percent: Math.max(0, Math.min(100, num(m[1], 50))) })); steps.push(`With a ${m[1]}% chance`); }
  else if (/\bsometimes\b/i.test(whenText)) { when.push(cond('chance', { percent: 30 })); steps.push('With a 30% chance'); }

  const parts = (thenText || text).split(/\band\b|,|;/i).map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    const pl = part.toLowerCase();
    let mm: RegExpMatchArray | null;
    if (/\bstop\b.*\b(music|song)\b/.test(pl)) { then.push(action('stopMusic', { seconds: 1 })); steps.push('Stop the music'); continue; }
    const song = /\b(music|song|play)\b/.test(pl) ? SONGS.find((s) => pl.includes(songTitle(s.id).toLowerCase())) : undefined;
    if (song) { then.push(action('playMusic', { song: song.id })); steps.push(`Change the music to ${songTitle(song.id)}`); continue; }
    if (/\bchange\b.*\b(music|song)\b/.test(pl)) { then.push(action('log', { text: part })); steps.push(`Log "${part}" (not understood offline)`); notes.push(`"${part}" was not understood offline: name one of our songs, such as ${songTitle(SONGS[0].id)}.`); continue; }
    if ((mm = part.match(/\b(double|triple|halve)\s+(the\s+)?(\w+)/i))) { const v = varNamed(req, mm[3]) ?? mm[3]; const by = /double/i.test(mm[1]) ? 2 : /triple/i.test(mm[1]) ? 3 : 0.5; then.push(action('mulVar', { name: v, by })); steps.push(`${v} × ${by}`); continue; }
    if ((mm = part.match(/\bmultiply\s+(the\s+)?(\w+)\s+by\s+(\d+(?:\.\d+)?)/i))) { const v = varNamed(req, mm[2]) ?? mm[2]; then.push(action('mulVar', { name: v, by: num(mm[3], 2) })); steps.push(`${v} × ${mm[3]}`); continue; }
    if ((mm = part.match(/(?:set\s+)?(\w+)\s+(?:to|=)\s+(?:a\s+)?random\s+(?:whole\s+)?(?:number\s+)?(?:from\s+)?(\d+)\s+to\s+(\d+)/i))) { const v = varNamed(req, mm[1]) ?? mm[1]; then.push(action('randomVar', { name: v, min: num(mm[2], 1), max: num(mm[3], 6) })); steps.push(`${v} = random ${mm[2]} to ${mm[3]}`); continue; }
    if ((mm = part.match(/(\w+)\s*(\+|plus|goes up by|increases by|\+=)\s*(\d+)/i))) { then.push(action('addVar', { name: mm[1], value: num(mm[3], 1) })); steps.push(`${mm[1]} + ${mm[3]}`); continue; }
    if ((mm = part.match(/(score|point|points)\s+(for|to)\s+(the\s+)?(player|you|me|opponent|cpu)/i)) || /\b(score|scores|point|points)\b/.test(pl) && !/reaches/.test(pl)) {
      const who = mm?.[4]?.toLowerCase() ?? (/opponent|cpu/.test(pl) ? 'cpu' : 'player');
      const v = req.scene.variables.find((x) => new RegExp(who === 'player' || who === 'you' || who === 'me' ? 'player.*score|^score' : 'cpu.*score|opp.*score', 'i').test(x.name))?.name ?? (who === 'player' || who === 'you' || who === 'me' ? 'score' : 'cpuScore'); // a new game's points go in "score": the feed shows that one
      const by = num(part.match(/\b(?:add|give|get|gets)\s+(\d+)/i)?.[1], 1);
      then.push(action('addVar', { name: v, value: by })); then.push(action('playSound', { preset: 'point' })); steps.push(`${v} + ${by} and play the point sound`); continue;
    }
    if ((mm = part.match(/(\w+)\s*(-|minus|goes down by|decreases by|-=)\s*(\d+)/i))) { then.push(action('addVar', { name: mm[1], value: -num(mm[3], 1) })); steps.push(`${mm[1]} - ${mm[3]}`); continue; }
    if ((mm = part.match(/(set|make)\s+(\w+)\s+(to|=)\s+(\w+)/i))) { const raw = mm[4]; then.push(action('setVar', { name: mm[2], value: /^\d+$/.test(raw) ? Number(raw) : raw })); steps.push(`${mm[2]} = ${raw}`); continue; }
    if ((mm = part.match(/(\w+)\s*=\s*(\w+)/))) { const raw = mm[2]; then.push(action('setVar', { name: mm[1], value: /^\d+$/.test(raw) ? Number(raw) : raw })); steps.push(`${mm[1]} = ${raw}`); continue; }
    if (/crowd|cheer|clap|applau/.test(pl)) { then.push(action('playSound', { preset: 'cheer', volume: 0.7 })); steps.push('Crowd cheers'); continue; }
    if ((mm = part.match(/(play|make)\s+(a\s+|the\s+)?(\w+)\s+sound/i)) || /\bsound\b/.test(pl)) { const preset = ['point', 'hit', 'whoosh', 'cheer', 'click', 'fail', 'jump', 'coin', 'pop'].find((s) => pl.includes(s)) ?? 'pop'; then.push(action('playSound', { preset })); steps.push(`Play the ${preset} sound`); continue; }
    if ((mm = part.match(/(go|switch|move|change)\s+to\s+(the\s+)?(scene\s+)?(\w[\w ]*)/i))) { const sc = req.scenes.find((s) => s.toLowerCase() === mm![4].trim().toLowerCase() || mm![4].toLowerCase().includes(s.toLowerCase())) ?? mm[4].trim(); then.push(action('goToScene', { scene: sc })); steps.push(`Go to scene ${sc}`); continue; }
    if ((mm = part.match(/(show|open)\s+(the\s+)?(\w[\w ]*?)(\s+screen)?$/i))) { const sc = req.screens.find((s) => mm![3].toLowerCase().includes(s.toLowerCase())) ?? mm[3].trim(); then.push(action('showScreen', { screen: sc })); steps.push(`Show screen ${sc}`); continue; }
    if ((mm = part.match(/(hide|close)\s+(the\s+)?(\w[\w ]*?)(\s+screen)?$/i))) { const sc = req.screens.find((s) => mm![3].toLowerCase().includes(s.toLowerCase())) ?? mm[3].trim(); then.push(action('hideScreen', { screen: sc })); steps.push(`Hide screen ${sc}`); continue; }
    if ((mm = part.match(/(\w[\w ]*?)\s+(speeds? up|gets? faster)(\s+by\s+(\d+)\s*%)?/i))) { const t = findObj(mm[1]) ?? mm[1].trim(); const pct = num(mm[4], 5); then.push(action('setSpeedScale', { target: t, factor: 1 + pct / 100 })); steps.push(`${t} speed + ${pct}%`); continue; }
    if ((mm = part.match(/(\w[\w ]*?)\s+(slows? down|gets? slower)(\s+by\s+(\d+)\s*%)?/i))) { const t = findObj(mm[1]) ?? mm[1].trim(); const pct = num(mm[4], 20); then.push(action('setSpeedScale', { target: t, factor: 1 - pct / 100 })); steps.push(`${t} speed - ${pct}%`); continue; }
    if ((mm = part.match(/(remove|destroy|delete|disappear)s?\s*(the\s+)?(\w[\w ]*)?/i))) { const t = (mm[3] && findObj(mm[3])) ?? '$a'; then.push(action('destroy', { target: t })); steps.push(`Remove ${t === '$a' ? 'it' : t}`); continue; }
    if ((mm = part.match(/(spawn|add|drop|create)\s+(a\s+|an\s+)?(\w[\w ]*?)(\s+at\s+(\w[\w -]*))?$/i))) { const t = findObj(mm[3]) ?? mm[3].trim(); then.push(action('spawn', { template: t, ...(mm[5] ? { at: mm[5].trim() } : {}) })); steps.push(`Spawn ${t}`); continue; }
    if ((mm = part.match(/(\w[\w ]*?)\s+(plays?|does)\s+(the\s+)?(idle|walk|run|swing|smash|dive|cheer|jump|hit|wave|sit)/i))) { const t = findObj(mm[1]) ?? mm[1].trim(); then.push(action('playAnim', { target: t, clip: mm[4].toLowerCase() })); steps.push(`${t} plays ${mm[4]}`); continue; }
    if (/slow motion|slow-mo|slowmo/.test(pl)) { then.push(action('slowMotion', { factor: 0.3, seconds: 1.5 })); steps.push('Slow motion for a moment'); continue; }
    if (/restart/.test(pl)) { then.push(action('restartScene')); steps.push('Restart the scene'); continue; }
    if (/save/.test(pl)) { then.push(action('save')); steps.push('Save progress'); continue; }
    if (/vibrat|buzz/.test(pl)) { then.push(action('vibrate', { ms: 60 })); steps.push('Vibrate'); continue; }
    if ((mm = part.match(/(launch|throw|hit|shoot)\s+(the\s+)?(\w[\w ]*?)(\s+along the swipe|\s+up|\s+forward)?$/i))) { const t = findObj(mm[3]) ?? mm[3].trim(); const dir = /swipe/.test(pl) ? 'swipe' : /up/.test(pl) ? 'up' : 'forward'; then.push(action('launch', { target: t, direction: dir, speed: dir === 'swipe' ? 0 : 10, up: 0.5 })); steps.push(`Launch ${t} ${dir === 'swipe' ? 'along the swipe' : dir}`); continue; }
    if (part !== whenText) { then.push(action('log', { text: part })); steps.push(`Log "${part}" (not understood offline)`); notes.push(`"${part}" was not understood offline and was turned into a log line.`); }
  }
  if (then.length === 0) { then.push(action('log', { text: w })); notes.push('No action was understood; a log line was added so you can see the rule fire.'); }
  const rule: Rule = { id: uid('r'), name: w.length > 40 ? `${w.slice(0, 38)}…` : w, on: true, when, then, words: w, group: /score|point/i.test(lower) ? 'scoring' : /swipe|tap/.test(lower) ? 'player' : undefined };
  return { rules: [rule], steps, notes: [...notes, 'Written by the offline pattern writer (no AI service connected).'], from: 'offline' };
}
