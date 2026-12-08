/**
 * Colour Cards, headless: the deck (108 cards), the matching rule, the action cards (skip, reverse,
 * +2, wild +4 and the colour pick), drawing when stuck, the LAST CARD call (called in time: safe;
 * missed: draw 2), round scoring, the match target, saved progress and stars. A player who plays the
 * steady strategy through taps wins on the first table; a player who never moves wins nothing.
 */
import { describe, expect, it } from 'vitest';
import { CC_LEVELS, COLOUR_CARDS_SOURCE, DECK, colourCardsProject } from '../src/examples/board/colourcards';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

type Me = FakeActor & Record<string, () => void>;

function start(level = 1, seed = 11, view = 0) {
  const f = fakeGame({ level, progress: '{}' });
  const me = new FakeActor('Table');
  const s = runScript(COLOUR_CARDS_SOURCE, 'Card table', f, me, { level: 0, seed, view });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame, me: me as Me };
}
type G = ReturnType<typeof start>;

/** Waits (game time) until it is your turn; false if the round or the match ended first. */
function untilYou(g: G, secs = 60) {
  for (let i = 0; i < secs * 60; i++) {
    if (g.st.phase === 'you' || g.st.over || g.st.roundOver) break;
    g.frame();
  }
  return g.st.phase === 'you';
}

/** One move by a steady player through taps: play the best card (pick a colour for a wild) or draw. */
function playerMove(g: G, callLast = true) {
  if (callLast && g.f.vars.get('lastBtn')) g.me.callLast();
  if (g.st.phase === 'you') {
    const c = g.st.core.choose(0);
    if (c) g.st.core.tapCard(c.id); else g.st.core.tapDeck();
    if (g.st.phase === 'pick') g.me[`pickColour${c.colour}`]();
  }
  if (g.st.phase === 'drawn') {
    const id = g.st.drawnId;
    g.st.core.tapCard(id);
    if (g.st.phase === 'pick') { const c = g.st.core.choose(0); g.me[`pickColour${c ? c.colour : 0}`](); }
  }
  if (callLast && g.st.phase === 'window') g.me.callLast();
}

function playMatch(g: G, callLast = true, maxSecs = 3000) {
  for (let i = 0; i < maxSecs * 60 && !g.st.over; i++) {
    if (g.st.roundOver && g.f.screens.has('Round')) g.me.nextRound();
    if (g.st.phase === 'you' || g.st.phase === 'drawn' || g.st.phase === 'window') playerMove(g, callLast);
    g.frame();
  }
  for (let i = 0; i < 120; i++) g.frame();
}

describe('Colour Cards deck', () => {
  it('has 108 cards: per colour a 0, two of 1-9 and two of each action; four wilds and four +4s', () => {
    expect(DECK.length).toBe(108);
    for (let c = 0; c < 4; c++) {
      const mine = DECK.filter((d) => d.c === c);
      expect(mine.length).toBe(25);
      expect(mine.filter((d) => d.k === 'n' && d.n === 0).length).toBe(1);
      for (let n = 1; n <= 9; n++) expect(mine.filter((d) => d.k === 'n' && d.n === n).length).toBe(2);
      for (const k of ['skip', 'rev', 'd2']) expect(mine.filter((d) => d.k === k).length).toBe(2);
    }
    expect(DECK.filter((d) => d.k === 'wild').length).toBe(4);
    expect(DECK.filter((d) => d.k === 'w4').length).toBe(4);
  });

  it('five tables that grow in target and bot skill', () => {
    expect(CC_LEVELS.length).toBe(5);
    for (let i = 1; i < CC_LEVELS.length; i++) {
      expect(CC_LEVELS[i].target).toBeGreaterThan(CC_LEVELS[i - 1].target);
      expect(CC_LEVELS[i].skill.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(CC_LEVELS[i - 1].skill.reduce((a, b) => a + b, 0));
      expect(CC_LEVELS[i].forget).toBeLessThan(CC_LEVELS[i - 1].forget);
    }
  });
});

describe('Card table script: rules', () => {
  it('deals seven each and a number card up; only matching cards can be played', () => {
    const g = start();
    expect(g.st.hands.map((h: number[]) => h.length)).toEqual([7, 7, 7, 7]);
    expect(DECK[g.st.discard[0]].k).toBe('n');
    expect(g.st.deck.length).toBe(108 - 29);
    expect(untilYou(g)).toBe(true);
    const top = DECK[g.st.discard[g.st.discard.length - 1]];
    for (const id of g.st.hands[0]) {
      const d = DECK[id];
      const ok = d.c === 4 || d.c === g.st.colour || (top.c !== 4 && d.k === top.k && (d.k !== 'n' || d.n === top.n));
      expect(g.st.core.fits(id)).toBe(ok);
    }
    // A card that does not fit stays in the hand.
    const bad = g.st.hands[0].find((id: number) => !g.st.core.fits(id));
    if (bad !== undefined) { g.st.core.tapCard(bad); expect(g.st.hands[0]).toContain(bad); expect(g.st.phase).toBe('you'); }
  });

  it('skip, reverse, +2 and wild +4 do what they say; a wild opens the colour picker', () => {
    const g = start();
    untilYou(g);
    const st = g.st;
    const give = (k: string, c: number) => { const id = DECK.findIndex((d, i) => d.k === k && d.c === c && !st.hands.flat().includes(i) && !st.discard.includes(i)); st.deck = st.deck.filter((x: number) => x !== id); st.hands[0].push(id); return id; };
    // +2: the next player (Kiki) draws two and misses the turn.
    const d2 = give('d2', st.colour);
    const kiki = st.hands[1].length;
    st.core.tapCard(d2);
    expect(st.hands[1].length).toBe(kiki + 2);
    expect(st.turn).toBe(2);
    expect(untilYou(g)).toBe(true);
    // Reverse turns the order round: after you comes Lola (seat 3).
    const rev = give('rev', st.colour);
    st.core.tapCard(rev);
    expect(st.dir).toBe(-1);
    expect(st.turn).toBe(3);
    expect(untilYou(g)).toBe(true);
    // Wild +4: pick a colour, the next player draws four.
    const w4 = give('w4', 4);
    const next = ((0 + st.dir) % 4 + 4) % 4, before = st.hands[next].length;
    st.core.tapCard(w4);
    expect(st.phase).toBe('pick');
    expect(g.f.screens.has('Colour')).toBe(true);
    g.me.pickColour2();
    expect(st.colour).toBe(2);
    expect(g.f.screens.has('Colour')).toBe(false);
    expect(st.hands[next].length).toBe(before + 4);
    expect(st.turn).toBe(((0 + 2 * st.dir) % 4 + 4) % 4);
  });

  it('with no match you draw; a drawn card that fits can be played or kept with Pass', () => {
    const g = start(1, 5);
    for (let tries = 0; tries < 30; tries++) {
      expect(untilYou(g)).toBe(true);
      const n = g.st.hands[0].length;
      g.st.core.tapDeck();
      expect(g.st.hands[0].length).toBe(n + 1);
      if (g.st.phase === 'drawn') {
        expect(g.f.vars.get('canPass')).toBe(true);
        g.me.pass();
        expect(g.st.hands[0].length).toBe(n + 1);
        expect(g.st.turn).not.toBe(0);
        return;
      }
      expect(g.st.turn).not.toBe(0);
    }
    throw new Error('never drew a card that fits');
  });

  it('LAST CARD: called in time is safe, missed costs two cards', () => {
    for (const call of [true, false]) {
      const g = start(1, 21);
      untilYou(g);
      const st = g.st;
      // Leave you with two cards, both playable (same colour as the pile).
      const mine = DECK.map((d, i) => i).filter((i) => DECK[i].c === st.colour && DECK[i].k === 'n' && !st.discard.includes(i)).slice(0, 2);
      for (const s of [0, 1, 2, 3]) st.hands[s] = st.hands[s].filter((i: number) => !mine.includes(i));
      st.deck = st.deck.filter((i: number) => !mine.includes(i));
      st.hands[0] = mine.slice();
      st.called = false;
      g.st.core.tapCard(mine[0]);
      expect(st.hands[0].length).toBe(1);
      expect(st.phase).toBe('window');
      expect(g.f.vars.get('lastBtn')).toBe(true);
      if (call) g.me.callLast();
      for (let i = 0; i < 60 * 3; i++) g.frame();
      expect(st.hands[0].length).toBe(call ? 1 : 3);
      expect(st.caught).toBe(call ? 0 : 1);
      expect(g.f.texts).toContain(call ? 'Last card!' : 'Caught! +2');
    }
  });

  it('an empty hand wins the round and scores the cards left in the other hands', () => {
    const g = start(1, 33);
    untilYou(g);
    const st = g.st;
    const last = DECK.findIndex((d, i) => d.k === 'n' && d.c === st.colour && !st.discard.includes(i));
    for (const s of [1, 2, 3]) st.hands[s] = st.hands[s].filter((i: number) => i !== last);
    st.hands[0] = [last];
    st.called = true;
    const others = [1, 2, 3].reduce((n, s) => n + st.hands[s].reduce((m: number, id: number) => { const d = DECK[id]; return m + (d.k === 'n' ? d.n : d.c === 4 ? 50 : 20); }, 0), 0);
    st.core.tapCard(last);
    expect(st.roundOver).toBe(true);
    expect(st.scores[0]).toBe(others);
    for (let i = 0; i < 180; i++) g.frame();
    expect(g.f.screens.has(others >= CC_LEVELS[0].target ? 'Results' : 'Round')).toBe(true);
  });
});

describe('Card table script: whole matches', () => {
  it('a steady player who calls LAST CARD wins the first table on most shuffles; the win is saved with stars', () => {
    let wins = 0, saved = false;
    for (let seed = 1; seed <= 8; seed++) {
      const g = start(1, seed);
      playMatch(g, true);
      expect(g.st.over, `seed ${seed} finished`).toBe(true);
      expect(Math.max(...g.st.scores)).toBeGreaterThanOrEqual(CC_LEVELS[0].target);
      expect(g.f.screens.has('Results')).toBe(true);
      if (g.f.vars.get('won')) {
        wins++;
        const p = JSON.parse(String(g.f.vars.get('progress')));
        expect(p.s[0]).toBeGreaterThanOrEqual(2); // never caught
        expect(g.f.vars.get('canNext')).toBe(true);
        saved = true;
      }
    }
    expect(wins).toBeGreaterThanOrEqual(4);
    expect(saved).toBe(true);
  }, 60000);

  it('the Grand Final is hard but beatable by the steady player', () => {
    let wins = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const g = start(5, seed);
      playMatch(g, true);
      expect(g.st.over).toBe(true);
      if (g.f.vars.get('won')) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(1);
    expect(wins).toBeLessThan(10);
  }, 60000);

  it('a player who never moves wins nothing: the game waits on your turn', () => {
    const g = start(1, 2);
    for (let i = 0; i < 60 * 120; i++) g.frame();
    expect(g.st.over).toBe(false);
    expect(g.st.scores[0]).toBe(0);
    expect(g.st.round).toBe(1);
    expect(g.st.phase).toBe('you');
  });

  it('the bots play sensibly: a sharp bot uses +2 on a player about to go out', () => {
    const g = start(5, 3);
    const st = g.st;
    st.turn = 1; st.phase = 'bot';
    const d2 = DECK.findIndex((d, i) => d.k === 'd2' && d.c === st.colour && !st.discard.includes(i));
    const plain = DECK.findIndex((d, i) => d.k === 'n' && d.c === st.colour && i !== d2 && !st.discard.includes(i));
    st.hands[1] = [plain, d2, DECK.findIndex((d) => d.k === 'n' && d.c === (st.colour + 1) % 4 && d.n === 9)];
    st.hands[2] = [st.hands[2][0]];
    expect(st.core.choose(1).id).toBe(d2);
  });

  it('the menu showcase plays rounds by itself', () => {
    const g = start(1, 4, 1);
    for (let i = 0; i < 60 * 200 && g.st.round < 2; i++) g.frame();
    expect(g.st.round).toBeGreaterThanOrEqual(2);
    expect(g.f.screens.has('Results')).toBe(false);
  });
});

describe('Colour Cards project', () => {
  it('has a menu, a table picker and a play table; the HUD and pickers reach the script', () => {
    const p = colourCardsProject();
    expect(p.name).toBe('Colour Cards');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const tpl = play.objects.find((o) => o.name === 'Card')!;
    expect(tpl.visible).toBe(false);
    for (const part of ['face', 'mark', 'corner', 'corner2', 'back', 'q0', 'q3']) expect(play.objects.some((o) => o.name === `Card ${part}` && o.parent === tpl.id)).toBe(true);
    const methods = p.screens.flatMap((s) => s.elements.flatMap((e) => (e.actions ?? []).filter((a) => a.type === 'callScript').map((a) => a.params.method)));
    expect(methods).toEqual(['pass', 'callLast', 'pickColour0', 'pickColour1', 'pickColour2', 'pickColour3', 'nextRound']);
    const levels = p.scenes.find((s) => s.name === 'Levels')!;
    expect(levels.objects.filter((o) => /^Level \d+$/.test(o.name)).length).toBe(CC_LEVELS.length);
  });
});

describe('Colour Cards in a game feed', () => {
  function startFeed(mode: 'play' | 'preview', seed = 11, view = 0) {
    const f = fakeGame({ level: 1, progress: '{}' });
    f.feed.mode = mode;
    const me = new FakeActor('Table');
    const s = runScript(COLOUR_CARDS_SOURCE, 'Card table', f, me, { level: 0, seed, view });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    return { f, s, st: s.state, frame, me: me as Me };
  }

  it('the preview card is the title: four bots play cards by themselves from the first second, and touches play nothing', () => {
    const g = startFeed('preview', 4, 1);
    const pile = () => g.st.discard.length;
    for (let i = 0; i < 70; i++) g.frame();
    expect(pile()).toBeGreaterThan(1);                  // a card is down within about a second
    const hand0 = g.st.hands[0].length;
    for (let i = 0; i < 60 * 20; i++) { g.frame(); if (i % 30 === 0) g.s.on('pointerDown', { x: 0, y: 0, world: [-0.85, 1.25, 0] }); }
    expect(pile() + g.st.round * 100).toBeGreaterThan(12);
    expect(g.st.view).toBe(true);
    expect(hand0).toBeGreaterThan(0);
    expect(g.f.screens.has('Results')).toBe(false);
  });

  it('a run is one round with five cards each: going out ends it on the results, the score counts your cards and the round', () => {
    let wins = 0;
    for (const seed of [1, 2, 5, 6]) {
      const g = startFeed('play', seed);
      expect(g.st.hands.map((h: number[]) => h.length)).toEqual([5, 5, 5, 5]);
      for (let i = 0; i < 60 * 300 && !g.st.over; i++) {
        if (g.st.phase === 'you' || g.st.phase === 'drawn' || g.st.phase === 'window') playerMove(g);
        g.frame();
      }
      for (let i = 0; i < 120; i++) g.frame();
      expect(g.st.round).toBe(1);
      expect(g.f.screens.has('Round')).toBe(false);
      expect(g.f.screens.has('Results')).toBe(true);
      const score = Number(g.f.vars.get('score'));
      if (g.st.roundWinner === 0) {
        wins++;
        expect(g.f.vars.get('won')).toBe(true);
        expect(score).toBe(g.st.feedPts);
        // 10 for each card you played (at least the five dealt), 100 for going out, and the round's points.
        expect(score - 100 - g.st.scores[0]).toBeGreaterThanOrEqual(50);
        expect((score - 100 - g.st.scores[0]) % 10).toBe(0);
      } else {
        expect(g.f.vars.get('won')).toBe(false);
        expect(score % 10).toBe(0);
      }
    }
    expect(wins).toBeGreaterThan(0);
  });

  it('a player who never moves runs out the four-minute clock: the run ends on the results', () => {
    const g = startFeed('play');
    expect(g.f.vars.get('clock')).toBe('4:00');
    for (let i = 0; i < 60 * 61 + 30; i++) g.frame();
    expect(g.f.vars.get('clock')).toBe('2:59');
    for (let i = 0; i < 60 * 180 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe("Time's up");
    expect(g.f.vars.get('score')).toBe(0);
    g.f.advance(1);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('outside a feed the round deals seven cards and the match goes on to the target', () => {
    const g = start(1, 11);
    expect(g.st.hands.map((h: number[]) => h.length)).toEqual([7, 7, 7, 7]);
    expect(g.st.feedRun).toBe(false);
  });

  it('the gallery example carries its feed setup: Play on the first table, the title as the preview, menu buttons hidden', () => {
    const p = EXAMPLES.find((e) => e.id === 'colourcards')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Menu', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.palette).toHaveLength(6);
    const menu = p.screens.find((s) => s.name === 'Menu screen')!;
    expect(menu.elements.find((e) => e.type === 'button' && e.text === 'Play')!.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
  });
});
