import { describe, expect, it } from 'vitest';
import { validateDeckForPlay, type Deck } from '@sap/deck';
import { STARTERS, deckFromStarter } from './starters';
import { bodySuits, dialRows, dialWord, setCardDial, setCardDialCustom, setDial, setDialCustom, thingTray, tryEdit } from './tray';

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

  // v2.0 step 29: the dashed "+" at a row's end: a custom number beside the word.
  it('a custom number for the whole game: clamped, its nearest word beside it, the cards’ own taken off, a word picked ends it', () => {
    const deck: Deck = { ...runHop(), cards: runHop().cards.map((c) => ({ ...c, dials: { gravity: 'heavy' as const, gravityX: 2 } })) };
    const row = dialRows(deck).find((r) => r.dial === 'gravity')!;
    expect(row.custom).toMatchObject({ key: 'gravityX', value: 2, from: 2, label: 'Your own · 2x', ends: ['0x', '3x'] });
    expect(row.choices.some((c) => c.chosen)).toBe(false);
    const own = row.custom.set(deck, 0.3);
    expect(own.dials).toMatchObject({ gravity: 'floaty', gravityX: 0.3 });
    expect(own.cards[0]?.dials).toBeUndefined();
    expect(dialWord(own, 'gravity')).toBe('floaty');
    expect(dialRows(own)[0]?.custom.label).toBe('Your own · 0.3x');
    expect(validateDeckForPlay(own).ok).toBe(true);
    // Past the cap: held to it; at the default's level the word is dropped, the number stays.
    expect(setDialCustom(deck, 'gravity', 9).dials).toMatchObject({ gravity: 'heavy', gravityX: 3 });
    expect(setDialCustom(deck, 'gravity', 1).dials?.gravity).toBeUndefined();
    expect((setDialCustom(deck, 'gravity', 1).dials as Record<string, unknown>).gravityX).toBe(1);
    // A word picked ends the number.
    const word = setDial(own, 'gravity', 'heavy');
    expect(word.dials).toMatchObject({ gravity: 'heavy' });
    expect((word.dials as Record<string, unknown>).gravityX).toBeUndefined();
    expect(dialRows(word)[0]?.custom.value).toBeNull();
    // Without one, the slider starts at the chosen word's level.
    expect(dialRows(runHop()).find((r) => r.dial === 'speed')?.custom).toMatchObject({ value: null, from: 1, label: 'Your own', ends: ['0.5x', '2x'] });
    expect(dialRows(runHop()).find((r) => r.dial === 'timeOfDay')?.custom.ends).toEqual(['0:00', '23:00']);
  });

  it('a custom number for one card: its own, the deck’s hidden for that dial, a word on the card ends it', () => {
    const deck = deckFromStarter(STARTERS.find((s) => s.name === 'mixed-frog')!, 's-test', 'a guest');
    const dusk = setCardDialCustom(deck, 'ask', 'timeOfDay', 19);
    expect(dusk.cards[1]?.dials).toMatchObject({ timeOfDay: 'dusk', hour: 19 });
    expect(dialWord(dusk, 'timeOfDay', 'ask')).toBe('dusk');
    expect(dialWord(dusk, 'timeOfDay', 'run')).toBe('day');
    expect(dialRows(dusk, 'ask').find((r) => r.dial === 'timeOfDay')?.custom.label).toBe('Your own · 19:00');
    expect(dialRows(dusk, 'run').find((r) => r.dial === 'timeOfDay')?.custom.value).toBeNull();
    // The deck's number, with a word on one card: that card feels its word, the others the number.
    const slow = setDialCustom(deck, 'speed', 0.5);
    const card = setCardDial(slow, 'ask', 'speed', 'hectic');
    expect(card.cards[1]?.dials).toMatchObject({ speed: 'hectic' });
    expect(dialRows(card, 'ask').find((r) => r.dial === 'speed')?.custom.value).toBeNull();
    expect(dialRows(card, 'run').find((r) => r.dial === 'speed')?.custom.value).toBe(0.5);
    // The card's word back to the deck's word beside its number: the card keeps saying so (else it would feel the number).
    const same = setCardDial(slow, 'ask', 'speed', 'chill');
    expect(same.cards[1]?.dials).toMatchObject({ speed: 'chill' });
    expect(validateDeckForPlay(card).ok).toBe(true);
  });
});
