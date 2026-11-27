import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibrarySchema, runner, starterGame, type Library } from '@sap/templates';
import { memoryKeyValue } from '../test/supabase';
import { PUBLISH_REASON_LINES } from '../supabase/publishApi';
import { Create, FIX_ENTRY, STATE_LINES, STATE_WORDS } from './Create';
import { createCreationsStore, type CreationsStore, type CreationsSync, type GameJson, type SubmitAnswer } from './creations';
import { CHECKING, PUBLISH_CHECKING_LINE } from './Editor';
import { FIX_AND_PUBLISH, PUBLISH_STATE_COPY } from './Stats';

// v1.2 step 1 (`crpub01`): where publishing stands, for the creator. Publish asks the server's checks
// (Checking...), then the app hears live (the feed opens on it, "live for everyone") or a calm reason next
// to Publish with one tap to the field; Your games and the stats screen show Checking, Live, Clip ready and
// Not published with the reason and a Fix.

const LIBRARY: Library = LibrarySchema.parse(JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'library', 'library.json'), 'utf8')));
const GAMES = 'http://games.test';

function storeWith(sync: CreationsSync | null = null): CreationsStore {
  let clock = 1_700_000_000_000;
  const store = createCreationsStore({ storage: memoryKeyValue(), owner: () => 'account-1', now: () => (clock += 1000), sync });
  store.create(starterGame(runner, { id: 'c-test1', creator: 'robin_r', library: LIBRARY, title: 'Rooftop Run' }) as unknown as GameJson, runner.category);
  return store;
}

function open(search: string, store: CreationsStore) {
  window.history.replaceState(null, '', `/${search}`);
  const onPublished = vi.fn();
  const utils = render(<Create onPublished={onPublished} store={store} library={LIBRARY} gamesOrigin={GAMES} playSound={() => undefined} statsSource={null} />);
  return { ...utils, onPublished };
}

/** A sync whose answer the test releases. */
function heldSync() {
  let release: (answer: SubmitAnswer) => void = () => undefined;
  const submit = vi.fn<CreationsSync['submit']>(
    () =>
      new Promise<SubmitAnswer>((resolve) => {
        release = resolve;
      }),
  );
  return { sync: { submit }, submit, answer: (a: SubmitAnswer) => act(async () => release(a)) };
}

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('Publish asks the server’s checks (v1.2 step 1)', () => {
  it('shows Checking while the server checks, then hands the app a live game', async () => {
    const held = heldSync();
    const store = storeWith(held.sync);
    const { onPublished } = open('?create=1&draft=c-test1', store);
    await act(async () => void fireEvent.click(screen.getByTestId('publish')));
    await vi.waitFor(() => expect(held.submit).toHaveBeenCalledTimes(1));
    const button = screen.getByTestId('publish');
    expect(button.textContent).toBe(CHECKING);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByTestId('publish-state').getAttribute('data-state')).toBe('checking');
    expect(screen.getByTestId('publish-state').textContent).toBe(PUBLISH_CHECKING_LINE);
    expect(store.get('c-test1')?.submission?.state).toBe('checking');
    // A second tap while it checks sends nothing more.
    await act(async () => void fireEvent.click(button));
    expect(held.submit).toHaveBeenCalledTimes(1);
    await held.answer({ ok: true, state: 'live', poster: 'creator/c-test1/poster.0123abcd.webp' });
    expect(onPublished).toHaveBeenCalledWith('c-test1', 'Rooftop Run', { live: true });
    expect(store.get('c-test1')?.submission?.state).toBe('live');
  });

  it('a refused title says so calmly next to Publish, the game stays a draft, and Fix puts the cursor in the title', async () => {
    const held = heldSync();
    const store = storeWith(held.sync);
    const { onPublished } = open('?create=1&draft=c-test1', store);
    await act(async () => void fireEvent.click(screen.getByTestId('publish')));
    await vi.waitFor(() => expect(held.submit).toHaveBeenCalled());
    await held.answer({ ok: false, reason: 'title', message: PUBLISH_REASON_LINES.title });
    const state = screen.getByTestId('publish-state');
    expect(state.getAttribute('data-state')).toBe('refused');
    expect(state.getAttribute('data-reason')).toBe('title');
    expect(state.getAttribute('role')).toBe('alert');
    expect(within(state).getByText(PUBLISH_REASON_LINES.title)).toBeTruthy();
    expect(onPublished).not.toHaveBeenCalled();
    expect(store.get('c-test1')?.published).toBeUndefined();
    expect(screen.getByTestId('publish').textContent).toBe('Publish');
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.click(screen.getByTestId('publish-fix'));
    expect(document.activeElement).toBe(document.querySelector('[data-field="title"] input'));
  });

  it('v2.0 step 9: a title with another game’s name is refused on the device, naming it, before anything is sent or published; a new name publishes', async () => {
    const held = heldSync();
    const store = storeWith(held.sync);
    const { onPublished } = open('?create=1&draft=c-test1', store);
    const title = document.querySelector('[data-field="title"] input') as HTMLInputElement;
    fireEvent.change(title, { target: { value: 'Angry Birds Run' } });
    await act(async () => void fireEvent.click(screen.getByTestId('publish')));
    const state = screen.getByTestId('publish-state');
    expect(state.getAttribute('data-state')).toBe('refused');
    expect(state.getAttribute('data-reason')).toBe('title');
    expect(state.getAttribute('data-name')).toBe('Angry Birds');
    expect(within(state).getByText('Angry Birds is the name of a game by Rovio: pick your own name.')).toBeTruthy();
    expect(held.submit).not.toHaveBeenCalled();
    expect(onPublished).not.toHaveBeenCalled();
    expect(store.get('c-test1')?.published).toBeUndefined();
    expect(store.get('c-test1')?.submission).toBeUndefined();
    // Our own name goes on to the server's checks.
    fireEvent.change(title, { target: { value: 'Grumpy Birds Run' } });
    await act(async () => void fireEvent.click(screen.getByTestId('publish')));
    await vi.waitFor(() => expect(held.submit).toHaveBeenCalledTimes(1));
    expect((held.submit.mock.calls[0]?.[0] as { title?: string }).title).toBe('Grumpy Birds Run');
  });

  it('a guest’s game goes to its own feed with the line to sign in; without a server it is simply in the feed', async () => {
    const guest = storeWith({ submit: async () => ({ ok: true, state: 'local', message: PUBLISH_REASON_LINES.account }) });
    const first = open('?create=1&draft=c-test1', guest);
    await act(async () => void fireEvent.click(screen.getByTestId('publish')));
    await vi.waitFor(() => expect(first.onPublished).toHaveBeenCalledWith('c-test1', 'Rooftop Run', { guest: true }));
    first.unmount();
    const none = open('?create=1&draft=c-test1', storeWith(null));
    await act(async () => void fireEvent.click(screen.getByTestId('publish')));
    await vi.waitFor(() => expect(none.onPublished).toHaveBeenCalledWith('c-test1', 'Rooftop Run'));
  });
});

describe('Your games and the stats screen say where publishing stands (v1.2 step 1)', () => {
  function seeded() {
    const store = storeWith(null);
    for (const [id, title] of [
      ['c-check', 'Moon Sprint'],
      ['c-live', 'Desert Dash'],
      ['c-clip', 'Ice Dash'],
    ] as const) {
      store.create(starterGame(runner, { id, creator: 'robin_r', library: LIBRARY, title }) as unknown as GameJson, runner.category);
    }
    store.mark('c-test1', { state: 'refused', at: 1, reason: 'title', message: PUBLISH_REASON_LINES.title });
    store.mark('c-check', { state: 'checking', at: 1 });
    store.mark('c-live', { state: 'live', at: 1 });
    store.mark('c-clip', { state: 'clip', at: 1 });
    return store;
  }

  it('lists Checking, Live, Clip ready and Not published with its reason and a Fix; Stats on the others', () => {
    open('?create=1', seeded());
    const row = (id: string) => document.querySelector(`li[data-creation="${id}"]`) as HTMLElement;
    expect(within(row('c-check')).getByTestId('creation-state').textContent).toBe(STATE_WORDS.checking);
    expect(within(row('c-live')).getByTestId('creation-state').textContent).toBe(STATE_WORDS.live);
    expect(within(row('c-clip')).getByTestId('creation-state').textContent).toBe(STATE_WORDS.clip);
    expect(within(row('c-test1')).getByTestId('creation-state').textContent).toBe(STATE_WORDS.refused);
    expect(row('c-test1').getAttribute('data-state')).toBe('refused');
    expect(within(row('c-test1')).getByText(PUBLISH_REASON_LINES.title)).toBeTruthy();
    expect(within(row('c-live')).getByText(STATE_LINES.live!)).toBeTruthy();
    expect(within(row('c-test1')).getByTestId('creation-fix').textContent).toBe(FIX_ENTRY);
    // v2.0 step 27: See its stats is under each row's ⋯.
    for (const id of ['c-test1', 'c-check', 'c-live', 'c-clip']) fireEvent.click(within(row(id)).getByTestId('creation-more'));
    expect(within(row('c-test1')).queryByTestId('creation-stats')).toBeNull();
    expect(within(row('c-check')).queryByTestId('creation-stats')).toBeNull();
    fireEvent.click(within(row('c-check')).getByTestId('creation-more'));
    expect(within(row('c-check')).getByTestId('creation-stats')).toBeTruthy();
  });

  it('one tap on Fix opens the editor, which says the reason again', () => {
    open('?create=1', seeded());
    fireEvent.click(screen.getByTestId('creation-fix'));
    expect(screen.getByTestId('create-editor')).toBeTruthy();
    expect(screen.getByTestId('publish-state').getAttribute('data-reason')).toBe('title');
  });

  it('the stats screen shows the state, and Fix it and publish again for a refused game', () => {
    const store = seeded();
    const live = open('?create=1&stats=c-clip', store);
    expect(screen.getByTestId('stats-state').getAttribute('data-state')).toBe('clip');
    expect(screen.getByTestId('stats-state').textContent).toContain(PUBLISH_STATE_COPY.clip!.tag);
    live.unmount();
    open('?create=1&stats=c-test1', store);
    expect(screen.getByTestId('stats-state').textContent).toContain(PUBLISH_REASON_LINES.title);
    fireEvent.click(screen.getByText(FIX_AND_PUBLISH));
    expect(screen.getByTestId('create-editor')).toBeTruthy();
  });
});
