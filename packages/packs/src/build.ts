import { IMAGE_LOOKS, type ImageLook, type ImageLookId } from '@sap/assets';
import { checkAtlasFiles, validateAtlasManifest, type AtlasManifest, type PackFile } from '@sap/deck/atlas';
import { ART_SLOTS, packIssues, type RgbaImage } from '@sap/deck/art';
import { describeIssues } from '@sap/deck';
import { planAtlases, type AtlasPlan, type PackedFrame } from './atlas';
import { frameSources, type FrameSource } from './frames';
import { firstArtRow, flatColours, hardenAlpha, paletteFor, quantize } from './pixels';
import type { Shell } from './shell';
import { packSounds, soundSource } from './sounds';
import { decodeWebp, encodeWebp } from './webp';

/**
 * `buildPack(look)` (v2.0 step 7): a library look to a pack. Every frame source is rasterized at its slot's size by
 * the headless shell, hardened (hard alpha: the translucent auras go), counted for the palette (the look's own
 * colours, then the blends its overlays make, 32 at most), quantized to it, laid into the atlases (lossless WebP),
 * and the manifest written with the `own` license on every asset. The result is checked as the pipeline checks any
 * pack (`validateAtlasManifest`, the fixed manifest's `packIssues`, `checkAtlasFiles` on the WebP decoded back) and
 * a pack with an issue is a thrown error, never a file.
 */
export interface BuiltPack {
  look: ImageLook;
  manifest: AtlasManifest;
  /** Every file beside `pack.json`, by name. */
  files: Map<string, Uint8Array>;
  /** The frames as laid (the contact sheet draws them). */
  frames: PackedFrame[];
  atlases: AtlasPlan[];
}

export class PackBuildError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PackBuildError';
  }
}

/** Renders every source at its slot's size. */
export async function renderSources(sources: ReadonlyArray<FrameSource>, shell: Shell): Promise<Array<FrameSource & { image: RgbaImage }>> {
  const out: Array<FrameSource & { image: RgbaImage }> = [];
  for (const source of sources) {
    const spec = ART_SLOTS[source.kind];
    const image = await shell.render(source.svg, spec.w, spec.h);
    out.push({ ...source, image });
  }
  return out;
}

/** The look's own eleven colours, as the palette starts. */
export const lookColours = (look: ImageLook): string[] => Object.values(look.palette).map((c) => c.toLowerCase());

export async function buildPack(lookId: ImageLookId, shell: Shell): Promise<BuiltPack> {
  const look = IMAGE_LOOKS[lookId];
  const rendered = await renderSources(frameSources(lookId), shell);
  const hardened = rendered.map((f) => ({ ...f, image: hardenAlpha(f.image) }));
  const counts = new Map<number, number>();
  for (const f of hardened) flatColours(f.image, counts);
  const palette = paletteFor(lookColours(look), counts);
  const frames: PackedFrame[] = hardened.map((f) => ({ slot: f.slot, pose: f.pose, image: quantize(f.image, palette) }));
  const atlases = planAtlases(frames);
  const files = new Map<string, Uint8Array>();
  for (const atlas of atlases) files.set(atlas.file, encodeWebp(atlas.image));
  const sounds = packSounds(lookId);
  for (const sound of sounds) files.set(sound.file, sound.bytes);
  const slotIds = [...new Set(frames.map((f) => f.slot))];
  const sourceOf = new Map(rendered.map((f) => [f.slot, f.source]));
  // A layer's first row with art: the runtime draws it from there (the sky above is its own), a quarter of the pixels.
  const tops = new Map(frames.filter((f) => rendered.find((r) => r.slot === f.slot)?.kind === 'layer').map((f) => [`${f.slot}.${f.pose}`, firstArtRow(f.image)]));
  const manifest: AtlasManifest = {
    v: 1,
    pack: look.id,
    name: look.label,
    palette,
    atlases: atlases.map((a) => ({ file: a.file, w: a.w, h: a.h, bytes: files.get(a.file)?.length ?? 0 })),
    slots: slotIds.map((id) => ({
      id,
      frames: atlases.flatMap((a) =>
        a.frames
          .filter((f) => f.slot === id)
          .map((f) => {
            const top = tops.get(`${f.slot}.${f.pose}`);
            return { pose: f.pose, atlas: a.file, x: f.x, y: f.y, ...(top !== undefined && top > 0 ? { top } : {}) };
          }),
      ),
      license: 'own',
      source: sourceOf.get(id) ?? 'the library',
    })),
    sounds: sounds.map((s) => ({ id: s.id, kind: s.kind, file: s.file, bytes: s.bytes.length, license: 'own', source: soundSource(lookId) })),
  };
  const problems = checkBuiltPack(manifest, files);
  if (problems.length) throw new PackBuildError(`the ${look.label} pack does not pass:\n${problems.join('\n')}`);
  return { look, manifest, files, frames, atlases };
}

/** Every check the pipeline runs on a pack, from its manifest and files (the atlases decoded back from their WebP). */
export function checkBuiltPack(manifest: unknown, files: ReadonlyMap<string, Uint8Array>): string[] {
  const valid = validateAtlasManifest(manifest);
  if (!valid.ok) return [describeIssues(valid.issues)];
  const problems = packIssues(valid.deck).map((i) => `${i.path}: ${i.message}`);
  const packFiles: Record<string, PackFile> = {};
  for (const [name, bytes] of files) {
    const entry: PackFile = { bytes: bytes.length };
    if (name.endsWith('.webp')) {
      try {
        entry.image = decodeWebp(bytes);
      } catch (error) {
        problems.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    packFiles[name] = entry;
  }
  const checked = checkAtlasFiles(valid.deck, packFiles);
  for (const issue of checked.issues) problems.push(`${issue.path}: ${issue.message}`);
  return problems;
}
