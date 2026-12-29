// @vitest-environment jsdom
/**
 * Help, "Music and the beat" (2026-12-29): every button, block and screen it names is called exactly that where it stands,
 * in English and in French, so a creator finds what the text sends them to.
 */
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { readyWords, setLanguage } from '@sap/shared/i18n';
import { newProject } from '@sap/mminer/core/defaults';
import { SONGS_IN_DOWNLOADS } from '@sap/mminer/export/song-files';
import { BEHAVIOUR_PRESETS } from '@sap/mminer/runtime/behaviour-presets';
import { BUILTINS } from '@sap/mminer/runtime/builtins';

const { FR } = await import('@/i18n/fr');
const { named } = await import('@/i18n/say');
const { ACTIONS, CONDITIONS } = await import('@/studio/logic/catalog');
const { HelpScreen } = await import('@/studio/screens/Help');
const { route } = await import('@/studio/router');
const store = await import('@/studio/store');

/** A label as the code of a screen has it. */
function shown(file: string, label: string): string {
  expect(readFileSync(join(import.meta.dirname, '../src/studio', file), 'utf8'), `${label} in ${file}`).toContain(`('${label}')`);
  return label;
}
const choice = (field: { options?: Array<{ value: string; label: string }> }, value: string) => field.options!.find((o) => o.value === value)!.label;

async function help(): Promise<HTMLElement> {
  const host = document.createElement('div');
  document.body.append(host);
  await act(async () => { render(h(HelpScreen, { topic: 'music' }), host); });
  return host.querySelector<HTMLElement>('.mm-body')!;
}

beforeAll(() => { vi.stubGlobal('scrollTo', () => undefined); });
afterEach(() => { setLanguage('en'); store.closeProject(); document.body.innerHTML = ''; });

describe('Help, Music and the beat', () => {
  it('names every button, block and screen as the studio does, in both languages', async () => {
    const names = [
      ...['Assets', 'Logic'].map((tab) => shown('components/ui.tsx', tab)), shown('screens/Assets.tsx', 'Music'), shown('screens/Export.tsx', 'Export'),
      shown('screens/Export.tsx', 'Run ends on'), shown('screens/SongRow.tsx', 'Song on your card'),
      CONDITIONS.tap.label, CONDITIONS.beat.label, choice(CONDITIONS.beat.fields[0], '4'), CONDITIONS.onBeat.label, choice(CONDITIONS.onBeat.fields[0], 'normal'),
      ...(['spawn', 'addVar', 'popText', 'playMusic', 'stopMusic', 'endRun'] as const).map((type) => ACTIONS[type].label),
    ];
    const english = (await help()).textContent!;
    expect(names.filter((name) => !english.includes(name))).toEqual([]);
    setLanguage('fr', readyWords(FR));
    const french = (await help()).textContent!;
    expect(names.filter((name) => !french.includes(named(name)))).toEqual([]);
  });

  it('names a behaviour that the studio has', async () => {
    const behaviour = 'Bounce to the beat';
    expect([...Object.values(BUILTINS).map((b) => b.label), ...BEHAVIOUR_PRESETS.map((b) => b.name)]).toContain(behaviour);
    expect((await help()).textContent).toContain(behaviour);
    setLanguage('fr', readyWords(FR));
    expect(named(behaviour, 'behaviour')).not.toBe(behaviour);
    expect((await help()).textContent).toContain(named(behaviour, 'behaviour'));
  });

  it('says that a downloaded file has no music for as long as that is so', async () => {
    expect((await help()).textContent!.includes('The music plays only in Swipe And Play.')).toBe(!SONGS_IN_DOWNLOADS);
  });

  it('leads to the list of songs when a game is open', async () => {
    const leads = (host: HTMLElement) => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Open Music');
    expect(leads(await help())).toBeUndefined();
    store.openProject(newProject('Mine', '2d'), { draft: true });
    const door = leads(await help())!;
    // The full height of a button (44 px): the small ones are 32 and 36 px.
    expect(door.className).not.toMatch(/is-(xs|sm)/);
    door.click();
    await vi.waitFor(() => expect(route.value).toMatchObject({ screen: 'assets', id: 'music' }));
  });
});
