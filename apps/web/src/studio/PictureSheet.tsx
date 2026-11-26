import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { artKind, isPackManifestData, packDir, packManifestUrl, packSlotOf, type Deck, type PackManifestData } from '@sap/deck';
import { CloseIcon } from '../feed/icons';
import { modeLabel } from './modes';
import { PICTURE_COPY, packTiles, pictureOf, tileCrop, type PackTile, type PictureTarget } from './pictures';

/**
 * The Hero tray (v2.0 step 16, `crdraw0`; the design canvas's screen 4, "Your hero: draw it, pick it", in the look of
 * `design.md` "Studio"): the sheet a thing's Look picture opens (on its tray, or a mode's sheet), the tray's paper-3 sticker,
 * LEVEL and not modal (the world above shows each pick at once: the canvas's "In the game" thumbnail is the world itself).
 *
 * - "Your drawings": the game's drawings as 56px tiles (the pixels square), the worn one lime; the dashed "+" Draw it opens
 *   v1.2's pixel tool (`create/DrawSheet.tsx`, modal); "Edit this drawing" when the thing wears one;
 * - "From the pack": the pack's thing pictures as tiles, cropped from its atlases by CSS (no canvas), the worn one lime;
 * - one muted line on where drawings go (checked, or on this device), the calm refused line, a ghost Done.
 */
export interface Drawn {
  /** The path the deck names it by (`photo:<id>`, or its checked `photos/...` key). */
  readonly ref: string;
  /** Its PNG as a data URL (this device's copy). */
  readonly data: string;
}

/** The pack's manifest from this origin (`/packs/<id>/pack.json`), or null. */
export async function fetchPackManifest(id: string): Promise<PackManifestData | null> {
  try {
    const response = await fetch(packManifestUrl(id));
    if (!response.ok) return null;
    const json: unknown = await response.json();
    return isPackManifestData(json) ? json : null;
  } catch {
    return null;
  }
}

const TILE_PX = 48;

const escapeCloses = (onClose: () => void) => (event: KeyboardEvent<HTMLElement>) => {
  if (event.key !== 'Escape') return;
  event.stopPropagation();
  onClose();
};

export function PictureSheet({
  deck,
  target,
  drawings,
  checked,
  refused,
  onPick,
  onDraw,
  onEdit,
  onClose,
  loadPack = fetchPackManifest,
}: {
  deck: Deck;
  target: PictureTarget;
  drawings: readonly Drawn[];
  /** Whether a drawing is sent to the picture check (an account of 13 and over), for the note. */
  checked: boolean;
  refused: string | null;
  onPick: (art: string) => void;
  onDraw: () => void;
  onEdit: (ref: string) => void;
  onClose: () => void;
  loadPack?: (id: string) => Promise<PackManifestData | null>;
}) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const thing = deck.things.find((t) => t.id === target.thing);
  const worn = pictureOf(deck, target);
  const [tiles, setTiles] = useState<PackTile[] | null>(null);
  useEffect(() => {
    const pack = deck.pack;
    if (!pack) return setTiles([]);
    let live = true;
    loadPack(pack).then(
      (manifest) => live && setTiles(manifest ? packTiles(manifest, packDir(pack)) : []),
      () => live && setTiles([]),
    );
    return () => void (live = false);
  }, [deck.pack, loadPack]);
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[data-testid="picture-drawing"][aria-pressed="true"], [data-testid="picture-draw"]')?.focus({ preventScroll: true });
  }, []);
  if (!thing) return null;
  const title = target.mode ? PICTURE_COPY.modeTitle(thing.name, modeLabel(target.mode)) : PICTURE_COPY.title(thing.name);
  const wornDrawing = worn && (artKind(worn) === 'local' || artKind(worn) === 'screened') && drawings.some((d) => d.ref === worn) ? worn : null;
  const wornSlot = worn ? packSlotOf(worn) : null;
  return (
    <section ref={panel} className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="picture-sheet" data-thing={target.thing} data-mode={target.mode} onKeyDown={escapeCloses(onClose)}>
      <div className="partsheet__head">
        <h3 className="partsheet__title" id={`${id}-title`}>
          {title}
        </h3>
        <button type="button" className="partsheet__close" aria-label={PICTURE_COPY.close} data-testid="picture-close" onClick={onClose}>
          <CloseIcon width={20} height={20} />
        </button>
      </div>
      <p className="create__hint">{PICTURE_COPY.line}</p>
      <div className="tray__row" role="group" aria-labelledby={`${id}-drawings`} data-testid="picture-drawings">
        <span className="quick__feel-name" id={`${id}-drawings`}>
          {PICTURE_COPY.drawings}
        </span>
        <div className="picture__tiles">
          {drawings.map((d, i) => (
            <button key={d.ref} type="button" className="picture__tile" aria-pressed={d.ref === worn} aria-label={PICTURE_COPY.drawing(i + 1)} title={PICTURE_COPY.drawing(i + 1)} data-testid="picture-drawing" data-ref={d.ref} onClick={() => onPick(d.ref)}>
              <img className="picture__img" src={d.data} alt="" width={TILE_PX} height={TILE_PX} />
            </button>
          ))}
          <button type="button" className="picture__tile picture__tile--add" data-testid="picture-draw" onClick={onDraw}>
            <span aria-hidden="true">+</span>
            <span className="picture__add-word">{PICTURE_COPY.draw}</span>
          </button>
        </div>
        <p className="create__hint">{drawings.length ? PICTURE_COPY.drawingsLine : PICTURE_COPY.noDrawings}</p>
        {wornDrawing ? (
          <button type="button" className="btn btn--ghost picture__edit" data-testid="picture-edit" onClick={() => onEdit(wornDrawing)}>
            {PICTURE_COPY.edit}
          </button>
        ) : null}
      </div>
      <div className="tray__row" role="group" aria-labelledby={`${id}-pack`} data-testid="picture-pack-row" data-state={tiles === null ? 'loading' : 'ready'}>
        <span className="quick__feel-name" id={`${id}-pack`}>
          {PICTURE_COPY.pack}
        </span>
        {tiles?.length ? (
          <div className="picture__tiles">
            {tiles.map((tile) => (
              <button key={tile.slot} type="button" className="picture__tile" aria-pressed={tile.slot === wornSlot} aria-label={tile.label} title={tile.label} data-testid="picture-pack" data-slot={tile.slot} onClick={() => onPick(`pack:${tile.slot}`)}>
                <span className="picture__crop" style={tileCrop(tile, TILE_PX) as CSSProperties} aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : tiles ? (
          <p className="create__empty-line">{PICTURE_COPY.noPack}</p>
        ) : null}
      </div>
      <p className="photo__note">{checked ? PICTURE_COPY.checked : PICTURE_COPY.device}</p>
      {refused ? (
        <p className="create__hint studio__refused" role="status" data-testid="studio-refused">
          {refused}
        </p>
      ) : null}
      <button type="button" className="btn btn--ghost studio__done" data-testid="picture-done" onClick={onClose}>
        {PICTURE_COPY.done}
      </button>
    </section>
  );
}
