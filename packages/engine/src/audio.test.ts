import { getManifest, randomGame } from '@sap/templates';
import { describe, expect, it, vi } from 'vitest';
import { GESTURE_EVENTS, SoundBank, type AudioContextLike, type AudioSourceLike } from './audio';
import { OVER_STING_DELAY, Player } from './player';
import type { Template } from './template';
import { getTemplate } from './templates/index';

/** A Web Audio stand-in: records contexts, starts and state changes. */
function fakeAudio({ startsRunning = false, resumeWorks = true } = {}) {
  const contexts: FakeContext[] = [];
  class FakeContext implements AudioContextLike {
    state = startsRunning ? 'running' : 'suspended';
    currentTime = 2;
    destination = { node: 'speakers' };
    started: Array<{ buffer: unknown; when: number | undefined }> = [];
    resume = vi.fn(async () => {
      if (!resumeWorks) throw new Error('not allowed to start');
      this.state = 'running';
    });
    suspend = vi.fn(async () => {
      this.state = 'suspended';
    });
    close = vi.fn(async () => {
      this.state = 'closed';
    });
    decodeAudioData = vi.fn(async (data: ArrayBuffer) => {
      if (data.byteLength === 0) throw new Error('not audio');
      return { decodedBytes: data.byteLength };
    });
    createBufferSource(): AudioSourceLike {
      const source: AudioSourceLike = { buffer: null, connect: vi.fn(), start: (when?: number) => void this.started.push({ buffer: source.buffer, when }) };
      return source;
    }
    createGain() {
      return { gain: { value: 1 }, connect: vi.fn() };
    }
  }
  const createContext = vi.fn(() => {
    const context = new FakeContext();
    contexts.push(context);
    return context;
  });
  const load = vi.fn(async (url: string) => (url.includes('broken') ? new ArrayBuffer(0) : url.includes('missing') ? null : new ArrayBuffer(url.length)));
  return { contexts, createContext, load };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const URLS = { hit: 'https://feed.test/library/tap-timing/hit/chip.wav', over: 'https://feed.test/library/tap-timing/over/chip.wav' };

describe('SoundBank (step 19)', () => {
  it('makes nothing before unlock: no context, no fetch, no sound', async () => {
    const audio = fakeAudio();
    const bank = new SoundBank({ urls: URLS, ...audio, gestureTarget: null });
    expect(bank.state).toBe('locked');
    expect(bank.play('hit')).toBe(false);
    bank.suspend();
    bank.resume();
    await settle();
    expect(audio.createContext).not.toHaveBeenCalled();
    expect(audio.load).not.toHaveBeenCalled();
    expect(bank.contextState).toBeNull();
  });

  it('unlocks once: one context, every file loaded and decoded, then each sound starts on time', async () => {
    const audio = fakeAudio();
    const heard: Array<[string, boolean]> = [];
    const bank = new SoundBank({ urls: URLS, ...audio, gestureTarget: null, onPlay: (slot, played) => heard.push([slot, played]) });
    bank.unlock();
    expect(bank.play('hit'), 'not decoded yet: dropped, not queued').toBe(false);
    bank.unlock();
    await settle();
    expect(audio.createContext).toHaveBeenCalledTimes(1);
    expect(audio.load.mock.calls.map(([url]) => url)).toEqual([URLS.hit, URLS.over]);
    expect(bank.ready).toBe(2);
    expect(bank.state).toBe('on');
    const context = audio.contexts[0]!;
    expect(context.resume).toHaveBeenCalled();
    expect(bank.play('hit')).toBe(true);
    expect(bank.play('over', 0.25)).toBe(true);
    expect(bank.play('miss'), 'a slot the game left empty').toBe(false);
    expect(context.started).toEqual([
      { buffer: { decodedBytes: URLS.hit.length }, when: 2 },
      { buffer: { decodedBytes: URLS.over.length }, when: 2.25 },
    ]);
    expect(heard).toEqual([['hit', false], ['hit', true], ['over', true], ['miss', false]]);
  });

  it('starts muted when asked: unlock creates nothing until sound is turned on', async () => {
    const audio = fakeAudio();
    const bank = new SoundBank({ urls: URLS, ...audio, muted: true, gestureTarget: null });
    expect(bank.isMuted, 'muted before the unlock too (step 32)').toBe(true);
    bank.unlock();
    await settle();
    expect(bank.state).toBe('muted');
    expect(audio.createContext).not.toHaveBeenCalled();
    expect(bank.play('hit')).toBe(false);
    bank.setMuted(false);
    await settle();
    expect(bank.state).toBe('on');
    expect(bank.isMuted).toBe(false);
    expect(bank.play('hit')).toBe(true);
    bank.setMuted(true);
    expect(audio.contexts[0]!.suspend).toHaveBeenCalled();
    expect(bank.play('hit')).toBe(false);
  });

  it('resumes a context the browser kept suspended on the next gesture in the frame, then stops listening', async () => {
    const audio = fakeAudio({ resumeWorks: false });
    const target = new EventTarget();
    const add = vi.spyOn(target, 'addEventListener');
    const remove = vi.spyOn(target, 'removeEventListener');
    const bank = new SoundBank({ urls: URLS, ...audio, gestureTarget: target });
    bank.unlock();
    await settle();
    const context = audio.contexts[0]!;
    expect(context.state).toBe('suspended');
    expect(add.mock.calls.map(([type]) => type)).toEqual([...GESTURE_EVENTS]);
    context.resume.mockImplementation(async () => {
      context.state = 'running';
    });
    target.dispatchEvent(new Event('pointerdown'));
    await settle();
    expect(context.state).toBe('running');
    expect(remove.mock.calls.map(([type]) => type)).toEqual([...GESTURE_EVENTS]);
  });

  it('stays silent without Web Audio, with a file that does not load or decode, and once destroyed', async () => {
    const none = new SoundBank({ urls: URLS, createContext: () => null, gestureTarget: null });
    none.unlock();
    expect(none.state).toBe('unsupported');
    expect(none.play('hit')).toBe(false);

    const audio = fakeAudio({ startsRunning: true });
    const bank = new SoundBank({ urls: { hit: 'https://feed.test/broken.wav', miss: 'https://feed.test/missing.wav', over: URLS.over }, ...audio, gestureTarget: null });
    bank.unlock();
    await settle();
    expect(bank.ready).toBe(1);
    expect(bank.play('hit')).toBe(false);
    expect(bank.play('over')).toBe(true);
    bank.destroy();
    expect(bank.state).toBe('closed');
    expect(audio.contexts[0]!.close).toHaveBeenCalled();
    expect(bank.play('over')).toBe(false);
  });
});

/** A frame clock the test advances by hand (as in player.test.ts). */
function clock() {
  const queue = new Map<number, (t: number) => void>();
  let id = 0;
  let t = 0;
  return {
    raf: (cb: (t: number) => void) => {
      queue.set((id += 1), cb);
      return id;
    },
    caf: (handle: number) => void queue.delete(handle),
    frames(n: number) {
      for (let i = 0; i < n; i += 1) {
        t += 16;
        const pending = [...queue.values()];
        queue.clear();
        for (const cb of pending) cb(t);
      }
    },
  };
}

/** Asks for the `hit` sound on every frame, and ends the run after `endAfter` frames. */
function noisy(endAfter = Infinity): Template {
  return {
    id: 'tap-timing',
    create(ctx) {
      let frames = 0;
      return {
        start: () => {
          frames = 0;
        },
        tick: () => {
          frames += 1;
          ctx.sound?.play('hit');
          if (frames >= endAfter) ctx.emit.over(7);
        },
      };
    },
  };
}

function playerWith(template: Template, extra: { muted?: boolean } = {}) {
  const manifest = getManifest('tap-timing')!;
  const game = randomGame(manifest, 3, { overrides: { assets: { hero: 'https://feed.test/library/tap-timing/hero/neon.svg', target: 'https://feed.test/t.svg', ...URLS } } });
  const audio = fakeAudio({ startsRunning: true });
  const heard: Array<[string, boolean]> = [];
  const c = clock();
  const player = new Player({ canvas: document.createElement('canvas'), game, manifest, template, raf: c.raf, caf: c.caf, loadImage: async () => null, ...extra, audio: { ...audio, gestureTarget: null, onPlay: (slot, played) => heard.push([slot, played]) } });
  return { player, audio, heard, c };
}

describe('the Player and sound (step 19)', () => {
  it('keeps a preview silent: no context, no fetch, no request reaches the bank', async () => {
    const { player, audio, heard, c } = playerWith(noisy());
    player.start('preview');
    c.frames(30);
    await settle();
    expect(player.sound.state).toBe('locked');
    expect(audio.createContext).not.toHaveBeenCalled();
    expect(audio.load).not.toHaveBeenCalled();
    expect(heard).toEqual([]);
  });

  it('turns sound on with the first play start (the Play tap) and loads only the sound slots', async () => {
    const { player, audio, heard, c } = playerWith(noisy());
    player.start('play');
    expect(player.sound.state).toBe('on');
    await settle();
    expect(audio.load.mock.calls.map(([url]) => url).sort()).toEqual([URLS.hit, URLS.over].sort());
    c.frames(3);
    expect(heard).toEqual([['hit', true], ['hit', true], ['hit', true]]);
    expect(audio.contexts[0]!.started).toHaveLength(3);
  });

  it('pauses the sound with the game, plays the sting at game over, and goes quiet in a preview again', async () => {
    const { player, audio, heard, c } = playerWith(noisy(2));
    player.start('play');
    await settle();
    c.frames(1);
    player.pause();
    const context = audio.contexts[0]!;
    expect(context.suspend).toHaveBeenCalledTimes(1);
    c.frames(5);
    player.resume();
    expect(context.resume).toHaveBeenCalled();
    c.frames(3);
    expect(player.state).toBe('over');
    expect(heard).toEqual([['hit', true], ['hit', true], ['over', true]]);
    expect(context.started.at(-1)?.when).toBe(context.currentTime + OVER_STING_DELAY);
    player.start('preview');
    expect(context.suspend).toHaveBeenCalledTimes(2);
    c.frames(5);
    expect(heard).toHaveLength(3);
  });

  it('respects mute: muted from the start or turned off mid-run, kept across restarts', async () => {
    const { player, audio, heard, c } = playerWith(noisy(), { muted: true });
    player.start('play');
    c.frames(2);
    await settle();
    expect(player.sound.state).toBe('muted');
    expect(audio.createContext).not.toHaveBeenCalled();
    expect(heard).toEqual([['hit', false], ['hit', false]]);
    player.setMuted(false);
    await settle();
    player.restart();
    c.frames(1);
    expect(heard.at(-1)).toEqual(['hit', true]);
    player.setMuted(true);
    player.restart();
    c.frames(1);
    expect(heard.at(-1)).toEqual(['hit', false]);
    player.destroy();
    expect(player.sound.state).toBe('closed');
  });

  it('the first-party templates ask for their sounds while playing (tap-timing: a stray tap is a miss)', async () => {
    const { player, heard } = playerWith(getTemplate('tap-timing')!);
    player.start('play');
    await settle();
    const canvas = (player as unknown as { canvas: HTMLCanvasElement }).canvas;
    const press = (type: string) => {
      const e = new MouseEvent(type, { clientX: 100, clientY: 300 });
      Object.defineProperty(e, 'isPrimary', { value: true });
      Object.defineProperty(e, 'pointerId', { value: 1 });
      canvas.dispatchEvent(e);
    };
    press('pointerdown');
    press('pointerup');
    expect(heard.map(([slot]) => slot)).toContain('miss');
  });
});
