/**
 * A remix's recorded sounds are kept as WAV (mono, 16-bit PCM): every browser decodes it, where a phone's own recording
 * (WebM/Opus on Android, MP4/AAC on an iPhone) does not play everywhere. Two seconds at 16 kHz is 64 KB (and 16 kHz mono is what the speech check listens to).
 * Plain TS with no imports (the studio and the tests).
 */

export const WAV_RATE = 16000;

/** Mono 16-bit PCM WAV of samples in -1..1, brought up so the loudest sample is at `peak` (quiet takes are heard). */
export function encodeWav(samples: Float32Array, sampleRate = WAV_RATE, peak = 0.95): Uint8Array {
  let max = 0;
  for (let i = 0; i < samples.length; i++) max = Math.max(max, Math.abs(samples[i] ?? 0));
  const gain = max > 0.01 ? Math.min(8, peak / max) : 1;
  const data = samples.length * 2;
  const out = new Uint8Array(44 + data);
  const v = new DataView(out.buffer);
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); v.setUint32(4, 36 + data, true); text(8, 'WAVE');
  text(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, data, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, (samples[i] ?? 0) * gain));
    v.setInt16(44 + i * 2, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true);
  }
  return out;
}

/** Mixes channels down to one and resamples (linear) to `rate`, keeping at most `maxMs`. */
export function monoAt(channels: Float32Array[], fromRate: number, rate = WAV_RATE, maxMs = Infinity): Float32Array {
  const n = channels[0]?.length ?? 0;
  const mono = new Float32Array(n);
  for (const c of channels) for (let i = 0; i < n; i++) mono[i]! += (c[i] ?? 0) / channels.length;
  const want = Math.min(Math.floor((n * rate) / fromRate), Math.floor((maxMs / 1000) * rate));
  const out = new Float32Array(Math.max(0, want));
  const step = fromRate / rate;
  for (let i = 0; i < out.length; i++) {
    const x = i * step, k = Math.floor(x), f = x - k;
    out[i] = (mono[k] ?? 0) * (1 - f) + (mono[k + 1] ?? mono[k] ?? 0) * f;
  }
  return out;
}

/** Cuts the quiet off both ends (below `floor`), keeping `padMs` around the sound. */
export function trimSilence(samples: Float32Array, rate = WAV_RATE, floor = 0.02, padMs = 60): Float32Array {
  let a = 0, b = samples.length - 1;
  while (a < b && Math.abs(samples[a] ?? 0) < floor) a++;
  while (b > a && Math.abs(samples[b] ?? 0) < floor) b--;
  if (b <= a) return samples;
  const pad = Math.round((padMs / 1000) * rate);
  return samples.slice(Math.max(0, a - pad), Math.min(samples.length, b + pad + 1));
}

/** A WAV's length in milliseconds (0 when it is not a PCM WAV this module wrote). */
export function wavMs(bytes: Uint8Array): number {
  if (bytes.length < 44 || String.fromCharCode(...bytes.slice(0, 4)) !== 'RIFF' || String.fromCharCode(...bytes.slice(8, 12)) !== 'WAVE') return 0;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rate = v.getUint32(24, true), block = v.getUint16(32, true), data = v.getUint32(40, true);
  return rate && block ? Math.round((data / block / rate) * 1000) : 0;
}
