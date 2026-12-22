/**
 * Remix: the player's face. A photo from the front camera, cut to a circle of FACE_SIDE pixels (16 and over: the review
 * checks it as a face), or one of the drawn faces (everyone; the only faces under 16). Either is kept as an imported
 * picture of the remix (meta.face for a photo, meta.drawn for a drawn one) and worn by the object the player tapped
 * (packages/mminer/src/remix/remix.ts setFace).
 */
import { t } from '@sap/shared/i18n';
import { DRAWN_FACES, FACE_MAX_BYTES, FACE_SIDE, type DrawnFace } from '@sap/shared/remix';

export { DRAWN_FACES };
export type { DrawnFace };

/** Each drawn face as a small SVG (100 × 100, a round face that fills the circle). */
const FACE_SVG: Record<DrawnFace, string> = {
  fox: '<path d="M14 10 L38 34 L20 46Z M86 10 L62 34 L80 46Z" fill="#e8742c"/><circle cx="50" cy="56" r="40" fill="#f08a3c"/><path d="M14 60 Q50 44 86 60 Q78 92 50 96 Q22 92 14 60Z" fill="#fff4e6"/><circle cx="36" cy="54" r="5" fill="#2b2118"/><circle cx="64" cy="54" r="5" fill="#2b2118"/><ellipse cx="50" cy="70" rx="7" ry="5" fill="#2b2118"/>',
  cat: '<path d="M16 12 L40 32 L18 44Z M84 12 L60 32 L82 44Z" fill="#8e8e9a"/><circle cx="50" cy="56" r="40" fill="#a3a3b0"/><circle cx="36" cy="52" r="6" fill="#d9f26b"/><circle cx="64" cy="52" r="6" fill="#d9f26b"/><circle cx="36" cy="52" r="2.5" fill="#222"/><circle cx="64" cy="52" r="2.5" fill="#222"/><path d="M46 66 L54 66 L50 71Z" fill="#f29bb0"/><path d="M50 71 Q44 78 38 74 M50 71 Q56 78 62 74 M30 66 L12 62 M30 70 L12 72 M70 66 L88 62 M70 70 L88 72" stroke="#3a3a44" stroke-width="2" fill="none" stroke-linecap="round"/>',
  robot: '<line x1="50" y1="4" x2="50" y2="18" stroke="#7a8796" stroke-width="4"/><circle cx="50" cy="6" r="5" fill="#ff6a4d"/><rect x="12" y="18" width="76" height="72" rx="18" fill="#b8c4d0"/><rect x="22" y="36" width="56" height="22" rx="8" fill="#22303d"/><circle cx="37" cy="47" r="6" fill="#5ee7ff"/><circle cx="63" cy="47" r="6" fill="#5ee7ff"/><rect x="32" y="68" width="36" height="8" rx="4" fill="#7a8796"/>',
  alien: '<ellipse cx="50" cy="54" rx="38" ry="44" fill="#7ad66d"/><ellipse cx="34" cy="50" rx="11" ry="16" transform="rotate(-24 34 50)" fill="#132013"/><ellipse cx="66" cy="50" rx="11" ry="16" transform="rotate(24 66 50)" fill="#132013"/><circle cx="31" cy="45" r="3" fill="#fff"/><circle cx="63" cy="45" r="3" fill="#fff"/><path d="M42 80 Q50 85 58 80" stroke="#2c5a28" stroke-width="3" fill="none" stroke-linecap="round"/>',
  bear: '<circle cx="20" cy="22" r="14" fill="#7a4e2d"/><circle cx="80" cy="22" r="14" fill="#7a4e2d"/><circle cx="50" cy="56" r="40" fill="#8b5a34"/><ellipse cx="50" cy="70" rx="18" ry="14" fill="#d9b48a"/><circle cx="36" cy="50" r="5" fill="#1d130c"/><circle cx="64" cy="50" r="5" fill="#1d130c"/><ellipse cx="50" cy="64" rx="7" ry="5" fill="#1d130c"/>',
  lion: '<circle cx="50" cy="52" r="46" fill="#d9822b"/><circle cx="50" cy="56" r="32" fill="#f4c04f"/><circle cx="39" cy="50" r="4.5" fill="#2a1d0c"/><circle cx="61" cy="50" r="4.5" fill="#2a1d0c"/><path d="M44 62 L56 62 L50 68Z" fill="#7a3b12"/><path d="M50 68 Q44 74 40 71 M50 68 Q56 74 60 71" stroke="#7a3b12" stroke-width="2" fill="none" stroke-linecap="round"/>',
};

/** A drawn face as a standalone SVG document. */
export function drawnFaceSvg(face: DrawnFace): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${FACE_SIDE}" height="${FACE_SIDE}">${FACE_SVG[face]}</svg>`;
}

/** A drawn face as a data URL (the picker shows these). */
export const drawnFaceUrl = (face: DrawnFace): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawnFaceSvg(face))}`;

/** The drawn faces' names, as the picker says them. */
export const DRAWN_FACE_NAMES: Record<DrawnFace, string> = { fox: t('Fox'), cat: t('Cat'), robot: t('Robot'), alien: t('Alien'), bear: t('Bear'), lion: t('Lion') };

/**
 * Where the face is in a camera frame: the oval the camera screen draws (centred, a little above the middle), as a
 * square of the frame's pixels. Pure (tested).
 */
export function faceSquare(width: number, height: number): { x: number; y: number; side: number } {
  const side = Math.round(Math.min(width, height) * 0.72);
  const x = Math.round((width - side) / 2);
  const y = Math.max(0, Math.round((height - side) / 2 - height * 0.04));
  return { x, y, side };
}

/** A canvas as a picture: WebP where the browser writes it, else PNG; null when it cannot. */
function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
}

async function roundPicture(draw: (g: CanvasRenderingContext2D, side: number) => void): Promise<Blob | null> {
  for (const side of [FACE_SIDE, 192, 160]) {
    const canvas = document.createElement('canvas');
    canvas.width = side;
    canvas.height = side;
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.beginPath();
    g.arc(side / 2, side / 2, side / 2, 0, Math.PI * 2);
    g.clip();
    draw(g, side);
    for (const [type, q] of [['image/webp', 0.9], ['image/png', undefined]] as const) {
      const blob = await canvasBlob(canvas, type, q);
      if (blob && blob.type === type && blob.size <= FACE_MAX_BYTES) return blob;
    }
  }
  return null;
}

/** The face in the camera's frame now, mirrored as the player sees it, cut to a circle. */
export function faceFromVideo(video: HTMLVideoElement): Promise<Blob | null> {
  const { x, y, side } = faceSquare(video.videoWidth, video.videoHeight);
  return roundPicture((g, out) => {
    g.translate(out, 0);
    g.scale(-1, 1);
    g.drawImage(video, x, y, side, side, 0, 0, out, out);
  });
}

/** A drawn face as a round picture. */
export function drawnFacePicture(face: DrawnFace): Promise<Blob | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => void roundPicture((g, out) => g.drawImage(img, 0, 0, out, out)).then(resolve);
    img.onerror = () => resolve(null);
    img.src = drawnFaceUrl(face);
  });
}
