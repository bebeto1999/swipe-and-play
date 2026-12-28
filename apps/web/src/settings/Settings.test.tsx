import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { KEEP_SLOW_LINE, noteKeepSlow, resetKeepSlowForTests } from '../moments/keepClip';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { createReportsStore } from '../moderation/reports';
import { named, testTracker } from '../test/events';
import { OFFLINE_READY_LINE, OFFLINE_WAITING_LINE } from '../shell/offline';
import { createSettingsStore } from './prefs';
import { CLEAR_EVERYTHING, CLEAR_EVERYTHING_CONFIRM, CREATOR_GROUP, CREATOR_GROUP_SHOWN, HIDDEN_EMPTY, PRIVACY_LINES, SETTINGS_TITLE, STUDIO_TIER_LINE, STUDIO_TIER_NOTE, SETTINGS_SEARCH, SETTINGS_SEARCH_CLEAR, SYSTEM_MOTION_LINE, Settings, settingsNoMatch, settingsWanted, unhiddenNote } from './Settings';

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
  it('2026-12-22: the language first: Auto, English, Français; a pick is handed on once, the search finds it', () => {
    const onLanguage = vi.fn();
    mount({ language: 'auto', onLanguage });
    const row = screen.getByTestId('settings-language');
    expect(within(row).getAllByRole('button').map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['Auto', 'true'], ['English', 'false'], ['Français', 'false']]);
    fireEvent.click(screen.getByTestId('language-auto'));
    expect(onLanguage, 'the one already picked').not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('language-fr'));
    expect(onLanguage.mock.calls).toEqual([['fr']]);
    expect(screen.getByTestId('language-fr').getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(screen.getByTestId('settings-search'), { target: { value: 'français' } });
    expect(screen.getByTestId('settings-language')).toBeDefined();
    expect(screen.queryByTestId('setting-sound')).toBeNull();
  });

  it('says where the settings are kept, never that nothing is sent: each flip is one of the app’s events (2026-12-28)', () => {
    const { events, toggle } = mount();
    const intro = document.querySelector('.settings__intro');
    expect(intro?.textContent).toBe('Kept on this device.');
    fireEvent.click(toggle('sound'));
    expect(named(events.recent(), 'settings'), 'the reason the line may not say so').toHaveLength(1);
  });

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

  it('2026-12-07: no Creator group while the makers are out of the app (Studio and Lite left with the old engine)', () => {
    const { settings } = mount();
    expect(CREATOR_GROUP_SHOWN).toBe(false);
    expect(screen.queryByTestId('settings-creator')).toBeNull();
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).not.toContain(CREATOR_GROUP);
    expect(screen.queryByText(STUDIO_TIER_LINE)).toBeNull();
    expect(screen.queryByText(STUDIO_TIER_NOTE)).toBeNull();
    expect(screen.queryByRole('switch', { name: 'Open my games in Studio' })).toBeNull();
    expect(screen.getAllByRole('heading', { level: 3 })[0]?.textContent, '2026-12-22: the language comes first').toBe('Language');
    expect(screen.getAllByRole('heading', { level: 3 })[1]?.textContent).toBe('Playing');
    // The kept settings are untouched, for the new studio.
    expect(settings.get()).toMatchObject({ openInStudio: false });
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
    expect(settings.get()).toEqual({ personalized: false, sound: false, reduceMotion: true, openInStudio: false, saveData: false, keepClip: true });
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

  it('part 5b: Save data, in Playing before Keep, off on a fast link; flipped, it is kept and logged as save-data', () => {
    const { toggle, settings, events } = mount();
    const saver = screen.getByRole('switch', { name: 'Save data' });
    expect(saver).toBe(toggle('saveData'));
    expect(saver.getAttribute('aria-checked')).toBe('false');
    const playing = screen.getByRole('heading', { level: 3, name: 'Playing' }).closest('section');
    expect(within(playing as HTMLElement).getAllByRole('switch').at(-2)).toBe(saver);
    act(() => saver.click());
    expect(settings.get().saveData).toBe(true);
    expect(saver.getAttribute('aria-checked')).toBe('true');
    expect(named(events.recent(), 'settings').map((e) => e.data)).toEqual([{ key: 'save-data', value: 'on' }]);
  });

  it('part 6: Keep my last 30 seconds, last in Playing, on by default where the device can; flipped off, kept and logged', () => {
    const { toggle, settings, events } = mount({ keepCapable: true });
    const keep = screen.getByRole('switch', { name: 'Keep my last 30 seconds' });
    expect(keep).toBe(toggle('keepClip'));
    expect(keep.getAttribute('aria-checked')).toBe('true');
    const playing = screen.getByRole('heading', { level: 3, name: 'Playing' }).closest('section');
    expect(within(playing as HTMLElement).getAllByRole('switch').at(-1)).toBe(keep);
    act(() => keep.click());
    expect(settings.get().keepClip).toBe(false);
    expect(keep.getAttribute('aria-checked')).toBe('false');
    expect(named(events.recent(), 'settings').map((e) => e.data)).toEqual([{ key: 'keep-clip', value: 'off' }]);
  });

  it('part 6: Keep is off and locked, with why, on a device that cannot keep clips and while Save data is on', () => {
    const { toggle, settings } = mount({ keepCapable: false });
    expect(toggle('keepClip').getAttribute('aria-checked')).toBe('false');
    expect(toggle('keepClip').getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('This device can’t keep clips while you play.')).toBeTruthy();
    act(() => toggle('keepClip').click());
    expect(settings.get().keepClip).toBe(true);
    cleanup();
    const saving = createSettingsStore({ storage: null, savesData: () => true });
    mount({ keepCapable: true, settings: saving });
    expect(screen.getByTestId('setting-keepClip').getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('Off while Save data is on.')).toBeTruthy();
  });

  it('part 6: while the keeping is paused for the game’s pace, the switch stays on and says so until the next start', () => {
    resetKeepSlowForTests();
    act(() => noteKeepSlow());
    const { toggle } = mount({ keepCapable: true });
    expect(toggle('keepClip').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText(KEEP_SLOW_LINE)).toBeTruthy();
    resetKeepSlowForTests();
  });

  it('part 5b: Save data shows on by itself where the connection is slow (the store’s word), until flipped', () => {
    const settings = createSettingsStore({ storage: null, savesData: () => true });
    mount({ settings });
    expect(screen.getByRole('switch', { name: 'Save data' }).getAttribute('aria-checked')).toBe('true');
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

  it('Afterglow: the search filters the rows by name and line, says when nothing matches, and clears', () => {
    mount();
    const search = screen.getByRole('searchbox', { name: SETTINGS_SEARCH });
    fireEvent.change(search, { target: { value: 'SOUND' } });
    expect(screen.queryAllByRole('switch').map((s) => s.getAttribute('data-testid'))).toEqual(['setting-sound']);
    expect(screen.queryByTestId('settings-privacy')).toBeNull();
    fireEvent.change(search, { target: { value: 'animations' } });
    expect(screen.queryAllByRole('switch').map((s) => s.getAttribute('data-testid')), 'by its line').toEqual(['setting-reduceMotion']);
    fireEvent.change(search, { target: { value: 'your privacy' } });
    expect(screen.queryAllByRole('switch')).toEqual([]);
    for (const line of PRIVACY_LINES) expect(within(screen.getByTestId('settings-privacy')).getByText(line), 'a group by its name: all its rows').toBeDefined();
    fireEvent.change(search, { target: { value: 'zebra' } });
    expect(screen.getByRole('status').textContent).toBe(settingsNoMatch('zebra'));
    expect(screen.queryAllByRole('heading', { level: 3 })).toEqual([]);
    act(() => screen.getByRole('button', { name: SETTINGS_SEARCH_CLEAR }).click());
    expect((search as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(search);
    expect(screen.getAllByRole('switch')).toHaveLength(5); // Playing's five: Save data since part 5b, Keep since part 6 (the Creator group is not drawn, 2026-12-07)
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('in French, finds a row typed without its accents, as on a phone (2026-12-28)', async () => {
    vi.resetModules();
    const i18n = await import('@sap/shared/i18n');
    i18n.setLanguage('fr', (await import('../i18n/fr')).FR);
    const french = await import('./Settings');
    render(<french.Settings backLabel="Retour" onBack={() => undefined} onClear={() => undefined} games={[]} />);
    const search = screen.getByTestId('settings-search');
    for (const [typed, row] of [['reduire', 'setting-reduceMotion'], ['economiser', 'setting-saveData'], ['Économiser', 'setting-saveData']] as const) {
      fireEvent.change(search, { target: { value: typed } });
      expect(screen.queryAllByRole('switch').map((s) => s.getAttribute('data-testid')), typed).toEqual([row]);
    }
    i18n.setLanguage('en');
    vi.resetModules();
  });

  it('goes back with its bar', () => {
    const { onBack } = mount();
    act(() => screen.getByRole('button', { name: 'Back to your profile' }).click());
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
