// @vitest-environment jsdom
/**
 * The beat and the music in rules and buttons, on screen: what the fields show for a rule made earlier, what they store,
 * and that a song comes from our list only. The words and the catalogue are in logic-catalog.test.ts and french.test.ts.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, render } from 'preact';
import { useState } from 'preact/hooks';
import type { Action, Condition } from '@sap/mminer/core/schema';
import type { FieldDef, Params } from '@/studio/logic/catalog';

const { SONG_INFO } = await import('@sap/mminer/library/song-info');
const { newProject } = await import('@sap/mminer/core/defaults');
const store = await import('@/studio/store');
const { ACTIONS, CONDITIONS } = await import('@/studio/logic/catalog');
const { ParamFields } = await import('@/studio/logic/fields');
const { describeAction, describeCondition } = await import('@/studio/logic/say');
const { describeAction: englishAction, describeCondition: englishCondition } = await import('@sap/mminer/runtime/rules');
const { ActionEditor } = await import('@/studio/flow/ActionEditor');

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const RACE = SONG_INFO.find((s) => s.id === 'gecko-grand-prix')!;
const PICNIC = SONG_INFO.find((s) => s.id === 'picnic-blanket')!;
const ctx = { objects: [], variables: [], scenes: [], screens: [], eventRefs: [], timers: [] };

function mount(component: () => unknown) {
  const host = document.createElement('div');
  document.body.append(host);
  render(h(component as never, {}), host);
  return host;
}
/** The fields of a block, on a screen that keeps what they set. */
function fields(defs: FieldDef[], first: Params) {
  const now = { params: first };
  const host = mount(() => {
    const [params, setParams] = useState(first);
    now.params = params;
    return h(ParamFields, { fields: defs, params, ctx, set: (key, value) => setParams({ ...params, [key]: value } as Params) });
  });
  return { host, now };
}
const pick = (select: HTMLSelectElement, value: string) => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); };
const button = (host: HTMLElement, text: string) => [...host.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').includes(text));

beforeEach(() => {
  // No sound and no network in a test: a tapped song stays "Loading".
  vi.stubGlobal('AudioContext', class { state = 'running'; destination = {}; resume = async () => undefined; });
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => undefined)));
  store.openProject(newProject('Mine', '2d'), { draft: true });
});
afterEach(() => { document.body.innerHTML = ''; store.closeProject(); vi.unstubAllGlobals(); });

describe('how often a beat counts', () => {
  it('opens a stored rule on its choice and stores numbers', async () => {
    const { host, now } = fields(CONDITIONS.beat.fields, { every: 4 });
    const select = host.querySelector('select')!;
    expect(select.selectedOptions[0].textContent).toBe('Every 4 beats');
    pick(select, '0.5');
    await wait();
    expect(now.params).toEqual({ every: 0.5 });
    expect(select.selectedOptions[0].textContent).toBe('Twice a beat');
  });

  it('leaves a choice in words as words', async () => {
    const { host, now } = fields(CONDITIONS.onBeat.fields, { window: 'normal' });
    pick(host.querySelector('select')!, 'strict');
    await wait();
    expect(now.params).toEqual({ window: 'strict' });
  });
});

describe('the song of a rule', () => {
  it('opens a stored rule on its song, unchanged', () => {
    const { host, now } = fields(ACTIONS.playMusic.fields, { song: RACE.id, restart: true });
    expect(host.textContent).toContain(RACE.name);
    expect(now.params).toEqual({ song: RACE.id, restart: true });
  });

  it('comes from our list, by a tap, and has nowhere to type a name or an address or to choose a file', async () => {
    const { host, now } = fields(ACTIONS.playMusic.fields, { song: '', restart: false });
    const field = host.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    expect(field.textContent).toContain('Choose a song…');
    field.click();
    await wait();
    // The one input is the switch "Start it again if it is playing already".
    expect([...host.querySelectorAll('input, textarea, [contenteditable]')].map((e) => e.getAttribute('type'))).toEqual(['checkbox']);
    button(host, PICNIC.name)!.click();
    await wait();
    expect(now.params.song).toBe(PICNIC.id);
    expect(field.textContent).toContain(PICNIC.name);
    // The tap plays it, so the list stays until the maker closes it.
    expect(field.getAttribute('aria-expanded')).toBe('true');
    field.click();
    await wait();
    expect(button(host, `Play ${RACE.name}`)).toBeUndefined();
  });

  it('says so when we do not have the song', () => {
    const { host } = fields(ACTIONS.playMusic.fields, { song: 'bohemian-rhapsody' });
    expect(host.textContent).toContain('bohemian-rhapsody (we do not have this song)');
  });
});

describe('two fields beside each other', () => {
  it('share the width of the card: a list and a field for a new name pushed the number off a 360 px phone', () => {
    const { host } = fields(ACTIONS.addVar.fields, { name: 'score', value: 2 });
    expect((host.firstElementChild as HTMLElement).style.gridTemplateColumns.replaceAll('0px', '0')).toBe('minmax(0, 1fr) minmax(0, 1fr)');
  });
});

describe('a button of a screen', () => {
  function editor(first: Action[]) {
    const now = { actions: first };
    const host = mount(() => {
      const [actions, setActions] = useState(first);
      now.actions = actions;
      return h(ActionEditor, { label: 'On tap', actions, onChange: setActions } as never);
    });
    return { host, now };
  }

  it('can change and stop the music', async () => {
    const { host, now } = editor([{ type: 'playSound', params: { preset: 'click' } }]);
    pick(host.querySelector('select')!, 'playMusic');
    await wait();
    expect(now.actions).toEqual([{ type: 'playMusic', params: { song: '' } }]);
    host.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
    await wait();
    button(host, RACE.name)!.click();
    await wait();
    expect(now.actions).toEqual([{ type: 'playMusic', params: { song: RACE.id } }]);
    pick(host.querySelector('select')!, 'stopMusic');
    await wait();
    expect(now.actions).toEqual([{ type: 'stopMusic', params: { seconds: 1 } }]);
  });
});

describe('the words', () => {
  it('name the beat and the song', () => {
    expect([0.5, 1, 4].map((every) => describeCondition({ type: 'beat', params: { every } }))).toEqual(['twice a beat', 'every beat', 'every 4 beats']);
    expect(describeAction({ type: 'playMusic', params: { song: RACE.id } })).toBe('Change the music to Gecko Grand Prix');
  });

  // french.test.ts holds every type to the engine's English, but with one set of params; these have words of their own.
  it('are the engine’s for every choice of the lists', () => {
    const conditions: Condition[] = [...CONDITIONS.beat.fields[0].options!.map((o) => ({ type: 'beat' as const, params: { every: Number(o.value) } })), ...CONDITIONS.onBeat.fields[0].options!.map((o) => ({ type: 'onBeat' as const, params: { window: o.value } }))];
    expect(conditions).toHaveLength(8);
    for (const c of conditions) expect(describeCondition(c)).toBe(englishCondition(c));
    for (const a of [{ type: 'playMusic', params: { song: RACE.id } }, { type: 'playMusic', params: { song: '' } }, { type: 'stopMusic', params: { seconds: 2 } }] as Action[]) expect(describeAction(a)).toBe(englishAction(a));
  });
});
