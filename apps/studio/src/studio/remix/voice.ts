/**
 * Remix: the player's voice. Up to three sounds of at most two seconds (the jump, the start of a run, its end),
 * recorded from the microphone and kept as WAV: mono, 16 kHz, 16-bit (every browser plays it, and it is what the
 * review's speech check listens to). Silence at either end is cut and a quiet take is brought up.
 */
import { t } from '@sap/shared/i18n';
import { VOICE_MAX_MS } from '@sap/shared/remix';
import { WAV_RATE, encodeWav, monoAt, trimSilence } from '@sap/shared/wav';
import { recordStream, type CaptureProblem } from '@sap/shared/capture';

export type { VoiceSlot } from '@sap/shared/remix';

/** What each sound is for, as the voice sheet says it. */
export const VOICE_SLOT_WORDS = {
  jump: { title: t('Jump'), hint: t('Plays each time the hero jumps. "Hop!", "Wheee!"') },
  start: { title: t('Start'), hint: t('Plays when a run starts. "Let\'s go!"') },
  end: { title: t('End'), hint: t('Plays when a run ends. "Noooo!", "Beat that!"') },
} as const;

/** PCM samples as a remix's sound: mono at WAV_RATE, at most VOICE_MAX_MS, silence cut. Pure (tested). */
export function voiceWav(channels: Float32Array[], sampleRate: number): Uint8Array | null {
  const mono = monoAt(channels, sampleRate, WAV_RATE, VOICE_MAX_MS);
  let peak = 0;
  for (let i = 0; i < mono.length; i++) peak = Math.max(peak, Math.abs(mono[i] ?? 0));
  if (peak < 0.02) return null;
  const cut = trimSilence(mono, WAV_RATE);
  // Less than a tenth of a second of sound: nothing was said.
  if (cut.length < WAV_RATE / 10) return null;
  return encodeWav(cut, WAV_RATE);
}

/**
 * Records up to two seconds from an open microphone. `done` resolves with the WAV, null when nothing was heard, or a
 * problem when the browser cannot record or read it back.
 */
export function recordVoice(stream: MediaStream): { stop: () => void; done: Promise<Uint8Array | null | CaptureProblem> } | CaptureProblem {
  const rec = recordStream(stream, 'voice', VOICE_MAX_MS + 250);
  if (typeof rec === 'string') return rec;
  const done = rec.done.then(async (take): Promise<Uint8Array | null | CaptureProblem> => {
    if (!take) return null;
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return 'unsupported';
      const ctx = new Ctx();
      try {
        const audio = await ctx.decodeAudioData(await take.blob.arrayBuffer());
        const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
        return voiceWav(channels, audio.sampleRate);
      } finally {
        void ctx.close();
      }
    } catch {
      return 'failed';
    }
  });
  return { stop: rec.stop, done };
}
