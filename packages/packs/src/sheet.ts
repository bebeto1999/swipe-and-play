import { encodePng, bytesWords } from '@sap/deck/art';
import { packWeight } from '@sap/deck/atlas';
import type { BuiltPack } from './build';
import type { CellReport } from './fromSheets';

/**
 * A contact sheet of a pack (v2.0 step 7): every frame as laid, at its own size over a checkerboard, with its slot
 * and pose, the palette, the sounds and the weight, under the pack's name. For looking at, as step 8's rule says of
 * every sheet: a clipped, blurry, off-palette or wrongly lit frame is a bug.
 */
export async function contactSheetHtml(built: BuiltPack, report: ReadonlyArray<CellReport> = []): Promise<string> {
  const cells: string[] = [];
  for (const frame of built.frames) {
    const png = await encodePng(frame.image);
    const data = Buffer.from(png).toString('base64');
    const tall = frame.image.height > frame.image.width;
    cells.push(`<figure class="${tall ? 'tall' : ''}"><img src="data:image/png;base64,${data}" width="${frame.image.width}" height="${frame.image.height}" alt=""><figcaption>${frame.slot} · ${frame.pose} · ${frame.image.width}×${frame.image.height}</figcaption></figure>`);
  }
  const swatches = built.manifest.palette.map((c) => `<span class="swatch" style="background:${c}" title="${c}"></span>`).join('');
  const sounds = (built.manifest.sounds ?? []).map((s) => `${s.id} (${bytesWords(s.bytes)})`).join(', ');
  const atlases = built.manifest.atlases.map((a) => `${a.file} ${a.w}×${a.h} ${bytesWords(a.bytes)}`).join(' · ');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  body { margin: 0; padding: 24px; background: #f3efe6; color: #141413; font: 14px/1.4 system-ui, sans-serif; }
  h1 { margin: 0 0 4px; font-size: 28px; }
  p { margin: 0 0 12px; }
  .swatch { display: inline-block; width: 22px; height: 22px; margin: 0 2px 0 0; border: 1px solid #141413; vertical-align: middle; }
  .grid { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start; }
  figure { margin: 0; }
  img { display: block; image-rendering: pixelated; border: 1px solid #141413;
    background: repeating-conic-gradient(#d9d4c8 0% 25%, #fffdf8 0% 50%) 0 0 / 16px 16px; }
  figure.tall img { width: 128px; height: 256px; }
  figcaption { font-size: 12px; margin-top: 2px; }
  </style></head><body>
  <h1>${built.manifest.name} pack (${built.manifest.pack})</h1>
  <p>${built.theme.join(', ')} · ${built.frames.length} frames · ${bytesWords(packWeight(built.manifest))} · ${atlases}</p>
  <p>Palette (${built.manifest.palette.length}): ${swatches}</p>
  <p>Sounds: ${sounds}</p>
  <div class="grid">${cells.join('')}</div>
  ${report.length ? `<h2>Cells</h2><ul>${report.map((r) => `<li>${r.fate} · ${r.slot}.${r.pose} · ${r.sheet} cell ${r.cell}${r.issues.length ? ` · ${r.issues.join('; ')}` : ''}</li>`).join('')}</ul>` : ''}
  <p>Licenses: ${[...new Set(built.manifest.slots.map((s) => s.license))].join(', ')} (slots); ${[...new Set((built.manifest.sounds ?? []).map((s) => s.license))].join(', ')} (sounds)</p>
  </body></html>`;
}
