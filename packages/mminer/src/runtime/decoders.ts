/**
 * Optional decoders: Draco for compressed glTF (KHR_draco_mesh_compression).
 *
 * `initDecoders` is called once per engine instance before any model loads (editor viewport, play
 * test, exported game). Draco's worker pool in PlayCanvas is global to the page, not per app, so
 * the configuration is applied once and shared by every app on the page.
 *
 * The decoder files live in public/draco/ (draco_decoder_gltf.js + draco_decoder_gltf.wasm, from
 * the draco3dgltf npm package). The glue script defines a global `DracoDecoderModule`, which is
 * what PlayCanvas's worker expects; the wasm is compiled once on the main thread and handed to the
 * workers.
 */
import * as pc from 'playcanvas';

export interface DecoderOptions { draco?: { jsUrl: string; wasmUrl: string } }

let dracoConfigured: { jsUrl: string; wasmUrl: string } | null = null;

/** The Draco URLs that were handed to PlayCanvas on this page, if any. */
export function dracoConfig(): { jsUrl: string; wasmUrl: string } | null { return dracoConfigured; }

export async function initDecoders(_app: pc.AppBase, opts: DecoderOptions = {}): Promise<void> {
  const d = opts.draco;
  if (!d || !d.jsUrl || !d.wasmUrl) return;
  if (dracoConfigured) return; // dracoInitialize is page-global: once is enough
  if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') return;
  try {
    // lazyInit: the glue (55 KB) and wasm (180 KB) are only fetched when the first compressed mesh
    // actually needs decoding, so projects without Draco models pay nothing.
    pc.dracoInitialize({ jsUrl: d.jsUrl, wasmUrl: d.wasmUrl, numWorkers: 2, lazyInit: true });
    dracoConfigured = { jsUrl: d.jsUrl, wasmUrl: d.wasmUrl };
  } catch (e) {
    console.warn('[mminer] Draco decoder could not be set up', e);
  }
}
