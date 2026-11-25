import { IMAGE_LOOKS, type ImageLook, type ImageLookId } from '@sap/assets';
import { checkAtlasFiles, validateAtlasManifest, type AtlasManifest, type PackFile } from '@sap/deck/atlas';
import { ART_SLOTS, packIssues, type ArtSlotKind, type LicenseTag, type RgbaImage } from '@sap/deck/art';
import { describeIssues } from '@sap/deck';
import { planAtlases, type AtlasPlan, type PackedFrame } from './atlas';
import { frameSources, type FrameSource } from './frames';
import { firstArtRow, flatColours, hardenAlpha, paletteFor, quantize } from './pixels';
import type { Shell } from './shell';
import { packSounds, soundSource } from './sounds';
import { decodeWebp, encodeWebp, riffIssue } from './webp';

/**
 * `buildPack(look)` (v2.0 step 7): a library look to a pack. Every frame source is rasterized at its slot's size by
 * the headless shell, hardened (hard alpha: the translucent auras go), counted for the palette (the look's own
 * colours, then the blends its overlays make, 32 at most), quantized to it, laid into the atlases (lossless WebP),
 * and the manifest written with the `own` license on every asset. The result is checked as the pipeline checks any
 * pack (`validateAtlasManifest`, the fixed manifest's `packIssues`, `checkAtlasFiles` on the WebP decoded back) and
 * a pack with an issue is a thrown error, never a file.
 */
export interface BuiltPack {
  /** The library look a pack was built from (step 7), absent for a generated pack (step 8). */
  look?: ImageLook;
  /** The theme in words (the look's tags, or the recipe's). */
  theme: string[];
  manifest: AtlasManifest;
  /** Every file beside `pack.json`, by name. */
  files: Map<string, Uint8Array>;
  /** The frames as laid (the contact sheet draws them). */
  frames: PackedFrame[];
  atlases: AtlasPlan[];
}

/** One frame going into a pack, with its slot's license and source (v2.0 step 8: a pack mixes `own`, `generated` and `cc0`). */
export interface PackFrameIn {
  slot: string;
  pose: string;
  kind: ArtSlotKind;
  image: RgbaImage;
  license: LicenseTag;
  source: string;
  credit?: string;
}

/** One sound going into a pack. */
export interface PackSoundIn {
  id: string;
  kind: 'sound' | 'loop';
  file: string;
  bytes: Uint8Array;
  license: LicenseTag;
  source: string;
  credit?: string;
}

/**
 * Frames (already hard-edged and on the palette) and sounds to a pack: laid into the atlases, encoded, the manifest
 * written (a slot's license and source from its first frame), then every check the pipeline runs (`checkBuiltPack`).
 * Shared by the library looks (step 7) and the sheets (step 8); a pack with an issue is a thrown error, never a file.
 */
export function assemblePack(input: { pack: string; name: string; theme: string[]; palette: string[]; frames: PackFrameIn[]; sounds: PackSoundIn[]; look?: ImageLook }): BuiltPack {
  const frames: PackedFrame[] = input.frames.map((f) => ({ slot: f.slot, pose: f.pose, image: f.image }));
  const atlases = planAtlases(frames);
  const files = new Map<string, Uint8Array>();
  for (const atlas of atlases) files.set(atlas.file, encodeWebp(atlas.image));
  for (const sound of input.sounds) files.set(sound.file, sound.bytes);
  const slotIds = [...new Set(frames.map((f) => f.slot))];
  const first = new Map<string, PackFrameIn>();
  for (const f of input.frames) if (!first.has(f.slot)) first.set(f.slot, f);
  // A layer's first row with art: the runtime draws it from there (the sky above is its own), a quarter of the pixels.
  const tops = new Map(input.frames.filter((f) => f.kind === 'layer').map((f) => [`${f.slot}.${f.pose}`, firstArtRow(f.image)]));
  const manifest: AtlasManifest = {
    v: 1,
    pack: input.pack,
    name: input.name,
    palette: input.palette,
    atlases: atlases.map((a) => ({ file: a.file, w: a.w, h: a.h, bytes: files.get(a.file)?.length ?? 0 })),
    slots: slotIds.map((id) => {
      const head = first.get(id);
      return {
        id,
        frames: atlases.flatMap((a) =>
          a.frames
            .filter((f) => f.slot === id)
            .map((f) => {
              const top = tops.get(`${f.slot}.${f.pose}`);
              return { pose: f.pose, atlas: a.file, x: f.x, y: f.y, ...(top !== undefined && top > 0 ? { top } : {}) };
            }),
        ),
        license: head?.license ?? 'own',
        source: head?.source ?? 'the library',
        ...(head?.credit ? { credit: head.credit } : {}),
      };
    }),
    sounds: input.sounds.map((s) => ({ id: s.id, kind: s.kind, file: s.file, bytes: s.bytes.length, license: s.license, source: s.source, ...(s.credit ? { credit: s.credit } : {}) })),
  };
  const problems = checkBuiltPack(manifest, files);
  if (problems.length) throw new PackBuildError(`the ${input.name} pack does not pass:\n${problems.join('\n')}`);
  return { ...(input.look ? { look: input.look } : {}), theme: input.theme, manifest, files, frames, atlases };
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
  const frames: PackFrameIn[] = hardened.map((f) => ({ slot: f.slot, pose: f.pose, kind: f.kind, image: quantize(f.image, palette), license: 'own', source: f.source }));
  const sounds: PackSoundIn[] = packSounds(lookId).map((s) => ({ ...s, license: 'own', source: soundSource(lookId) }));
  return assemblePack({ pack: look.id, name: look.label, theme: [...look.tags], palette, frames, sounds, look });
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
      const riff = riffIssue(bytes);
      if (riff) problems.push(`${name}: ${riff}`);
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
