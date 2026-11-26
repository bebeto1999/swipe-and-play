import { describe, expect, it } from 'vitest';
import { validateDeckForPlay, type Deck } from '@sap/deck';
import { STARTERS, deckFromStarter } from './starters';
import { bodySuits, dialRows, dialWord, setCardDial, setDial, thingTray, tryEdit } from './tray';

// v2.0 step 14: screen A's tray and screen E's dials as data. Every starter's every thing has its six rows; every choice
// offered is a word that fits, and every one keeps the deck playable (or is refused in plain words by `tryEdit`); the
// card follows the verb (Tap → Jump for Drag sideways → Aim makes the runner a slingshot); the dials react.

const runHop = () => deckFromStarter(STARTERS.find((s) => s.name === 'run-hop')!, 's-test', 'a guest');

describe('the sticker tray', () => {
  it('reads the frog as the canvas draws it', () => {
    const rows = thingTray(runHop(), 'frog');
    expect(rows.map((r) => r.label)).toEqual(['Look', 'Body', 'Moves', 'Control', 'Touch', 'Counts']);
    const pills = Object.fromEntries(rows.map((r) => [r.tray, r.pills.map((p) => p.label)]));
    expect(pills.control).toEqual(['Tap → Jump', 'Hold → Float']);
    expect(pills.body?.[0]).toBe('Falls');
    expect(pills.touch).toEqual(['Coin → +1', 'Block → Ouch']);
  });

  it('offers only words that fit, and every one it offers plays or is refused in words', () => {
    let offered = 0;
    let played = 0;
    for (const starter of STARTERS) {
      const deck = deckFromStarter(starter, 's-test', 'a guest');
      for (const thing of deck.things) {
        for (const row of thingTray(deck, thing.id)) {
          for (const choice of [...row.pills.flatMap((p) => p.choices ?? []), ...row.add]) {
            offered += 1;
            const result = tryEdit(deck, choice.apply);
            if (result.ok) {
              played += 1;
              expect(validateDeckForPlay(result.deck).ok).toBe(true);
            } else expect(result.message).toMatch(/\w/);
          }
        }
        const bodies = thingTray(deck, thing.id).find((r) => r.tray === 'body')?.pills[0]?.choices ?? [];
        for (const b of bodies) if (!b.chosen) expect(bodySuits(thing, b.key as never)).toBe(true);
      }
    }
    expect(offered).toBeGreaterThan(300);
    // Nearly everything offered plays: the fits are checked before a choice is shown.
    expect(played / offered).toBeGreaterThan(0.9);
  });

  it('never offers a wall a jump, nor a frog a body its jump cannot move', () => {
    const deck = runHop();
    const block = thingTray(deck, 'block');
    const add = block.find((r) => r.tray === 'control')?.add.map((c) => c.label) ?? [];
    expect(add).not.toContain('Tap → Jump');
    const bodies = thingTray(deck, 'frog').find((r) => r.tray === 'body')?.pills[0]?.choices?.map((c) => c.key);
    expect(bodies).not.toContain('still');
    expect(bodies).toContain('bounces');
  });

  it('turns the runner into a slingshot when Tap → Jump becomes Drag sideways → Aim', () => {
    const deck = runHop();
    const control = thingTray(deck, 'frog').find((r) => r.tray === 'control');
    const offAim = control?.add.find((c) => c.key === 'hdrag-aim');
    expect(offAim).toBeTruthy();
    const tap = control?.pills.find((p) => p.key === 'control-tap');
    const off = tap?.choices?.find((c) => c.key === 'off');
    const aimed = tryEdit(deck, offAim!.apply);
    expect(aimed.ok).toBe(true);
    if (!aimed.ok) return;
    // Now Tap → Jump comes off: the hero still floats on a hold on its Run card, so the card stays a Run card.
    const result = tryEdit(aimed.deck, off!.apply);
    expect(result.ok).toBe(true);
    // A straight swap of the tap's verb keeps one control per gesture.
    const dash = tap?.choices?.find((c) => c.key === 'dash');
    const dashed = tryEdit(deck, dash!.apply);
    expect(dashed.ok && dashed.deck.things.find((t) => t.id === 'frog')?.control).toEqual([
      { on: 'tap', does: 'dash' },
      { on: 'hold', does: 'float' },
    ]);
  });

  it('refuses an edit that would not play, in plain words, and leaves the deck as it was', () => {
    const deck = runHop();
    const result = tryEdit(deck, (d) => ({ ...d, things: d.things.map((t) => (t.id === 'frog' ? { ...t, body: { is: 'still' as const } } : t)) }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/Jump/);
  });
});

describe('the dials', () => {
  it('rows the six dials in feel words, the default chosen', () => {
    const rows = dialRows(runHop());
    expect(rows.map((r) => r.label)).toEqual(['Gravity', 'Speed', 'Time of day', 'Bounce', 'Chaos', 'Darkness']);
    expect(rows.find((r) => r.dial === 'speed')?.choices.map((c) => c.label)).toEqual(['Chill', 'Normal', 'Hectic']);
  });

  it('sets a dial for the whole game, the cards’ own value taken off, a default dropped', () => {
    const deck: Deck = { ...runHop(), cards: runHop().cards.map((c) => ({ ...c, dials: { speed: 'chill' as const, gravity: 'heavy' as const } })) };
    const hectic = setDial(deck, 'speed', 'hectic');
    expect(hectic.dials?.speed).toBe('hectic');
    expect(hectic.cards[0]?.dials).toEqual({ gravity: 'heavy' });
    expect(dialWord(hectic, 'speed')).toBe('hectic');
    const back = setDial(hectic, 'speed', 'normal');
    expect(back.dials?.speed).toBeUndefined();
    expect(validateDeckForPlay(hectic).ok).toBe(true);
  });

  it('sets a dial for one card (v2.0 step 14c): its own word, the one it would feel anyway dropped', () => {
    const deck = deckFromStarter(STARTERS.find((s) => s.name === 'mixed-frog')!, 's-test', 'a guest');
    const night = setCardDial(deck, 'ask', 'timeOfDay', 'night');
    expect(night.cards[1]?.dials).toEqual({ timeOfDay: 'night' });
    expect(dialWord(night, 'timeOfDay', 'ask')).toBe('night');
    expect(dialWord(night, 'timeOfDay', 'run')).toBe('day');
    expect(dialRows(night, 'ask').find((r) => r.dial === 'timeOfDay')?.choices.find((c) => c.chosen)?.key).toBe('night');
    // The arena's dusk back to the deck's day: its own word dropped, its chaos kept.
    const day = setCardDial(night, 'arena', 'timeOfDay', 'day');
    expect(day.cards[2]?.dials).toEqual({ chaos: 'some' });
    expect(setCardDial(night, 'ask', 'timeOfDay', 'day').cards[1]?.dials).toBeUndefined();
    expect(validateDeckForPlay(night).ok).toBe(true);
    // A row's choice for a card writes that card's word only.
    const hectic = dialRows(deck, 'run').find((r) => r.dial === 'speed')!.choices.find((c) => c.key === 'hectic')!.apply(deck);
    expect(hectic.cards[0]?.dials).toEqual({ speed: 'hectic' });
    expect(hectic.dials).toEqual(deck.dials);
  });
});
