import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runner, starterGame } from '@sap/templates';
import type { Deck } from '@sap/deck';
import { INLINE_WANTED_EVENT } from '@sap/engine/bridge';
import { memoryKeyValue } from '../test/supabase';
import { Create } from '../create/Create';
import { createCreationsStore, type GameJson } from '../create/creations';
import { STUDIO_COPY, STUDIO_PACE } from './Studio';
import { appStudioDrafts } from './drafts';

// v2.0 step 14 (`e2studi`), Studio in jsdom. The frame never loads, so its page is played by dispatching messages whose
// source is the world's iframe (`sap:ready`, the hit test's answer) and what Studio sends it is read from a postMessage spy.
// Your games' More door opens Studio; a starter becomes a game; a tap on the frog (the runtime's `{kind: 'part', id}`)
// opens its tray; a pill's choice changes the deck the world plays; Undo and Redo walk the JSON patches; the dials
// react; the game is kept on the device; Play it opens it full-screen; a Lite game opens in Studio with its notes.

const GAMES = 'http://games.test';

function storeWithLite() {
  const store = createCreationsStore({ storage: memoryKeyValue(), owner: () => 'guest-1' });
  store.create({ ...(starterGame(runner, { id: 'c-lite000001', creator: 'a guest', title: 'Sky Run' }) as unknown as GameJson) }, runner.category);
  return store;
}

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

async function tapThing(view: ReturnType<typeof frame>, id: string) {
  fireEvent.click(screen.getByTestId('studio-tap'), { clientX: 60, clientY: 300 });
  const hit = view.posted.filter((m) => m.type === 'sap:hit').at(-1) as { id: number };
  view.speak({ type: 'sap:event', name: 'hit', data: { id: hit.id, target: { kind: 'part', id }, box: { x: 40, y: 280, w: 40, h: 40 } } });
  await act(async () => {
    await Promise.resolve();
  });
}

const pill = (tray: string, key: string) => within(document.querySelector<HTMLElement>(`[data-testid="tray-row"][data-tray="${tray}"]`)!).getByText((_, el) => el?.getAttribute('data-pill') === key);
const choiceButton = (key: string) => document.querySelector<HTMLButtonElement>(`[data-testid="tray-choice"][data-choice="${key}"]`)!;

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('Studio', () => {
  it('starts from the Run starter on Create’s root (v2.0 step 27: no More door; since step 28 through Lite’s ⋯, the same game), and edits the paused world', async () => {
    window.history.replaceState(null, '', '/?create=1');
    const store = storeWithLite();
    render(<Create onPublished={() => undefined} store={store} gamesOrigin={GAMES} random={() => 0.5} />);
    expect(screen.queryByTestId('create-studio')).toBeNull();
    fireEvent.click(document.querySelector('[data-testid="root-starter"][data-starter="run-hop"]')!);
    // v2.0 step 28: a starter opens Lite's three questions on the new game; its ⋯ opens the SAME game in Studio's world.
    const lite = await screen.findByTestId('lite');
    const liteId = new URLSearchParams(window.location.search).get('lite');
    expect(lite.getAttribute('data-deck')).toBe(liteId);
    fireEvent.click(screen.getByTestId('lite-more'));
    fireEvent.click(screen.getByTestId('lite-studio'));
    await screen.findByTestId('studio-world');
    expect(window.location.search).toContain('studio=1');
    expect(new URLSearchParams(window.location.search).get('deck')).toBe(liteId);
    expect(screen.getByTestId('studio-pill').textContent).toBe(STUDIO_COPY.paused);

    const view = frame();
    await waitFor(() => expect(view.decks().length).toBeGreaterThan(0));
    const first = view.decks().at(-1);
    expect(first?.v).toBe(2);
    expect(first?.title).toBe('Frog Hop');
    expect(view.posted.some((m) => m.type === 'sap:pace' && m.rate === STUDIO_PACE)).toBe(true);

    // Tap the frog: its tray, six rows, "Reads as".
    await tapThing(view, 'frog');
    const sheet = screen.getByTestId('tray-sheet');
    expect(within(sheet).getByText('Frog’s stickers')).toBeTruthy();
    expect(within(sheet).getAllByTestId('tray-row')).toHaveLength(6);
    expect(screen.getByTestId('tray-reads').textContent).toMatch(/Frog is .*falls/);

    // Body: Falls → Bounces. The world plays the new deck at once.
    fireEvent.click(pill('body', 'is'));
    fireEvent.click(choiceButton('bounces'));
    await waitFor(() => expect(view.decks().at(-1)?.things.find((t) => t.id === 'frog')?.body.is).toBe('bounces'));
    expect(screen.getByTestId('tray-reads').textContent).toMatch(/bounces/);
    const id = window.location.search.match(/deck=([^&]+)/)?.[1] ?? '';
    expect(appStudioDrafts().get(id)?.deck.things.find((t) => t.id === 'frog')?.body.is).toBe('bounces');

    // Undo, Redo: the patches walk back and forth.
    fireEvent.click(screen.getByTestId('studio-undo'));
    await waitFor(() => expect(view.decks().at(-1)?.things.find((t) => t.id === 'frog')?.body.is).toBe('falls'));
    fireEvent.click(screen.getByTestId('studio-redo'));
    await waitFor(() => expect(view.decks().at(-1)?.things.find((t) => t.id === 'frog')?.body.is).toBe('bounces'));

    // The dials: Speed → Hectic, then Try it for 5 s runs the world at full pace.
    fireEvent.click(screen.getByTestId('tray-done'));
    fireEvent.click(screen.getByTestId('studio-feel'));
    const speed = document.querySelector<HTMLElement>('[data-testid="dial"][data-dial="speed"]')!;
    fireEvent.click(within(speed).getByText('Hectic'));
    await waitFor(() => expect(view.decks().at(-1)?.dials?.speed).toBe('hectic'));
    fireEvent.click(screen.getByTestId('dials-try'));
    expect(screen.getByTestId('studio-pill').textContent).toBe(STUDIO_COPY.trying);
    await waitFor(() => expect(view.posted.some((m) => m.type === 'sap:pace' && m.rate === 1)).toBe(true));

    // Play it: the game full-screen.
    fireEvent.click(screen.getByTestId('dials-close'));
    fireEvent.click(screen.getByTestId('studio-play'));
    await screen.findByTestId('studio-test');
    expect(window.location.search).toContain('test=1');
  });

  it('opens a Lite game as a copy with the converter’s notes, and lists it with Studio’s games', async () => {
    window.history.replaceState(null, '', '/?create=1&studio=1');
    const store = storeWithLite();
    render(<Create onPublished={() => undefined} store={store} gamesOrigin={GAMES} random={() => 0.25} />);
    await screen.findByTestId('studio-home');
    fireEvent.click(screen.getByTestId('studio-lite'));
    await screen.findByTestId('studio-world');
    const view = frame();
    await waitFor(() => expect(view.decks().at(-1)?.lite?.template).toBe('runner'));
    expect(screen.getByRole('heading', { name: 'Sky Run' })).toBeTruthy();
    // The Lite game stays as it was.
    expect(store.get('c-lite000001')?.draft.template).toBe('runner');
    // v2.0 step 27: the world's way back is Your games on Create's root, which lists the copy beside the Lite game.
    fireEvent.click(screen.getByTestId('sub-back'));
    await screen.findByTestId('create-yours');
    expect(screen.getAllByTestId('creation-row').map((row) => [row.getAttribute('data-kind'), row.querySelector('.create__row-title')?.textContent])).toEqual([
      ['studio', 'Sky Run'],
      ['lite', 'Sky Run'],
    ]);
  });

  it('opens a Lite game in Studio from its ⋯ on Create’s root, as a copy (the Lite game stays as it is)', async () => {
    window.history.replaceState(null, '', '/?create=1');
    const store = storeWithLite();
    render(<Create onPublished={() => undefined} store={store} gamesOrigin={GAMES} random={() => 0.75} />);
    fireEvent.click(screen.getByTestId('creation-more'));
    expect(screen.getByTestId('creation-menu').textContent).toContain('Studio opens a copy of it');
    fireEvent.click(screen.getByTestId('creation-studio'));
    await screen.findByTestId('studio-world');
    const view = frame();
    await waitFor(() => expect(view.decks().at(-1)?.lite?.template).toBe('runner'));
    expect(store.get('c-lite000001')?.draft.template).toBe('runner');
    expect(window.location.search).toMatch(/studio=1&deck=s-/);
  });

  it('opens the hero’s tray or the dials from the lint’s seeds', async () => {
    window.history.replaceState(null, '', '/?create=1&studio=1&deck=seed-run-hop&tray=seed');
    const { unmount } = render(<Create onPublished={() => undefined} store={storeWithLite()} gamesOrigin={GAMES} seedAllowed />);
    expect((await screen.findByTestId('tray-sheet')).getAttribute('data-thing')).toBe('frog');
    unmount();
    window.history.replaceState(null, '', '/?create=1&studio=1&deck=seed-arena-swarm&dials=seed');
    render(<Create onPublished={() => undefined} store={storeWithLite()} gamesOrigin={GAMES} seedAllowed />);
    expect(await screen.findByTestId('dials-sheet')).toBeTruthy();
  });

  // v2.0 step 29: the dashed "+" at a dial row's end opens a slider; its value lands on release as one undo step.
  it('a custom dial value: the + opens the slider, the value is kept and shown as "Your own · 1.6x", a word or Undo ends it', async () => {
    window.history.replaceState(null, '', '/?create=1&studio=1&deck=seed-run-hop&dials=seed');
    render(<Create onPublished={() => undefined} store={storeWithLite()} gamesOrigin={GAMES} seedAllowed />);
    await screen.findByTestId('dials-sheet');
    const view = frame();
    const gravity = () => document.querySelector<HTMLElement>('[data-testid="dial"][data-dial="gravity"]')!;
    expect(within(gravity()).getByTestId('dial-custom').textContent).toBe('+');
    expect(within(gravity()).getByTestId('dial-custom').getAttribute('aria-label')).toBe(STUDIO_COPY.ownFor('Gravity'));
    expect(within(gravity()).queryByTestId('dial-slider')).toBeNull();
    fireEvent.click(within(gravity()).getByTestId('dial-custom'));
    const range = within(gravity()).getByTestId('dial-range') as HTMLInputElement;
    // The slider starts at the chosen word's level (Normal is 1x) between the row's ends, capped at 3x.
    expect(range.value).toBe('1');
    expect(range.min).toBe('0');
    expect(range.max).toBe('3');
    expect(within(gravity()).getByTestId('dial-value').textContent).toBe('1x');
    // Moving the thumb shows the value; the edit lands on release.
    fireEvent.input(range, { target: { value: '1.6' } });
    expect(within(gravity()).getByTestId('dial-value').textContent).toBe('1.6x');
    fireEvent.change(range, { target: { value: '1.6' } });
    await waitFor(() => expect((view.decks().at(-1)?.dials as Record<string, unknown> | undefined)?.gravityX).toBe(1.6));
    expect(view.decks().at(-1)?.dials?.gravity).toBe('heavy');
    expect(within(gravity()).getByTestId('dial-custom').textContent).toBe('Your own · 1.6x');
    expect(within(gravity()).getByTestId('dial-custom').getAttribute('aria-pressed')).toBe('true');
    expect(within(gravity()).queryAllByTestId('dial-word').some((b) => b.getAttribute('aria-pressed') === 'true')).toBe(false);
    const id = window.location.search.match(/deck=([^&]+)/)?.[1] ?? '';
    expect((appStudioDrafts().get(id)?.deck.dials as Record<string, unknown> | undefined)?.gravityX).toBe(1.6);
    // Done folds the slider; the pill reopens it.
    fireEvent.click(within(gravity()).getByTestId('dial-custom-done'));
    expect(within(gravity()).queryByTestId('dial-slider')).toBeNull();
    fireEvent.click(within(gravity()).getByTestId('dial-custom'));
    expect((within(gravity()).getByTestId('dial-range') as HTMLInputElement).value).toBe('1.6');
    // A word picked ends the number.
    fireEvent.click(within(gravity()).getByText('Floaty'));
    await waitFor(() => expect(view.decks().at(-1)?.dials?.gravity).toBe('floaty'));
    expect((view.decks().at(-1)?.dials as Record<string, unknown> | undefined)?.gravityX).toBeUndefined();
    expect(within(gravity()).getByTestId('dial-custom').textContent).toBe('+');
    // Undo: a run on one dial (the number, then the word) is one step, as a dial tried word after word is; Redo brings it back.
    fireEvent.click(screen.getByTestId('studio-undo'));
    await waitFor(() => expect(view.decks().at(-1)?.dials?.gravity).toBe('normal'));
    expect((view.decks().at(-1)?.dials as Record<string, unknown> | undefined)?.gravityX).toBeUndefined();
    fireEvent.click(screen.getByTestId('studio-redo'));
    await waitFor(() => expect(view.decks().at(-1)?.dials?.gravity).toBe('floaty'));
  });

  it('opens the dials with Gravity’s slider on a custom value from the lint’s seed', async () => {
    window.history.replaceState(null, '', '/?create=1&studio=1&deck=seed-arena-swarm&dials=custom');
    render(<Create onPublished={() => undefined} store={storeWithLite()} gamesOrigin={GAMES} seedAllowed />);
    await screen.findByTestId('dials-sheet');
    const gravity = document.querySelector<HTMLElement>('[data-testid="dial"][data-dial="gravity"]')!;
    expect(within(gravity).getByTestId('dial-custom').textContent).toBe('Your own · 1.6x');
    expect((within(gravity).getByTestId('dial-range') as HTMLInputElement).value).toBe('1.6');
  });

  it('makes the game a starter row links to when opened at its address', async () => {
    window.history.replaceState(null, '', '/?create=1&studio=1&start=beat-tap');
    render(<Create onPublished={() => undefined} store={storeWithLite()} gamesOrigin={GAMES} random={() => 0.75} />);
    await screen.findByTestId('studio-world');
    expect(window.location.search).toMatch(/deck=s-/);
    expect(window.location.search).not.toContain('start=');
    expect(screen.getByRole('heading', { name: 'Tap the Drum' })).toBeTruthy();
  });

  it('v2.0 step 14b: two fingers on two things open their rule; it sticks on; the teach sheet says a line', async () => {
    window.history.replaceState(null, '', '/?create=1&studio=1&deck=seed-run-hop');
    render(<Create onPublished={() => undefined} store={storeWithLite()} gamesOrigin={GAMES} seedAllowed />);
    await screen.findByTestId('studio-world');
    const view = frame();
    await waitFor(() => expect(view.decks().length).toBeGreaterThan(0));
    const layer = screen.getByTestId('studio-tap');
    expect(layer.className).toContain('studio__tap');
    // Two touch fingers: the second asks the frame what is under each.
    fireEvent.pointerDown(layer, { pointerId: 1, pointerType: 'touch', clientX: 60, clientY: 300 });
    fireEvent.pointerDown(layer, { pointerId: 2, pointerType: 'touch', clientX: 200, clientY: 600 });
    const hits = view.posted.filter((m) => m.type === 'sap:hit') as Array<{ id: number }>;
    expect(hits).toHaveLength(2);
    view.speak({ type: 'sap:event', name: 'hit', data: { id: hits[0]!.id, target: { kind: 'part', id: 'coin' }, box: { x: 40, y: 280, w: 40, h: 40 } } });
    view.speak({ type: 'sap:event', name: 'hit', data: { id: hits[1]!.id, target: { kind: 'part', id: 'frog' }, box: { x: 180, y: 580, w: 40, h: 40 } } });
    const rule = await screen.findByTestId('rule-sheet');
    expect(rule.getAttribute('data-thing')).toBe('frog');
    expect(within(rule).getByRole('heading').textContent).toBe('When Frog touches Coin…');
    // A click right after the pinch is the pinch's, never a tap.
    fireEvent.click(layer, { clientX: 60, clientY: 300 });
    expect(view.posted.filter((m) => m.type === 'sap:hit')).toHaveLength(2);
    // Win, and the coin stays: stuck on, kept, the world plays it.
    fireEvent.click(rule.querySelector('[data-effect="win"]')!);
    fireEvent.click(rule.querySelector('[data-fate="stays"]')!);
    expect(screen.getByTestId('rule-reads').textContent).toBe(`${STUDIO_COPY.readsAs} When Frog touches the coin: coins win.`);
    fireEvent.click(screen.getByTestId('rule-stick'));
    await waitFor(() => expect(view.decks().at(-1)?.things.find((t) => t.id === 'frog')?.touch?.find((r) => r.with === 'coin')).toEqual({ with: 'coin', then: { do: 'win' } }));
    expect(screen.queryByTestId('rule-sheet')).toBeNull();

    // Teach by doing: the frog's tray, Teach it by doing, Say a line.
    fireEvent.click(document.querySelector('[data-testid="studio-thing"][data-thing="frog"]')!);
    fireEvent.click(screen.getByTestId('tray-teach'));
    const teach = await screen.findByTestId('teach-sheet');
    expect(within(teach).getAllByTestId('teach-lesson').map((b) => b.getAttribute('data-lesson'))).toEqual(['path', 'ground', 'react', 'say']);
    fireEvent.click(teach.querySelector('[data-lesson="say"]')!);
    fireEvent.change(within(teach).getByRole('textbox'), { target: { value: 'Ribbit!' } });
    fireEvent.click(screen.getByTestId('teach-start'));
    await waitFor(() => expect(view.decks().at(-1)?.cards[0]?.moments).toContainEqual({ when: { on: 'start' }, then: { do: 'say', line: 'Ribbit!' } }));
    // Draw a path hands the world to the finger: the bar is the lesson's.
    fireEvent.click(document.querySelector('[data-testid="studio-thing"][data-thing="block"]')!);
    fireEvent.click(screen.getByTestId('tray-teach'));
    fireEvent.click(screen.getByTestId('teach-start'));
    expect(screen.getByTestId('teach-bar')).toBeTruthy();
    expect(screen.queryByTestId('studio-play')).toBeNull();
    expect(screen.getByTestId('studio-pill').textContent).toBe('Drag the block where it should go');
    expect((screen.getByTestId('teach-keep') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('teach-stop'));
    expect(screen.getByTestId('studio-play')).toBeTruthy();
  });

  it('opens the rule sheet and the teach sheet from the lint’s seeds', async () => {
    window.history.replaceState(null, '', '/?create=1&studio=1&deck=seed-run-hop&rule=seed');
    const { unmount } = render(<Create onPublished={() => undefined} store={storeWithLite()} gamesOrigin={GAMES} seedAllowed />);
    const rule = await screen.findByTestId('rule-sheet');
    expect([rule.getAttribute('data-thing'), rule.getAttribute('data-other')]).toEqual(['frog', 'coin']);
    unmount();
    window.history.replaceState(null, '', '/?create=1&studio=1&deck=seed-run-hop&teach=seed');
    render(<Create onPublished={() => undefined} store={storeWithLite()} gamesOrigin={GAMES} seedAllowed />);
    expect((await screen.findByTestId('teach-sheet')).getAttribute('data-thing')).toBe('frog');
  });

  it('says so when the game is gone', async () => {
    window.history.replaceState(null, '', '/?create=1&studio=1&deck=s-nothing000');
    render(<Create onPublished={() => undefined} store={storeWithLite()} gamesOrigin={GAMES} />);
    expect((await screen.findByTestId('studio-missing')).textContent).toBe(STUDIO_COPY.missing);
  });

  it('v2.0 step 17: Record a reaction: the world plays from its first frame, the presses become when honey comes', async () => {
    let clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    window.history.replaceState(null, '', '/?create=1&studio=1&deck=seed-arena-swarm');
    render(<Create onPublished={() => undefined} store={storeWithLite()} gamesOrigin={GAMES} seedAllowed />);
    await screen.findByTestId('studio-world');
    const view = frame();
    await waitFor(() => expect(view.decks().length).toBeGreaterThan(0));
    fireEvent.click(document.querySelector('[data-testid="studio-thing"][data-thing="honey"]')!);
    fireEvent.click(screen.getByTestId('tray-teach'));
    const teach = await screen.findByTestId('teach-sheet');
    fireEvent.click(teach.querySelector('[data-lesson="react"]')!);
    expect(within(teach).getAllByTestId('teach-becomes').map((b) => b.textContent)).toEqual(['How the honey moves', 'When honeys come']);
    fireEvent.click(teach.querySelector('[data-becomes="spawn"]')!);
    fireEvent.click(screen.getByTestId('teach-start'));
    expect(screen.getByTestId('studio-pill').textContent).toBe(STUDIO_COPY.teaching.react);
    expect(screen.getByTestId('studio-world').getAttribute('data-teaching')).toBe('react');
    const layer = screen.getByTestId('studio-tap');
    // Nothing is recorded before the world's first frame (the game is not playing for it yet).
    fireEvent.pointerDown(layer, { pointerId: 1, pointerType: 'touch', clientX: 50, clientY: 50 });
    fireEvent.pointerUp(layer, { pointerId: 1, pointerType: 'touch', clientX: 50, clientY: 50 });
    expect((screen.getByTestId('teach-keep') as HTMLButtonElement).disabled).toBe(true);
    clock = 2000;
    view.speak({ type: 'sap:event', name: 'first-frame' });
    for (const [i, at] of [500, 1500, 2500].entries()) {
      clock = 2000 + at;
      fireEvent.pointerDown(layer, { pointerId: 10 + i, pointerType: 'touch', clientX: 50, clientY: 50 });
      clock += 50;
      fireEvent.pointerUp(layer, { pointerId: 10 + i, pointerType: 'touch', clientX: 50, clientY: 50 });
    }
    expect(screen.getByTestId('studio-pill').textContent).toBe('3 taps in 2 s. Keep it, or record again.');
    expect(screen.getByTestId('teach-trace').getAttribute('data-marks')).toBe('3');
    fireEvent.click(screen.getByTestId('teach-keep'));
    await waitFor(() => expect(view.decks().at(-1)?.cards[0]?.spawners?.find((s) => s.thing === 'honey')).toEqual({ id: 'honey', thing: 'honey', from: 'anywhere', beat: 'rhythm-honey', cap: 4 }));
    expect(view.decks().at(-1)?.beats).toEqual([{ id: 'rhythm-honey', taps: [{ t: 500 }, { t: 1500 }, { t: 2500 }] }]);
    expect(screen.queryByTestId('teach-bar')).toBeNull();
    // One undo step takes it back.
    fireEvent.click(screen.getByTestId('studio-undo'));
    await waitFor(() => expect(view.decks().at(-1)?.beats ?? []).toEqual([]));
  });
});
