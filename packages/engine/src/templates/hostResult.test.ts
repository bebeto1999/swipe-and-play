import { getManifest, randomGame } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import { OVER_WORDS_EVENT } from '@sap/shared';
import type { GameMessage } from '../bridge';
import { Player } from '../player';
import { run, type Harness } from '../test/harness';
import { getTemplate } from './index';
import { flick } from './flick';
import { runner } from './runner';
import { tapTiming } from './tap-timing';
import type { Template } from '../template';

// The fix after v2.0 step 25: in the feed card (the player page's `?host=card`, `TemplateContext.hostResult`) the card's result
// sticker says how a run ended, so the v1 templates draw no game-over toast there (the runner keeps its dim), and the Player
// hands the template's win to the card (`sap:event over-words`) just before `sap:over`. Every other host keeps the toast.

/** Every string the template wrote on its canvas over the run, played idle to its end. */
function idleEnd(template: Template, hostResult: boolean, seconds = 120): { h: Harness; said: string[] } {
  const calls: Array<{ name: string; args: unknown[] }> = [];
  const h = run(template, 'play', { calls, hostResult, seed: 5 });
  h.until(seconds);
  // The frame after the end (a Player draws its last frame; the harness stops at the over).
  return { h, said: calls.filter((c) => c.name === 'fillText').map((c) => String(c.args[0])) };
}

describe('v1 templates at a card host (the fix after step 25)', () => {
  it('the runner: its game-over toast is drawn on any other host and not at a card host; the dim stays; the over says it was lost', () => {
    const own = idleEnd(runner, false);
    expect(own.h.over).toBe(true);
    const words = own.h.game.texts.gameover ?? '';
    expect(words.length).toBeGreaterThan(0);
    expect(own.said).toContain(words);
    const card = idleEnd(runner, true);
    expect(card.h.over).toBe(true);
    expect(card.said).not.toContain(words);
    expect(card.h.wins).toEqual([false]);
  });

  it('tap-timing: "Out of lives" only off a card host', () => {
    const own = idleEnd(tapTiming, false);
    expect(own.h.over).toBe(true);
    expect(own.said).toContain('Out of lives');
    const card = idleEnd(tapTiming, true);
    expect(card.h.over).toBe(true);
    expect(card.said).not.toContain('Out of lives');
    expect(card.h.wins).toEqual([false]);
  });

  it('flick: "Time!" or "Out of shots" only off a card host', () => {
    const own = idleEnd(flick, false, 400);
    expect(own.h.over).toBe(true);
    expect(own.said.some((t) => t === 'Time!' || t === 'Out of shots')).toBe(true);
    const card = idleEnd(flick, true, 400);
    expect(card.h.over).toBe(true);
    expect(card.said.some((t) => t === 'Time!' || t === 'Out of shots')).toBe(false);
  });
});

describe('the v1 Player at a card host', () => {
  function playToOver(hostResult: boolean) {
    const manifest = getManifest('tap-timing');
    const template = getTemplate('tap-timing');
    if (!manifest || !template) throw new Error('tap-timing');
    const queue: Array<(t: number) => void> = [];
    let t = 0;
    const sent: GameMessage[] = [];
    const player = new Player({
      canvas: document.createElement('canvas'),
      game: randomGame(manifest, 3),
      manifest,
      template,
      send: (m) => sent.push(m),
      raf: (cb) => queue.push(cb),
      caf: () => undefined,
      devicePixelRatio: 1,
      hostResult,
    });
    player.start('play');
    for (let i = 0; i < 60 * 200 && player.state !== 'over'; i += 1) {
      t += 16;
      const pending = queue.splice(0);
      for (const cb of pending) cb(t);
    }
    return { player, sent };
  }

  it('sends the template’s verdict as `over-words` just before `sap:over`, and only at a card host', () => {
    const card = playToOver(true);
    expect(card.player.state).toBe('over');
    const at = card.sent.findIndex((m) => m.type === 'sap:event' && m.name === OVER_WORDS_EVENT);
    const over = card.sent.findIndex((m) => m.type === 'sap:over');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(over).toBe(at + 1);
    expect(card.sent[at]).toEqual({ type: 'sap:event', name: OVER_WORDS_EVENT, data: { won: false, lines: [] } });
    const own = playToOver(false);
    expect(own.player.state).toBe('over');
    expect(own.sent.some((m) => m.type === 'sap:event' && m.name === OVER_WORDS_EVENT)).toBe(false);
  });
});
