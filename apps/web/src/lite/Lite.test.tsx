import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Deck, PackManifestData } from '@sap/deck';
import { INLINE_WANTED_EVENT } from '@sap/engine/bridge';
import { memoryKeyValue } from '../test/supabase';
import { Create } from '../create/Create';
import { createCreationsStore, type CreationsSync } from '../create/creations';
import { createMemoryPhotoStore } from '../create/photos';
import { addCardOf } from '../studio/deckrow';
import { appStudioDrafts, createStudioDrafts, type StudioDrafts } from '../studio/drafts';
import { deckFromStarter, starterNamed } from '../studio/starters';
import { Lite } from './Lite';
import { LITE_COPY, liteMark, resetLiteLooks } from './liteDeck';

// v2.0 step 28 (`o875u25`): Lite as three questions, in jsdom. New game on Create's root makes a Lite game (a Studio draft
// marked `lite`) and asks who's your hero, how does it play and make it look yours, each pick written to the same deck Studio
// edits; Play it once opens the feed's own card; the publish screen reads how for a guest and publishes through the deck
// branch for an account; the ⋯ and Keep going in Studio open the SAME game in Studio's world; a game Studio changed opens in
// Lite with its kind locked. The world's frame never loads here: its page is played by dispatching messages (Studio.test's way).

const GAMES = 'http://games.test';
const JUNGLE = JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'packs', 'jungle', 'pack.json'), 'utf8')) as PackManifestData;
const PACKS = { v: 1, packs: [{ id: 'jungle', name: 'Jungle', palette: ['#1a3', '#2b4', '#3c5', '#4d6'] }, { id: 'reef', name: 'Coral Reef', palette: ['#06a', '#17b', '#28c'] }] };

function frame(testId = 'lite-preview') {
  const iframe = within(screen.getByTestId(testId)).getByTitle(/^Preview of /) as HTMLIFrameElement;
  const win = iframe.contentWindow as Window;
  const posted: Array<{ type?: string; [key: string]: unknown }> = [];
  vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message as { type?: string })) as typeof win.postMessage);
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:ready', needsVerticalInput: false }, origin: GAMES, source: win }));
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:event', name: INLINE_WANTED_EVENT }, origin: GAMES, source: win }));
  });
  return { decks: () => posted.filter((m) => m.type === 'sap:game').map((m) => m.game as Deck) };
}

const search = () => new URLSearchParams(window.location.search);
const heroArt = (deck: Deck | undefined) => `${deck?.cards[0]?.kind}:${deck?.things.find((t) => (t.control?.length ?? 0) > 0)?.look.art}`;

function liteDrafts(...decks: Deck[]): StudioDrafts {
  const drafts = createStudioDrafts({ storage: memoryKeyValue(), owner: () => 'acct-1' });
  for (const deck of decks) drafts.create({ id: deck.id, deck, from: { kind: 'starter', id: 'run-hop' }, lite: liteMark('run-hop') });
  return drafts;
}

function openLite(deck: Deck, step: 'hero' | 'play' | 'look' | 'try' | 'publish', options: { drafts?: StudioDrafts; sync?: CreationsSync | null; signedIn?: boolean } = {}) {
  const drafts = options.drafts ?? liteDrafts(deck);
  const go = vi.fn();
  const back = vi.fn();
  window.history.replaceState(null, '', `/?create=1&lite=${deck.id}&q=${step}`);
  render(<Lite view={{ kind: 'lite', id: deck.id, step }} go={go} back={back} drafts={drafts} gamesOrigin={GAMES} publishSync={options.sync ?? null} poster={async () => 'data:image/webp;base64,AAAA'} photoStore={createMemoryPhotoStore()} signedIn={options.signedIn ?? false} random={() => 0.5} />);
  return { drafts, go, back };
}

beforeEach(() => {
  window.localStorage.clear();
  resetLiteLooks();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/packs/jungle/pack.json')) return new Response(JSON.stringify(JUNGLE), { status: 200 });
    if (url.endsWith('/packs/packs.json')) return new Response(JSON.stringify(PACKS), { status: 200 });
    return new Response('', { status: 404 });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('Lite as three questions (v2.0 step 28)', () => {
  it('New game on the root makes a Lite game and asks who’s your hero: the pill, the game handed to the frame, a pack picture worn and kept; a starter row does the same from its deck', async () => {
    window.history.replaceState(null, '', '/?create=1');
    const store = createCreationsStore({ storage: memoryKeyValue(), owner: () => 'guest-1' });
    render(<Create onPublished={() => undefined} store={store} gamesOrigin={GAMES} random={() => 0.5} />);
    fireEvent.click(screen.getByTestId('create-new'));
    const lite = await screen.findByTestId('lite');
    expect(lite.getAttribute('data-step')).toBe('hero');
    const id = search().get('lite') ?? '';
    expect(id).toBe('s-ssssssssss');
    expect(search().get('q')).toBe('hero');
    const draft = appStudioDrafts().get(id);
    expect(draft?.lite).toEqual({ starter: 'run-hop', version: 1 });
    expect(draft?.from).toEqual({ kind: 'starter', id: 'run-hop' });
    expect(screen.getByTestId('lite-step').textContent).toContain('Step 1 of 3');
    expect(screen.getByText(LITE_COPY.hero.title)).toBeDefined();
    // The game plays behind the sheet: the frame gets the deck.
    const view = frame();
    await waitFor(() => expect(view.decks().length).toBeGreaterThan(0), { timeout: 4000 });
    expect(view.decks().at(-1)?.title).toBe('Frog Hop');
    // From the pack: the frog wears the bee, kept on the device at once.
    await waitFor(() => expect(screen.getByTestId('lite-pack-row').getAttribute('data-state')).toBe('ready'));
    fireEvent.click(document.querySelector('[data-testid="lite-pack-picture"][data-slot="enemy-1"]')!);
    expect(heroArt(appStudioDrafts().get(id)?.deck)).toBe('run:pack:enemy-1');
    expect(document.querySelector('[data-testid="lite-pack-picture"][data-slot="enemy-1"]')?.getAttribute('aria-pressed')).toBe('true');
    // One pink on the screen: Next.
    expect(lite.querySelectorAll('.btn--primary')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('lite-next'));
    expect(search().get('q')).toBe('play');
    expect(screen.getByTestId('lite').getAttribute('data-step')).toBe('play');
  });

  it('question 2: a fresh game swaps its kind for that kind’s starter with the hero carried, and sets the kind’s knobs; a game Studio changed keeps its kind, locked', async () => {
    const run = deckFromStarter(starterNamed('run-hop')!, 's-lite000001', 'a guest');
    const { drafts } = openLite({ ...run, things: run.things.map((t) => (t.id === 'frog' ? { ...t, look: { ...t.look, art: 'pack:enemy-2' } } : t)) }, 'play');
    expect(screen.getByTestId('lite-kinds').getAttribute('data-locked')).toBe('false');
    expect(screen.getAllByTestId('lite-kind')).toHaveLength(7);
    expect(screen.getAllByTestId('lite-knob').map((k) => k.getAttribute('data-dial'))).toEqual(['speed', 'gravity']);
    fireEvent.click(document.querySelector('[data-testid="lite-kind"][data-kind="aim"]')!);
    expect(heroArt(drafts.get('s-lite000001')?.deck)).toBe('aim:pack:enemy-2');
    expect(screen.getAllByTestId('lite-knob').map((k) => k.getAttribute('data-dial'))).toEqual(['gravity', 'bounce']);
    fireEvent.click(document.querySelector('[data-testid="lite-knob"][data-dial="bounce"] [data-word="rubber"]')!);
    expect(drafts.get('s-lite000001')?.deck.dials?.bounce).toBe('rubber');
    expect(screen.getByTestId('lite-kinds').getAttribute('data-locked')).toBe('false');
    // Studio added a card: Lite opens it still, with the kind locked and the line naming its kinds.
    const added = addCardOf(drafts.get('s-lite000001')!.deck, 'tell');
    if (!added.ok) throw new Error(added.message);
    drafts.save('s-lite000001', added.deck);
    document.body.innerHTML = '';
    openLite(added.deck, 'play', { drafts });
    expect(screen.getByTestId('lite-kinds').getAttribute('data-locked')).toBe('true');
    expect(screen.getByTestId('lite-kinds-line').textContent).toBe(LITE_COPY.play.locked('Aim → Tell'));
    expect((document.querySelector('[data-testid="lite-kind"][data-kind="run"]') as HTMLButtonElement).disabled).toBe(true);
    expect((document.querySelector('[data-testid="lite-kind"][data-kind="aim"]') as HTMLButtonElement).disabled).toBe(false);
    // The knobs still work on it.
    fireEvent.click(document.querySelector('[data-testid="lite-knob"][data-dial="gravity"] [data-word="heavy"]')!);
    expect(drafts.get('s-lite000001')?.deck.dials?.gravity).toBe('heavy');
    expect(drafts.get('s-lite000001')?.deck.cards.map((c) => c.kind)).toEqual(['aim', 'tell']);
  });

  it('question 3: the sky, the look (and Shuffle the look), the name with the names check; Play it once opens the feed’s card; its Back lands on the publish screen', async () => {
    const run = deckFromStarter(starterNamed('run-hop')!, 's-lite000001', 'a guest');
    const { drafts, go } = openLite(run, 'look');
    fireEvent.click(document.querySelector('[data-testid="lite-sky"] [data-word="night"]')!);
    expect(drafts.get('s-lite000001')?.deck.dials?.timeOfDay).toBe('night');
    await waitFor(() => expect(screen.getByTestId('lite-looks').getAttribute('data-state')).toBe('ready'));
    expect(screen.getAllByTestId('lite-look').map((l) => l.getAttribute('data-pack'))).toEqual(['jungle', 'reef']);
    expect(document.querySelector('[data-testid="lite-look"][data-pack="jungle"]')?.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(document.querySelector('[data-testid="lite-look"][data-pack="reef"]')!);
    expect(drafts.get('s-lite000001')?.deck.pack).toBe('reef');
    fireEvent.click(screen.getByTestId('lite-shuffle'));
    expect(drafts.get('s-lite000001')?.deck.pack).toBe('jungle');
    const name = screen.getByTestId('lite-name') as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'Flappy Bird' } });
    expect(screen.getByTestId('lite-name-problem').textContent).toMatch(/Flappy Bird is the name of a game/);
    fireEvent.change(name, { target: { value: 'Moth Road' } });
    expect(screen.queryByTestId('lite-name-problem')).toBeNull();
    expect(drafts.get('s-lite000001')?.deck.title).toBe('Moth Road');
    fireEvent.change(name, { target: { value: '' } });
    expect(screen.getByTestId('lite-name-hint').textContent).toBe(LITE_COPY.look.nameEmpty);
    expect(drafts.get('s-lite000001')?.deck.title).toBe('Moth Road');
    expect(screen.getByTestId('lite-next').textContent).toBe(LITE_COPY.look.play);
    fireEvent.click(screen.getByTestId('lite-next'));
    expect(go).toHaveBeenCalledWith({ kind: 'lite', id: 's-lite000001', step: 'try' }, 'push');

    // Play it once: the feed's own card, full-screen; Back goes to the publish screen.
    document.body.innerHTML = '';
    const tried = openLite(drafts.get('s-lite000001')!.deck, 'try', { drafts });
    expect(screen.getByTestId('lite-try')).toBeDefined();
    expect(within(screen.getByTestId('lite-player')).getByTestId('game-card')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: LITE_COPY.tryBack }));
    expect(tried.go).toHaveBeenCalledWith({ kind: 'lite', id: 's-lite000001', step: 'publish' }, 'replace');
  });

  it('the publish screen: a guest reads how, with no Publish; the remix switch; Keep going in Studio opens the same game; the ⋯ on a question does too', () => {
    const run = deckFromStarter(starterNamed('run-hop')!, 's-lite000001', 'a guest');
    const { drafts, go } = openLite(run, 'publish');
    expect(screen.getByTestId('lite-publish').getAttribute('data-signed-in')).toBe('false');
    expect(screen.getByTestId('lite-guest').textContent).toBe(LITE_COPY.publish.guest);
    expect(screen.queryByTestId('lite-publish-btn')).toBeNull();
    expect(screen.getByTestId('lite-card-title').textContent).toBe('Frog Hop');
    expect(document.querySelectorAll('.btn--primary')).toHaveLength(0);
    fireEvent.click(document.querySelector('[data-testid="lite-remix"][data-key="no"]')!);
    expect(drafts.get('s-lite000001')?.deck.noRemix).toBe(true);
    expect(screen.getByTestId('lite-remix-flag').getAttribute('data-no')).toBe('true');
    fireEvent.click(screen.getByTestId('lite-studio'));
    expect(go).toHaveBeenCalledWith({ kind: 'studio-edit', id: 's-lite000001' }, 'push');
    fireEvent.click(screen.getByTestId('lite-play-again'));
    expect(go).toHaveBeenCalledWith({ kind: 'lite', id: 's-lite000001', step: 'try' }, 'push');

    document.body.innerHTML = '';
    const q = openLite(run, 'hero', { drafts });
    fireEvent.click(screen.getByTestId('lite-more'));
    expect(screen.getByTestId('lite-more-band').textContent).toContain(LITE_COPY.moreLine);
    fireEvent.click(screen.getByTestId('lite-studio'));
    expect(q.go).toHaveBeenCalledWith({ kind: 'studio-edit', id: 's-lite000001' }, 'push');
  });

  it('an account publishes through the deck branch: a refused name on the phone with Fix it to question 3, then Checking with the deck and its poster, live', async () => {
    const run = deckFromStarter(starterNamed('run-hop')!, 's-lite000001', 'robin_r');
    const sent: Array<Record<string, unknown>> = [];
    const sync: CreationsSync = { submit: async (game, extras) => (sent.push({ game, extras }), { ok: true, state: 'live', poster: 'creator/s-lite000001/poster.webp' }) };
    const { drafts, go } = openLite({ ...run, title: 'Flappy Bird' }, 'publish', { sync, signedIn: true });
    expect(screen.getByTestId('lite-publish').getAttribute('data-signed-in')).toBe('true');
    expect(document.querySelectorAll('.btn--primary')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('lite-publish-btn'));
    expect(screen.getByTestId('lite-publish-state').getAttribute('data-state')).toBe('refused');
    expect(screen.getByTestId('lite-publish-state').textContent).toMatch(/Flappy Bird is the name of a game/);
    expect(sent).toHaveLength(0);
    fireEvent.click(screen.getByTestId('lite-publish-fix'));
    expect(go).toHaveBeenCalledWith({ kind: 'lite', id: 's-lite000001', step: 'look' }, 'push');

    document.body.innerHTML = '';
    drafts.save('s-lite000001', { ...drafts.get('s-lite000001')!.deck, title: 'Robin Hops' });
    openLite(drafts.get('s-lite000001')!.deck, 'publish', { drafts, sync, signedIn: true });
    fireEvent.click(screen.getByTestId('lite-publish-btn'));
    await waitFor(() => expect(screen.getByTestId('lite-publish-state').getAttribute('data-state')).toBe('live'));
    expect(sent).toHaveLength(1);
    const game = sent[0]?.game as Deck;
    expect(game.v).toBe(2);
    expect(game.id).toBe('s-lite000001');
    expect(game.title).toBe('Robin Hops');
    expect((sent[0]?.extras as { poster?: string }).poster).toMatch(/^data:image\/webp/);
    expect(screen.getByTestId('lite-publish-state').textContent).toContain('Robin Hops');
    expect(drafts.get('s-lite000001')?.submission?.state).toBe('live');
    expect(drafts.get('s-lite000001')?.lite).toEqual({ starter: 'run-hop', version: 1 });
  });

  it('says so when the game is gone, and goes back to the root from a new game nobody handed over', () => {
    const drafts = createStudioDrafts({ storage: memoryKeyValue(), owner: () => 'acct-1' });
    const go = vi.fn();
    const back = vi.fn();
    render(<Lite view={{ kind: 'lite', id: 's-gone0000001', step: 'hero' }} go={go} back={back} drafts={drafts} gamesOrigin={GAMES} publishSync={null} signedIn={false} />);
    expect(screen.getByTestId('lite-missing').textContent).toBe(LITE_COPY.missing);
    document.body.innerHTML = '';
    render(<Lite view={{ kind: 'lite', id: 'new', step: 'hero' }} go={go} back={back} drafts={drafts} gamesOrigin={GAMES} publishSync={null} signedIn={false} />);
    expect(back).toHaveBeenCalledWith({ kind: 'home' });
  });
});
