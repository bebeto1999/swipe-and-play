import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { GameRecord } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { createPerf } from '../perf/perf';
import { createHistoryStore } from '../profile/history';
import { CrownTag, RecordTag } from '../records/RecordTag';
import { resetAppRecords } from '../records/source';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { testTracker } from '../test/events';
import { GameCard, figureFit, figureOf } from './GameCard';

// Small and short phones, large text and long names (2026-12-28), measured in Edge at 320x568, 360x560 and 360x640 at 130 %.
// The layout itself is proved there; these keep the rules it stands on.

interface Rule {
  media: string;
  selector: string;
  body: string;
}

/** The rules of a style file, one level of @media or @supports deep. */
function rulesOf(file: string): Rule[] {
  const css = readFileSync(join(__dirname, '..', 'styles', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const read = (text: string, media: string): Rule[] => {
    const out: Rule[] = [];
    let at = 0;
    for (let open = text.indexOf('{'); open >= 0; open = text.indexOf('{', at)) {
      const head = text.slice(text.lastIndexOf(';', open) >= at ? text.lastIndexOf(';', open) + 1 : at, open).trim().replace(/\s+/g, ' ');
      let depth = 1;
      let end = open + 1;
      for (; depth > 0 && end < text.length; end += 1) depth += text[end] === '{' ? 1 : text[end] === '}' ? -1 : 0;
      const body = text.slice(open + 1, end - 1);
      if (/^@(media|supports)/.test(head)) out.push(...read(body, head));
      else out.push({ media, selector: head, body: body.replace(/\s+/g, ' ') });
      at = end;
    }
    return out;
  };
  return read(css, '');
}

const bodies = (file: string, selector: string, media = ''): string =>
  rulesOf(file)
    .filter((r) => r.media === media && r.selector.split(', ').includes(selector))
    .map((r) => r.body)
    .join(' ');

const LONG = 'wwmm_wwmm_wwmm_wwmmw';
const ENTRY: CatalogEntry = { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: ['quick-reflex'], length: 'short', url: '/catalog/dune-dash.json' };

beforeEach(() => resetAppRecords());

describe('a long name and a big score', () => {
  it('the best’s pill: the name alone gives way, the score stays outside it', () => {
    const record: GameRecord = { game: 'dune-dash', score: 9_999_999, holder: { handle: LONG, avatar: 'star-pink', page: true, house: false }, mine: false };
    render(<RecordTag record={record} />);
    const tag = screen.getByTestId('record-tag');
    expect(tag.textContent).toBe(`Best · @${LONG} · 9,999,999`);
    expect(tag.querySelector('.record-tag__name')?.textContent).toBe(`@${LONG}`);
    expect(bodies('records.css', '.record-tag__name')).toMatch(/min-width: 0;.*overflow: hidden;.*text-overflow: ellipsis/);
  });

  it('this week’s crown: the same', () => {
    render(<CrownTag week={{ week: '2026-12-28', top: [{ place: 1, score: 9_999_999, handle: LONG, avatar: 'wave-pink', mine: false }], mine: null }} />);
    expect(screen.getByTestId('crown-tag').querySelector('.record-tag__name')?.textContent).toBe(`@${LONG}`);
  });

  it('the best’s menu, the lines under a result and Home’s cards: a long name wraps, nothing is cut off', () => {
    expect(bodies('records.css', '.record-tag')).toContain('grid-template-columns: minmax(0, 1fr)');
    expect(bodies('records.css', '.record-tag__pill.btn')).toMatch(/max-width: 100%;.*white-space: normal;.*overflow-wrap: anywhere/);
    expect(bodies('records.css', '.card__record-line')).toContain('overflow-wrap: anywhere');
    expect(bodies('home.css', '.day__best')).toContain('overflow-wrap: anywhere');
    expect(bodies('home.css', '.week__handle')).toContain('overflow-wrap: anywhere');
  });

  it('the result’s figure carries its width, so seven figures are drawn to fit the panel', () => {
    const t = 1_763_600_000_000;
    render(
      <GameCard
        entry={ENTRY}
        gamesOrigin="http://games.test"
        previewEnv={{ reducedMotion: false, saveData: false }}
        perf={createPerf({ now: () => t, timeline: null, timers: { set: () => 0, clear: () => {} } })}
        events={testTracker({ now: () => t })}
        history={createHistoryStore({ storage: null, owner: () => 'guest-1', now: () => t })}
        challenges={createChallengesStore({ storage: null, owner: () => 'guest-1', now: () => t })}
        reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })}
        share={{ writeText: async () => undefined }}
        social={null}
        tutorial={null}
        records={null}
        seedOver={{ score: 9_234_567, seconds: 12 }}
      />,
    );
    const figure = within(screen.getByTestId('over')).getByText('9,234,567');
    expect(figure.style.getPropertyValue('--figure-em')).toBe('6.10');
    expect(figureFit(figureOf(38))).toEqual({ '--figure-em': '1.56' });
    expect(bodies('feed.css', '.card__figure', '@supports (width: 1cqi)')).toContain('min(var(--figure-size), calc(100cqi / var(--figure-em, 1)))');
    expect(bodies('feed.css', '.card__result')).toContain('container-type: inline-size');
  });
});

describe('a short screen', () => {
  it('the sound of the preview stands beside the rail, not on Like (with Remix on the rail from 710 px down)', () => {
    const beside = '--preview-media-right: calc(var(--space-sm) + 48px + var(--space-sm)';
    expect(bodies('feed.css', '.card__preview', '@media (max-height: 630px)')).toContain(beside);
    expect(bodies('feed.css', '.card:has(.rail__btn--remix) .card__preview', '@media (max-height: 710px)')).toContain(beside);
  });

  it('the score to beat stands beside the rail where the rail reaches up to it (with Remix from 660 px down)', () => {
    const beside = 'padding-inline-end: calc(48px + var(--space-sm))';
    expect(bodies('feed.css', '.card__shoulder', '@media (max-height: 580px)')).toContain(beside);
    expect(bodies('feed.css', '.card:has(.rail__btn--remix) .card__shoulder', '@media (max-height: 660px)')).toContain(beside);
  });

  it('the shortest: the rail drops its numbers so its buttons stay on the screen', () => {
    expect(bodies('feed.css', '.card__rail .rail__count', '@media (max-height: 500px)')).toContain('display: none');
  });

  it('a game that did not answer: Try again beside the rail, and never under the creator line', () => {
    expect(bodies('feed.css', '.card--error .card__cover', '@media (max-height: 600px)')).toContain('padding-inline-end');
    expect(bodies('feed.css', '.card--error .card__creator', '@media (max-height: 500px)')).toContain('display: none');
  });

  it('the mood card fits above the tab bar, and scrolls when it cannot', () => {
    expect(bodies('taste.css', '.mood-ask')).toContain('overflow-y: auto');
    expect(bodies('taste.css', '.card--mood')).toContain('grid-template-rows: minmax(0, 1fr)');
    expect(bodies('taste.css', '.app.app--tabs .mood-ask', '@media (max-height: 660px)')).toContain('var(--tabbar-height)');
  });
});

describe('the best’s menu and the sound of the preview, on every phone', () => {
  it('the sound stands under both pills, also where they are a row lower than the chips, and leaves an open menu the place', () => {
    expect(bodies('feed.css', '.card__preview')).toContain('--preview-media-top: calc(var(--space-md) + 36px + var(--space-2xs) + 28px + var(--space-xl)');
    expect(bodies('feed.css', '.card:has(.record-tag[data-open="true"]) .preview-media__controls')).toContain('visibility: hidden');
  });

  it('a tap elsewhere puts the menu away: left open it lay on Paused; a tap on it does not', () => {
    const record: GameRecord = { game: 'dune-dash', score: 2950, holder: { handle: 'sam', avatar: 'star-pink', page: true, house: false }, mine: false };
    render(
      <>
        <RecordTag record={record} onArm={() => undefined} onReport={async () => 'reported'} />
        <button type="button">play</button>
      </>,
    );
    fireEvent.click(screen.getByTestId('record-tag-button'));
    fireEvent.click(screen.getByTestId('record-tag-menu'));
    expect(screen.getByTestId('record-tag').dataset.open).toBe('true');
    fireEvent.click(screen.getByText('play'));
    expect(screen.getByTestId('record-tag').dataset.open).toBe('false');
    expect(screen.queryByTestId('record-tag-menu')).toBeNull();
  });
});

describe('large text', () => {
  it('no screen is wider than the phone, and Home’s name gives way before Search and the crown', () => {
    expect(bodies('app.css', '.app')).toContain('grid-template-columns: minmax(0, 1fr)');
    expect(bodies('home.css', '.app--home .topbar .wordmark')).toMatch(/min-width: 0;.*font-size: min\(var\(--text-lg\), 5vw\)/);
  });

  it('a button’s long words under a result wrap', () => {
    expect(bodies('feed.css', '.card__result-actions .btn')).toContain('white-space: normal');
  });

  it('the counts of a profile and a creator’s page stand apart', () => {
    for (const page of ['profile', 'creator']) {
      expect(bodies(page === 'profile' ? 'profile.css' : 'creators.css', `.${page}__stat dt`, '@media (max-width: 21em)'), page).toContain('font-size: var(--text-xs)');
    }
  });

  it('Post stays in the comments’ row', () => {
    expect(bodies('comments.css', '.comments__composer')).toContain('grid-template-columns: minmax(0, 1fr)');
  });
});
