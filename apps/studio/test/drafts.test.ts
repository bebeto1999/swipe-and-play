/**
 * Saving by hand (the owner, 2026-12-09): a new game, an opened example or an AI-made game is a draft
 * with developer mode on; it reaches My projects only when the creator saves it, and leaving a draft
 * worth keeping asks Save / Don't save / Keep editing. A draft survives a reload in its own slot.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The router and the session read location.hash: a stand-in for Node.
(globalThis as { location?: { hash: string } }).location ??= { hash: '' };

const { newProject } = await import('@sap/mminer/core/defaults');
const { getMeta, listProjects, loadProject, putBlob, getBlob } = await import('@sap/mminer/storage/db');
const store = await import('@/studio/store');
const { readyToLeave, savePrompt, needsSavePrompt, leaveStudio } = await import('@/studio/leave');
const { createEmpty, openExample, openSaved } = await import('@/studio/screens/games/actions');
const { restoreLastProject, openGameById } = await import('@/studio/session');
const { EXAMPLES } = await import('@sap/mminer/examples');

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const listed = async () => (await listProjects()).map((s) => s.id);
const slot = () => getMeta<{ project: { id: string } } | null>('draft', null);

/** Answers the save prompt once it is up. */
async function answer(choice: 'save' | 'discard' | 'stay') {
  for (let i = 0; i < 50 && !savePrompt.peek(); i++) await wait(5);
  const q = savePrompt.peek();
  if (!q) throw new Error('no save prompt');
  q.answer(choice);
}

beforeEach(async () => {
  store.closeProject();
  for (const s of await listProjects()) await (await import('@sap/mminer/storage/db')).deleteProject(s.id);
  await wait(20);
});

describe('a new game is a draft', () => {
  it('opens with developer mode on and stays out of My projects through edits and saveNow', async () => {
    await createEmpty('2d');
    const p = store.project.peek()!;
    expect(p.settings.developer).toBe(true);
    expect(store.kept.peek()).toBe(false);
    store.update((d) => { d.name = 'Changed'; });
    await store.saveNow();
    await wait(700);
    expect(await listed()).toEqual([]);
    // The draft slot has it, for a reload.
    expect((await slot())?.project.id).toBe(p.id);
  });

  it('opens an example as a draft with developer mode on, and an untouched one leaves without a question', async () => {
    const ex = EXAMPLES[0];
    await openExample(ex.id);
    expect(store.project.peek()?.example).toBe(ex.id);
    expect(store.project.peek()?.settings.developer).toBe(true);
    expect(store.kept.peek()).toBe(false);
    expect(needsSavePrompt()).toBe(false);
    expect(await readyToLeave()).toBe(true);
    expect(savePrompt.peek()).toBeNull();
    expect(store.project.peek()).toBeNull();
    expect(await listed()).toEqual([]);
  });
});

describe('the save prompt on leaving a changed draft', () => {
  it('Keep editing stays in the game, still unsaved', async () => {
    await createEmpty('3d');
    store.update((d) => { d.name = 'Mine'; });
    const leaving = readyToLeave();
    await answer('stay');
    expect(await leaving).toBe(false);
    expect(store.project.peek()?.name).toBe('Mine');
    expect(await listed()).toEqual([]);
  });

  it('Save puts it in My projects, and from then on it autosaves', async () => {
    await createEmpty('3d');
    const id = store.project.peek()!.id;
    store.update((d) => { d.name = 'Keeper'; });
    const leaving = readyToLeave();
    await answer('save');
    expect(await leaving).toBe(true);
    expect(await listed()).toEqual([id]);
    expect(store.kept.peek()).toBe(true);
    expect(await slot()).toBeNull();
    store.update((d) => { d.name = 'Keeper 2'; });
    await wait(700);
    expect((await loadProject(id))?.name).toBe('Keeper 2');
  });

  it("Don't save drops it, with any file imported into it", async () => {
    await createEmpty('2d');
    const id = store.project.peek()!.id;
    await putBlob(`${id}/photo`, new Blob(['x']));
    store.update((d) => { d.name = 'Gone'; });
    const leaving = readyToLeave();
    await answer('discard');
    expect(await leaving).toBe(true);
    expect(store.project.peek()).toBeNull();
    expect(await listed()).toEqual([]);
    expect(await slot()).toBeNull();
    expect(await getBlob(`${id}/photo`)).toBeUndefined();
  });

  it('asks before another game replaces a changed draft', async () => {
    await createEmpty('2d');
    store.update((d) => { d.name = 'First'; });
    const opening = createEmpty('3d');
    await answer('stay');
    await opening;
    expect(store.project.peek()?.name).toBe('First');
  });

  it('asks about an AI-made game even unchanged (worth keeping)', async () => {
    store.openProject(newProject('From the AI', '2d'), { draft: true, worth: true });
    expect(needsSavePrompt()).toBe(true);
  });
});

describe('the back arrow to Swipe & Play (the owner, 2026-12-09)', () => {
  it('goes to the app’s Create tab at once with no game open', async () => {
    const opened: string[] = [];
    expect(await leaveStudio((url) => opened.push(url))).toBe(true);
    expect(opened).toEqual(['/?create=1']);
  });

  it('settles a changed draft first: Keep editing stays, Save keeps it and then goes', async () => {
    await createEmpty('2d');
    const id = store.project.peek()!.id;
    store.update((d) => { d.name = 'Before leaving'; });
    const opened: string[] = [];
    const staying = leaveStudio((url) => opened.push(url));
    await answer('stay');
    expect(await staying).toBe(false);
    expect(opened).toEqual([]);
    expect(store.project.peek()?.name).toBe('Before leaving');
    const going = leaveStudio((url) => opened.push(url));
    await answer('save');
    expect(await going).toBe(true);
    expect(opened).toEqual(['/?create=1']);
    expect(await listed()).toEqual([id]);
    // Saved: the browser's own "Leave site?" warning has nothing to warn about.
    expect(needsSavePrompt()).toBe(false);
  });
});

describe('a saved game', () => {
  it('opens from My projects without a question and leaves after saving its last change', async () => {
    await createEmpty('2d');
    expect(await store.keepProject()).toBe(true);
    const id = store.project.peek()!.id;
    store.closeProject();
    await openSaved(id);
    expect(store.kept.peek()).toBe(true);
    store.update((d) => { d.name = 'Edited'; });
    expect(await readyToLeave()).toBe(true);
    expect(savePrompt.peek()).toBeNull();
    expect((await loadProject(id))?.name).toBe('Edited');
  });
});

describe('a reload', () => {
  it('brings the changed draft back as a draft, still out of My projects', async () => {
    await createEmpty('2d');
    const id = store.project.peek()!.id;
    store.update((d) => { d.name = 'Survivor'; });
    await wait(700);
    // The page reloads: nothing in memory.
    store.project.value = null;
    await restoreLastProject();
    expect(store.project.peek()?.id).toBe(id);
    expect(store.project.peek()?.name).toBe('Survivor');
    expect(store.kept.peek()).toBe(false);
    expect(await listed()).toEqual([]);
    store.project.value = null;
    expect((await openGameById(id))?.name).toBe('Survivor');
  });
});

describe('a full phone (2026-12-28)', () => {
  /** A device that takes no more: My projects refuses every write, as a browser out of space does. */
  function fullStorage() {
    const put = IDBObjectStore.prototype.put;
    return vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      if (this.name === 'projects') throw new DOMException('full', 'QuotaExceededError');
      return put.call(this, value, key);
    });
  }
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('the back arrow asks, says why, and does what the creator answers; the game stays unsaved in memory', async () => {
    await createEmpty('2d');
    await store.keepProject();
    store.update((d) => { d.name = 'Last change'; });
    const put = fullStorage();
    const asked = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal('confirm', asked);

    expect(await readyToLeave()).toBe(false);
    expect(asked).toHaveBeenCalledWith('Your last changes could not be saved on this device. Leave without them?');
    expect(store.toast.peek()).toMatchObject({ text: 'Could not save on this device' });
    expect(store.saved.peek()).toBe('unsaved');
    expect(store.project.peek()?.name).toBe('Last change');

    // Room again: nothing is asked, and the change is kept.
    put.mockRestore();
    expect(await readyToLeave()).toBe(true);
    expect(asked).toHaveBeenCalledTimes(1);
    expect((await listProjects()).map((s) => s.name)).toEqual(['Last change']);
  });

  it('left without the changes, the game is closed: no save comes after it, and the next game is neither asked about nor kept unasked', async () => {
    await createEmpty('2d');
    await store.keepProject();
    const id = store.project.peek()!.id;
    store.update((d) => { d.name = 'Given up'; });
    const put = fullStorage();
    const asked = vi.fn(() => true);
    vi.stubGlobal('confirm', asked);
    expect(await readyToLeave()).toBe(true);
    expect(store.project.peek()).toBeNull();
    put.mockRestore();
    await createEmpty('2d');
    expect(asked).toHaveBeenCalledTimes(1);
    // Longer than the 600 ms the next save would have come after.
    await new Promise((r) => setTimeout(r, 800));
    expect(await listed()).toEqual([id]);
    expect((await loadProject(id))?.name).toBe('My 2D game');
    expect(store.kept.peek()).toBe(false);
  });
});
