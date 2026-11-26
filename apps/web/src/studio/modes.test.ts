import { describe, expect, it } from 'vitest';
import { validateDeckForPlay } from '@sap/deck';
import { STARTERS, deckFromStarter } from './starters';
import { tryEdit } from './tray';
import { draftStart, withMoment } from './moments';
import { withRule } from './rule';
import { MODE_WORDS, NORMAL_MODE, addMode, modeEffects, modeRows, modeSentence, modeSwitches, modesSection, removeMode } from './modes';

// v2.0 step 14c: Modes, a small state machine per thing. A new mode shows at once (a size up); every choice its sheet offers
// on every thing of every starter plays (or is refused in words); a rule card or a touch rule switches to it and back to
// Normal (written then: a mode that swaps nothing); taking a mode off takes its switches with it, and Normal once alone.

const starter = (name: string) => deckFromStarter(STARTERS.find((s) => s.name === name)!, 's-test', 'a guest');

describe('modes', () => {
  it('reads the mixed deck’s frog: its Hat mode and the rule card that switches it on', () => {
    const deck = starter('mixed-frog');
    expect(modesSection(deck, 'frog').modes).toEqual([{ id: 'hat', label: 'Hat' }]);
    expect(modeSwitches(deck, 'frog', 'hat')).toEqual(['When homework eaten reaches 20, the frog puts on a hat.']);
    expect(modeSentence(deck, 'frog', 'hat')).toMatch(/^In its Hat mode: Frog /);
    expect(modeEffects(deck).map((e) => e.label)).toEqual(['Frog: Hat', 'Frog: Normal']);
  });

  it('adds a mode a size up, and every choice of its sheet on every starter’s things plays or is refused in words', () => {
    let played = 0;
    for (const s of STARTERS) {
      const deck = starter(s.name);
      for (const thing of deck.things) {
        const added = tryEdit(deck, (d) => addMode(d, thing.id, 'angry'));
        expect(added.ok, `${s.name} ${thing.id}`).toBe(true);
        if (!added.ok) continue;
        const mode = added.deck.things.find((t) => t.id === thing.id)!.modes!.at(-1)!;
        expect(mode.look?.size).not.toBe(thing.look.size ?? 'medium');
        for (const row of modeRows(added.deck, thing.id, 'angry'))
          for (const c of row.pills.flatMap((p) => p.choices ?? [])) {
            const result = tryEdit(added.deck, c.apply);
            if (result.ok) {
              played += 1;
              expect(validateDeckForPlay(result.deck).ok).toBe(true);
            } else expect(result.message).toMatch(/\w/);
          }
      }
    }
    expect(played).toBeGreaterThan(200);
  });

  it('takes a swap off when it is the thing’s own again', () => {
    const deck = addMode(starter('run-hop'), 'frog', 'giant');
    const back = modeRows(deck, 'frog', 'giant')[0]!.pills[0]!.choices!.find((c) => c.key === 'medium')!;
    expect(back.apply(deck).things.find((t) => t.id === 'frog')!.modes).toEqual([{ id: 'giant' }]);
  });

  it('switches to a mode and back to Normal by a rule card or a touch rule, and takes the switches off with the mode', () => {
    let deck = addMode(starter('run-hop'), 'frog', 'giant');
    const card = deck.cards[0]!;
    const on = withMoment(deck, 'run', null, { ...draftStart(deck, card), then: { do: 'mode', thing: 'frog', mode: 'giant' } });
    if (!on.ok) throw new Error(on.message);
    const back = withRule(on.deck, { thing: 'frog', other: 'block' }, { then: { do: 'mode', thing: 'frog', mode: NORMAL_MODE }, other: 'stays' });
    expect(validateDeckForPlay(back).ok).toBe(true);
    expect(back.things.find((t) => t.id === 'frog')!.modes!.map((m) => m.id)).toEqual([NORMAL_MODE, 'giant']);
    expect(modeSwitches(back, 'frog', NORMAL_MODE)).toEqual(['When Frog touches the block: blocks turn the frog back to normal.']);
    deck = removeMode(back, 'frog', 'giant');
    expect(deck.things.find((t) => t.id === 'frog')!.modes).toBeUndefined();
    expect(deck.cards[0]!.moments?.some((m) => m.then.do === 'mode')).toBeFalsy();
    expect(deck.things.find((t) => t.id === 'frog')!.touch?.some((r) => r.then.do === 'mode')).toBe(false);
    expect(validateDeckForPlay(deck).ok).toBe(true);
  });

  it('names modes from a closed list, up to the cap', () => {
    let deck = starter('run-hop');
    for (const word of MODE_WORDS.slice(0, 4)) deck = addMode(deck, 'frog', word);
    expect(modesSection(deck, 'frog').add).toEqual([]);
    expect(validateDeckForPlay(deck).ok).toBe(true);
  });
});
