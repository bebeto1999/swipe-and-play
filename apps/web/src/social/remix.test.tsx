import { act, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { testTracker } from '../test/events';
import { REMIX_DOOR_COPY, RemixContext } from '../create/remixStart';
import { ActionRail } from './ActionRail';
import { RemixCredit } from './RemixCredit';
import { createReactionsStore } from './reactions';

// v2.0 step 22 (`e2remix`): the card's Remix door and a remix's chain of credit.

const ENTRY = { id: 'glow-road', title: 'Glow Road', template: 'deck-run', creator: 'Swipe And Play', url: '/catalog/v2/glow-road.json', source: 'engine' as const };

function rail(entry: Record<string, unknown> = ENTRY, open = vi.fn(), given: boolean | 'context' = 'context') {
  const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
  const actions = given === false ? null : { open };
  const element = <ActionRail entry={entry as typeof ENTRY} reactions={reactions} events={testTracker()} shareEnv={{}} soonId="soon" {...(given === 'context' ? {} : { remix: actions })} />;
  render(given === 'context' ? <RemixContext.Provider value={actions}>{element}</RemixContext.Provider> : element);
  // v2.0 step 24: the door lives under More (opened here, as a finger would).
  const more = screen.getByRole('button', { name: 'More' });
  act(() => more.click());
  return { open, list: () => within(screen.getByRole('list', { name: 'Actions' })).getAllByRole('button').map((b) => b.getAttribute('data-action')) };
}

describe('the card’s Remix door', () => {
  it('under More (v2.0 step 24; after Share before), from the app’s context: a tap opens Studio on the card’s game', () => {
    const { open, list } = rail();
    expect(list()).toEqual(['like', 'save', 'challenge', 'more', 'remix', 'report']);
    act(() => screen.getByTestId('rail-remix').click());
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'glow-road' }));
  });

  it('a game whose maker said no: the door stays, dimmed, and a tap says why (nothing opens)', () => {
    const { open } = rail({ ...ENTRY, noRemix: true });
    const door = screen.getByTestId('rail-remix');
    expect(door.getAttribute('aria-disabled')).toBe('true');
    expect(door.getAttribute('aria-label')).toBe(REMIX_DOOR_COPY.noLabel);
    act(() => door.click());
    expect(open).not.toHaveBeenCalled();
    expect(screen.getByTestId('share-note').textContent).toBe(REMIX_DOOR_COPY.no);
  });

  it('no door without the app’s context (the gate off), nor on a submitted build', () => {
    rail(ENTRY, vi.fn(), false);
    expect(screen.queryByTestId('rail-remix')).toBeNull();
  });

  it('no door on a submitted build', () => {
    rail({ ...ENTRY, source: 'submitted' });
    expect(screen.queryByTestId('rail-remix')).toBeNull();
  });
});

describe('a remix’s chain of credit', () => {
  it('the parent by name and title, how many before, the whole chain for a screen reader; nothing for an empty chain', () => {
    const remix = { of: 's-b', chain: [{ id: 'glow-road', creator: 'Swipe And Play', title: 'Glow Road' }, { id: 's-b', creator: 'kofi', title: 'Moth Road' }] };
    const { container, rerender } = render(<RemixCredit remix={remix} />);
    const line = screen.getByTestId('card-remix');
    expect(line.getAttribute('data-chain')).toBe('2');
    expect(line.textContent).toBe('Remix of Moth Road by kofi and 1 beforeA remix: Glow Road by Swipe And Play, then Moth Road by kofi.');
    expect(container.querySelector('a, img')).toBeNull();
    rerender(<RemixCredit remix={{ of: 'x', chain: [] }} />);
    expect(screen.queryByTestId('card-remix')).toBeNull();
  });
});
