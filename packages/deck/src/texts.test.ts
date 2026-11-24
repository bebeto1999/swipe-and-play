import { describe, expect, it } from 'vitest';
import { randomDeck } from './random';
import { deckTexts } from './texts';

describe('deckTexts', () => {
  it('reads the title, the names, the labels, the questions and answers, the pages and choices, the option labels and the say lines, once each, trimmed', () => {
    const texts = deckTexts({
      title: ' Frog ',
      things: [{ id: 'frog', name: 'Frog', touch: [{ with: 'sign', then: { do: 'say', line: 'Ribbit' } }] }, { id: 'sign', name: ' ' }],
      counts: [{ id: 'score', label: 'Flies' }],
      cards: [
        { id: 'a', kind: 'ask', name: 'Quiz', questions: [{ text: 'One?', answers: ['Yes', 'No'], right: 0 }] },
        { id: 't', kind: 'tell', pages: [{ id: 'p', text: 'Once', choices: [{ text: 'Go', to: 'q' }] }] },
        { id: 'd', kind: 'dress', options: [{ label: 'Hat', look: { art: 'pack:x' } }] },
        { id: 'r', kind: 'run', moments: [{ when: { on: 'start' }, then: { do: 'say', line: 'Ribbit' } }, { when: { on: 'start' }, then: { do: 'win' } }] },
      ],
    });
    expect(texts).toEqual(['Frog', 'Flies', 'Ribbit', 'Quiz', 'One?', 'Yes', 'No', 'Once', 'Go', 'Hat']);
  });

  it('takes any value and never throws', () => {
    expect(deckTexts(null)).toEqual([]);
    expect(deckTexts('deck')).toEqual([]);
    expect(deckTexts({ title: 7, things: 'none', cards: [null, 3, { questions: [{ answers: 'x' }] }] })).toEqual([]);
  });

  it('lists a random deck’s title first and every Tell page and Ask question', () => {
    const deck = randomDeck(21, { kinds: ['ask', 'tell'] });
    const texts = deckTexts(deck);
    expect(texts[0]).toBe(deck.title);
    const ask = deck.cards[0];
    const tell = deck.cards[1];
    if (ask?.kind === 'ask') for (const q of ask.questions) expect(texts).toContain(q.text.trim());
    if (tell?.kind === 'tell') for (const p of tell.pages) expect(texts).toContain(p.text.trim());
  });
});
