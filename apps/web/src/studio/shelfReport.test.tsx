import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Brick, Deck } from '@sap/deck';
import type { ReportReason } from '@sap/shared';
import { memoryKeyValue } from '../test/supabase';
import { createCreationsStore } from '../create/creations';
import { Studio } from './Studio';
import { BRICK_COPY, BRICK_REPORT_LABELS } from './BrickSheets';
import { makeBrick } from './brick';
import { createStudioDrafts } from './drafts';
import { REPORT_REFUSED_CODES, createBrickShelf, createBrickSync, flushShelf, parseShelf, parseShelfReports, reportBrick, reportedIds, shelfKey, type BrickSync, type ShelfBrick } from './shelf';
import { deckFromStarter, starterNamed } from './starters';
import { atStudioTier } from './tier';

/**
 * v2.0 step 16: the brick shelf's report path (step 15 left none). A brick on the shelf for everyone that is not the
 * creator's own has a Report button; a reason, Send report: the brick is off this device's shelf at once and the report goes
 * to `report_brick` (whose first report pulls it for everyone, the migration `20261126030000_brick_reports.sql`); one that
 * could not go waits and is sent again when Studio's home opens; one the server refuses for good is never retried.
 */
const GAMES = 'http://games.test';
// (v2.0 step 21b: a Studio game is at the Studio tier, as the drafts keep it.)
const starter = (name: string, id: string): Deck => atStudioTier(deckFromStarter(starterNamed(name)!, id, 'a guest'));
const beeBrick = (id = 'b-beebrick01', title = 'Buzzing bee'): Brick => {
  const deck = starter('run-hop', 's-runhop0001');
  const made = makeBrick(deck, deck.cards[0]!, { things: ['coin'], moments: [] }, { id, title, creator: 'kofi' });
  if (!made.ok) throw new Error(made.message);
  return made.brick;
};
const row = (brick: Brick, creator = 'kofi'): ShelfBrick => ({ brick: { ...brick, creator }, creator, publishedAt: '2026-11-26T09:00:00Z' });
const syncOf = (rows: ShelfBrick[], report?: (brick: string, reason: ReportReason) => Promise<'sent' | 'refused'>): BrickSync & { reports: Array<{ brick: string; reason: string }> } => {
  const reports: Array<{ brick: string; reason: string }> = [];
  return {
    reports,
    submit: vi.fn(async () => ({ ok: true as const, state: 'live' as const })),
    shelf: vi.fn(async () => rows),
    ...(report
      ? {
          report: vi.fn(async (brick: string, reason: ReportReason) => {
            const answer = await report(brick, reason);
            reports.push({ brick, reason });
            return answer;
          }),
        }
      : {}),
  };
};

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('reporting a brick, as data', () => {
  it('a report is kept beside the bricks per owner (the brick hidden from then on), sent, or waiting and sent again; what does not check out is dropped', async () => {
    const storage = memoryKeyValue();
    const shelf = createBrickShelf({ storage, owner: () => 'guest-1' });
    shelf.add(beeBrick('b-mybrick001', 'Mine'));
    const offline = syncOf([], async () => {
      throw new Error('offline');
    });
    expect(await reportBrick(shelf, 'b-beebrick01', 'scary', offline, () => 5)).toEqual({ id: 'b-beebrick01', reason: 'scary', at: 5, state: 'waiting' });
    expect([...reportedIds(shelf)]).toEqual(['b-beebrick01']);
    // The bricks and the reports live side by side in one record.
    expect(shelf.list().map((e) => e.id)).toEqual(['b-mybrick001']);
    const raw = storage.getItem(shelfKey('guest-1'));
    expect(parseShelf(raw).map((e) => e.id)).toEqual(['b-mybrick001']);
    expect(parseShelfReports(raw)).toEqual([{ id: 'b-beebrick01', reason: 'scary', at: 5, state: 'waiting' }]);
    expect(parseShelfReports(JSON.stringify({ v: 1, bricks: [], reported: [{ id: 'B!', reason: 'scary', at: 1, state: 'sent' }, { id: 'b-x', reason: 'meh', at: 1, state: 'sent' }, 'junk'] }))).toEqual([]);
    expect(createBrickShelf({ storage, owner: () => 'guest-2' }).reports()).toEqual([]);

    const online = syncOf([], async () => 'sent');
    await flushShelf(shelf, online);
    expect(online.reports).toEqual([{ brick: 'b-beebrick01', reason: 'scary' }]);
    expect(shelf.reports()).toEqual([{ id: 'b-beebrick01', reason: 'scary', at: 5, state: 'sent' }]);
    await flushShelf(shelf, online);
    expect(online.reports).toHaveLength(1);
    // No report path (a sync without one, or none): it waits on this device, hidden.
    expect((await reportBrick(shelf, 'b-other00001', 'other', null)).state).toBe('waiting');
  });

  it('the seam: report_brick refused for good (the limit, a brick gone, one’s own, a bad reason) is sent, never retried; anything else is retried', async () => {
    const answers: unknown[] = [];
    const sync = createBrickSync({
      token: async () => 't',
      account: async () => false,
      rows: async () => [],
      reportRow: async (brick, reason) => {
        answers.push({ brick, reason });
        const next = answers.length;
        if (next === 1) return;
        if (next === 2) throw Object.assign(new Error('brick report limit'), { code: '23514' });
        throw new Error('network');
      },
    });
    expect(REPORT_REFUSED_CODES).toEqual(['23514', 'P0002', '42501', '22023']);
    expect(await sync.report?.('b-beebrick01', 'scary')).toBe('sent');
    expect(await sync.report?.('b-beebrick02', 'scary')).toBe('refused');
    await expect(sync.report?.('b-beebrick03', 'scary')).rejects.toThrow('network');
    expect(answers[0]).toEqual({ brick: 'b-beebrick01', reason: 'scary' });
    expect(createBrickSync({ token: async () => null, account: async () => false, rows: async () => [] }).report).toBeUndefined();
  });
});

describe('the Report button on the shelf in Studio’s world', () => {
  function open(sync: BrickSync) {
    const arena = starter('arena-swarm', 's-arena00001');
    const drafts = createStudioDrafts({ storage: memoryKeyValue(), owner: () => 'acct-1' });
    drafts.create({ id: arena.id, deck: arena, from: { kind: 'starter', id: 'arena-swarm' } });
    const shelf = createBrickShelf({ storage: memoryKeyValue(), owner: () => 'acct-1' });
    render(<Studio view={{ kind: 'studio-edit', id: arena.id }} go={() => undefined} back={() => undefined} creations={createCreationsStore({ storage: memoryKeyValue(), owner: () => 'acct-1' })} drafts={drafts} gamesOrigin={GAMES} publishSync={null} shelf={shelf} brickSync={sync} />);
    return { shelf, drafts, arena };
  }

  it('someone else’s brick wears Report: a reason, Send report, it is off the shelf at once and the report goes; Cancel changes nothing', async () => {
    const sync = syncOf([row(beeBrick()), row(beeBrick('b-hivebrick1', 'Bee hive'))], async () => 'sent');
    const { shelf, drafts, arena } = open(sync);
    await screen.findByTestId('studio-world');
    fireEvent.click(screen.getByTestId('brick-drop'));
    const sheet = await screen.findByTestId('shelf-sheet');
    await within(sheet).findByText('Buzzing bee');
    const report = sheet.querySelector<HTMLElement>('[data-testid="shelf-report"][data-brick="b-beebrick01"]')!;
    expect(report.getAttribute('aria-label')).toBe(BRICK_COPY.reportName('Buzzing bee'));
    fireEvent.click(report);
    let box = within(sheet).getByTestId('shelf-report-box');
    expect(box.textContent).toContain(BRICK_COPY.reportTitle('Buzzing bee'));
    expect([...box.querySelectorAll('[data-testid="shelf-report-reason"]')].map((b) => b.textContent)).toEqual(Object.values(BRICK_REPORT_LABELS));
    // Send without a reason asks for one; Cancel closes it, nothing sent.
    fireEvent.click(within(box).getByTestId('shelf-report-send'));
    expect(within(box).getByTestId('shelf-report-ask').textContent).toBe(BRICK_COPY.reportPick);
    fireEvent.click(within(box).getByTestId('shelf-report-cancel'));
    expect(within(sheet).queryByTestId('shelf-report-box')).toBeNull();
    expect(sync.reports).toEqual([]);

    fireEvent.click(report);
    box = within(sheet).getByTestId('shelf-report-box');
    fireEvent.click(box.querySelector('[data-testid="shelf-report-reason"][data-reason="hateful"]')!);
    expect(box.querySelector('[data-reason="hateful"]')?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => {
      fireEvent.click(within(box).getByTestId('shelf-report-send'));
      await Promise.resolve();
    });
    await waitFor(() => expect(within(sheet).getByTestId('shelf-reported').getAttribute('data-state')).toBe('sent'));
    expect(within(sheet).getByTestId('shelf-reported').textContent).toBe(BRICK_COPY.reported('Buzzing bee'));
    expect(sync.reports).toEqual([{ brick: 'b-beebrick01', reason: 'hateful' }]);
    expect(sheet.querySelector('[data-testid="shelf-brick"][data-brick="b-beebrick01"]')).toBeNull();
    expect(sheet.querySelector('[data-testid="shelf-brick"][data-brick="b-hivebrick1"]')).not.toBeNull();
    expect(shelf.reports().map((r) => [r.id, r.state])).toEqual([['b-beebrick01', 'sent']]);
    // Nothing in the game changed.
    expect(drafts.get(arena.id)?.deck).toEqual(arena);
  });

  it('a reported brick stays off this device’s shelf when it opens again; one that could not go waits and says so', async () => {
    const sync = syncOf([row(beeBrick())], async () => {
      throw new Error('offline');
    });
    const { shelf } = open(sync);
    await screen.findByTestId('studio-world');
    fireEvent.click(screen.getByTestId('brick-drop'));
    const sheet = await screen.findByTestId('shelf-sheet');
    await within(sheet).findByText('Buzzing bee');
    fireEvent.click(sheet.querySelector('[data-testid="shelf-report"]')!);
    fireEvent.click(sheet.querySelector('[data-testid="shelf-report-reason"][data-reason="scary"]')!);
    await act(async () => {
      fireEvent.click(within(sheet).getByTestId('shelf-report-send'));
      await Promise.resolve();
    });
    await waitFor(() => expect(within(sheet).getByTestId('shelf-reported').getAttribute('data-state')).toBe('waiting'));
    expect(within(sheet).getByTestId('shelf-reported').textContent).toBe(BRICK_COPY.reportWaiting('Buzzing bee'));
    expect(shelf.reports()[0]?.state).toBe('waiting');
    fireEvent.click(within(sheet).getByTestId('shelf-done'));
    fireEvent.click(screen.getByTestId('brick-drop'));
    const again = await screen.findByTestId('shelf-sheet');
    await waitFor(() => expect(within(again).getByTestId('shelf-everyone').getAttribute('data-state')).toBe('ready'));
    expect(again.querySelector('[data-testid="shelf-brick"][data-from="shelf"]')).toBeNull();
  });

  it('no Report on the creator’s own bricks, on a brick under the creator’s own name, or without a report path', async () => {
    const mine = beeBrick('b-minebrick1', 'Mine');
    const sync = syncOf([row(mine, 'robin'), row(beeBrick('b-samename01', 'Same name'), 'a guest'), row(beeBrick())], async () => 'sent');
    const { shelf } = open(sync);
    shelf.add(mine);
    await screen.findByTestId('studio-world');
    fireEvent.click(screen.getByTestId('brick-drop'));
    const sheet = await screen.findByTestId('shelf-sheet');
    await within(sheet).findByText('Buzzing bee');
    // The creator's own brick is in Your bricks (not on the shelf); a brick under the creator's own name has no Report.
    expect(sheet.querySelector('[data-testid="shelf-brick"][data-brick="b-minebrick1"]')?.getAttribute('data-from')).toBe('yours');
    expect([...sheet.querySelectorAll('[data-testid="shelf-report"]')].map((b) => b.getAttribute('data-brick'))).toEqual(['b-beebrick01']);
  });

  it('a sync without a report path offers no Report at all', async () => {
    open(syncOf([row(beeBrick())]));
    await screen.findByTestId('studio-world');
    fireEvent.click(screen.getByTestId('brick-drop'));
    const sheet = await screen.findByTestId('shelf-sheet');
    await within(sheet).findByText('Buzzing bee');
    expect(sheet.querySelectorAll('[data-testid="shelf-report"]')).toHaveLength(0);
  });
});
