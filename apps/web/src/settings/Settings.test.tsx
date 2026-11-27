import { act, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { createReportsStore } from '../moderation/reports';
import { named, testTracker } from '../test/events';
import { OFFLINE_READY_LINE, OFFLINE_WAITING_LINE } from '../shell/offline';
import { createSettingsStore } from './prefs';
import { CLEAR_EVERYTHING, CLEAR_EVERYTHING_CONFIRM, CREATOR_GROUP, HIDDEN_EMPTY, PRIVACY_LINES, SETTINGS_TITLE, STUDIO_TIER_LINE, STUDIO_TIER_NOTE, SYSTEM_MOTION_LINE, Settings, settingsWanted, unhiddenNote } from './Settings';

const game = (id: string, title: string): CatalogEntry => ({ id, template: 'runner', title, creator: 'Studio SAP', tags: [], length: 'short', url: `/catalog/${id}.json` });
const GAMES = [game('dune-dash', 'Dune Dash'), game('moon-hop', 'Moon Hop')];

function mount(extra: Partial<Parameters<typeof Settings>[0]> = {}) {
  const settings = createSettingsStore({ storage: null });
  const reports = createReportsStore({ storage: null, owner: () => 'guest-under-test' });
  const events = testTracker();
  const onBack = vi.fn();
  const onClear = vi.fn(async () => undefined);
  const utils = render(<Settings backLabel="Back to your profile" onBack={onBack} onClear={onClear} games={GAMES} settings={settings} reports={reports} events={events} systemReducedMotion={false} {...extra} />);
  const toggle = (name: string) => screen.getByTestId(`setting-${name}`);
  return { ...utils, settings, reports, events, onBack, onClear, toggle };
}

describe('Settings (step 32)', () => {
  it('is asked for by ?settings=1', () => {
    expect(settingsWanted('?settings=1')).toBe(true);
    expect(settingsWanted('?profile=1')).toBe(false);
  });

  it('shows the three switches with their state (personalized and sound on, motion off by default), the hidden games and the privacy note', () => {
    const { toggle } = mount();
    expect(screen.getByRole('heading', { level: 2, name: SETTINGS_TITLE })).toBeDefined();
    const personal = screen.getByRole('switch', { name: 'Personalized feed' });
    expect(personal).toBe(toggle('personalized'));
    expect(personal.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Game sound' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Reduce motion' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByTestId('hidden-empty').textContent).toBe(HIDDEN_EMPTY);
    const privacy = screen.getByTestId('settings-privacy');
    for (const line of PRIVACY_LINES) expect(within(privacy).getByText(line)).toBeDefined();
    expect(privacy.textContent).toMatch(/Your email is never shown/);
  });

  it('v2.0 step 30: a Creator group first: the remix default (on), Open my games in Studio (off), the Studio tier line; each flip kept and tracked', () => {
    const { settings, events, toggle } = mount();
    const groups = screen.getAllByRole('heading', { level: 3 });
    expect(groups[0]?.textContent).toBe(CREATOR_GROUP);
    const group = screen.getByTestId('settings-creator');
    expect(within(group).getByRole('switch', { name: 'Let others remix my new games' }).getAttribute('aria-checked')).toBe('true');
    expect(within(group).getByRole('switch', { name: 'Open my games in Studio' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByTestId('settings-tier').textContent).toBe(STUDIO_TIER_LINE);
    expect(group.textContent).toContain(STUDIO_TIER_NOTE);
    act(() => toggle('remixOpen').click());
    act(() => toggle('openInStudio').click());
    expect(settings.get()).toMatchObject({ remixOpen: false, openInStudio: true });
    expect(named(events.recent(), 'settings').map((e) => e.data)).toEqual([
      { key: 'remix-open', value: 'off' },
      { key: 'open-in-studio', value: 'on' },
    ]);
  });

  it('v1.1 step 1: an Offline group says whether the app works offline here (the one-time note’s lasting line)', () => {
    const view = mount({ offline: true });
    const group = screen.getByTestId('settings-offline');
    expect(within(group).getByRole('heading', { level: 3, name: 'Offline' })).toBeDefined();
    expect(screen.getByTestId('offline-status').textContent).toBe('Works offline: ready');
    expect(screen.getByTestId('offline-status').getAttribute('data-ready')).toBe('true');
    expect(within(group).getByText(OFFLINE_READY_LINE)).toBeDefined();
    view.unmount();
    mount({ offline: false });
    expect(screen.getByTestId('offline-status').textContent).toBe('Works offline: not yet');
    expect(within(screen.getByTestId('settings-offline')).getByText(OFFLINE_WAITING_LINE)).toBeDefined();
  });

  it('without the app’s word it asks the page (jsdom has no service worker: not yet)', () => {
    mount();
    expect(screen.getByTestId('offline-status').textContent).toBe('Works offline: not yet');
  });

  it('each switch persists its setting and logs settings with just the key and the value', () => {
    const { toggle, settings, events } = mount();
    act(() => toggle('personalized').click());
    act(() => toggle('sound').click());
    act(() => toggle('reduceMotion').click());
    expect(settings.get()).toEqual({ personalized: false, sound: false, reduceMotion: true, remixOpen: true, openInStudio: false });
    expect(toggle('sound').getAttribute('aria-checked')).toBe('false');
    act(() => toggle('sound').click());
    expect(named(events.recent(), 'settings').map((e) => e.data)).toEqual([
      { key: 'personalized', value: 'off' },
      { key: 'sound', value: 'off' },
      { key: 'reduce-motion', value: 'on' },
      { key: 'sound', value: 'on' },
    ]);
    for (const event of named(events.recent(), 'settings')) expect(event.game).toBeUndefined();
  });

  it('when the device already asks for less motion, the switch shows on, says so and does nothing', () => {
    const { toggle, settings, events } = mount({ systemReducedMotion: true });
    const motion = toggle('reduceMotion');
    expect(motion.getAttribute('aria-checked')).toBe('true');
    expect(motion.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText(SYSTEM_MOTION_LINE)).toBeDefined();
    act(() => motion.click());
    expect(settings.get().reduceMotion).toBe(false);
    expect(named(events.recent(), 'settings')).toEqual([]);
  });

  it('lists the hidden games with Unhide; Unhide brings a game back and says so', () => {
    const { reports } = mount();
    act(() => void reports.report('moon-hop', 'broken'));
    const rows = screen.getAllByTestId('hidden-game');
    expect(rows.map((r) => r.getAttribute('data-game'))).toEqual(['moon-hop']);
    act(() => within(rows[0] as HTMLElement).getByRole('button', { name: 'Unhide Moon Hop' }).click());
    expect(reports.isHidden('moon-hop')).toBe(false);
    expect(screen.queryAllByTestId('hidden-game')).toEqual([]);
    expect(screen.getByTestId('settings-note').textContent).toBe(unhiddenNote('Moon Hop'));
    expect(reports.queue(), 'the report stays queued').toHaveLength(1);
  });

  it('asks before clearing everything: Keep it first and focused, Escape keeps it; Clear everything runs the app’s clear', async () => {
    const { onClear } = mount();
    act(() => screen.getByRole('button', { name: CLEAR_EVERYTHING }).click());
    const confirm = screen.getByTestId('settings-confirm');
    expect(within(confirm).getByText(CLEAR_EVERYTHING_CONFIRM.line)).toBeDefined();
    const keep = within(confirm).getByRole('button', { name: CLEAR_EVERYTHING_CONFIRM.no });
    expect(document.activeElement).toBe(keep);
    act(() => void keep.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(screen.queryByTestId('settings-confirm')).toBeNull();
    expect(onClear).not.toHaveBeenCalled();
    act(() => screen.getByRole('button', { name: CLEAR_EVERYTHING }).click());
    act(() => screen.getByRole('button', { name: CLEAR_EVERYTHING_CONFIRM.yes }).click());
    await waitFor(() => expect(onClear).toHaveBeenCalledTimes(1));
  });

  it('goes back with its bar', () => {
    const { onBack } = mount();
    act(() => screen.getByRole('button', { name: 'Back to your profile' }).click());
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
