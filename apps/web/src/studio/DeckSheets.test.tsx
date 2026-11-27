import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Deck } from '@sap/deck';
import { INLINE_WANTED_EVENT } from '@sap/engine/bridge';
import { memoryKeyValue } from '../test/supabase';
import { Create } from '../create/Create';
import { createCreationsStore } from '../create/creations';
import { STUDIO_COPY } from './Studio';
import { DECK_COPY } from './DeckSheets';
import { appStudioDrafts } from './drafts';

// v2.0 step 14c (`e2studi`), Studio's deck row, rule cards and Modes in jsdom (the frame is played by messages, as
// Studio.test.tsx does): the row of cards with the rule words between them, a card picked plays in the world (the row
// rotated to it), a card added, moved and taken out; per-card dials; a card's rule cards, one added from the fixed list,
// tried and stuck on; a thing's mode from its tray, its sheet, a switch to it; and the lint's seeds.

const GAMES = 'http://games.test';
const store = () => createCreationsStore({ storage: memoryKeyValue(), owner: () => 'guest-1' });

function frame() {
  const iframe = within(screen.getByTestId('studio-preview')).getByTitle(/^Preview of /) as HTMLIFrameElement;
  const win = iframe.contentWindow as Window;
  const posted: Array<{ type?: string; [key: string]: unknown }> = [];
  vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message as { type?: string })) as typeof win.postMessage);
  const speak = (data: unknown) =>
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data, origin: GAMES, source: win }));
    });
  speak({ type: 'sap:ready', needsVerticalInput: false });
  speak({ type: 'sap:event', name: INLINE_WANTED_EVENT });
  return { posted, speak, decks: () => posted.filter((m) => m.type === 'sap:game').map((m) => m.game as Deck) };
}
const saved = () => {
  const id = window.location.search.match(/deck=([^&]+)/)?.[1] ?? '';
  return appStudioDrafts().get(id)?.deck;
};
const card = (id: string) => document.querySelector<HTMLButtonElement>(`[data-testid="deck-card"][data-card="${id}"]`)!;

async function openMixed() {
  window.history.replaceState(null, '', '/?create=1&studio=1&deck=seed-mixed-frog');
  render(<Create onPublished={() => undefined} store={store()} gamesOrigin={GAMES} seedAllowed />);
  await screen.findByTestId('studio-world');
  const view = frame();
  await waitFor(() => expect(view.decks().length).toBeGreaterThan(0));
  return view;
}

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('the deck row', () => {
  it('reads the deck as a row, shows a picked card in the world, adds, moves and takes out cards', async () => {
    const view = await openMixed();
    const row = screen.getByTestId('deck-row');
    expect(within(row).getAllByTestId('deck-card').map((b) => b.textContent)).toEqual(['1Run', '2Ask', '3Arena', '4Tell']);
    expect(within(row).getAllByTestId('deck-arrow').map((a) => a.textContent)).toEqual(['→homework eaten reaches 10', '→right answers reach 3', '→survive 30 s']);
    expect(screen.getByTestId('deck-heading').textContent).toBe('Card 1 of 4 · Run');
    expect(screen.getByTestId('deck-travel').textContent).toMatch(/travel with you from card to card\.$/);

    // Card 3: the world plays the deck from the arena.
    fireEvent.click(card('arena'));
    expect(card('arena').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('deck-heading').textContent).toBe('Card 3 of 4 · Arena');
    await waitFor(() => expect(view.decks().at(-1)?.cards.map((c) => c.id)).toEqual(['arena', 'tell', 'run', 'ask']));
    // Saved in its own order.
    expect(saved()?.cards.map((c) => c.id)).toEqual(['run', 'ask', 'arena', 'tell']);

    // Add a card after it: a Beat card, picked and shown.
    fireEvent.click(screen.getByTestId('deck-add'));
    const add = screen.getByTestId('add-sheet');
    expect(screen.getByTestId('add-room').textContent).toBe('4 of 50 cards');
    expect(within(add).getAllByTestId('add-kind').map((b) => b.getAttribute('data-kind'))).toEqual(['run', 'arena', 'aim', 'beat', 'ask', 'tell', 'dress']);
    fireEvent.click(add.querySelector('[data-kind="beat"]')!);
    await waitFor(() => expect(saved()?.cards.map((c) => c.kind)).toEqual(['run', 'ask', 'arena', 'beat', 'tell']));
    expect(screen.queryByTestId('add-sheet')).toBeNull();
    expect(screen.getByTestId('deck-heading').textContent).toBe('Card 4 of 5 · Beat');
    await waitFor(() => expect(view.decks().at(-1)?.cards[0]?.kind).toBe('beat'));

    // Tap it again: its sheet; move it earlier, then take it out.
    fireEvent.click(card('beat'));
    const sheet = screen.getByTestId('card-sheet');
    expect(within(sheet).getByRole('heading').textContent).toBe('Card 4 of 5 · Beat');
    expect(screen.getByTestId('card-reads').textContent).toMatch(/^Reads as: Tap on the rhythm you tapped\./);
    fireEvent.click(screen.getByTestId('card-earlier'));
    await waitFor(() => expect(saved()?.cards.map((c) => c.kind)).toEqual(['run', 'ask', 'beat', 'arena', 'tell']));
    fireEvent.click(screen.getByTestId('card-take-out'));
    await waitFor(() => expect(saved()?.cards.map((c) => c.id)).toEqual(['run', 'ask', 'arena', 'tell']));
    // What only the Beat card used went with it: the deck is the starter's again.
    expect(saved()?.beats).toBeUndefined();
    expect(screen.getByTestId('deck-heading').textContent).toBe('Card 3 of 4 · Arena');
    // Undo brings it back, one patch step.
    fireEvent.click(screen.getByTestId('studio-undo'));
    await waitFor(() => expect(saved()?.cards).toHaveLength(5));
  });

  it('sets the dials for the picked card, or for every card', async () => {
    await openMixed();
    fireEvent.click(card('ask'));
    fireEvent.click(screen.getByTestId('studio-feel'));
    expect(screen.getByTestId('dials-scope-card').getAttribute('aria-pressed')).toBe('true');
    const sky = document.querySelector<HTMLElement>('[data-testid="dial"][data-dial="timeOfDay"]')!;
    fireEvent.click(within(sky).getByText('Night'));
    await waitFor(() => expect(saved()?.cards[1]?.dials).toEqual({ timeOfDay: 'night' }));
    expect(saved()?.dials?.timeOfDay).toBe('day');
    fireEvent.click(screen.getByTestId('dials-scope-game'));
    fireEvent.click(within(document.querySelector<HTMLElement>('[data-testid="dial"][data-dial="timeOfDay"]')!).getByText('Dusk'));
    await waitFor(() => expect(saved()?.dials?.timeOfDay).toBe('dusk'));
    expect(saved()?.cards.every((c) => c.dials?.timeOfDay === undefined)).toBe(true);
  });

  it('lists a card’s rule cards and sticks a new one from the fixed list', async () => {
    const view = await openMixed();
    fireEvent.click(screen.getByTestId('deck-rules'));
    const rules = screen.getByTestId('rules-sheet');
    expect(within(rules).getByRole('heading').textContent).toBe('Rules · 3 of 12 cards');
    expect(within(rules).getAllByTestId('moment-row').map((r) => r.textContent)).toEqual(['0:15At 15 s, everything gets faster.', 'Any timeWhen homework eaten reaches 10, go to the test.', 'Any timeWhen lives reach 0, you lose.']);
    expect(screen.getByTestId('rules-touches').textContent).toContain('When Frog touches the coin: coins give +1 and vanish.');
    fireEvent.click(screen.getByTestId('rules-add'));
    const moment = screen.getByTestId('moment-sheet');
    expect(moment.getAttribute('data-index')).toBe('new');
    // Time reaches 30 s → Sky: night; then 20 s and Music: party, every time.
    expect(screen.getByTestId('moment-reads').textContent).toBe(`${DECK_COPY.readsAs} At 30 s, night falls.`);
    fireEvent.click(moment.querySelector('[data-testid="moment-when-row-value"][data-value="20"]')!);
    fireEvent.click(moment.querySelector('[data-testid="moment-then"][data-effect="music"]')!);
    expect(screen.getByTestId('moment-reads').textContent).toBe(`${DECK_COPY.readsAs} At 20 s, party music plays.`);
    // Try it: the world plays the card with the rule card at its first second.
    fireEvent.click(screen.getByTestId('moment-try'));
    expect(screen.getByTestId('studio-pill').textContent).toBe(STUDIO_COPY.trying);
    await waitFor(() => expect(view.decks().at(-1)?.cards[0]?.moments?.at(-1)).toEqual({ when: { on: 'time', seconds: 1 }, then: { do: 'music', to: 'party' } }));
    fireEvent.click(screen.getByTestId('moment-stick'));
    await waitFor(() => expect(saved()?.cards[0]?.moments?.at(-1)).toEqual({ when: { on: 'time', seconds: 20 }, then: { do: 'music', to: 'party' } }));
    expect(within(screen.getByTestId('rules-sheet')).getByRole('heading').textContent).toBe('Rules · 4 of 12 cards');
    // A worn one opens, changes and comes off.
    fireEvent.click(document.querySelector('[data-testid="moment-row"][data-index="0"]')!);
    fireEvent.click(screen.getByTestId('moment-take-off'));
    await waitFor(() => expect(saved()?.cards[0]?.moments?.map((m) => m.then.do)).toEqual(['go', 'lose', 'music']));
  });

  it('gives a thing a mode from its tray, and a rule card switches to it', async () => {
    await openMixed();
    fireEvent.click(document.querySelector('[data-testid="studio-thing"][data-thing="frog"]')!);
    const modes = screen.getByTestId('tray-modes');
    expect(within(modes).getByTestId('tray-normal').textContent).toBe('Normal');
    expect(within(modes).getAllByTestId('tray-mode').map((b) => b.textContent)).toEqual(['Hat']);
    fireEvent.click(screen.getByTestId('tray-mode-add'));
    fireEvent.click(modes.querySelector('[data-choice="mode-angry"]')!);
    const sheet = await screen.findByTestId('mode-sheet');
    expect(within(sheet).getByRole('heading').textContent).toBe('Frog’s Angry mode');
    await waitFor(() => expect(saved()?.things.find((t) => t.id === 'frog')?.modes?.map((m) => m.id)).toEqual(['hat', 'angry']));
    expect(screen.getByTestId('mode-switches').textContent).toContain(DECK_COPY.noSwitch);
    // Body: Bounces → Falls in this mode only.
    fireEvent.click(sheet.querySelector('[data-tray="body"] [data-testid="mode-pill"]')!);
    fireEvent.click(sheet.querySelector('[data-testid="mode-choice"][data-choice="falls"]')!);
    await waitFor(() => expect(saved()?.things.find((t) => t.id === 'frog')?.modes?.[1]?.body).toEqual({ is: 'falls' }));
    expect(saved()?.things.find((t) => t.id === 'frog')?.body.is).toBe('bounces');
    // Add a switch: a rule card whose THEN is this mode.
    fireEvent.click(screen.getByTestId('mode-switch'));
    expect(screen.getByTestId('moment-reads').textContent).toBe(`${DECK_COPY.readsAs} At 30 s, the frog gets angry.`);
    fireEvent.click(screen.getByTestId('moment-stick'));
    await waitFor(() => expect(saved()?.cards[0]?.moments?.at(-1)).toEqual({ when: { on: 'time', seconds: 30 }, then: { do: 'mode', thing: 'frog', mode: 'angry' } }));
  });

  it('opens the deck row’s sheets from the lint’s seeds', async () => {
    for (const [param, testId] of [
      ['addcard', 'add-sheet'],
      ['cardsheet', 'card-sheet'],
      ['rules', 'rules-sheet'],
      ['moment', 'moment-sheet'],
      ['modes', 'mode-sheet'],
    ] as const) {
      window.history.replaceState(null, '', `/?create=1&studio=1&deck=seed-mixed-frog&${param}=seed`);
      const { unmount } = render(<Create onPublished={() => undefined} store={store()} gamesOrigin={GAMES} seedAllowed />);
      expect(await screen.findByTestId(testId)).toBeTruthy();
      unmount();
    }
  });
});
