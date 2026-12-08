/**
 * Card Clash, headless: the match script runs on the fake engine. A scripted player wins arena 1
 * (and the progress opens arena 2); a player who does nothing does not win; elixir refills at its
 * rate (twice as fast in the last minute) and gates every card; the hand cycles through the deck;
 * giants and rams only go for buildings; a fireball hurts troops more than towers; a fallen
 * Watchtower wakes the Keep and opens a pocket; the Keep gives three crowns at once; a tie goes to
 * overtime and the next crown wins; drag and tap-to-place both deploy from the hand on screen.
 */
import { describe, expect, it } from 'vitest';
import { ARENAS, CARDS, CARD_CLASH_SOURCE, DECK, ELIXIR_EVERY, HAND_U, MATCH, cardClashProject } from '../src/examples/strategy/cardclash';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Ent = any;

function start(levelNo: number, seed = 7, progress = '{}', feedMode: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level: levelNo, progress, score: 0 });
  f.feed.mode = feedMode;
  const me = new FakeActor('Arena');
  const s = runScript(CARD_CLASH_SOURCE, 'Arena', f, me, { level: 0, view: 0, seed });
  s.start();
  const st = s.state;
  const frame = (n = 1) => { for (let i = 0; i < n; i++) { f.advance(1 / 30); s.update(1 / 30); } };
  return { f, s, st, frame, core: st.core };
}
type G = ReturnType<typeof start>;
const units = (g: G, team?: number) => g.core.units(team) as Ent[];
const handIdx = (g: G, card: string) => (g.st.side[1].hand as string[]).indexOf(card);
/** Freezes the red bot (for rule tests). */
const muteBot = (g: G) => { g.st.side[-1].wait = 1e9; };

/** A simple but sound player: defend what crosses the river, otherwise push a lane with a tank and support. */
function playerBot(g: G) {
  const s = g.st.side[1];
  const foes = units(g, -1).filter((e) => !e.building && e.z > -2);
  const afford = (i: number) => CARDS[s.hand[i]].cost <= s.elixir;
  const find = (ok: (c: typeof CARDS[string]) => boolean) => [0, 1, 2, 3].find((i) => afford(i) && ok(CARDS[s.hand[i]])) ?? -1;
  if (foes.length) {
    const th = foes.sort((a, b) => b.z - a.z)[0];
    const near = foes.filter((e) => Math.hypot(e.x - th.x, e.z - th.z) < 2.4);
    let i = near.length >= 3 ? find((c) => !!c.spell) : -1;
    if (i >= 0) return g.core.play(i, th.x, th.z);
    i = find((c) => !c.spell && !c.bldOnly);
    if (i >= 0) return g.core.play(i, th.x, Math.min(8, Math.max(1.2, th.z + 1.6)));
    return false;
  }
  if (s.elixir < 9) return false;
  let i = find((c) => !!c.bldOnly);
  if (i < 0) i = find((c) => !c.spell && !c.building);
  if (i < 0) return false;
  return g.core.play(i, 2.8, CARDS[s.hand[i]].bldOnly ? 1.6 : 2.6);
}

describe('Card Clash rules', () => {
  it('six arenas with a stronger, smarter bot each time, and an eight-card deck', () => {
    expect(ARENAS.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < ARENAS.length; i++) {
      expect(ARENAS[i].bot.lvl).toBeGreaterThanOrEqual(ARENAS[i - 1].bot.lvl);
      expect(ARENAS[i].bot.rate).toBeGreaterThanOrEqual(ARENAS[i - 1].bot.rate);
      expect(ARENAS[i].bot.think).toBeLessThanOrEqual(ARENAS[i - 1].bot.think);
    }
    expect(ARENAS[0].bot.smart).toBe(0);
    expect(ARENAS[ARENAS.length - 1].bot.smart).toBe(2);
    expect(DECK.length).toBe(8);
    expect(new Set(DECK).size).toBe(8);
    for (const id of DECK) expect(CARDS[id].cost).toBeGreaterThan(0);
    expect(DECK.filter((id) => CARDS[id].spell).length).toBe(1);
    expect(DECK.filter((id) => CARDS[id].bldOnly).length).toBe(2);
  });

  it('starts with six towers, four cards in hand and five elixir', () => {
    const g = start(1);
    expect(g.st.towers.length).toBe(6);
    expect(g.st.side[1].hand.length).toBe(4);
    expect(g.st.side[1].queue.length).toBe(4);
    expect([...g.st.side[1].hand, ...g.st.side[1].queue].sort()).toEqual([...DECK].sort());
    expect(g.st.side[1].elixir).toBe(5);
    expect(g.f.vars.get('timeText')).toBe('3:00');
    expect(g.f.vars.get('arenaName')).toBe(ARENAS[0].name);
  });

  it('elixir refills one per 2.8 s up to ten, twice as fast in the last minute', () => {
    const g = start(1);
    muteBot(g);
    g.frame(30 * ELIXIR_EVERY * 2);
    expect(g.st.side[1].elixir).toBeCloseTo(7, 1);
    expect(g.f.vars.get('elixir')).toBe(6);   // floor, 7 - a hair of float error at most
    g.frame(30 * 20);
    expect(g.st.side[1].elixir).toBe(10);
    // The last minute: twice as fast.
    g.st.clock = MATCH - 59; g.st.side[1].elixir = 0;
    g.frame(Math.round(30 * ELIXIR_EVERY));
    expect(g.st.side[1].elixir).toBeCloseTo(2, 1);
    expect(g.f.vars.get('phase')).toBe('x2 Elixir');
    expect(g.f.texts).toContain('x2 ELIXIR!');
  });

  it('a card needs its elixir and your own half; playing it cycles the hand', () => {
    const g = start(1);
    muteBot(g);
    const s = g.st.side[1];
    s.elixir = 2;
    const gi = handIdx(g, 'giant') >= 0 ? handIdx(g, 'giant') : 0;
    const card = s.hand[gi], next = s.queue[0];
    s.elixir = CARDS[card].cost - 0.5;
    expect(g.core.play(gi, 0, 4)).toBe(false);
    s.elixir = 10;
    // Not on the enemy half (unless it is a spell).
    if (!CARDS[card].spell) expect(g.core.play(gi, 0, -4)).toBe(false);
    expect(g.core.play(gi, 0, 4)).toBe(true);
    expect(s.elixir).toBeCloseTo(10 - CARDS[card].cost, 5);
    expect(s.hand[gi]).toBe(next);
    expect(s.queue[s.queue.length - 1]).toBe(card);
    // Eight plays bring the deck round in order.
    const order: string[] = [];
    for (let k = 0; k < 8; k++) { s.elixir = 10; order.push(s.hand[0]); expect(g.core.play(0, -2, 3)).toBe(true); g.frame(2); units(g, 1).forEach((u) => { u.dead = true; }); }
    expect(new Set(order).size).toBeGreaterThanOrEqual(4);
    expect([...s.hand, ...s.queue].sort()).toEqual([...DECK].sort());
  });

  it('placement: your half, the river is out, spells go anywhere, a fallen watchtower opens a pocket', () => {
    const g = start(1);
    expect(g.core.canPlace(1, 'knight', 0, 4)).toBe(true);
    expect(g.core.canPlace(1, 'knight', 0, 0)).toBe(false);
    expect(g.core.canPlace(1, 'knight', -2.8, -3)).toBe(false);
    expect(g.core.canPlace(1, 'fireball', -2.8, -6)).toBe(true);
    expect(g.core.canPlace(-1, 'knight', 0, -4)).toBe(true);
    g.core.damage(g.core.tower(-1, 'L'), 1e6);
    expect(g.core.canPlace(1, 'knight', -2.8, -3)).toBe(true);
    expect(g.core.canPlace(1, 'knight', 2.8, -3)).toBe(false);
  });

  it('giants and rams go for buildings only; knights fight the troops they see', () => {
    const g = start(1);
    muteBot(g);
    const s = g.st.side[1], r = g.st.side[-1];
    s.hand[0] = 'giant'; s.elixir = 10;
    r.hand[0] = 'knight'; r.elixir = 10;
    g.core.play(0, 2.8, 1.5);
    g.core.playAs(-1, 0, 2.8, -1.5);
    g.frame(45);
    const giant = units(g, 1).find((u) => u.card === 'giant');
    const knight = units(g, -1).find((u) => u.card === 'knight');
    expect(giant.target.building).toBe(true);
    expect(knight.target).toBe(giant);
    expect(g.core.pickTarget(giant).building).toBe(true);
    // The giant walks across the bridge to the red watchtower and knocks on it.
    knight.dead = true;
    g.frame(30 * 14);
    expect(giant.z).toBeLessThan(-3);
    expect(g.core.tower(-1, 'R').hp).toBeLessThan(g.core.tower(-1, 'R').max);
  });

  it('a fireball hits troops hard and towers lightly', () => {
    const g = start(3);
    muteBot(g);
    const r = g.st.side[-1];
    r.hand[0] = 'knight'; r.elixir = 10;
    g.core.playAs(-1, 0, 2.8, -4.4);
    g.frame(40);
    const knight = units(g, -1)[0];
    const tw = g.core.tower(-1, 'R');
    const kHp = knight.hp, tHp = tw.hp;
    const s = g.st.side[1];
    s.hand[0] = 'fireball'; s.elixir = 10;
    expect(g.core.play(0, knight.x, knight.z)).toBe(true);
    g.frame(60);
    expect(kHp - knight.hp).toBeGreaterThan(250);
    expect(tHp - tw.hp).toBeGreaterThan(50);
    expect(tHp - tw.hp).toBeLessThan(200);
    expect(g.f.texts.some((t) => t.startsWith('-'))).toBe(true);
  });

  it('a watchtower gives a crown and wakes the keep; the keep gives three and ends it', () => {
    const g = start(1);
    muteBot(g);
    const keep = g.core.tower(-1, 'keep');
    expect(g.st.side[-1].kingAwake).toBe(false);
    g.core.damage(g.core.tower(-1, 'L'), 1e6);
    expect(g.st.side[1].crowns).toBe(1);
    expect(g.f.vars.get('myCrowns')).toBe(1);
    expect(g.st.side[-1].kingAwake).toBe(true);
    expect(g.st.over).toBe(false);
    g.core.damage(keep, 1e6);
    expect(g.st.side[1].crowns).toBe(3);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('resultStars')).toBe('★★★');
    expect(JSON.parse(String(g.f.vars.get('progress'))).s[0]).toBe(3);
    g.frame(70);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('canNext')).toBe(true);
  });

  it('a hit on the keep wakes it', () => {
    const g = start(1);
    muteBot(g);
    g.core.damage(g.core.tower(-1, 'keep'), 10);
    expect(g.st.side[-1].kingAwake).toBe(true);
    expect(g.st.side[1].kingAwake).toBe(false);
  });

  it('a tie goes to overtime, where the next crown wins', () => {
    const g = start(2);
    muteBot(g);
    g.st.side[1].wait = 1e9;
    g.st.clock = MATCH - 0.5;
    g.frame(30);
    expect(g.st.overtime).toBe(true);
    expect(g.st.over).toBe(false);
    expect(g.f.vars.get('phase')).toContain('Overtime');
    g.core.damage(g.core.tower(1, 'R'), 1e6);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('resultTitle')).toBe('Defeat');
  });

  it('after overtime the healthier towers win the tiebreak', () => {
    const g = start(2);
    muteBot(g);
    g.st.clock = MATCH - 0.1;
    g.frame(5);
    expect(g.st.overtime).toBe(true);
    g.core.damage(g.core.tower(-1, 'L'), 300);
    g.st.otStart = g.st.clock - 60;
    g.frame(2);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('resultStars')).toBe('★☆☆');
  });

  it('a scripted player wins arena 1 and opens arena 2', () => {
    const g = start(1, 11);
    let plays = 0;
    for (let t = 0; t < 30 * (MATCH + 70) && !g.st.over; t++) {
      if (t % 10 === 0 && playerBot(g)) plays++;
      g.frame(1);
    }
    expect(plays).toBeGreaterThan(10);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    const d = JSON.parse(String(g.f.vars.get('progress')));
    expect(d.s[0]).toBeGreaterThanOrEqual(1);
    expect(g.f.vars.get('canNext')).toBe(true);
    // The bot played cards too.
    expect(g.f.sounds.filter((x) => x === 'place').length).toBeGreaterThan(plays);
  });

  it('a player as sharp as the bot wins the middle arenas (3 and 4)', () => {
    for (const level of [3, 4]) {
      const g = start(level, 1);
      for (let t = 0; t < 30 * (MATCH + 70) && !g.st.over; t++) {
        if (t % 30 === 0) g.core.think(1, { smart: 2, push: 8, think: 1 });
        g.frame(1);
      }
      expect(g.f.vars.get('won'), `arena ${level}`).toBe(true);
    }
  });

  it('a player who does nothing does not win', () => {
    const g = start(1, 3);
    g.frame(30 * (MATCH + 65));
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.st.side[-1].crowns).toBeGreaterThanOrEqual(1);
    expect(units(g, -1).length + g.f.sounds.filter((x) => x === 'place').length).toBeGreaterThan(5);
  });

  it('the smart bot defends a lane under attack', () => {
    const g = start(5, 5);
    const r = g.st.side[-1];
    r.elixir = 10; r.wait = 1e9;
    r.hand = ['knight', 'imps', 'archers', 'bomber'];
    const s = g.st.side[1];
    s.hand[0] = 'giant'; s.elixir = 10;
    g.core.play(0, 2.8, 1.5);
    g.frame(30 * 4);
    const before = units(g, -1).length;
    g.core.think(-1, ARENAS[4].bot);
    const mine = units(g, -1);
    expect(mine.length).toBeGreaterThan(before);
    // It put its defence on its own half, near the giant's lane.
    for (const u of mine) expect(u.z).toBeLessThan(0);
    expect(mine.some((u) => u.x > 0)).toBe(true);
  });

  it('drag from the hand or tap a card then the field', () => {
    const g = start(1);
    muteBot(g);
    const s = g.st.side[1];
    s.elixir = 10;
    const atCard = (i: number) => ({ x: HAND_U[i] * 390, y: 0.87 * 844 });
    const field = (x: number, z: number) => ({ x: 195, y: 400, world: [x, 0, z] });
    const c1 = s.hand[1];
    g.s.on('pointerDown', atCard(1));
    g.s.on('pointerMove', field(-2, 3));
    expect(g.st.ghost.visible).toBe(true);
    g.s.on('pointerUp', field(-2, 3));
    expect(g.st.ghost.visible).toBe(false);
    expect(s.elixir).toBeCloseTo(10 - CARDS[c1].cost, 5);
    // Tap a card (press and release on it), then tap the field.
    s.elixir = 10;
    const c2 = s.hand[2];
    g.s.on('pointerDown', atCard(2));
    g.s.on('pointerUp', atCard(2));
    expect(g.st.sel).toBe(2);
    g.s.on('pointerDown', field(1.5, 4));
    expect(g.st.sel).toBe(-1);
    expect(s.elixir).toBeCloseTo(10 - CARDS[c2].cost, 5);
    // A drop on the enemy half is refused (unless the card is a spell).
    s.elixir = 10;
    const i3 = [0, 1, 2, 3].find((i) => !CARDS[s.hand[i]].spell)!;
    g.s.on('pointerDown', atCard(i3));
    g.s.on('pointerUp', field(0, -5));
    expect(s.elixir).toBe(10);
    expect(g.f.texts).toContain('Your side only');
  });

  it('the menu runs a bot-against-bot showcase', () => {
    const f = fakeGame({ level: 1, progress: '{}' });
    const s = runScript(CARD_CLASH_SOURCE, 'Arena', f, new FakeActor('Arena'), { level: 3, view: 1, seed: 9 });
    s.start();
    for (let i = 0; i < 30 * 40; i++) { f.advance(1 / 30); s.update(1 / 30); }
    const st = s.state;
    expect(st.core.units(1).length + st.core.units(-1).length).toBeGreaterThan(0);
    expect(f.screens.has('Results')).toBe(false);
    expect(st.slots).toBeUndefined();
  });

  it('is in the gallery with a menu, an arena select and a play scene', () => {
    expect(EXAMPLES.find((e) => e.id === 'cardclash')?.section).toBe('strategy');
    const p = cardClashProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of ['Arena', 'Blue keep', 'Red keep', 'Blue watchtower L', 'Red watchtower R', 'Knight', 'Archer', 'Giant', 'Imp', 'Bomber', 'Ram rider', 'Cannon', 'Fireball', 'Card', 'Tray', 'River', 'Bridge L']) {
      expect(play.objects.filter((o) => o.name === n).length, n).toBe(1);
    }
    const ids = new Set(p.assets.map((a) => a.id));
    for (const s of p.scenes) for (const o of s.objects) {
      if (o.render?.asset) expect(ids.has(o.render.asset), o.name).toBe(true);
      if (o.sprite?.asset) expect(ids.has(o.sprite.asset), o.name).toBe(true);
    }
    // Every model the script spawns has a template.
    for (const id of DECK) if (CARDS[id].model) expect(play.objects.some((o) => o.name === CARDS[id].model), id).toBe(true);
  });
});

describe('Card Clash in a game feed', () => {
  const atCard = (i: number) => ({ x: HAND_U[i] * 390, y: 0.87 * 844 });
  const field = (x: number, z: number) => ({ x: 195, y: 400, world: [x, 0, z] });

  it('the preview card plays itself: bots on both sides deploy, fight and take towers; touches are ignored', () => {
    const g = start(1, 4, '{}', 'preview');
    const s = g.st.side[1];
    s.elixir = 10;
    g.s.on('pointerDown', atCard(0));
    g.s.on('pointerUp', field(0, 3));
    expect(s.elixir).toBe(10);
    let blueTroops = 0;
    for (let t = 0; t < 30 * 120 && !g.st.over; t++) { g.frame(1); blueTroops = Math.max(blueTroops, units(g, 1).length); }
    expect(blueTroops).toBeGreaterThan(2);
    expect(units(g, -1).length + g.st.side[-1].crowns + g.st.side[1].crowns).toBeGreaterThan(0);
    expect(g.st.towers.some((t: Ent) => t.team < 0 && t.hp < t.max)).toBe(true);
    expect(g.f.vars.get('score')).toBe(0);   // a preview never scores
  });

  it('a release the feed took (a vertical swipe to the next game) plays no card', () => {
    const g = start(1, 7, '{}', 'play');
    muteBot(g);
    const s = g.st.side[1];
    s.elixir = 10;
    g.s.on('pointerDown', atCard(1));
    g.s.on('pointerUp', { ...field(-2, 3), cancelled: true });
    expect(s.elixir).toBe(10);
    expect(units(g, 1)).toHaveLength(0);
    // Tap a card, then the field, still deploys.
    g.s.on('pointerDown', atCard(1));
    g.s.on('pointerUp', atCard(1));
    g.s.on('pointerDown', field(-2, 3));
    expect(s.elixir).toBeLessThan(10);
  });

  it('a feed run is one match: the score is the damage done to the red towers, and the Results screen ends it', () => {
    const g = start(1, 11, '{}', 'play');
    for (let t = 0; t < 30 * (MATCH + 70) && !g.st.over; t++) {
      if (t % 10 === 0) playerBot(g);
      g.frame(1);
    }
    expect(g.st.over).toBe(true);
    const red = g.st.towers.filter((t: Ent) => t.team < 0);
    const lost = red.reduce((a: number, t: Ent) => a + (t.max - Math.max(0, t.hp)), 0);
    expect(Number(g.f.vars.get('score'))).toBeGreaterThan(0);
    expect(Number(g.f.vars.get('score'))).toBe(Math.round(lost));
    g.f.advance(3);
    expect(g.f.screens.has('Results')).toBe(true);
    const p = cardClashProject();
    expect(p.variables.find((v) => v.name === 'score')).toBeTruthy();
  });

  it('outside a feed the score stays untouched', () => {
    const g = start(1, 11);
    for (let t = 0; t < 30 * 60; t++) { if (t % 10 === 0) playerBot(g); g.frame(1); }
    expect(g.f.vars.get('score')).toBe(0);
  });

  it('the gallery example carries its feed setup: arena 1 at once, the bots preview, the Results screen ends the run', () => {
    const p = EXAMPLES.find((e) => e.id === 'cardclash')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.results!.next).toBeUndefined();
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
