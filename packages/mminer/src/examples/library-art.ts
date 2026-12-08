/**
 * Art made for the example games with Higgsfield (images: GPT Image 2.6; 3D: SAM 3 3D), shipped in
 * public/library. Sources are in assets-src/generated; scripts/optimize-assets.mjs and
 * scripts/optimize-models.mjs make these game-ready copies.
 */
import { newAsset } from '../core/defaults';
import type { Asset, AssetKind } from '../core/schema';

interface ArtFile { file: string; kind: AssetKind; bytes: number; name: string; meta?: Record<string, unknown> }

export const ART = {
  blockTile: { file: 'block-tile.webp', kind: 'image', bytes: 1746, name: 'Block tile', meta: { width: 256, height: 256 } },
  blockBurstBg: { file: 'blockburst-bg.webp', kind: 'image', bytes: 5936, name: 'Block Burst background', meta: { width: 537, height: 960 } },
  blockBurstLogo: { file: 'blockburst-logo.webp', kind: 'image', bytes: 66540, name: 'Block Burst logo', meta: { width: 640, height: 421 } },
  shuttleRushLogo: { file: 'shuttlerush-logo.webp', kind: 'image', bytes: 60170, name: 'Shuttle Rush logo', meta: { width: 640, height: 428 } },
  runnerBg: { file: 'runner-bg.webp', kind: 'image', bytes: 18584, name: 'Sky background', meta: { width: 537, height: 960 } },
  runnerHero: { file: 'runner-hero.webp', kind: 'image', bytes: 11426, name: 'Blob runner', meta: { width: 256, height: 222 } },
  runnerCoin: { file: 'runner-coin.webp', kind: 'image', bytes: 9172, name: 'Star coin', meta: { width: 157, height: 160 } },
  runnerSpikes: { file: 'runner-spikes.webp', kind: 'image', bytes: 13624, name: 'Crystal spikes', meta: { width: 206, height: 256 } },
  runnerCloud: { file: 'runner-cloud.webp', kind: 'image', bytes: 9154, name: 'Cloud', meta: { width: 384, height: 233 } },
  trophy: { file: 'trophy.glb', kind: 'model', bytes: 317080, name: 'Golden trophy', meta: { triangles: 10516 } },
  tree: { file: 'tree.glb', kind: 'model', bytes: 579664, name: 'Cartoon tree', meta: { triangles: 21768 } },
} satisfies Record<string, ArtFile>;

/** Makes a project asset that points at a shipped library file. */
export function libraryArt(f: ArtFile): Asset {
  const a = newAsset(f.name, f.kind, 'library', f.bytes, { ...(f.meta ?? {}), url: `library/${f.file}`, generated: 'higgsfield' });
  a.mime = f.file.endsWith('.glb') ? 'model/gltf-binary' : 'image/webp';
  return a;
}
