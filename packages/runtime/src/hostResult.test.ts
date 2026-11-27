// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OVER_WORDS_EVENT, parseOverWords, type OverWords } from '@sap/shared';
import type { Deck } from '@sap/deck';
import { RuntimePlayer, type RuntimeMessage } from './player';
import { memoryProgress } from './progress';
import { Renderer } from './render';
import { TICK_HZ } from './words';
import { checked, fixture, run, started } from './test/decks';

// The fix after v2.0 step 25: a card host (the feed card's `?host=card`) shows the result on its own sticker, so the runtime
// draws only its dim at game over (no over paper) and hands the paper's words to the host (`sap:event over-words`) just before
// the record's run and `sap:over`. Every other page keeps the paper. Drawing only: the simulation and its replays are untouched.

const coinLevels: Deck = checked(JSON.parse(readFileSync(join(__dirname, '..', '..', 'deck', 'fixtures', 'progress', 'coin-levels.json'), 'utf8')));

function make(deck: Deck, options: { hostResult?: boolean; progress?: boolean } = {}) {
  const canvas = document.createElement('canvas');
  Object.defineProperty(canvas, 'clientWidth', { value: 390 });
  Object.defineProperty(canvas, 'clientHeight', { value: 844 });
  document.body.appendChild(canvas);
  const sent: RuntimeMessage[] = [];
  let callback: ((t: number) => void) | null = null;
  let now = 0;
  const player = new RuntimePlayer({
    canvas,
    deck,
    send: (m) => sent.push(m),
    raf: (cb) => {
      callback = cb;
      return 1;
    },
    caf: () => {
      callback = null;
    },
    devicePixelRatio: 2,
    loadImage: () => Promise.resolve(null),
    audio: { createContext: () => null },
    day: '2026-11-24',
    hostResult: options.hostResult,
    progress: options.progress ? memoryProgress() : null,
  });
  const frame = (ms: number) => {
    now += ms;
    const cb = callback;
    callback = null;
    cb?.(now);
  };
  const playOut = (seconds: number) => {
    player.start('play');
    frame(0);
    for (let i = 0; i < TICK_HZ * seconds && player.state !== 'over'; i += 1) frame(1000 / TICK_HZ);
  };
  return { player, sent, playOut };
}

const words = (sent: RuntimeMessage[]): OverWords | null => {
  const m = sent.find((x) => x.type === 'sap:event' && x.name === OVER_WORDS_EVENT);
  return m && m.type === 'sap:event' ? parseOverWords(m.data) : null;
};

describe('the host shows the result (the fix after step 25)', () => {
  it('the renderer draws the dim but no paper when `overPaper` is off, and counts the papers it drew', () => {
    const sim = started(fixture('run-hop'));
    run(sim, 30);
    const draw = (paper: boolean) => {
      const g = document.createElement('canvas').getContext('2d');
      if (!g) throw new Error('no context');
      const said: string[] = [];
      const fills: string[] = [];
      (g as unknown as { fillText: (t: string) => void }).fillText = (t: string) => void said.push(t);
      const fillRect = g.fillRect.bind(g);
      g.fillRect = (x: number, y: number, w: number, h: number) => {
        fills.push(String(g.fillStyle));
        fillRect(x, y, w, h);
      };
      const r = new Renderer({ deck: sim.deck, loadImage: () => Promise.resolve(null) });
      r.overPaper = paper;
      r.draw(g, { ...sim.snapshot(), over: { won: true, score: 7 } }, 0, 390, 844);
      return { said, fills, papers: r.overPapers };
    };
    const own = draw(true);
    expect(own.said).toContain('You did it!');
    expect(own.said).toContain('Score 7');
    expect(own.papers).toBe(1);
    const card = draw(false);
    expect(card.said).not.toContain('You did it!');
    expect(card.said).not.toContain('Game over');
    expect(card.said).not.toContain('Score 7');
    expect(card.papers).toBe(0);
    // The dim is still laid over the world.
    expect(card.fills.some((f) => f.replace(/\s/g, '') === 'rgba(20,20,19,0.35)')).toBe(true);
  });

  it('a card host hears the paper’s words before the run and the over; the paper is never drawn and `inspect()` says so', () => {
    const { player, sent, playOut } = make(fixture('beat-tap'), { hostResult: true });
    playOut(8);
    expect(player.state).toBe('over');
    const at = sent.findIndex((m) => m.type === 'sap:event' && m.name === OVER_WORDS_EVENT);
    const run = sent.findIndex((m) => m.type === 'sap:event' && m.name === 'run');
    const over = sent.findIndex((m) => m.type === 'sap:over');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at).toBeLessThan(run);
    expect(run).toBeLessThan(over);
    expect(words(sent)).toEqual({ won: false, lines: [] });
    expect(player.inspect()).toMatchObject({ hostResult: true, overPapers: 0 });
  });

  it('every other host keeps its paper and hears no words', () => {
    const { player, sent, playOut } = make(fixture('beat-tap'));
    playOut(8);
    expect(player.state).toBe('over');
    expect(words(sent)).toBeNull();
    expect(player.inspect()).toMatchObject({ hostResult: false });
    expect(Number(player.inspect().overPapers)).toBeGreaterThan(0);
  });

  it('the progress news goes to the card: what the run unlocked, the level next time (a first run has no best kept yet)', () => {
    const { sent, playOut } = make(coinLevels, { hostResult: true, progress: true });
    playOut(12);
    expect(words(sent)).toEqual({
      won: false,
      lines: [
        { kind: 'unlock', text: 'You unlocked the star and the gem!', loud: true },
        { kind: 'level', text: 'Next time: level 2', loud: false },
      ],
    });
  });

  it('a preview at a card host draws no paper either and sends no words (it loops without a word)', () => {
    const { player, sent } = make(fixture('beat-tap'), { hostResult: true });
    player.start('preview');
    expect(player.inspect()).toMatchObject({ hostResult: true });
    expect(words(sent)).toBeNull();
  });
});
