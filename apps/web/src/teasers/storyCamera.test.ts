import { afterEach, describe, expect, it, vi } from 'vitest';
import { cameraPermission, openStoryCamera, recordStoryCamera } from './storyCamera';

// Stories: the maker's own camera. The browser's parts (mediaDevices, permissions, MediaRecorder) are fakes here; the real
// camera runs in tests/e2e/teasers.spec.ts with Chromium's fake device.

const stream = (audio = 0) => ({ getAudioTracks: () => new Array(audio).fill({}), getTracks: () => [] }) as unknown as MediaStream;

function withDevices(getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>, permissions?: { query: (what: { name: string }) => Promise<{ state: string }> }) {
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia }, ...(permissions ? { permissions } : {}) });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the story camera: the permission, read before anything is asked', () => {
  it('no camera API here (an insecure page, an old browser): unsupported', async () => {
    vi.stubGlobal('navigator', {});
    expect(await cameraPermission()).toBe('unsupported');
    expect(await openStoryCamera('environment', false)).toBe('unsupported');
  });

  it('says granted and denied as the browser does; prompt when it would ask, or does not tell', async () => {
    for (const [state, read] of [['granted', 'granted'], ['denied', 'denied'], ['prompt', 'prompt']] as const) {
      withDevices(async () => stream(), { query: async () => ({ state }) });
      expect(await cameraPermission()).toBe(read);
    }
    withDevices(async () => stream(), { query: async () => Promise.reject(new TypeError('camera is not a permission here')) });
    expect(await cameraPermission()).toBe('prompt');
    withDevices(async () => stream());
    expect(await cameraPermission(), 'no permissions API at all').toBe('prompt');
  });
});

describe('the story camera: opening', () => {
  it('asks for the lens that was picked; the microphone only when asked (16 and over)', async () => {
    const asked: MediaStreamConstraints[] = [];
    withDevices(async (constraints) => {
      asked.push(constraints);
      return stream();
    });
    await openStoryCamera('environment', false);
    await openStoryCamera('user', true);
    expect(asked[0]?.audio).toBe(false);
    expect((asked[0]?.video as MediaTrackConstraints).facingMode).toEqual({ ideal: 'environment' });
    expect(asked[1]?.audio).toBeTruthy();
    expect((asked[1]?.video as MediaTrackConstraints).facingMode).toEqual({ ideal: 'user' });
  });

  it('the microphone refused: the camera alone (a photo and a silent video still work)', async () => {
    const asked: MediaStreamConstraints[] = [];
    const alone = stream();
    withDevices(async (constraints) => {
      asked.push(constraints);
      if (constraints.audio) throw Object.assign(new Error('no mic'), { name: 'NotAllowedError' });
      return alone;
    });
    expect(await openStoryCamera('environment', true)).toBe(alone);
    expect(asked.map((c) => Boolean(c.audio))).toEqual([true, false]);
  });

  it('says why it did not open: refused, no camera, or something else', async () => {
    const failing = (name: string) => withDevices(async () => Promise.reject(Object.assign(new Error(name), { name })));
    failing('NotAllowedError');
    expect(await openStoryCamera('environment', false)).toBe('denied');
    failing('SecurityError');
    expect(await openStoryCamera('environment', false)).toBe('denied');
    failing('NotFoundError');
    expect(await openStoryCamera('environment', false)).toBe('no-device');
    failing('NotReadableError');
    expect(await openStoryCamera('environment', true)).toBe('failed');
  });
});

describe('the story camera: a video while the shutter is held', () => {
  class FakeRecorder {
    static supported = (type: string) => type.startsWith('video/webm');
    static isTypeSupported = (type: string) => FakeRecorder.supported(type);
    static made: FakeRecorder[] = [];
    state = 'inactive';
    mimeType: string;
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(
      public stream: MediaStream,
      public options: { mimeType: string; audioBitsPerSecond?: number },
    ) {
      this.mimeType = options.mimeType;
      FakeRecorder.made.push(this);
    }
    start() {
      this.state = 'recording';
    }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob(['video-bytes'], { type: this.mimeType }) });
      this.onstop?.();
    }
  }

  it('records until it is let go, in a type this browser makes, with the sound when the stream has one', async () => {
    FakeRecorder.made = [];
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    vi.useFakeTimers();
    const took = recordStoryCamera(stream(1), 15_000);
    expect(typeof took).toBe('object');
    if (typeof took === 'string') return;
    expect(FakeRecorder.made[0]?.options.mimeType).toMatch(/^video\/webm;codecs=vp8,opus/);
    expect(FakeRecorder.made[0]?.options.audioBitsPerSecond).toBeGreaterThan(0);
    vi.advanceTimersByTime(4_000);
    took.stop();
    const made = await took.done;
    expect(made?.blob.size).toBeGreaterThan(0);
    expect(made?.mime).toMatch(/^video\/webm/);
    expect(made?.ms).toBeGreaterThanOrEqual(3_900);
    expect(made?.ms).toBeLessThanOrEqual(15_000);
    // A silent stream (under 16): a type with no sound track, no audio bitrate.
    recordStoryCamera(stream(0), 15_000);
    expect(FakeRecorder.made[1]?.options.mimeType).toBe('video/webm;codecs=vp8');
    expect(FakeRecorder.made[1]?.options.audioBitsPerSecond).toBeUndefined();
  });

  it('stops by itself at the limit (15 s)', async () => {
    FakeRecorder.made = [];
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    vi.useFakeTimers();
    const took = recordStoryCamera(stream(), 15_000);
    if (typeof took === 'string') throw new Error(took);
    vi.advanceTimersByTime(15_000);
    const made = await took.done;
    expect(FakeRecorder.made[0]?.state).toBe('inactive');
    expect(made?.ms).toBe(15_000);
  });

  it('a browser that cannot record says so', () => {
    vi.stubGlobal('MediaRecorder', undefined);
    expect(recordStoryCamera(stream(), 15_000)).toBe('unsupported');
    const none = class extends FakeRecorder {
      static override isTypeSupported = () => false;
    };
    vi.stubGlobal('MediaRecorder', none);
    expect(recordStoryCamera(stream(), 15_000)).toBe('unsupported');
  });
});
