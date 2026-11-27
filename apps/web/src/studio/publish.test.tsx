import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Deck } from '@sap/deck';
import { memoryKeyValue } from '../test/supabase';
import { createCreationsStore, type CreationsSync, type SubmitAnswer } from '../create/creations';
import { PUBLISH_REASON_LINES } from '../supabase/publishApi';
import { Studio } from './Studio';
import { createStudioDrafts, parseDrafts, type StudioDrafts } from './drafts';
import { STUDIO_PUBLISH_COPY, deckForPublish, flushStudio, publishDraft, publishLine, publishProblem } from './publish';
import { deckFromStarter, starterNamed } from './starters';
import { deckPosterPlan, renderDeckPoster } from './deckPoster';

/**
 * v2.0 step 14d (`e2studi`): Studio's Publish in jsdom: the checks on the phone (another game's name, refused naming it,
 * nothing sent), the deck as it goes, the server's answers on the Studio draft (Checking, Live, a calm refusal with Fix
 * it, Waiting and its next send, a guest's On this device), the bar, and the poster of the first card.
 */
const GAMES = 'http://games.test';
const frog = () => deckFromStarter(starterNamed('run-hop')!, 's-pondhop001', 'robin_r');
function draftsWith(deck: Deck = frog()): StudioDrafts {
  const drafts = createStudioDrafts({ storage: memoryKeyValue(), owner: () => 'acct-1' });
  drafts.create({ id: deck.id, deck, from: { kind: 'starter', id: 'run-hop' } });
  return drafts;
}
/** A sync answering `answer` (or failing) once released. */
function heldSync(answer: SubmitAnswer | Error) {
  const sent: Array<{ game: Record<string, unknown>; poster?: string }> = [];
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const sync: CreationsSync = {
    submit: vi.fn(async (game: Record<string, unknown>, extras: { poster?: string } = {}) => {
      sent.push({ game, ...(extras.poster ? { poster: extras.poster } : {}) });
      await gate;
      if (answer instanceof Error) throw answer;
      return answer;
    }),
  };
  return { sync, sent, release: () => release() };
}

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('Studio’s Publish, as data', () => {
  it('on the phone: another game’s name is refused naming it (title, or the thing it is on); a fine deck passes', () => {
    expect(publishProblem(frog())).toBeNull();
    expect(publishProblem({ ...frog(), title: 'Fl4ppy Bird 2' })).toMatchObject({ reason: 'title', name: 'Flappy Bird', message: 'Flappy Bird is the name of a game by .GEARS: pick your own name.', fix: { kind: 'title' } });
    const named = { ...frog(), things: frog().things.map((t) => (t.id === 'coin' ? { ...t, name: 'Mighty Eagle' } : t)) };
    expect(publishProblem(named)).toMatchObject({ reason: 'words', name: 'Mighty Eagle', fix: { kind: 'thing', id: 'coin' } });
    // v2.0 step 29: a custom dial past its cap, in the dial's words (within it, nothing to fix).
    expect(publishProblem({ ...frog(), dials: { gravity: 'heavy', gravityX: 4 } as Deck['dials'] })).toMatchObject({ reason: 'game', message: 'Gravity goes from 0x to 3x: 4x plays at 3x.', fix: null });
    expect(publishProblem({ ...frog(), dials: { gravity: 'heavy', gravityX: 1.6 } as Deck['dials'] })).toBeNull();
  });

  it('the deck as it goes: the creator’s name on it, no preview; Studio’s starters carry no remix nor a sample picture of someone’s own', () => {
    const sent = deckForPublish({ ...frog(), preview: { poster: 'p.webp' } }, 'robin_r');
    expect(sent).not.toHaveProperty('preview');
    expect(sent.creator).toBe('robin_r');
    const mixed = deckFromStarter(starterNamed('mixed-frog')!, 's-mixed00001', 'a guest');
    expect(mixed).not.toHaveProperty('remix');
    const dress = deckFromStarter(starterNamed('dress-frog')!, 's-dress00001', 'a guest');
    expect(JSON.stringify(dress)).not.toContain('photos/');
  });

  it('answers land on the draft: Checking, then Live with the poster’s key; a refusal’s reason; Waiting and its next send; no server: on this device', async () => {
    const live = draftsWith();
    const server = heldSync({ ok: true, state: 'live', poster: 'creator/s-pondhop001/poster.0123abcd.webp' });
    const run = publishDraft(live, 's-pondhop001', server.sync, 'data:image/webp;base64,AAAA');
    expect(live.get('s-pondhop001')?.submission?.state).toBe('checking');
    server.release();
    const done = await run;
    expect(done?.submission?.state).toBe('live');
    expect(done?.media).toEqual({ poster: 'creator/s-pondhop001/poster.0123abcd.webp' });
    expect(server.sent[0]?.game).toMatchObject({ v: 2, id: 's-pondhop001', title: 'Frog Hop' });
    expect(server.sent[0]?.poster).toBe('data:image/webp;base64,AAAA');
    expect(publishLine(done!)).toBe(STUDIO_PUBLISH_COPY.liveLine);
    expect(publishLine({ ...done!, deck: { ...done!.deck, title: 'Frog Hop 2' } })).toBe(STUDIO_PUBLISH_COPY.changed);
    // It survives a reload of the device's record.
    expect(parseDrafts(JSON.stringify({ v: 1, decks: [done] }))[0]?.submission?.state).toBe('live');

    const refused = draftsWith();
    const no = heldSync({ ok: false, reason: 'title', message: PUBLISH_REASON_LINES.title });
    no.release();
    expect((await publishDraft(refused, 's-pondhop001', no.sync, null))?.submission).toMatchObject({ state: 'refused', reason: 'title', message: PUBLISH_REASON_LINES.title });

    const offline = draftsWith();
    const down = heldSync(new Error('offline'));
    down.release();
    expect((await publishDraft(offline, 's-pondhop001', down.sync, null))?.submission?.state).toBe('waiting');
    const back = heldSync({ ok: true, state: 'live' });
    back.release();
    await flushStudio(offline, back.sync);
    expect(offline.get('s-pondhop001')?.submission?.state).toBe('live');

    const guest = draftsWith();
    expect((await publishDraft(guest, 's-pondhop001', null, null))?.submission?.state).toBe('local');
  });
});

describe('Studio’s Publish on screen', () => {
  const studio = (drafts: StudioDrafts, sync: CreationsSync | null, poster = vi.fn(async () => 'data:image/webp;base64,BBBB')) => {
    window.history.replaceState(null, '', '/?create=1&studio=1&deck=s-pondhop001');
    const creations = createCreationsStore({ storage: memoryKeyValue(), owner: () => 'acct-1' });
    render(<Studio view={{ kind: 'studio-edit', id: 's-pondhop001' }} go={() => undefined} back={() => undefined} creations={creations} drafts={drafts} gamesOrigin={GAMES} publishSync={sync} poster={poster} />);
    return poster;
  };

  it('the cream Publish beside the pink Play it: Checking while the server checks, then live', async () => {
    const drafts = draftsWith();
    const server = heldSync({ ok: true, state: 'live', poster: 'creator/s-pondhop001/poster.0123abcd.webp' });
    const poster = studio(drafts, server.sync);
    const publish = screen.getByTestId('studio-publish');
    expect(publish.textContent).toBe('Publish');
    expect(publish.className).toContain('btn--ghost');
    expect(screen.getByTestId('studio-play').className).toContain('btn--primary');
    await act(async () => fireEvent.click(publish));
    await waitFor(() => expect(screen.getByTestId('studio-publish-state').getAttribute('data-state')).toBe('checking'));
    expect(screen.getByTestId('studio-publish').textContent).toBe('Checking…');
    expect(screen.getByTestId('studio-publish').getAttribute('aria-disabled')).toBe('true');
    expect(poster).toHaveBeenCalledTimes(1);
    expect(server.sent[0]?.poster).toBe('data:image/webp;base64,BBBB');
    await act(async () => server.release());
    await waitFor(() => expect(screen.getByTestId('studio-publish-state').textContent).toBe(STUDIO_PUBLISH_COPY.live('Frog Hop')));
    expect(drafts.get('s-pondhop001')?.submission?.state).toBe('live');
  });

  it('a title with another game’s name is refused on the phone, naming it, nothing sent; Fix it goes to Name it, and a name of our own publishes', async () => {
    const drafts = draftsWith({ ...frog(), title: 'Flappy Bird 2' });
    const server = heldSync({ ok: true, state: 'live' });
    studio(drafts, server.sync);
    await act(async () => fireEvent.click(screen.getByTestId('studio-publish')));
    const state = screen.getByTestId('studio-publish-state');
    expect(state.getAttribute('data-state')).toBe('refused');
    expect(state.getAttribute('data-name')).toBe('Flappy Bird');
    expect(state.textContent).toContain('Flappy Bird is the name of a game by .GEARS: pick your own name.');
    expect(server.sent).toHaveLength(0);
    fireEvent.click(screen.getByTestId('studio-publish-fix'));
    expect(document.activeElement).toBe(screen.getByTestId('studio-name'));
    fireEvent.change(screen.getByTestId('studio-name'), { target: { value: 'Pond Hop' } });
    expect(drafts.get('s-pondhop001')?.deck.title).toBe('Pond Hop');
    await act(async () => fireEvent.click(screen.getByTestId('studio-publish')));
    await waitFor(() => expect(server.sent).toHaveLength(1));
    expect(server.sent[0]?.game.title).toBe('Pond Hop');
  });

  it('a refusal by the server: the calm reason under Publish, still a draft, Fix it to the title', async () => {
    const drafts = draftsWith();
    const server = heldSync({ ok: false, reason: 'title', message: PUBLISH_REASON_LINES.title });
    studio(drafts, server.sync);
    await act(async () => fireEvent.click(screen.getByTestId('studio-publish')));
    await act(async () => server.release());
    await waitFor(() => expect(screen.getByTestId('studio-publish-state').getAttribute('data-state')).toBe('refused'));
    expect(screen.getByTestId('studio-publish-state').textContent).toContain(PUBLISH_REASON_LINES.title);
    expect(screen.getByTestId('studio-publish').textContent).toBe('Publish');
    expect(screen.getByTestId('studio-publish-fix')).toBeTruthy();
  });
});

describe('the poster of a deck’s first card', () => {
  it('lays out the card as the world starts it: the sky of its time of day, the pack’s layers, each placed thing at its size', () => {
    const plan = deckPosterPlan(frog());
    expect(plan.width).toBe(360);
    expect(plan.top).toBe('#8ED3F5');
    expect(plan.sprites.slice(0, 3).map((s) => s.slot)).toEqual(['layer-far', 'layer-mid', 'layer-near']);
    const hero = plan.sprites.find((s) => s.slot === 'hero');
    expect(hero).toMatchObject({ x: 80, y: 520, w: 64, h: 64, fit: 'contain' });
    // A ground strip is its tile across; things past the first screen are left out.
    expect(plan.sprites.find((s) => s.fit === 'tile')).toMatchObject({ slot: 'tile', y: 600, h: 40 });
    expect(plan.sprites.every((s) => s.x < 360)).toBe(true);
  });

  it('draws it with the pack’s frames and encodes it; null when the pack does not load', async () => {
    const calls: unknown[][] = [];
    const context = { fillStyle: '', fillRect: () => undefined, drawImage: (...args: unknown[]) => void calls.push(args), createLinearGradient: () => ({ addColorStop: () => undefined }) };
    const canvas = { width: 0, height: 0, getContext: () => context, toDataURL: (type: string) => (type === 'image/webp' ? 'data:image/webp;base64,AAAA' : 'data:image/png;base64,AAAA') };
    const manifest = { v: 1, pack: 'jungle', name: 'Jungle', palette: ['#000000'], atlases: [{ file: 'a.webp', w: 1024, h: 1024, bytes: 10 }], slots: ['hero', 'tile', 'prop-1', 'layer-far', 'layer-mid', 'layer-near'].map((id, i) => ({ id, license: 'own', source: 'x', frames: [{ pose: 'idle', atlas: 'a.webp', x: i * 10, y: 0 }] })) };
    const deps = {
      canvas: () => canvas,
      load: vi.fn(async () => ({ image: {}, width: 1024, height: 1024 })),
      fetch: vi.fn(async () => new Response(JSON.stringify(manifest), { status: 200 })) as unknown as typeof fetch,
    };
    expect(await renderDeckPoster(deckPosterPlan(frog()), deps)).toBe('data:image/webp;base64,AAAA');
    expect(deps.load).toHaveBeenCalledWith('/packs/jungle/a.webp');
    expect(calls.length).toBeGreaterThan(5);
    const broken = { ...deps, fetch: vi.fn(async () => new Response('no', { status: 404 })) as unknown as typeof fetch };
    expect(await renderDeckPoster(deckPosterPlan(frog()), broken)).toBeNull();
  });
});
