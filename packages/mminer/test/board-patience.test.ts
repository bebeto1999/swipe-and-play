/**
 * Patience, headless: the rules (deal, building down in alternating colours, kings to empty columns,
 * foundations by suit, draw 1 / draw 3 and turning the stock over), every listed deal is won by the
 * steady player, and playing deals through the script (drags, taps and stock taps) wins with the
 * cascade, the results, the saved best and the next deal. Doing nothing wins nothing; undo, hints and
 * the "no moves left" ending work.
 */
import { describe, expect, it } from 'vitest';
import { DEALS, FEED_RUN, LAY, PATIENCE_SOURCE, patienceCore, patienceProject, type PState } from '../src/examples/board/patience';

const PCORE = patienceCore();
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

const card = (rank: number, suit: number) => suit * 13 + rank - 1;

function start(vars: Record<string, number | string | boolean> = {}, settings: Record<string, number> = {}) {
  const f = fakeGame({ drawMode: 1, deal1: 0, deal3: 0, wins1: 0, wins3: 0, bestScore1: 0, bestScore3: 0, saveTick: 0, ...vars });
  const me = new FakeActor('Table');
  const s = runScript(PATIENCE_SOURCE, 'Patience', f, me, { seed: 0, draw: 0, view: 0, ...settings });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  for (let i = 0; i < 90; i++) frame();
  return { f, s, st: s.state, frame, me: me as FakeActor & Record<string, () => unknown> };
}

/** Plays the steady player's moves through the script until the game ends. */
function playOut(g: ReturnType<typeof start>, limit = 1500) {
  let steps = 0;
  while (!g.st.over && steps < limit) {
    if (g.st.auto) { g.frame(); continue; }
    const b = g.st.core.botStep();
    steps++;
    for (let i = 0; i < 3; i++) g.frame();
    if (!b) break;
  }
  for (let i = 0; i < 60 * 15; i++) g.frame();
  return steps;
}

describe('Patience rules', () => {
  it('deals seven columns of one to seven cards, top cards up, 24 in the stock, the same every time for a seed', () => {
    const s = PCORE.pDeal(12345, 1);
    expect(s.tab.map((c) => c.length)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const col of s.tab) col.forEach((c, j) => expect(s.up[c]).toBe(j === col.length - 1));
    expect(s.stock.length).toBe(24);
    const all = [...s.stock, ...s.tab.flat()].sort((a, b) => a - b);
    expect(all).toEqual(Array.from({ length: 52 }, (_, i) => i));
    expect(PCORE.pDeal(12345, 1)).toEqual(s);
    expect(PCORE.pDeal(12346, 1)).not.toEqual(s);
  });

  it('builds down in alternating colours, kings only into empty columns, foundations by suit from the ace', () => {
    const s: PState = PCORE.pDeal(1, 1);
    s.tab = [[card(8, 0)], [card(7, 1)], [card(7, 3)], [], [card(13, 2)], [card(1, 1)], [card(2, 1)]];
    s.up = s.up.map(() => true);
    expect(PCORE.pFits(s, [card(7, 1)], 't0')).toBe(true);   // red 7 on black 8
    expect(PCORE.pFits(s, [card(7, 3)], 't0')).toBe(false);  // black 7 on black 8
    expect(PCORE.pFits(s, [card(7, 1)], 't3')).toBe(false);  // only kings into an empty column
    expect(PCORE.pFits(s, [card(13, 2)], 't3')).toBe(true);
    expect(PCORE.pFits(s, [card(1, 1)], 'f1')).toBe(true);
    expect(PCORE.pFits(s, [card(2, 1)], 'f1')).toBe(false);  // the ace first
    expect(PCORE.pFits(s, [card(1, 1)], 'f0')).toBe(false);  // its own suit's foundation
    const r = PCORE.pMove(s, 't1', 0, 't0')!;
    expect(r.run).toEqual([card(7, 1)]);
    expect(s.tab[0]).toEqual([card(8, 0), card(7, 1)]);
    expect(s.score).toBe(0);
    // A run moves as one; a broken run does not.
    expect(PCORE.pRun(s, 't0', 0)).toEqual([card(8, 0), card(7, 1)]);
    s.tab[0].push(card(5, 0));
    expect(PCORE.pRun(s, 't0', 0)).toBeNull();
  });

  it('turning a column card and foundations score; draw 1 recycling costs 20', () => {
    const s = PCORE.pDeal(7, 1);
    s.tab = [[card(5, 0), card(1, 2)], [], [], [], [], [], []];
    s.up[card(5, 0)] = false; s.up[card(1, 2)] = true;
    PCORE.pMove(s, 't0', 1, 'f2');
    expect(s.up[card(5, 0)]).toBe(true);
    expect(s.score).toBe(15);
    const d = PCORE.pDeal(9, 1);
    d.score = 50;
    while (d.stock.length) PCORE.pDraw(d);
    expect(d.waste.length).toBe(24);
    PCORE.pDraw(d);
    expect(d.stock.length).toBe(24);
    expect(d.score).toBe(30);
    const three = PCORE.pDeal(9, 3);
    expect(PCORE.pDraw(three)!.cards.length).toBe(3);
  });

  it('every listed deal is won by the steady player (draw 1 and draw 3)', () => {
    for (const draw of [1, 3] as const) {
      expect(DEALS[draw].length).toBeGreaterThanOrEqual(50);
      expect(new Set(DEALS[draw]).size).toBe(DEALS[draw].length);
      for (const seed of DEALS[draw]) {
        const s = PCORE.pDeal(seed, draw);
        for (let n = 0; n < 3000 && !PCORE.pWon(s); n++) {
          const b = PCORE.pBot(s);
          if (!b) break;
          if (b === 'draw') PCORE.pDraw(s); else expect(PCORE.pMove(s, b.from, b.idx, b.to), `deal ${seed}`).not.toBeNull();
        }
        expect(PCORE.pWon(s), `deal ${seed} (draw ${draw})`).toBe(true);
      }
    }
  });
});

describe('Patience script, headless', () => {
  for (const [draw, idx] of [[1, 0], [1, 1], [1, 7], [3, 0], [3, 2]] as const) {
    it(`the steady player wins draw-${draw} deal ${idx + 1} through drags and taps; the results, best and next deal are saved`, () => {
      const g = start({ drawMode: draw, [`deal${draw}`]: idx });
      expect(g.st.s.draw).toBe(draw);
      expect(g.f.vars.get('dealLabel')).toBe(`Deal ${idx + 1} · Draw ${draw}`);
      playOut(g);
      expect(g.st.over).toBe(true);
      expect(g.f.vars.get('won')).toBe(true);
      expect(g.st.s.found.every((f: number[]) => f.length === 13)).toBe(true);
      expect(g.f.screens.has('Results')).toBe(true);
      expect(g.f.vars.get(`wins${draw}`)).toBe(1);
      expect(Number(g.f.vars.get(`bestScore${draw}`))).toBeGreaterThan(100);
      expect(g.f.vars.get(`deal${draw}`)).toBe(idx + 1);
      expect(String(g.f.vars.get('resultStars'))).toMatch(/★/);
      expect(g.f.vars.get('saveTick')).toBeGreaterThan(0);
      // The cascade sent the cards off the foundations.
      expect(g.st.cascade.order.length).toBe(52);
    });
  }

  it('doing nothing wins nothing: the clock does not even start', () => {
    const g = start();
    for (let i = 0; i < 60 * 60; i++) g.frame();
    expect(g.st.over).toBe(false);
    expect(g.f.vars.get('score')).toBe(0);
    expect(g.f.vars.get('clock')).toBe('0:00');
    expect(g.f.screens.has('Results')).toBe(false);
  });

  it('a tap sends a card to the best place, an illegal drag snaps back, the stock draws and turns over', () => {
    const g = start();
    const s: PState = g.st.s;
    // Find a column top that cannot go anywhere and drag it onto another column: nothing changes.
    const before = JSON.stringify(s.tab);
    const from = s.tab.findIndex((col, i) => s.tab.every((_, k) => k === i || !PCORE.pFits(s, [col[col.length - 1]], `t${k}`)));
    const to = from === 0 ? 1 : 0;
    g.st.core.drag(`t${from}`, s.tab[from].length - 1, `t${to}`);
    expect(JSON.stringify(g.st.s.tab)).toBe(before);
    expect(g.f.sounds).toContain('pop');
    // The stock: 24 taps empty it, one more turns it over.
    for (let i = 0; i < 24; i++) g.st.core.tap('s', -1);
    expect(g.st.s.stock.length).toBe(0);
    expect(g.st.s.waste.length).toBe(24);
    g.st.core.tap('s', -1);
    expect(g.st.s.stock.length).toBe(24);
    expect(g.st.s.recycles).toBe(1);
    // Tapping a card that fits somewhere moves it there.
    const m = PCORE.pMoves(g.st.s).find((x) => x.from[0] === 't' && x.to[0] === 't');
    if (m) {
      const run = PCORE.pRun(g.st.s, m.from, m.idx)!;
      g.st.core.tap(m.from, m.idx);
      const dest = PCORE.pTapTarget(PCORE.pDeal(1, 1), 't0', 0); void dest;
      expect(g.st.s.tab.some((col: number[]) => col.slice(-run.length).join() === run.join() && col.length > run.length)).toBe(true);
    }
  });

  it('undo takes back a move and a draw; hints point at a useful move', () => {
    const g = start();
    const snap = JSON.stringify(g.st.s);
    g.st.core.tap('s', -1);
    expect(g.st.s.waste.length).toBe(1);
    const m = g.me.hint();
    expect(m).toBeTruthy();
    expect(g.st.hints).toBe(1);
    g.me.undo();
    expect(JSON.stringify(g.st.s)).toBe(snap);
    expect(g.st.undos).toBe(1);
    g.me.undo();
    expect(g.f.texts).toContain('Nothing to undo');
  });

  it('a table with nothing left to play ends with "No moves left" and a retry', () => {
    const g = start();
    const s: PState = PCORE.pDeal(5, 1);
    // Seven columns of a face-down card under a face-up one that fits nowhere; an empty stock.
    s.stock = []; s.waste = []; s.found = [[], [], [], []];
    const tops = [card(5, 0), card(5, 3), card(9, 0), card(9, 3), card(3, 0), card(3, 3), card(11, 0)];
    const downs = [card(1, 0), card(1, 1), card(1, 2), card(1, 3), card(2, 0), card(2, 1), card(2, 2)];
    s.tab = tops.map((t, i) => [downs[i], t]);
    s.up = s.up.map(() => false);
    for (const t of tops) s.up[t] = true;
    expect(PCORE.pStuck(s)).toBe(true);
    g.st.core.setState(s);
    for (let i = 0; i < 120; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('resultTitle')).toBe('No moves left');
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('deal1')).toBe(0);
  });

  it('with every card face up the game finishes itself', () => {
    const g = start();
    const s: PState = PCORE.pDeal(5, 1);
    s.stock = []; s.waste = []; s.found = [[], [], [], []];
    s.tab = [[], [], [], [], [], [], []];
    // Two columns per pair of suits, built down from the king, alternating colours.
    for (let r = 13; r >= 1; r--) {
      s.tab[0].push(card(r, r % 2 ? 0 : 1));
      s.tab[1].push(card(r, r % 2 ? 1 : 0));
      s.tab[2].push(card(r, r % 2 ? 2 : 3));
      s.tab[3].push(card(r, r % 2 ? 3 : 2));
    }
    s.up = s.up.map(() => true);
    expect(PCORE.pCanFinish(s)).toBe(true);
    g.st.core.setState(s);
    expect(g.st.auto).toBe(true);
    for (let i = 0; i < 60 * 20; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
  });

  it('the menu showcase plays a deal by itself', () => {
    const g = start({}, { view: 1, seed: 3 });
    for (let i = 0; i < 60 * 20; i++) g.frame();
    const home = g.st.s.found.reduce((n: number, f: number[]) => n + f.length, 0);
    expect(g.st.s.moves).toBeGreaterThan(10);
    expect(home + (g.st.cascade ? 52 : 0)).toBeGreaterThan(0);
    expect(g.f.screens.has('Results')).toBe(false);
  });
});

describe('Patience project', () => {
  it('has a menu with the two draw modes, a play table with the card template and HUD buttons that reach the script', () => {
    const p = patienceProject();
    expect(p.name).toBe('Patience');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const tpl = play.objects.find((o) => o.name === 'Card')!;
    expect(tpl.visible).toBe(false);
    for (const part of ['rank', 'suit', 'pip', 'court', 'back']) expect(play.objects.some((o) => o.name === `Card ${part}` && o.parent === tpl.id)).toBe(true);
    expect(play.objects.filter((o) => o.name === 'Table').length).toBe(1);
    const methods = p.screens.flatMap((s) => s.elements.flatMap((e) => (e.actions ?? []).filter((a) => a.type === 'callScript').map((a) => a.params.method)));
    expect(methods).toEqual(['undo', 'hint', 'newDeal', 'newDeal']);
    const menu = p.screens.find((s) => s.name === 'Menu screen')!;
    expect(menu.elements.filter((e) => e.actions?.some((a) => a.type === 'setVar' && a.params.name === 'drawMode')).length).toBe(2);
  });
});

describe('Patience in a game feed', () => {
  function startFeed(mode: 'play' | 'preview', vars: Record<string, number | string | boolean> = {}) {
    const f = fakeGame({ drawMode: 1, deal1: 0, deal3: 0, wins1: 0, wins3: 0, bestScore1: 0, bestScore3: 0, saveTick: 0, ...vars });
    f.feed.mode = mode;
    const me = new FakeActor('Table');
    const s = runScript(PATIENCE_SOURCE, 'Patience', f, me, { seed: 0, draw: 0, view: 0 });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    return { f, s, st: s.state, frame, me: me as FakeActor & Record<string, () => unknown> };
  }
  /** The top strip of a card (or the stock) a finger would touch for the steady player's next step. */
  function botTouch(g: ReturnType<typeof startFeed>): [number, number, number] {
    const b = PCORE.pBot(g.st.s);
    if (!b) throw new Error('no step');
    if (b === 'draw') return [-3 * LAY.dx, LAY.topY, 0];
    const t = g.st.tgt[PCORE.pPile(g.st.s, b.from)[b.idx]];
    return [t[0], t[1] + 0.5, 0];
  }

  it('the preview card plays itself: the steady player deals and moves cards with no touches, and touches are ignored', () => {
    const g = startFeed('preview');
    expect(g.st.view).toBe(true);
    for (let i = 0; i < 60 * 20; i++) {
      g.frame();
      if (i % 40 === 0) { g.s.on('pointerDown', { x: 0, y: 0, world: [0, 0, 0] }); g.s.on('pointerUp', { x: 0, y: 0, world: [0, 0, 0] }); }
    }
    expect(g.st.drag).toBeNull();
    expect(g.st.s.moves).toBeGreaterThan(20);
    expect(g.st.s.found.reduce((n: number, f: number[]) => n + f.length, 0)).toBeGreaterThan(3);
    expect(g.f.screens.has('Results')).toBe(false);
    expect(g.st.running).toBe(false);
  });

  it('a run deals one of the quickest winnable draw-1 deals, with the clock counting down from the start', () => {
    const g = startFeed('play', { drawMode: 3, deal1: 40 });
    expect(g.st.s.draw).toBe(1);
    const quick = DEALS[1].slice(0, FEED_RUN.deals).map((seed) => JSON.stringify(PCORE.pDeal(seed, 1).tab));
    expect(quick).toContain(JSON.stringify(g.st.s.tab));
    expect(g.f.vars.get('clock')).toBe('4:00');
    for (let i = 0; i < 60 * 61 + 30; i++) g.frame();
    expect(g.f.vars.get('clock')).toBe('2:59');
  });

  it('a release the feed took (a vertical swipe to the next game) moves nothing; a plain tap does', () => {
    const g = startFeed('play');
    for (let i = 0; i < 100; i++) g.frame();
    const w = botTouch(g);
    g.s.on('pointerDown', { x: 0, y: 0, world: w });
    g.s.on('pointerUp', { x: 0, y: 0, world: w, cancelled: true });
    expect(g.st.s.moves).toBe(0);
    expect(g.st.drag).toBeNull();
    g.s.on('pointerDown', { x: 0, y: 0, world: w });
    g.s.on('pointerUp', { x: 0, y: 0, world: w });
    expect(g.st.s.moves).toBe(1);
  });

  it('a won deal ends the run on the results (score with the time bonus); the clock running out ends it too', () => {
    const g = startFeed('play');
    for (let i = 0; i < 100; i++) g.frame();
    for (let k = 0; k < 1500 && !g.st.over; k++) {
      if (g.st.auto) { g.frame(); continue; }
      if (!g.st.core.botStep()) break;
      for (let i = 0; i < 3; i++) g.frame();
    }
    for (let i = 0; i < 60 * 15; i++) g.frame();
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(Number(g.f.vars.get('score'))).toBeGreaterThan(g.st.s.score);

    const idle = startFeed('play');
    for (let i = 0; i < 60 * (FEED_RUN.secs - 1); i++) idle.frame();
    expect(idle.st.over).toBe(false);
    for (let i = 0; i < 60 * 3; i++) idle.frame();
    expect(idle.st.over).toBe(true);
    expect(idle.f.vars.get('resultTitle')).toBe("Time's up");
    expect(idle.f.vars.get('clock')).toBe('0:00');
    expect(idle.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup: Play on the table at draw 1, its own demo, the results end the run', () => {
    const p = EXAMPLES.find((e) => e.id === 'patience')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { drawMode: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score', length: 'medium' });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
