// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CAPS, addCard, validateDeckForPlay, type Deck } from '@sap/deck';
import glowNight from '@sap/deck/fixtures/glow-night.json';
import { createStudioDrafts, parseDrafts } from './drafts';
import { TierSheet } from './GameSheets';
import { STARTERS, deckFromStarter } from './starters';
import { TIER_COPY, atStudioTier, shadowCards, tierRows } from './tier';
import { tryEdit } from './tray';

const frog = deckFromStarter(STARTERS.find((s) => s.name === 'mixed-frog')!, 's-frog000001', 'me');
const memory = () => {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
};

describe('the Studio tier (v2.0 step 21b)', () => {
  it('every Studio game is made at it, and a draft made before it is read at it', () => {
    const drafts = createStudioDrafts({ storage: memory(), owner: () => 'guest-1', now: () => 1 });
    expect(frog.tier).toBeUndefined();
    expect(drafts.create({ id: frog.id, deck: frog }).deck.tier).toBe('studio');
    const old = JSON.stringify({ v: 1, decks: [{ id: frog.id, deck: frog, createdAt: 1, updatedAt: 1 }] });
    expect(parseDrafts(old)[0]?.deck.tier).toBe('studio');
    expect(atStudioTier(atStudioTier(frog))).toEqual({ ...frog, tier: 'studio' });
  });

  it('lifts the caps: a ninth card, which a free game refuses, is one edit', () => {
    let free: Deck = frog;
    let studio: Deck = atStudioTier(frog);
    const card = frog.cards[0]!;
    for (let i = 0; i < 4; i += 1) {
      const a = addCard(free, { ...card, id: `more-${i}` });
      if (a.ok) free = a.deck;
      const b = addCard(studio, { ...card, id: `more-${i}` });
      if (b.ok) studio = b.deck;
    }
    expect(free.cards).toHaveLength(8);
    const ninth = { ...card, id: 'ninth' };
    expect(addCard(free, ninth)).toMatchObject({ ok: false, message: 'the game is full: at most 8 cards in a game (the Studio tier allows 50)' });
    const lifted = addCard(studio, ninth);
    expect(lifted.ok && lifted.deck.cards).toHaveLength(9);
    expect(lifted.ok && tryEdit(studio, () => lifted.deck).ok).toBe(true);
    expect(validateDeckForPlay(lifted.ok ? lifted.deck : null).ok).toBe(true);
  });

  it('the sheet: free during the beta, a row a lift with what this game uses, what every game keeps', () => {
    const rows = tierRows(atStudioTier(frog));
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ['Cards', `4 of ${CAPS.studio.cards}`],
      ['Things', `${frog.things.length} of ${CAPS.studio.things}`],
      ['Your own art', 'Drawn by you'],
      ['Soft shadows', 'On'],
    ]);
    expect(rows[0]?.line).toBe('A Lite game has room for 8.');
    expect(rows[2]?.line).toBe(TIER_COPY.artNone);
    expect(rows[3]?.line).toBe(TIER_COPY.shadowsDark);
    const night = atStudioTier(glowNight as Deck);
    expect(shadowCards(night)).toHaveLength(1);
    expect(tierRows(night)[3]?.line).toBe(TIER_COPY.shadowsShow);
    const drawn = { ...frog, things: frog.things.map((t, i) => (i === 0 ? { ...t, look: { ...t.look, art: 'photo:abc' } } : t)) };
    expect(tierRows(drawn)[2]?.line).toBe('One drawing in this game.');
    render(<TierSheet deck={atStudioTier(frog)} onClose={() => undefined} />);
    expect(screen.getByTestId('tier-free').textContent).toBe('Free for everyone during the beta.');
    expect(screen.getAllByTestId('tier-value').map((v) => v.textContent)).toEqual(['4 of 50', `${frog.things.length} of 200`, 'Drawn by you', 'On']);
    expect(screen.getByTestId('tier-same').textContent).toContain('60 things on screen');
    // Nothing to buy: no price, no payment.
    expect(screen.getByTestId('tier-sheet').textContent).not.toMatch(/[$€£]|price|pay|buy|subscri/i);
  });
});
