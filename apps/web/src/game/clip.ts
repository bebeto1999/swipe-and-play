import type { GameMessage } from '@sap/shared/bridge';
import { MOMENT_MEDIA_RULES, clipBlobOk, clipContainerOk } from '@sap/shared/moments';

/**
 * Part 6, "Share my run": the clip a game's frame hands over at game over (`sap:clip`, the rolling recorder
 * `packages/mminer/src/play/keep-clip.ts`, hosted at `/assets/sap-keep-<sha8>.js` on the game origin), checked again here.
 * The frame is UNTRUSTED (a Studio game is a creator's code on the game origin and can post anything): the host bridge
 * takes the answer only from that card's own frame window (`event.source`, `HostBridge`'s `source`), and this takes it only
 * as a real video Blob under the clip's cap, of a length the server takes, whose first bytes are the container its type
 * says. The server sniffs it again and the worker decodes it to its end; nothing here is shown to anyone but the player.
 */
export interface TakenClip {
  blob: Blob;
  /** Its length by the frame's own clock (ms). */
  ms: number;
  type: string;
  width: number;
  height: number;
  /** Whether the game's sound is in it. */
  sound: boolean;
}

/** The first bytes of a Blob (FileReader where the Blob has no `arrayBuffer`). */
export async function readHead(blob: Blob, bytes = 64): Promise<Uint8Array> {
  const part = blob.slice(0, bytes);
  if (typeof part.arrayBuffer === 'function') return new Uint8Array(await part.arrayBuffer());
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(part);
  });
}

const size = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 4096 ? Math.round(value) : 0);

/** The frame's answer as a clip the app may offer to share, or null (a problem, or anything that does not check out). */
export async function checkClipAnswer(message: GameMessage): Promise<TakenClip | null> {
  if (message.type !== 'sap:clip' || message.problem !== undefined) return null;
  const { clip, ms } = message;
  if (!clipBlobOk(clip)) return null;
  const rules = MOMENT_MEDIA_RULES.clip;
  if (typeof ms !== 'number' || !(ms >= rules.minMs && ms <= rules.maxMs)) return null;
  try {
    if (!clipContainerOk(clip.type, await readHead(clip))) return null;
  } catch {
    return null;
  }
  return { blob: clip, ms: Math.round(ms), type: clip.type, width: size(message.width), height: size(message.height), sound: message.sound === true };
}
