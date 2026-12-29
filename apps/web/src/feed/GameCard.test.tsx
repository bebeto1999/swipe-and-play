import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { CreatorContext, type CreatorActions } from '../social/CreatorLine';
import { createFollowsStore } from '../social/follows';
import { createPerf } from '../perf/perf';
import { createHistoryStore } from '../profile/history';
import { createReactionsStore } from '../social/reactions';
import { named, testTracker } from '../test/events';
import { ReportContext } from '../moderation/useReports';
import { createSettingsStore } from '../settings/prefs';
import { PlayingContext } from './playing';
import { DOUBLE_TAP_MS } from './tapIntent';
import { LIKE_TIP_GAME, TIP_AGAIN_ALONE, TIP_DELAY_MS, TIP_WORDS, createTutorialStore } from './tutorial';
import { GRACE_MS, GameCard, REPLAY_GUARD_MS, HANDLE_HINT, HANDLE_LABEL, HANDLE_WORD, HINT_MS, HINT_SESSION_KEY, LENGTH_LABEL, LENGTH_TAG, MOOD_PREFIX, NEW_BEST, PAUSED_CUE, PAUSE_LABEL, HOUSE_REVEAL_FALLBACK_MS, REVEAL_FALLBACK_MS, SIDE_ACTIONS, cardClipSources, clipUrlsOf, detectPreviewEnv, handleHintSeen, previewKind, type CardStatus, type GameCardProps, type PreviewEnv } from './GameCard';

// GameCard in jsdom: the game side is played by dispatching MessageEvents with the iframe's own
// window as `source` (the GameHost.test pattern); what the card sends is read from a spy on that
// window's postMessage.

const GAMES = 'http://games.test';
const ENTRY: CatalogEntry = {
  id: 'neon-metronome',
  template: 'tap-timing',
  title: 'Neon Metronome',
  creator: 'Swipe And Play',
  creatorHandle: 'swipeandplay',
  tags: ['rhythm', 'quick-reflex', 'neon'],
  length: 'short',
  url: '/catalog/neon-metronome.json', build: '/builds/neon-metronome/',
};

/** The same game with a poster (step 12): the live preview over a picture. */
const POSTERED: CatalogEntry = { ...ENTRY, preview: { poster: '/catalog/assets/neon-metronome/poster.svg' } };
/** A game with a recorded clip (step 22: two encodings and a still): the clip is the preview, the host waits for Play. */
const CLIPPED: CatalogEntry = {
  id: 'dune-dash',
  template: 'runner',
  title: 'Dune Dash',
  creator: 'Studio SAP',
  tags: ['runner'],
  length: 'short',
  url: '/catalog/dune-dash.json', build: '/builds/dune-dash/',
  preview: {
    clip: '/catalog/assets/dune-dash/preview.webm',
    clips: ['/catalog/assets/dune-dash/preview.mp4', '/catalog/assets/dune-dash/preview.webm'],
    still: '/catalog/assets/dune-dash/preview.webp',
    poster: '/catalog/assets/dune-dash/poster.svg',
    seconds: 7,
  },
};
/** A step 12 entry: one WebM clip, no still. */
const ONE_CLIP: CatalogEntry = { ...CLIPPED, preview: { clip: '/catalog/assets/dune-dash/preview.webm', poster: '/catalog/assets/dune-dash/poster.svg', seconds: 7 } };
const MOVING: PreviewEnv = { reducedMotion: false, saveData: false };
/** The game's first picture of a run (the SDK sends it): from here on the run counts as play. */
const FIRST_FRAME = { type: 'sap:event', name: 'first-frame', data: { mode: 'play' } };

function mount(props: Partial<GameCardProps> = {}) {
  // v2.0 step 10+: no first-games tips unless a test brings its tutorial.
  const utils = render(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} tutorial={null} {...props} />);
  const card = screen.getByTestId('game-card');
  const iframe = document.querySelector('iframe');
  const win = iframe?.contentWindow ?? null;
  const posted: unknown[] = [];
  if (win) vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void ((message as { type: string }).type === 'sap:wake' || posted.push(message))) as typeof win.postMessage);
  const fromGame = (data: unknown) => {
    if (!win) throw new Error('no game frame to speak for');
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win }));
    });
  };
  const ready = () => fromGame({ type: 'sap:ready', needsVerticalInput: false });
  const phase = () => card.getAttribute('data-phase');
  const chrome = card.querySelector('.card__chrome') as HTMLElement;
  return { ...utils, card, iframe, posted, fromGame, ready, phase, chrome };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GameCard: the chrome', () => {
  it('shows the title, the creator line, the first mood and the length, with one Play action', () => {
    const { card } = mount();
    expect(within(card).getByRole('heading', { level: 2, name: 'Neon Metronome' })).toBeDefined();
    expect(card.getAttribute('aria-labelledby')).toBe(within(card).getByRole('heading', { level: 2 }).id);
    // v1.1 step 3: the creator line (the house account's name and mark, a link to its page) replaced "by <creator>".
    const line = within(card).getByTestId('creator-line');
    expect(within(line).getByRole('link', { name: 'Swipe And Play' }).getAttribute('href')).toBe('/?creator=swipeandplay');
    expect(line.querySelector('[data-avatar="mark"]')).not.toBeNull();
    expect(within(card).queryByText(/^by /)).toBeNull();
    // v1.1 step 4: the first mood only (step 20: by its label); v2.0 step 24: the length a small tag in the game's sticker.
    const moods = card.querySelectorAll('[data-tag]');
    expect([...moods].map((m) => (m as HTMLElement).dataset.tag)).toEqual(['rhythm']);
    expect(moods[0]?.textContent).toBe(`${MOOD_PREFIX}Rhythm`);
    expect(within(within(card).getByTestId('card-sticker')).getByTestId('card-length').textContent).toBe(LENGTH_LABEL.short);
    // v2.0 step 24: the creator line is the creator pill at the foot, out of the game's sticker.
    expect(line.closest('[data-testid="card-creator"]')).not.toBeNull();
    expect(line.closest('[data-testid="card-sticker"]')).toBeNull();
    const play = within(card).getByRole('button', { name: 'Play' });
    expect(play.className.split(' ')).toEqual(expect.arrayContaining(['btn', 'btn--primary']));
    expect(card.querySelectorAll('.btn--primary')).toHaveLength(1);
    expect(play.hasAttribute('disabled')).toBe(false);
  });

  it('has a labelled, icon-only rail: Like and Save toggles, Share, More with Report a focusable placeholder (step 29; v2.0 step 24; Instagram’s order since 2026-12-09)', () => {
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    const { card } = mount({ reactions });
    const rail = within(card).getByRole('list', { name: 'Actions' });
    const buttons = within(rail).getAllByRole('button');
    // Remix, rethought (2026-12-16): a house game built in the studio has the fifth button, Remix, whose word is the rail's one.
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Like', 'Share', 'Save', 'Remix this game', 'More']);
    expect(SIDE_ACTIONS.map((a) => a.label)).toEqual(['Like', 'Share', 'Save', 'Remix', 'More']);
    for (const button of buttons) {
      expect(button.hasAttribute('disabled')).toBe(false); // focusable: visible focus is part of the step
      expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
      expect(button.textContent, 'icon-only, but Remix').toBe(button.getAttribute('data-action') === 'remix' ? 'Remix' : '');
    }
    const [like, share, save, , more] = buttons;
    expect(like?.getAttribute('aria-pressed')).toBe('false');
    expect(save?.getAttribute('aria-pressed')).toBe('false');
    expect(share?.hasAttribute('aria-pressed'), 'Share is an action, not a toggle').toBe(false);
    for (const real of [like, share, save, more]) expect(real?.hasAttribute('aria-disabled')).toBe(false);
    act(() => more!.click());
    const report = within(rail).getByRole('button', { name: 'Report' });
    expect(report.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Coming soon').id).toBe(report.getAttribute('aria-describedby'));
    expect(within(rail).queryByText(/\d/), 'no counts on the rail').toBeNull();
  });

  it('the rail keeps the card’s game: a like goes to its store and its pipeline, with the game and template (step 29)', () => {
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    const events = testTracker();
    const { card } = mount({ reactions, events });
    act(() => within(card).getByRole('button', { name: 'Like' }).click());
    expect(reactions.has('like', ENTRY.id)).toBe(true);
    expect(within(card).getByRole('button', { name: 'Like', pressed: true })).toBeDefined();
    expect(named(events.recent(), 'like')).toMatchObject([{ game: ENTRY.id, template: ENTRY.template, data: {} }]);
  });

  it('mounts no game host when inactive, and keeps the chrome', () => {
    const { card, iframe, phase } = mount({ active: false });
    expect(iframe).toBeNull();
    expect(card.getAttribute('data-active')).toBe('false');
    expect(phase()).toBe('preview');
    expect(within(card).getByRole('button', { name: 'Play' })).toBeDefined();
  });
});

describe('GameCard: the lighter sticker (v1.1 step 4)', () => {
  const LONG: CatalogEntry = { ...ENTRY, title: 'The Extremely Long Midnight Rooftop Runner Championship' };
  /** The declarations of one rule of feed.css (jsdom has no layout: the one-line contract is the stylesheet's). */
  const rule = (selector: string) => {
    const css = readFileSync(join(__dirname, '..', 'styles', 'feed.css'), 'utf8');
    const at = css.indexOf(`\n${selector} {`);
    if (at < 0) throw new Error(`no ${selector} rule`);
    return css.slice(at, css.indexOf('}', at));
  };

  it('puts the title on at most two lines in the display size (Afterglow), clamped on screen; the card’s name stays the whole title', () => {
    const { card } = mount({ entry: LONG });
    const title = within(card).getByRole('heading', { level: 2 });
    expect(title.textContent).toBe(LONG.title);
    expect(screen.getByRole('article', { name: LONG.title })).toBe(card);
    const css = rule('.card__title');
    for (const declaration of ['-webkit-line-clamp: 2', 'overflow: hidden', 'font-size: var(--text-display)']) expect(css).toContain(declaration);
  });

  it('shows one mood, the first, as a lime tag on the sticker; a game without moods shows none', () => {
    const { card, unmount } = mount();
    const sticker = within(card).getByTestId('card-sticker');
    const mood = within(sticker).getByTestId('card-mood');
    expect(mood.classList.contains('tag')).toBe(true);
    expect(mood.dataset.tag).toBe(ENTRY.tags[0]);
    expect(within(card).queryByText('Quick reflexes')).toBeNull();
    expect(within(card).queryByRole('list', { name: 'Tags' }), 'no list of tags any more').toBeNull();
    // In reading order: the length, the mood (Afterglow: the glass chips of the top row; the title went to the foot under the
    // creator line); v2.0 step 24: the sticker holds only the game (no creator line).
    expect([...sticker.children].map((el) => el.getAttribute('data-testid') ?? el.className)).toEqual(['card-length', 'card-mood']);
    expect(within(sticker).queryByTestId('creator-line')).toBeNull();
    unmount();
    const bare = mount({ entry: { ...ENTRY, tags: [] } });
    expect(within(bare.card).queryByTestId('card-mood')).toBeNull();
  });

  it('ends the title row with the length as a small tag (v2.0 step 24; the creator line before): the short word on screen, the whole label to a screen reader; the creator pill holds avatar, handle and Follow', () => {
    const actions: CreatorActions = { follows: createFollowsStore({ storage: null, owner: () => 'acct-1' }), account: null, open: vi.fn(), signIn: vi.fn() };
    for (const length of ['short', 'medium'] as const) {
      const { unmount } = render(
        <CreatorContext.Provider value={actions}>
          <GameCard entry={{ ...ENTRY, length }} gamesOrigin={GAMES} previewEnv={MOVING} />
        </CreatorContext.Provider>,
      );
      const card = screen.getByTestId('game-card');
      const line = within(card).getByTestId('creator-line');
      expect(line.closest('[data-testid="card-creator"]')).not.toBeNull();
      expect(line.querySelector('.avatar')).not.toBeNull();
      expect(line.lastElementChild, 'Follow ends the creator pill').toBe(within(line).getByTestId('follow'));
      // Afterglow: the length is the first glass chip of the top row (the card's sticker); the title is at the foot.
      const row = within(card).getByTestId('card-sticker');
      const tag = within(row).getByTestId('card-length');
      expect(tag.dataset.length).toBe(length);
      expect(tag.textContent).toBe(LENGTH_LABEL[length]);
      expect(tag.firstChild?.textContent, 'what the eye reads').toBe(LENGTH_TAG[length]);
      expect(tag.querySelector('.visually-hidden')?.textContent).toBe(' game');
      expect(row.firstElementChild).toBe(tag);

      unmount();
    }
  });
});

describe('GameCard: tap to play (v1.1 step 4; v2.0 step 10+: no Play pill)', () => {
  const layer = (card: HTMLElement) => card.querySelector<HTMLElement>('[data-testid="card-tap"]');
  // v1.1 step 6: a single tap waits DOUBLE_TAP_MS for a second one (the double tap likes), then plays.
  const waitForSecondTap = () => act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS));
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows no Play pill: the card’s Play is a quiet button, announced and in the Tab order, out of sight until the keyboard focuses it', () => {
    const { card, ready } = mount();
    ready();
    const play = within(card).getByRole('button', { name: 'Play' });
    expect(play.className.split(' ')).toEqual(expect.arrayContaining(['btn', 'btn--primary', 'card__play', 'card__quiet']));
    expect(play.hasAttribute('tabindex')).toBe(false);
    expect(play.closest('.card__actions')?.classList.contains('card__actions--quiet'), 'the row costs the chrome no room').toBe(true);
    expect(card.querySelectorAll('.btn:not(.card__quiet)'), 'nothing else in the row: the preview has the room').toHaveLength(0);
  });

  it('a tap on the preview plays after the double-tap window, and the layer goes with the preview', () => {
    const perf = createPerf();
    const { card, posted, ready, phase } = mount({ perf });
    ready();
    const tap = layer(card);
    expect(tap).not.toBeNull();
    expect(tap?.dataset.on).toBe('preview');
    expect(tap?.dataset.armed).toBe('true');
    act(() => void fireEvent.click(tap!, { clientX: 200, clientY: 300 }));
    expect(phase(), 'the single waits for a possible second tap').toBe('preview');
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS - 1));
    expect(phase()).toBe('preview');
    act(() => void vi.advanceTimersByTime(1));
    expect(posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
    expect(phase()).toBe('playing');
    expect(layer(card), 'in play every tap is the game’s').toBeNull();
    expect(perf.samples().map((s) => s.metric), 'the tap that enters play is the play event').toContain('play-start');
  });

  // 2026-12-29, iPhones: Safari lets a game start its sound only in a tap; the message sent with Play passes the tap on (`sap-own` on the game's page).
  it('Play passes the tap on to the game, still loading or ready, and not when sound is off', () => {
    const wakes = (card: HTMLElement) => {
      const win = card.querySelector('iframe')!.contentWindow!;
      return vi.mocked(win.postMessage).mock.calls.filter(([message]) => (message as { type?: string }).type === 'sap:wake').length;
    };
    const loading = mount();
    expect(wakes(loading.card)).toBe(0);
    act(() => void fireEvent.click(layer(loading.card)!));
    waitForSecondTap();
    expect(wakes(loading.card), 'before the game is ready: the moment of the tap is what counts').toBe(1);
    loading.unmount();
    const silent = createSettingsStore({ storage: null });
    silent.set('sound', false);
    const quiet = mount({ settings: silent });
    quiet.ready();
    act(() => void fireEvent.click(layer(quiet.card)!));
    waitForSecondTap();
    expect(wakes(quiet.card)).toBe(0);
  });

  it('a tap while the game loads is a wish the host keeps; a clip game held behind its clip gets play as its first mode', () => {
    const loading = mount();
    act(() => void fireEvent.click(layer(loading.card)!));
    waitForSecondTap();
    expect(loading.posted).toEqual([]);
    loading.ready();
    expect(loading.posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
    loading.unmount();
    const clipped = mount({ entry: CLIPPED });
    clipped.ready();
    expect(clipped.posted).toEqual([]);
    act(() => void fireEvent.click(layer(clipped.card)!));
    waitForSecondTap();
    expect(clipped.posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
  });

  it('never in play, on the Paused sticker, in an error or off screen; on the end state it is up again', () => {
    const { card, ready, fromGame, rerender, unmount } = mount({ onNext: vi.fn() });
    ready();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(layer(card)).toBeNull();
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    expect(card.getAttribute('data-phase')).toBe('paused');
    expect(layer(card)).toBeNull();
    act(() => within(card).getByRole('button', { name: 'Resume' }).click());
    fromGame({ type: 'sap:over', score: 4, seconds: 2 });
    expect(card.getAttribute('data-phase')).toBe('over');
    expect(layer(card)?.dataset.on).toBe('over');
    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} active={false} tutorial={null} />);
    expect(layer(card), 'an inactive card has none').toBeNull();
    unmount();
    const broken = mount();
    broken.fromGame({ type: 'sap:event', name: 'load-error', data: { url: 'x', issues: [] } });
    expect(layer(broken.card)).toBeNull();
  });

  it('a tap on the sticker or the rail is theirs: the layer lies under the chrome', () => {
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    const { card, posted, ready, phase } = mount({ reactions });
    ready();
    const tap = layer(card)!;
    const chrome = card.querySelector('.card__chrome')!;
    expect(tap.closest('.card__screen')).not.toBeNull();
    expect(tap.compareDocumentPosition(chrome) & Node.DOCUMENT_POSITION_FOLLOWING, 'the chrome paints over it').toBeTruthy();
    for (const target of [within(card).getByTestId('card-sticker'), within(card).getByRole('heading', { level: 2 }), within(card).getByTestId('card-mood'), within(card).getByTestId('card-length'), card.querySelector('.card__rail')!]) {
      act(() => void fireEvent.click(target));
    }
    act(() => within(card).getByRole('button', { name: 'Like' }).click());
    waitForSecondTap();
    expect(phase()).toBe('preview');
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(phase(), 'the keyboard’s Play plays at once').toBe('playing');
  });

  it('the layer is hidden from assistive tech and out of the Tab order: the quiet Play is the keyboard’s', () => {
    const { card, ready, phase } = mount();
    ready();
    const tap = layer(card)!;
    expect(tap.getAttribute('aria-hidden')).toBe('true');
    expect(tap.hasAttribute('tabindex')).toBe(false);
    expect(tap.getAttribute('role')).toBeNull();
    expect(tap.tagName).toBe('DIV');
    expect(within(card).getAllByRole('button', { name: 'Play' })).toHaveLength(1);
    const play = within(card).getByRole('button', { name: 'Play' });
    play.focus();
    expect(document.activeElement).toBe(play);
    act(() => play.click());
    expect(phase()).toBe('playing');
  });

  it('the grid’s player (standalone) plays from a tap on its preview too', () => {
    const { card, posted, ready, phase } = mount({ onBack: vi.fn() });
    ready();
    act(() => void fireEvent.click(layer(card)!));
    waitForSecondTap();
    expect(posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
    expect(phase()).toBe('playing');
  });
});

describe('GameCard: the end state, tap to play again (v2.0 step 10+)', () => {
  const layer = (card: HTMLElement) => card.querySelector<HTMLElement>('[data-testid="card-tap"]')!;
  const tapAt = (card: HTMLElement, x = 200, y = 300) => act(() => void fireEvent.click(layer(card), { clientX: x, clientY: y }));
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    Object.defineProperty(navigator, 'vibrate', { value: vi.fn(() => true), configurable: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'vibrate');
  });

  /** A card whose run just ended. */
  function ended(props: Partial<GameCardProps> = {}, score = 29) {
    const card = mount(props);
    card.ready();
    act(() => within(card.card).getByRole('button', { name: 'Play' }).click());
    card.fromGame({ type: 'sap:over', score, seconds: 3.1 });
    return card;
  }

  it('shows the score and the result with no Play again and no Next on screen: the keyboard’s quiet pair stays, the challenge is still a button', () => {
    const { card, phase } = ended({ onNext: vi.fn() });
    expect(phase()).toBe('over');
    const over = within(card).getByTestId('over');
    expect(over.textContent).toContain('29 points in 3.1 s');
    const again = within(over).getByRole('button', { name: 'Play again' });
    const next = within(over).getByRole('button', { name: 'Next' });
    for (const quiet of [again, next]) expect(quiet.classList.contains('card__quiet')).toBe(true);
    expect([...over.querySelectorAll('.btn:not(.card__quiet)')].map((b) => b.textContent)).toEqual(['Challenge a friend']);
  });

  it('takes no tap for REPLAY_GUARD_MS after the run ended (a late tap meant for the game is dropped), then one tap plays again', () => {
    const perf = createPerf();
    const { card, posted, phase } = ended({ perf });
    expect(layer(card).dataset.armed).toBe('false');
    tapAt(card);
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS));
    expect(phase(), 'the guard dropped it').toBe('over');
    act(() => void vi.advanceTimersByTime(REPLAY_GUARD_MS - DOUBLE_TAP_MS));
    expect(layer(card).dataset.armed).toBe('true');
    tapAt(card);
    expect(phase(), 'the single waits for a second tap').toBe('over');
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS));
    expect(posted.at(-1)).toEqual({ type: 'sap:restart' });
    expect(phase()).toBe('playing');
    expect(perf.samples().filter((s) => s.metric === 'replay'), 'the replay signal, as Play again wrote it').toHaveLength(1);
    expect(card.querySelector('[data-testid="card-tap"]')).toBeNull();
  });

  it('a double tap on the end state likes the game with the heart and never plays again', () => {
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    const events = testTracker();
    const { card, posted, phase } = ended({ reactions, events });
    act(() => void vi.advanceTimersByTime(REPLAY_GUARD_MS));
    const before = posted.length;
    tapAt(card, 150, 250);
    tapAt(card, 155, 252);
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS * 2));
    expect(phase()).toBe('over');
    expect(posted.length, 'no restart').toBe(before);
    expect(reactions.has('like', ENTRY.id)).toBe(true);
    expect(named(events.recent(), 'like')).toHaveLength(1);
    expect(within(card).getByTestId('heart-burst').dataset.size).toBe('big');
  });

  it('the keyboard’s quiet Play again restarts at once and its Next pages on', () => {
    const onNext = vi.fn();
    const { card, posted, phase } = ended({ onNext });
    act(() => within(card).getByRole('button', { name: 'Next' }).click());
    expect(onNext).toHaveBeenCalledTimes(1);
    act(() => within(card).getByRole('button', { name: 'Play again' }).click());
    expect(posted.at(-1)).toEqual({ type: 'sap:restart' });
    expect(phase()).toBe('playing');
  });

  it('a result with nothing to offer shows no button at all: the row takes no room; with an offer it does', () => {
    const plain = ended({}, 2.5);
    const over = within(plain.card).getByTestId('over');
    expect(over.querySelectorAll('.btn:not(.card__quiet)')).toHaveLength(0);
    expect(over.querySelector('.card__result-actions')?.classList.contains('card__result-actions--quiet')).toBe(true);
    plain.unmount();
    const offered = ended();
    expect(within(offered.card).getByTestId('over').querySelector('.card__result-actions')?.classList.contains('card__result-actions--quiet')).toBe(false);
  });
});

describe('GameCard: double tap to like, the heart burst (v1.1 step 6)', () => {
  const layer = (card: HTMLElement) => card.querySelector<HTMLElement>('[data-testid="card-tap"]')!;
  const tapAt = (card: HTMLElement, x: number, y: number) => act(() => void fireEvent.click(layer(card), { clientX: x, clientY: y }));
  let vibrate: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'vibrate');
  });

  it('a double tap on the preview likes the game (tracked once), bursts a heart where it landed, buzzes, and never plays', () => {
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    const events = testTracker();
    const { card, posted, ready, phase } = mount({ reactions, events });
    ready();
    vi.spyOn(layer(card), 'getBoundingClientRect').mockReturnValue({ left: 10, top: 20, right: 0, bottom: 0, width: 0, height: 0, x: 10, y: 20, toJSON: () => ({}) });
    tapAt(card, 200, 300);
    tapAt(card, 210, 305);
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS * 2));
    expect(phase()).toBe('preview');
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(reactions.has('like', ENTRY.id)).toBe(true);
    expect(named(events.recent(), 'like')).toHaveLength(1);
    expect(within(card).getByRole('button', { name: 'Like' }).getAttribute('aria-pressed')).toBe('true');
    const heart = within(card).getByTestId('heart-burst');
    expect(heart.dataset.size).toBe('big');
    expect(heart.getAttribute('aria-hidden')).toBe('true');
    expect(heart.style.left).toBe('200px');
    expect(heart.style.top).toBe('285px');
    expect(vibrate).toHaveBeenCalledWith(12);
    // A second double tap keeps the like (never an un-like) and logs nothing more; the hearts go after their beat.
    tapAt(card, 100, 100);
    tapAt(card, 100, 100);
    expect(reactions.has('like', ENTRY.id)).toBe(true);
    expect(named(events.recent(), 'like')).toHaveLength(1);
    act(() => void vi.advanceTimersByTime(2000));
    expect(within(card).queryByTestId('heart-burst')).toBeNull();
  });

  it('a second tap far away settles the first as a single: it plays', () => {
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    const { card, ready, phase } = mount({ reactions });
    ready();
    tapAt(card, 50, 50);
    tapAt(card, 300, 600);
    expect(phase()).toBe('playing');
    expect(reactions.has('like', ENTRY.id)).toBe(false);
  });

  it('under reduced motion the double tap still likes, with no heart burst and no vibration', () => {
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    const { card, ready } = mount({ reactions, previewEnv: { reducedMotion: true, saveData: false } });
    ready();
    tapAt(card, 200, 300);
    tapAt(card, 200, 300);
    expect(reactions.has('like', ENTRY.id)).toBe(true);
    expect(within(card).queryByTestId('heart-burst')).toBeNull();
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('the rail’s Like bursts a ring around its icon and buzzes when it turns on, not when it turns off', () => {
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    const { card, ready } = mount({ reactions });
    ready();
    const like = within(card).getByRole('button', { name: 'Like' });
    act(() => like.click());
    expect(within(like).getByTestId('heart-burst').dataset.size).toBe('small');
    expect(vibrate).toHaveBeenCalledTimes(1);
    act(() => like.click());
    expect(within(like).queryByTestId('heart-burst')).toBeNull();
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('in play there is no layer: a double tap is the game’s', () => {
    const { card, ready } = mount();
    ready();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(card.querySelector('[data-testid="card-tap"]')).toBeNull();
  });
});

describe('GameCard: the first-games tips (v2.0 step 10+)', () => {
  const layer = (card: HTMLElement) => card.querySelector<HTMLElement>('[data-testid="card-tap"]')!;
  const tipOf = (card: HTMLElement) => card.querySelector<HTMLElement>('[data-testid="tip"]');
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('game 1: "Tap to play" on the preview after TIP_DELAY_MS, drawn for the eye, gone with the first play (by a tap, counted once)', () => {
    const tutorial = createTutorialStore({ storage: null });
    const { card, ready, phase } = mount({ tutorial });
    ready();
    expect(tipOf(card), 'the game is seen first').toBeNull();
    act(() => void vi.advanceTimersByTime(TIP_DELAY_MS));
    const tip = tipOf(card)!;
    expect(tip.dataset.tip).toBe('play');
    expect(tip.textContent).toBe(TIP_WORDS.play);
    expect(tip.getAttribute('aria-hidden')).toBe('true');
    expect(within(tip).getByTestId('tip-skip').getAttribute('tabindex')).toBe('-1');
    // A tap on the tip's words is the screen's (the words take no tap): the layer plays.
    act(() => void fireEvent.click(layer(card)));
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS));
    expect(phase()).toBe('playing');
    expect(tipOf(card), 'never in play').toBeNull();
    expect(tutorial.state()).toEqual({ games: 1, done: ['play'] });
  });

  it('the first end: "Tap to play again, swipe up for the next" once the end takes taps; done when the player plays again, never shown on the next end', () => {
    const tutorial = createTutorialStore({ storage: null, initial: { games: 1, done: ['play'] } });
    const { card, ready, fromGame } = mount({ tutorial });
    ready();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(tutorial.state().games, 'a game started from its preview').toBe(2);
    fromGame({ type: 'sap:over', score: 3, seconds: 2 });
    expect(tipOf(card)).toBeNull();
    act(() => void vi.advanceTimersByTime(REPLAY_GUARD_MS));
    expect(tipOf(card)?.dataset.tip).toBe('again');
    expect(tipOf(card)?.textContent).toBe(TIP_WORDS.again);
    act(() => void fireEvent.click(layer(card)));
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS));
    expect(tutorial.state(), 'a replay is not a new game').toEqual({ games: 2, done: ['play', 'again'] });
    fromGame({ type: 'sap:over', score: 5, seconds: 3 });
    act(() => void vi.advanceTimersByTime(REPLAY_GUARD_MS));
    expect(tipOf(card), 'games 1 and 2 have no tip left').toBeNull();
  });

  it('an opened game says "Tap to play again" alone (no feed to swipe there); leaving the end state passes the tip', () => {
    const tutorial = createTutorialStore({ storage: null, initial: { games: 1, done: ['play'] } });
    const { card, ready, fromGame, unmount } = mount({ tutorial, onBack: vi.fn() });
    ready();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    fromGame({ type: 'sap:over', score: 3, seconds: 2 });
    act(() => void vi.advanceTimersByTime(REPLAY_GUARD_MS));
    expect(tipOf(card)?.textContent).toBe(TIP_AGAIN_ALONE);
    unmount();
    expect(tutorial.state().done).toContain('again');
  });

  it('game 3: "Double tap to like" on its end state; the double tap likes, bursts and ends the lesson', () => {
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    const tutorial = createTutorialStore({ storage: null, initial: { games: 2, done: ['play', 'again'] } });
    const { card, ready, fromGame, rerender } = mount({ tutorial, reactions });
    ready();
    expect(tipOf(card)).toBeNull();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(tutorial.state().games).toBe(LIKE_TIP_GAME);
    fromGame({ type: 'sap:over', score: 3, seconds: 2 });
    act(() => void vi.advanceTimersByTime(REPLAY_GUARD_MS));
    expect(tipOf(card)?.dataset.tip).toBe('like');
    expect(tipOf(card)?.textContent).toBe(TIP_WORDS.like);
    act(() => void fireEvent.click(layer(card), { clientX: 100, clientY: 100 }));
    act(() => void fireEvent.click(layer(card), { clientX: 102, clientY: 101 }));
    expect(reactions.has('like', ENTRY.id)).toBe(true);
    expect(tutorial.finished()).toBe(true);
    expect(tipOf(card)).toBeNull();
    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} active={false} tutorial={tutorial} reactions={reactions} />);
    expect(tutorial.finished()).toBe(true);
  });

  it('Skip the tips ends all three for good; a card without a tutorial shows none', () => {
    const tutorial = createTutorialStore({ storage: null });
    const { card, ready, phase, unmount } = mount({ tutorial });
    ready();
    act(() => void vi.advanceTimersByTime(TIP_DELAY_MS));
    act(() => within(tipOf(card)!).getByTestId('tip-skip').click());
    expect(tutorial.finished()).toBe(true);
    expect(tipOf(card)).toBeNull();
    expect(phase(), 'skipping is not playing').toBe('preview');
    unmount();
    const none = mount({ tutorial: null });
    none.ready();
    act(() => void vi.advanceTimersByTime(TIP_DELAY_MS * 2));
    expect(tipOf(none.card)).toBeNull();
  });

  it('a tip never reaches the play clock: the run’s time and hold are the ring’s, from the tap that entered play', () => {
    const perf = createPerf();
    const tutorial = createTutorialStore({ storage: null });
    const { card, ready } = mount({ tutorial, perf });
    ready();
    act(() => void vi.advanceTimersByTime(TIP_DELAY_MS * 5));
    expect(perf.samples().filter((s) => s.metric === 'play-start'), 'a tip up for seconds starts nothing').toHaveLength(0);
    act(() => void fireEvent.click(layer(card)));
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS));
    expect(perf.samples().filter((s) => s.metric === 'play-start')).toHaveLength(1);
  });
});

describe('GameCard: the game behind it', () => {
  it('hosts the game eagerly in preview on entry, covering it while it loads', () => {
    const { card, iframe, posted, ready, phase } = mount();
    expect(iframe?.getAttribute('loading')).toBe('eager');
    expect(iframe?.getAttribute('title')).toBe('Neon Metronome');
    // The merge's step 9: every game is framed as a third party's build page, whatever its source says (never
    // `allow-same-origin`, never the old engine's play page).
    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts');
    expect(iframe?.getAttribute('src')).toBe(`${GAMES}/builds/neon-metronome/`);
    expect(phase()).toBe('loading');
    expect(card.getAttribute('aria-busy')).toBe('true');
    expect(within(card).getByText('Loading the game')).toBeDefined();
    ready();
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(phase()).toBe('preview');
    expect(within(card).queryByText('Loading the game')).toBeNull();
    expect(within(card).queryByTestId('score')).toBeNull();
  });

  it('Play switches the game to play mode in place and fades the chrome out of the way', () => {
    const { card, posted, ready, fromGame, phase, chrome } = mount();
    ready();
    expect(chrome.hasAttribute('inert')).toBe(false);
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
    expect(phase()).toBe('playing');
    expect(chrome.hasAttribute('inert')).toBe(true);
    expect(card.classList.contains('card--playing')).toBe(true);
    expect(within(card).getByTestId('score').textContent).toBe('0');
    fromGame({ type: 'sap:score', score: 12 });
    expect(within(card).getByTestId('score').textContent).toBe('12');
  });

  it('hosts a submitted build: its page, sandbox="allow-scripts", the opaque bridge, the same phases (step 21)', () => {
    const build: CatalogEntry = { ...POSTERED, id: 'pop-parade', source: 'submitted', template: 'html5', title: 'Pop Parade', url: '/catalog/pop-parade.json', build: '/builds/pop-parade/' };
    const { card, iframe, posted, phase } = mount({ entry: build });
    expect(iframe?.getAttribute('src')).toBe(`${GAMES}/builds/pop-parade/`);
    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts');
    const opaque = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: iframe!.contentWindow })));
    opaque({ type: 'sap:ready', needsVerticalInput: false });
    expect(phase()).toBe('preview');
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
    opaque({ type: 'sap:score', score: 3 });
    expect(within(card).getByTestId('score').textContent).toBe('3');
    opaque({ type: 'sap:over', score: 3, seconds: 5.2 });
    expect(phase()).toBe('over');
    expect(within(card).getByTestId('over').textContent).toContain('3 points in 5.2 s');
  });

  it('shows the result on over, with Play again restarting and Next a placeholder', () => {
    const { card, posted, ready, fromGame, phase, chrome } = mount();
    ready();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    fromGame({ type: 'sap:over', score: 29, seconds: 3.1 });
    expect(phase()).toBe('over');
    expect(chrome.hasAttribute('inert')).toBe(false);
    const over = within(card).getByTestId('over');
    expect(over.getAttribute('role')).toBe('status');
    expect(within(over).getByRole('heading', { level: 3, name: 'Game over' })).toBeDefined();
    expect(over.textContent).toContain('29 points in 3.1 s');
    expect(within(card).queryByRole('button', { name: 'Play' })).toBeNull();
    expect(within(card).queryByTestId('score')).toBeNull();
    const next = within(over).getByRole('button', { name: 'Next' });
    expect(next.getAttribute('aria-disabled')).toBe('true');
    act(() => within(over).getByRole('button', { name: 'Play again' }).click());
    expect(posted.at(-1)).toEqual({ type: 'sap:restart' });
    expect(phase()).toBe('playing');
    expect(within(card).queryByTestId('over')).toBeNull();
  });

  it('wires Next to the feed when given a handler', () => {
    const onNext = vi.fn();
    const { card, ready, fromGame } = mount({ onNext });
    ready();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    fromGame({ type: 'sap:over', score: 1, seconds: 2 });
    const next = within(card).getByRole('button', { name: 'Next' });
    expect(next.hasAttribute('aria-disabled')).toBe(false);
    act(() => next.click());
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('puts a load error on the card and disables Play', () => {
    const { card, fromGame, phase } = mount();
    fromGame({ type: 'sap:event', name: 'load-error', data: { url: 'x', issues: [] } });
    expect(phase()).toBe('error');
    expect(within(card).getByRole('alert').textContent).toMatch(/could not load/i);
    expect(within(card).getByRole('button', { name: 'Play' }).hasAttribute('disabled')).toBe(true);
    expect(card.classList.contains('card--error')).toBe(true);
  });

  it('forgets its run when it leaves the screen and comes back in preview with a fresh host', () => {
    const { card, ready, fromGame, phase, rerender } = mount();
    ready();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    fromGame({ type: 'sap:over', score: 3, seconds: 1 });
    expect(phase()).toBe('over');

    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} active={false} />);
    expect(document.querySelector('iframe')).toBeNull();
    expect(phase()).toBe('preview');
    expect(within(card).queryByTestId('over')).toBeNull();
    expect(within(card).getByRole('button', { name: 'Play' })).toBeDefined();

    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} active />);
    expect(phase()).toBe('loading'); // not the stale result, not a game already in play mode
    const win = document.querySelector('iframe')?.contentWindow;
    if (!win) throw new Error('no new frame');
    const posted: unknown[] = [];
    vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void ((message as { type: string }).type === 'sap:wake' || posted.push(message))) as typeof win.postMessage);
    act(() => void window.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:ready', needsVerticalInput: false }, origin: 'null', source: win })));
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(phase()).toBe('preview');
  });

  it('plays a play wish made while loading as soon as the game is ready', () => {
    const { card, posted, ready, phase } = mount();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(posted).toEqual([]);
    ready();
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
    expect(phase()).toBe('playing');
  });
});

describe('GameCard: the warm next card (step 11)', () => {
  it('mounts the host held and eager while inactive, covers it while it loads, sends nothing on ready, and starts the same frame on activation', () => {
    const { card, iframe, posted, ready, phase, rerender } = mount({ active: false, warm: true });
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute('loading')).toBe('eager');
    expect(iframe?.getAttribute('src')).toBe(`${GAMES}/builds/neon-metronome/`);
    expect(card.getAttribute('data-active')).toBe('false');
    expect(card.getAttribute('data-warm')).toBe('true');
    expect(card.querySelector('[data-testid="game-host"]')?.getAttribute('data-held')).toBe('true');
    expect(phase()).toBe('loading');
    expect(within(card).getByText('Loading the game')).toBeDefined();
    ready();
    expect(posted, 'held: no mode goes out').toEqual([]);
    expect(phase()).toBe('preview');
    expect(within(card).queryByText('Loading the game')).toBeNull();
    expect(card.querySelector('[data-testid="game-host"]')?.getAttribute('data-state')).toBe('ready');

    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} active warm={false} />);
    expect(document.querySelector('iframe'), 'the same frame').toBe(iframe);
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(phase()).toBe('preview');
    expect(card.getAttribute('data-warm')).toBeNull();
    expect(card.querySelector('[data-testid="game-host"]')?.getAttribute('data-state')).toBe('playing');
  });

  it('ignores warm while active, and a card that leaves the screen as the next one re-warms with a fresh held frame', () => {
    const { card, iframe, ready, fromGame, phase, rerender } = mount({ warm: true });
    expect(card.getAttribute('data-warm')).toBeNull();
    ready();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    fromGame({ type: 'sap:over', score: 3, seconds: 1 });
    expect(phase()).toBe('over');

    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} active={false} warm />);
    const fresh = document.querySelector('iframe');
    expect(fresh).not.toBeNull();
    expect(fresh, 'the run is not kept: a fresh frame, held').not.toBe(iframe);
    expect(card.querySelector('[data-testid="game-host"]')?.getAttribute('data-held')).toBe('true');
    expect(phase()).toBe('loading');
    expect(within(card).queryByTestId('over')).toBeNull();
    const win = (fresh as HTMLIFrameElement).contentWindow;
    if (!win) throw new Error('no new frame');
    const posted: unknown[] = [];
    vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void ((message as { type: string }).type === 'sap:wake' || posted.push(message))) as typeof win.postMessage);
    act(() => void window.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:ready', needsVerticalInput: false }, origin: 'null', source: win })));
    expect(posted).toEqual([]);
    expect(phase()).toBe('preview');
    expect(within(card).getByRole('button', { name: 'Play' })).toBeDefined();
  });
});

describe('GameCard: the preview before the game (step 12)', () => {
  let play: ReturnType<typeof vi.fn>;
  let pause: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    // jsdom has no media pipeline: playback is a pair of spies.
    play = vi.fn(() => Promise.resolve());
    pause = vi.fn();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play as unknown as HTMLMediaElement['play']);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause as unknown as HTMLMediaElement['pause']);
  });
  const video = (card: HTMLElement) => card.querySelector('video') as HTMLVideoElement | null;
  const firstFrame = (fromGame: (data: unknown) => void, mode: string) => fromGame({ type: 'sap:event', name: 'first-frame', data: { mode } });

  it('decides the kind: live without a clip, the clip when it may move, the poster alone under reduced motion or data saver', () => {
    expect(previewKind(undefined, MOVING)).toBe('live');
    expect(previewKind({ poster: 'p.svg' }, { reducedMotion: true, saveData: true })).toBe('live');
    expect(previewKind(CLIPPED.preview, MOVING)).toBe('clip');
    expect(previewKind(CLIPPED.preview, { reducedMotion: true, saveData: false })).toBe('poster');
    expect(previewKind(CLIPPED.preview, { reducedMotion: false, saveData: true })).toBe('poster');
    expect(previewKind(ONE_CLIP.preview, MOVING), 'a step 12 preview').toBe('clip');
    expect(previewKind(CLIPPED.preview, { ...MOVING, clips: false }), 'the clips turned off: live, as without a clip').toBe('live');
  });

  it('offers the clip MP4 first and WebM second, dropping what the browser cannot play, never everything (step 22)', () => {
    expect(clipUrlsOf(CLIPPED.preview)).toEqual(CLIPPED.preview?.clips);
    expect(clipUrlsOf(ONE_CLIP.preview)).toEqual(['/catalog/assets/dune-dash/preview.webm']);
    expect(clipUrlsOf({ poster: 'p.svg' })).toEqual([]);
    const all = cardClipSources(CLIPPED, () => 'probably');
    expect(all).toEqual([
      { src: new URL('/catalog/assets/dune-dash/preview.mp4', window.location.href).toString(), type: 'video/mp4; codecs="avc1.4D401F"' },
      { src: new URL('/catalog/assets/dune-dash/preview.webm', window.location.href).toString(), type: 'video/webm; codecs="vp9"' },
    ]);
    const noH264 = cardClipSources(CLIPPED, (type) => (type.startsWith('video/mp4') ? '' : 'maybe'));
    expect(noH264.map((s) => s.type)).toEqual(['video/webm; codecs="vp9"']);
    expect(cardClipSources(CLIPPED, () => '').map((s) => s.type), 'jsdom knows nothing: both, MP4 first').toEqual(['video/mp4; codecs="avc1.4D401F"', 'video/webm; codecs="vp9"']);
  });

  it('reads the page hints: matchMedia for reduced motion, navigator.connection.saveData for data saver', () => {
    expect(detectPreviewEnv()).toEqual({ reducedMotion: false, saveData: false }); // jsdom: no matchMedia, no connection
    const win = { matchMedia: vi.fn(() => ({ matches: true })), navigator: { connection: { saveData: true } } } as unknown as Window;
    expect(detectPreviewEnv(win)).toEqual({ reducedMotion: true, saveData: true });
    expect(win.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
    const throwing = { matchMedia: () => { throw new Error('no'); }, navigator: {} } as unknown as Window;
    expect(detectPreviewEnv(throwing)).toEqual({ reducedMotion: false, saveData: false });
    const hooked = { navigator: {}, __sapClips: 'off' } as unknown as Window;
    expect(detectPreviewEnv(hooked), 'the dev hook turns the clips off (step 22)').toEqual({ reducedMotion: false, saveData: false, clips: false });
  });

  it('from Play until the game has drawn, a loading ring lies over the preview (the owner, 2026-12-27); never again on a replay', () => {
    const { card, ready, fromGame } = mount({ entry: POSTERED });
    expect(within(card).queryByTestId('opening'), 'not on the preview').toBeNull();
    act(() => within(card).getByRole('button', { name: /^Play/ }).click());
    expect(within(card).getByTestId('opening').textContent).toBe('Loading the game');
    ready();
    expect(within(card).getByTestId('opening'), 'ready, not yet drawn').toBeDefined();
    fromGame({ type: 'sap:event', name: 'first-frame' });
    expect(within(card).queryByTestId('opening')).toBeNull();
  });

  it('shows the poster from the first paint, keeps the loading sticker off it, and reveals the frame only once it has drawn', () => {
    const { card, posted, ready, fromGame, phase, rerender } = mount({ entry: POSTERED });
    const poster = card.querySelector('img.card__poster') as HTMLImageElement;
    expect(poster.getAttribute('src')).toContain('/catalog/assets/neon-metronome/poster.svg');
    expect(poster.getAttribute('alt')).toBe('');
    expect(poster.getAttribute('aria-hidden')).toBe('true');
    expect(poster.getAttribute('loading')).toBe('eager');
    expect(card.getAttribute('data-poster')).toBe('true');
    expect(card.getAttribute('data-preview')).toBe('live');
    expect(card.getAttribute('data-revealed')).toBeNull();
    expect(phase()).toBe('loading');
    expect(card.getAttribute('aria-busy')).toBe('true');
    expect(within(card).queryByText('Loading the game'), 'the poster is the loading picture').toBeNull();
    expect(video(card)).toBeNull();
    ready();
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]); // the live preview runs as before
    expect(phase()).toBe('preview');
    expect(card.getAttribute('data-revealed'), 'started, not yet drawn: still the poster').toBeNull();
    expect(card.classList.contains('card--covered')).toBe(true);
    firstFrame(fromGame, 'preview');
    expect(card.getAttribute('data-revealed')).toBe('true');
    expect(card.classList.contains('card--covered')).toBe(false);
    expect(card.querySelector('img.card__poster'), 'the poster stays under the frame').not.toBeNull();

    // Leaving forgets the reveal: the fresh frame hides behind the poster again.
    rerender(<GameCard entry={POSTERED} gamesOrigin={GAMES} previewEnv={MOVING} active={false} />);
    expect(card.getAttribute('data-revealed')).toBeNull();
    rerender(<GameCard entry={POSTERED} gamesOrigin={GAMES} previewEnv={MOVING} active />);
    expect(card.getAttribute('data-revealed')).toBeNull();
    expect(card.querySelector('img.card__poster')).not.toBeNull();
  });

  it('reveals a game that never says first-frame after the fallback, and a poster that fails to load gives way to the frame', () => {
    vi.useFakeTimers();
    try {
      // Another maker's game may never say it; a house game does, however late (a big one on a slow line).
      for (const [entry, wait] of [
        [{ ...POSTERED, creator: 'Sam', creatorHandle: 'sam' }, REVEAL_FALLBACK_MS],
        [POSTERED, HOUSE_REVEAL_FALLBACK_MS],
      ] as const) {
        const { card, ready, unmount } = mount({ entry });
        ready();
        act(() => void vi.advanceTimersByTime(wait - 1));
        expect(card.getAttribute('data-revealed')).toBeNull();
        act(() => void vi.advanceTimersByTime(1));
        expect(card.getAttribute('data-revealed')).toBe('true');
        unmount();
      }
    } finally {
      vi.useRealTimers();
    }
    const { card } = mount({ entry: POSTERED });
    fireEvent.error(card.querySelector('img.card__poster') as HTMLImageElement);
    expect(card.querySelector('img.card__poster')).toBeNull();
    expect(card.getAttribute('data-poster')).toBeNull();
    expect(within(card).getByText('Loading the game'), 'no picture: the loading sticker is back').toBeDefined();
  });

  it('a clip game plays a muted looping inline video while active and keeps the host held until Play; the first play frame swaps them', () => {
    const { card, iframe, posted, ready, fromGame, phase } = mount({ entry: CLIPPED });
    expect(card.getAttribute('data-preview')).toBe('clip');
    const clip = video(card);
    if (!clip) throw new Error('no clip video');
    // Step 22: two sources, MP4 first; the clip's own still is its poster (the card's poster stays the img under it).
    const sources = [...clip.querySelectorAll('source')].map((el) => [el.getAttribute('src'), el.getAttribute('type')]);
    expect(sources).toEqual([
      [expect.stringContaining('/catalog/assets/dune-dash/preview.mp4'), 'video/mp4; codecs="avc1.4D401F"'],
      [expect.stringContaining('/catalog/assets/dune-dash/preview.webm'), 'video/webm; codecs="vp9"'],
    ]);
    expect(clip.hasAttribute('src'), 'the sources choose, not a src').toBe(false);
    expect(clip.getAttribute('poster')).toContain('/catalog/assets/dune-dash/preview.webp');
    expect(clip.muted).toBe(true);
    expect(clip.loop).toBe(true);
    expect(clip.playsInline).toBe(true);
    expect(clip.getAttribute('preload')).toBe('metadata');
    expect(clip.getAttribute('aria-hidden')).toBe('true');
    expect(clip.hidden).toBe(false);
    expect(card.getAttribute('data-clip')).toBe('playing');
    const clipPlays = () => play.mock.contexts.filter((el) => el === clip).length;
    expect(clipPlays()).toBe(1);
    // 2026-12-22: the clip has no sound of its own, so a song starts with it, and its sound button is there.
    expect(play.mock.contexts.map((el) => (el as HTMLElement).tagName).sort()).toEqual(['AUDIO', 'VIDEO']);
    expect(within(card).getByTestId('preview-sound').getAttribute('aria-pressed')).toBe('true');
    expect(card.querySelector('img.card__poster')).not.toBeNull();
    expect(within(card).queryByText('Loading the game')).toBeNull();

    // The host loads and says ready, but is held: no mode goes out, the game loop is not running.
    expect(iframe).not.toBeNull();
    expect(card.querySelector('[data-testid="game-host"]')?.getAttribute('data-held')).toBe('true');
    ready();
    expect(posted, 'a clip game is told nothing until Play').toEqual([]);
    expect(phase()).toBe('preview');
    expect(card.querySelector('[data-testid="game-host"]')?.getAttribute('data-state')).toBe('ready');
    expect(card.getAttribute('data-revealed')).toBeNull();

    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
    expect(phase()).toBe('playing');
    expect(clip.hidden, 'the clip covers the gap until the game has drawn').toBe(false);
    // 2026-12-22: the song under the silent clip (one <audio>) stops at Play; the clip itself runs on.
    const clipPauses = () => pause.mock.contexts.filter((el) => el === clip).length;
    expect(pause.mock.contexts.map((el) => (el as HTMLElement).tagName)).toEqual(['AUDIO']);
    expect(clipPauses()).toBe(0);
    firstFrame(fromGame, 'play');
    expect(card.getAttribute('data-revealed')).toBe('true');
    expect(clip.hidden).toBe(true);
    expect(card.getAttribute('data-clip')).toBe('paused');
    expect(clipPauses()).toBe(1);
    fromGame({ type: 'sap:over', score: 4, seconds: 2 });
    expect(phase()).toBe('over');
    expect(clip.hidden, 'the result shows over the game, not over the clip').toBe(true);
    expect(clipPlays()).toBe(1);
    expect(play, 'no song over a game that ran').toHaveBeenCalledTimes(2);
  });

  it('a clip with the game’s own sound (clipSound) plays it and no song; its button turns it off, and Play silences it', () => {
    const { card, ready } = mount({ entry: { ...CLIPPED, clipSound: true } });
    const clip = video(card);
    if (!clip) throw new Error('no clip video');
    expect(play.mock.contexts.map((el) => (el as HTMLElement).tagName), 'the clip alone: no song').toEqual(['VIDEO']);
    expect(clip.muted, 'sound is on by default').toBe(false);
    const button = within(card).getByTestId('preview-sound');
    act(() => button.click());
    expect(clip.muted).toBe(true);
    act(() => button.click());
    expect(clip.muted).toBe(false);
    ready();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(clip.hidden, 'the clip still covers the gap').toBe(false);
    expect(clip.muted, 'quiet once Play was pressed: the game has the sound').toBe(true);
  });

  it('never autoplays a warm card’s clip, starts it on activation and pauses it when the card leaves', () => {
    const { card, rerender } = mount({ entry: CLIPPED, active: false, warm: true });
    const clip = video(card);
    if (!clip) throw new Error('the warm card mounts its clip for the metadata');
    expect(clip.hidden).toBe(true);
    expect(clip.getAttribute('preload')).toBe('metadata');
    expect(play).not.toHaveBeenCalled();
    expect(card.getAttribute('data-clip')).toBe('paused');

    rerender(<GameCard entry={CLIPPED} gamesOrigin={GAMES} previewEnv={MOVING} active warm={false} />);
    expect(video(card)).toBe(clip);
    expect(clip.hidden).toBe(false);
    const clipPlays = () => play.mock.contexts.filter((el) => el === clip).length;
    expect(clipPlays()).toBe(1);
    expect(card.getAttribute('data-clip')).toBe('playing');

    rerender(<GameCard entry={CLIPPED} gamesOrigin={GAMES} previewEnv={MOVING} active={false} warm={false} />);
    expect(pause).toHaveBeenCalled();
    expect(video(card), 'neither active nor warm: no video at all').toBeNull();
    expect(card.querySelector('img.card__poster'), 'the poster stays for the swipe back').not.toBeNull();
    expect(clipPlays()).toBe(1);
  });

  it('keeps a clip game still under reduced motion or data saver: the poster and the Play pill, no video, the host held until Play', () => {
    for (const previewEnv of [{ reducedMotion: true, saveData: false }, { reducedMotion: false, saveData: true }]) {
      const { card, posted, ready, phase, unmount } = mount({ entry: CLIPPED, previewEnv });
      expect(card.getAttribute('data-preview')).toBe('poster');
      expect(video(card)).toBeNull();
      expect(card.getAttribute('data-clip')).toBeNull();
      expect(card.querySelector('img.card__poster')).not.toBeNull();
      expect(within(card).getByRole('button', { name: 'Play' })).toBeDefined();
      expect(card.querySelector('[data-testid="game-host"]')?.getAttribute('data-held')).toBe('true');
      ready();
      expect(posted).toEqual([]);
      expect(phase()).toBe('preview');
      act(() => within(card).getByRole('button', { name: 'Play' }).click());
      expect(posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
      expect(phase()).toBe('playing');
      unmount();
    }
    expect(play).not.toHaveBeenCalled();
  });

  it('falls back to the live preview when no source can load, to the poster when the play is refused, and to nothing when a pause merely interrupted it', async () => {
    // The MP4 fails: the browser goes on to the WebM; nothing changes.
    const partly = mount({ entry: CLIPPED });
    fireEvent.error(video(partly.card)!.querySelectorAll('source')[0]!);
    expect(partly.card.getAttribute('data-preview')).toBe('clip');
    partly.unmount();

    // The last source fails too: the live engine preview takes over (the board's fallback for a missing clip).
    const broken = mount({ entry: CLIPPED });
    fireEvent.error(video(broken.card)!.querySelectorAll('source')[1]!);
    expect(broken.card.getAttribute('data-preview')).toBe('live');
    expect(video(broken.card)).toBeNull();
    expect(broken.card.querySelector('img.card__poster')).not.toBeNull();
    expect(broken.card.querySelector('[data-testid="game-host"]')?.getAttribute('data-held')).toBeNull();
    broken.ready();
    expect(broken.posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    broken.unmount();

    // A media error (an undecodable file) likewise.
    const undecodable = mount({ entry: CLIPPED });
    fireEvent.error(video(undecodable.card)!);
    expect(undecodable.card.getAttribute('data-preview')).toBe('live');
    undecodable.unmount();

    play.mockImplementationOnce(() => Promise.reject(Object.assign(new Error('interrupted'), { name: 'AbortError' })));
    const interrupted = mount({ entry: CLIPPED });
    await act(async () => void (await Promise.resolve()));
    expect(interrupted.card.getAttribute('data-preview')).toBe('clip');
    interrupted.unmount();

    // Refused with sound and refused muted too (2026-12-22: refused with sound alone, it plays muted).
    play.mockImplementation(() => Promise.reject(Object.assign(new Error('no autoplay'), { name: 'NotAllowedError' })));
    const refused = mount({ entry: CLIPPED });
    await act(async () => void (await new Promise((done) => setTimeout(done, 0))));
    play.mockImplementation(() => Promise.resolve());
    expect(refused.card.getAttribute('data-preview')).toBe('poster');
    expect(video(refused.card)).toBeNull();
    expect(refused.card.querySelector('[data-testid="game-host"]')?.getAttribute('data-held'), 'still held: the device declined motion').toBe('true');
    refused.unmount();

    play.mockImplementationOnce(() => Promise.reject(Object.assign(new Error('no supported sources'), { name: 'NotSupportedError' })));
    const unsupported = mount({ entry: CLIPPED });
    await act(async () => void (await Promise.resolve()));
    expect(unsupported.card.getAttribute('data-preview'), 'nothing it can play: the live preview').toBe('live');
  });

  it('shows the game’s own picture where the clip may not play, and the drawn poster only when that picture does not come', () => {
    const { card } = mount({ entry: CLIPPED, previewEnv: { ...MOVING, reducedMotion: true } });
    const picture = () => card.querySelector('img.card__poster') as HTMLImageElement | null;
    expect(card.getAttribute('data-preview')).toBe('poster');
    expect(picture()?.getAttribute('src')).toContain('/catalog/assets/dune-dash/preview.webp');
    fireEvent.error(picture()!);
    expect(picture()?.getAttribute('src')).toContain('/catalog/assets/dune-dash/poster.svg');
    fireEvent.error(picture()!);
    expect(picture()).toBeNull();
  });

  it('plays a step 12 entry’s one clip and previews every card live when the clips are off', () => {
    const one = mount({ entry: ONE_CLIP });
    expect([...video(one.card)!.querySelectorAll('source')].map((el) => el.getAttribute('type'))).toEqual(['video/webm; codecs="vp9"']);
    expect(video(one.card)!.getAttribute('poster'), 'no still: the poster').toContain('/catalog/assets/dune-dash/poster.svg');
    one.unmount();
    const off = mount({ entry: CLIPPED, previewEnv: { ...MOVING, clips: false } });
    expect(off.card.getAttribute('data-preview')).toBe('live');
    expect(video(off.card)).toBeNull();
    off.ready();
    expect(off.posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
  });

  it('records how much of the preview was watched: on leaving, or when Play ends it', () => {
    let t = 50_000;
    const perf = createPerf({ now: () => t, timeline: null });
    const { rerender, unmount } = mount({ entry: CLIPPED, perf });
    t += 3500;
    rerender(<GameCard entry={CLIPPED} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} active={false} />);
    expect(perf.last('preview-watch')).toMatchObject({ gameId: 'dune-dash', ms: 3500, watch: { kind: 'clip', seconds: 7, ratio: 0.5, skipped: false, ended: 'left' } });
    rerender(<GameCard entry={CLIPPED} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} active />);
    t += 200;
    rerender(<GameCard entry={CLIPPED} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} active={false} />);
    expect(perf.last('preview-watch')).toMatchObject({ ms: 200, watch: { skipped: true, ended: 'left' } });
    expect(perf.samples().filter((s) => s.metric === 'preview-watch')).toHaveLength(2);
    unmount();

    const live = mount({ entry: POSTERED, perf });
    live.ready();
    t += 1500;
    act(() => within(live.card).getByRole('button', { name: 'Play' }).click());
    expect(perf.last('preview-watch')).toMatchObject({ gameId: 'neon-metronome', ms: 1500, watch: { kind: 'live', seconds: 10, ratio: 0.15, skipped: false, ended: 'play' } });
    live.fromGame({ type: 'sap:over', score: 1, seconds: 1 });
    act(() => within(live.card).getByRole('button', { name: 'Play again' }).click());
    live.rerender(<GameCard entry={POSTERED} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} active={false} />);
    expect(perf.samples().filter((s) => s.metric === 'preview-watch'), 'one sample per visit, ended once').toHaveLength(3);
  });
});

describe('GameCard: leaving a game (step 13)', () => {
  const PAUSE = { type: 'sap:pause' };
  const RESUME = { type: 'sap:resume' };
  const host = (card: HTMLElement) => card.querySelector('[data-testid="game-host"]');
  /** The card active and ready, its game in play mode and drawn. */
  const playing = (props: Partial<GameCardProps> = {}) => {
    const utils = mount(props);
    utils.ready();
    act(() => within(utils.card).getByRole('button', { name: 'Play' }).click());
    utils.fromGame(FIRST_FRAME);
    expect(utils.phase()).toBe('playing');
    return utils;
  };
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('holds the game still while the feed peeks (paused) and lets it go on when the peek ends; the card stays in play', () => {
    const onStatus = vi.fn<(status: CardStatus) => void>();
    const { card, posted, phase, chrome, rerender } = playing({ onStatus });
    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} onStatus={onStatus} paused />);
    expect(posted.at(-1)).toEqual(PAUSE);
    expect(host(card)?.getAttribute('data-state')).toBe('paused');
    expect(phase(), 'a peek is not an exit: the chrome stays out of the way').toBe('playing');
    expect(chrome.hasAttribute('inert')).toBe(true);
    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} onStatus={onStatus} paused={false} />);
    expect(posted.at(-1)).toEqual(RESUME);
    expect(host(card)?.getAttribute('data-state')).toBe('playing');
    expect(onStatus).toHaveBeenLastCalledWith({ phase: 'playing', handleMode: false });
  });

  it('keeps its host paused for the grace when it leaves mid-run, with the cue over the dimmed game, and resumes the same frame on a return within it', () => {
    const onStatus = vi.fn<(status: CardStatus) => void>();
    const { card, iframe, posted, phase, chrome, rerender } = playing({ onStatus });
    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} onStatus={onStatus} active={false} />);
    expect(document.querySelector('iframe'), 'the host stays').toBe(iframe);
    expect(posted.at(-1)).toEqual(PAUSE);
    expect(host(card)?.getAttribute('data-state')).toBe('paused');
    expect(host(card)?.getAttribute('data-held'), 'paused, not held').toBeNull();
    expect(phase()).toBe('paused');
    expect(card.getAttribute('data-grace')).toBe('true');
    expect(card.getAttribute('data-warm')).toBeNull();
    expect(within(card).getByTestId('dim').textContent).toBe(PAUSED_CUE);
    expect(chrome.hasAttribute('inert'), 'the chrome is out of the way in the grace').toBe(true);
    expect(within(card).queryByTestId('score')).toBeNull();
    expect(onStatus).toHaveBeenLastCalledWith({ phase: 'paused', handleMode: false });

    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} onStatus={onStatus} active />);
    expect(document.querySelector('iframe')).toBe(iframe);
    expect(posted.at(-1)).toEqual(RESUME);
    expect(host(card)?.getAttribute('data-state')).toBe('playing');
    expect(phase()).toBe('playing');
    expect(card.getAttribute('data-grace')).toBeNull();
    expect(within(card).queryByTestId('dim')).toBeNull();
    expect(posted.filter((m) => (m as { type: string }).type === 'sap:mode'), 'no restart: the run that began on Play goes on').toEqual([
      { type: 'sap:mode', mode: 'preview' },
      { type: 'sap:mode', mode: 'play' },
    ]);
  });

  it('resets after the grace: the host is gone (or held afresh when the card is the next one), the card back in preview with Play', () => {
    vi.useFakeTimers();
    try {
      const gone = playing();
      gone.rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} active={false} />);
      act(() => void vi.advanceTimersByTime(GRACE_MS - 1));
      expect(document.querySelector('iframe')).toBe(gone.iframe);
      expect(gone.phase()).toBe('paused');
      act(() => void vi.advanceTimersByTime(1));
      expect(document.querySelector('iframe'), 'neither active nor warm: no host').toBeNull();
      expect(gone.phase()).toBe('preview');
      expect(gone.card.getAttribute('data-grace')).toBeNull();
      expect(within(gone.card).getByRole('button', { name: 'Play' })).toBeDefined();
      gone.unmount();

      const next = playing({ warm: true });
      next.rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} active={false} warm />);
      expect(document.querySelector('iframe'), 'in the grace the run is kept, even as the next card').toBe(next.iframe);
      expect(host(next.card)?.getAttribute('data-held')).toBeNull();
      act(() => void vi.advanceTimersByTime(GRACE_MS));
      const fresh = document.querySelector('iframe');
      expect(fresh, 'after the grace: a fresh held frame').not.toBe(next.iframe);
      expect(fresh).not.toBeNull();
      expect(host(next.card)?.getAttribute('data-held')).toBe('true');
      expect(next.card.getAttribute('data-warm')).toBe('true');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a card that leaves in preview or over has no grace: it resets at once', () => {
    const over = playing();
    over.fromGame({ type: 'sap:over', score: 2, seconds: 1 });
    over.rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} active={false} />);
    expect(document.querySelector('iframe')).toBeNull();
    expect(over.phase()).toBe('preview');
    over.unmount();
    const preview = mount();
    preview.ready();
    preview.rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} active={false} />);
    expect(document.querySelector('iframe')).toBeNull();
    expect(preview.posted.some((m) => (m as { type: string }).type === 'sap:pause')).toBe(false);
  });

  it('Escape leaves the game: paused under the dim, the chrome back with Resume, which goes on with the same run', () => {
    const { card, posted, phase, chrome, unmount } = playing();
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    expect(phase()).toBe('paused');
    expect(posted.at(-1)).toEqual(PAUSE);
    expect(chrome.hasAttribute('inert')).toBe(false);
    expect(card.classList.contains('card--paused')).toBe(true);
    expect(within(card).getByTestId('dim').textContent, 'no swipe-back cue on screen').toBe('');
    expect(within(card).queryByRole('button', { name: 'Play' })).toBeNull();
    act(() => within(card).getByRole('button', { name: 'Resume' }).click());
    expect(posted.at(-1)).toEqual(RESUME);
    expect(phase()).toBe('playing');
    expect(chrome.hasAttribute('inert')).toBe(true);
    unmount();
    // Escape in preview is nothing to the card.
    const idle = mount();
    idle.ready();
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    expect(idle.phase()).toBe('preview');
    expect(idle.posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
  });

  it('runs in handle mode when the game asks for vertical input: the Skip button (no next card here) stops the game in place, the hint shows once per session', () => {
    vi.useFakeTimers();
    try {
      const onStatus = vi.fn<(status: CardStatus) => void>();
      const { card, posted, phase, fromGame } = mount({ onStatus });
      expect(card.getAttribute('data-handle')).toBeNull();
      fromGame({ type: 'sap:ready', needsVerticalInput: true });
      expect(card.getAttribute('data-handle')).toBe('true');
      expect(onStatus).toHaveBeenLastCalledWith({ phase: 'preview', handleMode: true });
      expect(within(card).queryByRole('button', { name: HANDLE_LABEL }), 'no handle before play').toBeNull();
      expect(handleHintSeen()).toBe(false);

      act(() => within(card).getByRole('button', { name: 'Play' }).click());
      expect(phase()).toBe('playing');
      expect(onStatus, 'still opening: the feed is free').toHaveBeenLastCalledWith({ phase: 'playing', handleMode: false, loading: true });
      expect(handleHintSeen()).toBe(false);
      fromGame({ type: 'sap:event', name: 'first-frame', data: { mode: 'play' } });
      expect(onStatus).toHaveBeenLastCalledWith({ phase: 'playing', handleMode: true });
      const handle = within(card).getByRole('button', { name: HANDLE_LABEL });
      expect(handle.className).toBe('card__handle');
      expect(handle.textContent).toBe(HANDLE_WORD);
      expect(handle.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
      const hint = within(card).getByRole('status');
      expect(hint.textContent).toBe(HANDLE_HINT);
      expect(handleHintSeen()).toBe(true);
      expect(window.sessionStorage.getItem(HINT_SESSION_KEY)).toBe('1');
      act(() => void vi.advanceTimersByTime(HINT_MS));
      expect(within(card).queryByTestId('handle-hint'), 'the hint goes on its own').toBeNull();

      // A tap on Skip with no next card stops in place: paused, the chrome back, the button gone.
      act(() => handle.click());
      expect(phase()).toBe('paused');
      expect(posted.at(-1)).toEqual(PAUSE);
      expect(within(card).queryByRole('button', { name: HANDLE_LABEL })).toBeNull();
      expect(onStatus).toHaveBeenLastCalledWith({ phase: 'paused', handleMode: true });

      // Resume: the button is back, the hint is not (once per session).
      act(() => within(card).getByRole('button', { name: 'Resume' }).click());
      expect(posted.at(-1)).toEqual(RESUME);
      expect(phase()).toBe('playing');
      expect(within(card).queryByTestId('handle-hint')).toBeNull();
      expect(within(card).getByRole('button', { name: HANDLE_LABEL })).toBeDefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('knows handle mode from the catalog entry before the game loads, and keeps it for the run whatever ready says', () => {
    const { card, ready, phase, unmount } = mount({ entry: { ...ENTRY, handleMode: true } });
    expect(card.getAttribute('data-handle')).toBe('true');
    ready(); // the stand-in's player still says false
    expect(card.getAttribute('data-handle')).toBe('true');
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(phase()).toBe('playing');
    expect(within(card).getByRole('button', { name: HANDLE_LABEL })).toBeDefined();
    unmount();
    // A plain game shows no handle and no hint while playing.
    const plain = playing();
    expect(within(plain.card).queryByRole('button', { name: HANDLE_LABEL })).toBeNull();
    expect(within(plain.card).queryByTestId('handle-hint')).toBeNull();
  });
});

describe('GameCard: the landing rule and the play signals (step 14)', () => {
  const PAUSE = { type: 'sap:pause' };
  const RESUME = { type: 'sap:resume' };
  const RESTART = { type: 'sap:restart' };
  let t: number;
  let perf: ReturnType<typeof createPerf>;
  const exits = () => perf.samples().filter((s) => s.metric === 'play-exit');
  const starts = () => perf.samples().filter((s) => s.metric === 'play-start');
  const types = (posted: unknown[]) => posted.map((m) => (m as { type: string }).type);
  beforeEach(() => {
    t = 50_000;
    perf = createPerf({ now: () => t, timeline: null });
    window.sessionStorage.clear();
  });
  /** The card active and ready, its game in play mode and drawn, the ring listening. */
  const playing = (props: Partial<GameCardProps> = {}) => {
    const utils = mount({ perf, ...props });
    utils.ready();
    act(() => within(utils.card).getByRole('button', { name: 'Play' }).click());
    utils.fromGame(FIRST_FRAME);
    expect(utils.phase()).toBe('playing');
    return utils;
  };
  const escape = () => act(() => void fireEvent.keyDown(window, { key: 'Escape' }));

  it('Escape stops the game in place under the Paused sticker (Resume, Play again, Next); Resume writes nothing; a second Escape pages on and closes the run as next, once', () => {
    const onNext = vi.fn();
    const { card, posted, phase, chrome } = playing({ onNext });
    expect(starts()).toHaveLength(1);
    expect(perf.last('play-start')).toMatchObject({ gameId: 'neon-metronome', ms: 0 });
    t += 1500;
    escape();
    expect(phase()).toBe('paused');
    expect(posted.at(-1)).toEqual(PAUSE);
    expect(chrome.hasAttribute('inert')).toBe(false);
    const sticker = within(card).getByTestId('paused');
    expect(sticker.getAttribute('role')).toBe('status');
    expect(within(sticker).getByRole('heading', { level: 3, name: 'Paused' })).toBeDefined();
    expect(sticker.textContent).toContain('0 points so far');
    const resume = within(sticker).getByRole('button', { name: 'Resume' });
    expect(resume.className.split(' ')).toEqual(expect.arrayContaining(['btn--primary', 'card__play']));
    expect(within(sticker).getByRole('button', { name: 'Play again' }).className).toContain('btn--ghost');
    expect(within(sticker).getByRole('button', { name: 'Next' }).hasAttribute('aria-disabled')).toBe(false);
    expect(card.querySelectorAll('.btn--primary'), 'one pink fill').toHaveLength(1);
    expect(within(card).queryByRole('button', { name: 'Play' })).toBeNull();
    expect(exits(), 'stopped, not left: nothing written yet').toHaveLength(0);

    t += 4000; // paused: not play
    act(() => resume.click());
    expect(phase()).toBe('playing');
    expect(posted.at(-1)).toEqual(RESUME);
    expect(exits()).toHaveLength(0);
    expect(starts(), 'the same session goes on').toHaveLength(1);

    t += 500;
    escape();
    expect(phase()).toBe('paused');
    escape();
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(exits()).toHaveLength(1);
    expect(perf.last('play-exit')).toMatchObject({ gameId: 'neon-metronome', ms: 2000, exit: { reason: 'next', secondsPlayed: 2, exitSecond: 2, swipeOutUnder5s: true, heldPast20s: false, replayed: false } });
    expect(within(card).queryByTestId('paused'), 'the run is dropped at once: no grace').toBeNull();
    expect(phase(), 'a fresh host').toBe('loading');
    expect(within(card).getByRole('button', { name: 'Play' })).toBeDefined();
  });

  it('without a feed, the Paused sticker’s Next is a placeholder and a second Escape stays', () => {
    const { card, phase } = playing();
    escape();
    expect(within(card).getByTestId('paused').querySelector('[aria-disabled="true"]')?.textContent).toBe('Next');
    escape();
    expect(phase()).toBe('paused');
    expect(exits()).toHaveLength(0);
  });

  it('a drag game stopped in place (Skip with no next card; Escape): Play again on the sticker closes the stopped run as handle (replayed, no strong no) and opens a new one with replay; Next closes as next', () => {
    const onNext = vi.fn();
    const { card, posted, phase, rerender } = playing({ entry: { ...ENTRY, handleMode: true } });
    t += 700;
    act(() => within(card).getByRole('button', { name: HANDLE_LABEL }).click());
    expect(phase()).toBe('paused');
    expect(exits()).toHaveLength(0);
    t += 3000;
    act(() => within(card).getByRole('button', { name: 'Play again' }).click());
    expect(perf.last('play-exit')).toMatchObject({ exit: { reason: 'handle', secondsPlayed: 0.7, exitSecond: 0, swipeOutUnder5s: false, replayed: true } });
    expect(perf.last('replay')).toMatchObject({ metric: 'replay', gameId: 'neon-metronome' });
    expect(starts()).toHaveLength(2);
    expect(phase()).toBe('playing');
    expect(types(posted).slice(-2), 'the pause is lifted, then the run restarts').toEqual(['sap:resume', 'sap:restart']);
    expect(posted.at(-1)).toEqual(RESTART);

    // In the feed (a next card): Escape stops in place, and Next on the sticker pages on.
    rerender(<GameCard entry={{ ...ENTRY, handleMode: true }} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} onNext={onNext} />);
    t += 300;
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    expect(phase()).toBe('paused');
    expect(onNext).not.toHaveBeenCalled();
    act(() => within(card).getByTestId('paused').querySelector<HTMLButtonElement>('.btn--ghost:last-child')!.click());
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(exits()).toHaveLength(2);
    expect(perf.last('play-exit')).toMatchObject({ exit: { reason: 'next', secondsPlayed: 0.3, swipeOutUnder5s: true } });
  });

  it('the Skip button of a drag game moves on like a swipe: a tap is the feed’s next card; the run left closes as handle when the grace runs out, a return within it goes on', () => {
    vi.useFakeTimers();
    try {
      const HANDLED = { ...ENTRY, handleMode: true };
      const onNext = vi.fn();
      const tab = (card: HTMLElement) => within(card).getByRole('button', { name: HANDLE_LABEL });

      const gone = playing({ entry: HANDLED, onNext });
      expect(tab(gone.card).textContent, 'the button says what it is for').toBe(HANDLE_WORD);
      t += 3000;
      // A tap: the feed's next; the game is in play until the feed takes the card away.
      act(() => tab(gone.card).click());
      expect(onNext).toHaveBeenCalledTimes(1);
      expect(gone.phase()).toBe('playing');
      expect(exits()).toHaveLength(0);
      gone.rerender(<GameCard entry={HANDLED} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} onNext={onNext} active={false} />);
      expect(gone.card.getAttribute('data-grace'), 'left like a swipe: the grace').toBe('true');
      t += GRACE_MS;
      act(() => void vi.advanceTimersByTime(GRACE_MS));
      expect(perf.last('play-exit')).toMatchObject({ exit: { reason: 'handle', secondsPlayed: 3 } });
      gone.unmount();

      // A return within the grace forgives the move; the run closes as what ends it.
      const back = playing({ entry: HANDLED, onNext });
      t += 1000;
      act(() => tab(back.card).click());
      expect(onNext).toHaveBeenCalledTimes(2);
      back.rerender(<GameCard entry={HANDLED} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} onNext={onNext} active={false} />);
      t += 2000; // in the grace: paused
      back.rerender(<GameCard entry={HANDLED} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} onNext={onNext} active />);
      expect(back.phase()).toBe('playing');
      expect(exits(), 'the move was forgiven').toHaveLength(1);
      t += 1000;
      back.fromGame({ type: 'sap:over', score: 4, seconds: 2 });
      expect(exits()).toHaveLength(2);
      expect(perf.last('play-exit')).toMatchObject({ exit: { reason: 'over', score: 4, secondsPlayed: 2 } });
    } finally {
      vi.useRealTimers();
    }
  });

  it('a swipe away mid-run closes the run as swipe only when the grace runs out; a swipe back writes nothing and the run goes on, its clock skipping every pause, to one exit at game over', () => {
    vi.useFakeTimers();
    try {
      const gone = playing();
      t += 3000;
      gone.rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} active={false} />);
      expect(gone.card.getAttribute('data-grace')).toBe('true');
      expect(exits(), 'the grace may still be reversed').toHaveLength(0);
      t += GRACE_MS;
      act(() => void vi.advanceTimersByTime(GRACE_MS - 1));
      expect(exits()).toHaveLength(0);
      act(() => void vi.advanceTimersByTime(1));
      expect(perf.last('play-exit')).toMatchObject({ exit: { reason: 'swipe', secondsPlayed: 3, exitSecond: 3, swipeOutUnder5s: true, heldPast20s: false } });
      gone.unmount();

      const back = playing();
      t += 1000;
      back.rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} active={false} />);
      t += 2000; // in the grace: paused
      back.rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} active />);
      expect(back.phase()).toBe('playing');
      expect(exits(), 'the swipe was forgiven').toHaveLength(1);
      t += 1000;
      back.rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} active paused />); // the peek
      t += 5000;
      back.rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} perf={perf} active paused={false} />);
      t += 18_000;
      back.fromGame({ type: 'sap:over', score: 9, seconds: 20 });
      expect(exits()).toHaveLength(2);
      expect(perf.last('play-exit')).toMatchObject({ exit: { reason: 'over', score: 9, secondsPlayed: 20, exitSecond: 20, heldPast20s: true, swipeOutUnder5s: false, replayed: false } });
      act(() => void vi.advanceTimersByTime(GRACE_MS * 2));
      expect(exits(), 'nothing else closes it').toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('game over closes the run once with the score; Play again on the result writes replay and a new play-start, and the next run closes on its own', () => {
    const { card, posted, phase, fromGame } = playing();
    t += 2000;
    fromGame({ type: 'sap:over', score: 5, seconds: 2 });
    expect(perf.last('play-exit')).toMatchObject({ exit: { reason: 'over', score: 5, secondsPlayed: 2 } });
    act(() => within(card).getByRole('button', { name: 'Play again' }).click());
    expect(perf.last('replay')).toMatchObject({ gameId: 'neon-metronome' });
    expect(starts()).toHaveLength(2);
    expect(posted.at(-1)).toEqual(RESTART);
    expect(phase()).toBe('playing');
    t += 1000;
    fromGame({ type: 'sap:over', score: 6, seconds: 1 });
    expect(exits()).toHaveLength(2);
    expect(perf.last('play-exit')).toMatchObject({ exit: { reason: 'over', score: 6, secondsPlayed: 1 } });
  });

  it('a card that leaves the DOM closes an open run: as swipe while running, by its route when stopped in place', () => {
    const running = playing();
    t += 1000;
    running.unmount();
    expect(perf.last('play-exit')).toMatchObject({ exit: { reason: 'swipe', secondsPlayed: 1 } });
    const stopped = playing();
    t += 600;
    escape();
    t += 2000;
    stopped.unmount();
    expect(exits()).toHaveLength(2);
    expect(perf.last('play-exit')).toMatchObject({ exit: { reason: 'escape', secondsPlayed: 0.6, swipeOutUnder5s: true } });
    const idle = mount({ perf });
    idle.ready();
    idle.unmount();
    expect(exits(), 'a preview is no session').toHaveLength(2);
  });

  it('standalone (step 18, the grid’s player): Escape goes back in every phase, the stickers offer no Next, a run left open closes as back', () => {
    const onBack = vi.fn();
    // In preview: Escape goes back, nothing to close.
    const preview = mount({ perf, onBack });
    preview.ready();
    expect(preview.card.classList.contains('card--standalone')).toBe(true);
    escape();
    expect(onBack).toHaveBeenCalledTimes(1);
    preview.unmount();
    expect(exits()).toHaveLength(0);

    // Playing: Escape goes back (no stop in place); the player closes the card and the run closes as back.
    const running = playing({ onBack });
    t += 3200;
    escape();
    expect(onBack).toHaveBeenCalledTimes(2);
    expect(running.phase(), 'not stopped in place: the grid closes the card').toBe('playing');
    running.unmount();
    expect(perf.last('play-exit')).toMatchObject({ gameId: 'neon-metronome', exit: { reason: 'back', secondsPlayed: 3.2, exitSecond: 3, swipeOutUnder5s: true } });

    // The result after game over: Play again (and, step 31, Challenge a friend), no Next.
    const over = playing({ onBack });
    t += 1000;
    over.fromGame({ type: 'sap:over', score: 4, seconds: 1 });
    const result = within(over.card).getByTestId('over');
    expect(within(result).getAllByRole('button').map((b) => b.textContent)).toEqual(['Play again', 'Challenge a friend']);
    over.unmount();
    expect(exits(), 'a run that ended closes once, at over').toHaveLength(2);
    expect(perf.last('play-exit')).toMatchObject({ exit: { reason: 'over' } });
  });

  it('standalone with a drag game: the pause corner, not Skip (there is no next card); the Paused sticker has Resume and Play again only; the stop keeps its route when the card goes', () => {
    const onBack = vi.fn();
    const { card, unmount } = playing({ entry: { ...ENTRY, handleMode: true }, onBack });
    t += 900;
    expect(within(card).queryByRole('button', { name: HANDLE_LABEL })).toBeNull();
    act(() => within(card).getByRole('button', { name: PAUSE_LABEL }).click());
    const sticker = within(card).getByTestId('paused');
    expect(within(sticker).getAllByRole('button').map((b) => b.textContent)).toEqual(['Resume', 'Play again']);
    escape();
    expect(onBack, 'Escape on the sticker goes back too').toHaveBeenCalledTimes(1);
    unmount();
    expect(perf.last('play-exit')).toMatchObject({ exit: { reason: 'handle', secondsPlayed: 0.9 } });
  });

  it('relays the frame’s finger reports to the feed and clears them when the frame goes', () => {
    const onFinger = vi.fn<(down: boolean) => void>();
    const { fromGame, rerender } = mount({ onFinger });
    fromGame({ type: 'sap:event', name: 'finger', data: { down: true } });
    expect(onFinger).toHaveBeenLastCalledWith(true);
    fromGame({ type: 'sap:event', name: 'finger', data: { down: false } });
    expect(onFinger).toHaveBeenLastCalledWith(false);
    fromGame({ type: 'sap:event', name: 'finger', data: { down: true } });
    fromGame({ type: 'sap:event', name: 'finger' }); // no data: up
    expect(onFinger).toHaveBeenLastCalledWith(false);
    fromGame({ type: 'sap:event', name: 'finger', data: { down: true } });
    onFinger.mockClear();
    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} onFinger={onFinger} active={false} />);
    expect(document.querySelector('iframe')).toBeNull();
    expect(onFinger, 'the frame went: its finger with it').toHaveBeenCalledWith(false);
  });
});

describe('GameCard: the play history and New best (step 30)', () => {
  function recorded(props: Partial<GameCardProps> = {}) {
    let t = 1_700_000_000_000;
    const perf = createPerf({ now: () => t, timeline: null, timers: { set: () => 0, clear: () => {} } });
    const events = testTracker({ now: () => t });
    const history = createHistoryStore({ storage: null, owner: () => 'guest-1', now: () => t });
    const utils = mount({ perf, events, history, ...props });
    const playOn = (label: 'Play' | 'Play again') => {
      act(() => within(utils.card).getByRole('button', { name: label }).click());
      utils.fromGame(FIRST_FRAME);
    };
    return { ...utils, perf, events, history, playOn, tick: (ms: number) => void (t += ms) };
  }

  it('records every run (plays, time, the best) and says New best only when a run beats an earlier best: never on the first score', () => {
    const { card, ready, fromGame, history, events, playOn, tick } = recorded();
    ready();
    playOn('Play');
    fromGame({ type: 'sap:score', score: 3 });
    tick(4000);
    fromGame({ type: 'sap:over', score: 3, seconds: 4 });
    expect(within(card).getByTestId('over').textContent).toContain('3 points');
    expect(within(card).queryByTestId('new-best'), 'the game’s first score is not a new best').toBeNull();
    expect(history.get(ENTRY.id)).toMatchObject({ plays: 1, seconds: 4, best: { score: 3, held: false } });
    expect(named(events.recent(), 'best')).toEqual([]);

    playOn('Play again');
    tick(25_000);
    fromGame({ type: 'sap:over', score: 5, seconds: 25 });
    const tag = within(within(card).getByTestId('over')).getByTestId('new-best');
    expect(tag.textContent).toBe(NEW_BEST);
    expect(tag.classList.contains('tag'), 'a lime tag: the score stays the one figure').toBe(true);
    expect(named(events.recent(), 'best').map((e) => [e.game, e.template, e.data])).toEqual([[ENTRY.id, 'tap-timing', { score: 5, prev: 3 }]]);
    expect(history.get(ENTRY.id)).toMatchObject({ plays: 2, seconds: 29, best: { score: 5, held: true } });

    playOn('Play again');
    expect(within(card).queryByTestId('new-best'), 'gone with the result').toBeNull();
    tick(2000);
    fromGame({ type: 'sap:over', score: 4, seconds: 2 });
    expect(within(card).queryByTestId('new-best')).toBeNull();
    expect(named(events.recent(), 'best')).toHaveLength(1);
    expect(history.get(ENTRY.id)).toMatchObject({ plays: 3, best: { score: 5 } });
  });

  it('a run stopped in place and dropped by Next keeps its last sap:score as the best; the best event follows its play-exit', () => {
    const onNext = vi.fn();
    const { card, ready, fromGame, history, events, playOn, tick } = recorded({ onNext });
    history.started(ENTRY.id);
    history.ended(ENTRY.id, { seconds: 1, score: 2, held: false });
    ready();
    playOn('Play');
    fromGame({ type: 'sap:score', score: 7 });
    tick(3000);
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    act(() => within(within(card).getByTestId('paused')).getByRole('button', { name: 'Next' }).click());
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(history.get(ENTRY.id)).toMatchObject({ plays: 2, seconds: 4, best: { score: 7 } });
    const names = events.recent().map((e) => e.name);
    expect(names.indexOf('best')).toBeGreaterThan(names.indexOf('play-exit'));
    expect(named(events.recent(), 'best')[0]?.data).toEqual({ score: 7, prev: 2 });
  });

  it('a preview is not a run: its demo scores never reach the history', () => {
    const { ready, fromGame, history } = recorded();
    ready();
    fromGame({ type: 'sap:score', score: 40 });
    fromGame({ type: 'sap:over', score: 40, seconds: 9 });
    expect(history.list()).toEqual([]);
  });
});

describe('GameCard: report, sound and play state for the app (step 32)', () => {
  it('Report under the rail’s More opens the app’s report sheet for this game (a real button once the app provides it; two taps since v2.0 step 24)', () => {
    const opened: CatalogEntry[] = [];
    render(
      <ReportContext.Provider value={(entry) => void opened.push(entry)}>
        <GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })} />
      </ReportContext.Provider>,
    );
    const rail = screen.getByRole('list', { name: 'Actions' });
    act(() => within(rail).getByRole('button', { name: 'More' }).click());
    const report = within(rail).getByRole('button', { name: 'Report' });
    expect(report.hasAttribute('aria-disabled')).toBe(false);
    expect(report.getAttribute('aria-haspopup')).toBe('dialog');
    act(() => report.click());
    expect(opened).toEqual([ENTRY]);
  });

  it('Sound off in the settings starts the game muted and reaches it mid-run when it changes', () => {
    const settings = createSettingsStore({ storage: null });
    settings.set('sound', false);
    const { card, ready, posted, phase } = mount({ settings });
    ready();
    expect(posted.slice(0, 2), 'muted before the first mode').toEqual([{ type: 'sap:sound', on: false }, { type: 'sap:mode', mode: 'preview' }]);
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(phase()).toBe('playing');
    act(() => void settings.set('sound', true));
    expect(posted.at(-1)).toEqual({ type: 'sap:sound', on: true });
    expect(phase(), 'the run goes on').toBe('playing');
  });

  it('tells the app while its run is in play, and when it stops', () => {
    const calls: Array<[string, boolean]> = [];
    const report = (game: string, on: boolean) => void calls.push([game, on]);
    const utils = render(
      <PlayingContext.Provider value={report}>
        <GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} />
      </PlayingContext.Provider>,
    );
    const card = screen.getByTestId('game-card');
    const win = (document.querySelector('iframe') as HTMLIFrameElement).contentWindow as Window;
    vi.spyOn(win, 'postMessage').mockImplementation((() => undefined) as typeof win.postMessage);
    const say = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
    say({ type: 'sap:ready', needsVerticalInput: false });
    expect(calls, 'a preview is not play').toEqual([]);
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(calls).toEqual([[ENTRY.id, true]]);
    say({ type: 'sap:over', score: 3, seconds: 4 });
    expect(calls).toEqual([
      [ENTRY.id, true],
      [ENTRY.id, false],
    ]);
    utils.unmount();
  });
});
