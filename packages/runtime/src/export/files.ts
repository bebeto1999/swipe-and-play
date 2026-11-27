import { artKind } from '@sap/deck/vocabulary';
import type { Deck } from '@sap/deck';
import { deckArtRefs, type PackManifestData } from '@sap/deck/art';
import type { ExportedGame } from './standalone';

/**
 * The files of an exported game (v2.0 step 21, `e2progr`), pure: what `index.html`, `style.css`, `game.js` and `CREDITS.txt`
 * say, and where every picture and pack file goes in the folder. Studio fetches the bytes and zips them (`@sap/shared`
 * `storedZip`); the node checks build the same zip. The folder follows the submission rules (`docs/sdk.md`): `index.html`
 * inside one folder named after the game, every file beside it, no inline script or style, nothing from another site.
 */
export const EXPORT_PLAYER_FILE = 'player.js';
export const EXPORT_GAME_FILE = 'game.js';
export const EXPORT_CREDITS_FILE = 'CREDITS.txt';
export const EXPORT_PACK_DIR = 'pack/';
export const EXPORT_PICTURES_DIR = 'pictures/';
/** Where the web app serves the exported player (`apps/web/vite.config.ts` `exportPlayer`). */
export const EXPORT_PLAYER_URL = '/export/sap-player.js';

export type ExportBytes = Uint8Array | string;

export interface ExportInput {
  deck: Deck;
  /** The bundled player (`build.ts`). */
  player: string;
  pack: PackManifestData | null;
  /** The pack's files by name (its atlases and sounds). */
  packFiles: Readonly<Record<string, Uint8Array>>;
  /** Each own picture's ref to its PNG or WebP bytes (a drawing, a checked picture, a library picture). */
  pictures: Readonly<Record<string, { bytes: Uint8Array; type: 'png' | 'webp' | 'svg' }>>;
  /** The day the copy was made (YYYY-MM-DD), for the credits. */
  day: string;
  /** The site the credits name. */
  site?: string;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** The folder a game exports into: its id (a deck id is already a safe folder name). */
export const exportFolder = (deck: Pick<Deck, 'id'>) => deck.id;
/** The zip's file name. */
export const exportZipName = (deck: Pick<Deck, 'id'>) => `${deck.id}-html5.zip`;

/** Every picture ref a deck draws that is not the pack's (own drawings, checked pictures, library pictures), once each. */
export function exportPictureRefs(deck: Deck): string[] {
  return deckArtRefs(deck)
    .filter((ref) => {
      const kind = artKind(ref);
      return kind !== null && kind !== 'pack';
    })
    .sort();
}

export function exportIndexHtml(deck: Pick<Deck, 'title' | 'creator'>): string {
  const title = escapeHtml(deck.title);
  const by = escapeHtml(deck.creator);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no" />
    <meta name="author" content="${by}" />
    <meta name="generator" content="Swipe And Play Studio" />
    <title>${title}</title>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body data-state="loading">
    <canvas id="stage" aria-label="${title}"></canvas>
    <button id="start" class="start" type="button" hidden>
      <span class="start__title">${title}</span>
      <span class="start__by">by ${by}</span>
      <span class="start__tap">Tap to play</span>
      <span class="start__credit">Made in Swipe And Play Studio. Credits: CREDITS.txt</span>
    </button>
    <script src="${EXPORT_GAME_FILE}"></script>
    <script src="${EXPORT_PLAYER_FILE}"></script>
  </body>
</html>
`;
}

/** The page's look: the canvas fills the window (vertical pans pass to the browser), the start sticker in the Sticker look. */
export const EXPORT_CSS = `html, body { height: 100%; margin: 0; background: #101418; overflow: hidden; }
body { display: grid; font: 16px system-ui, -apple-system, "Segoe UI", sans-serif; }
#stage { display: block; width: 100%; height: 100%; touch-action: pan-y pinch-zoom; }
.start { position: fixed; left: 50%; bottom: 12%; transform: translateX(-50%); width: min(320px, calc(100% - 32px)); display: grid; gap: 6px; padding: 18px 16px; border: 3px solid #141413; border-radius: 18px; background: #f4efe6; color: #141413; box-shadow: 4px 4px 0 #141413; text-align: center; cursor: pointer; touch-action: pan-y pinch-zoom; }
.start[hidden] { display: none; }
.start:focus-visible { outline: 3px solid #e0217e; outline-offset: 3px; }
.start:active { transform: translateX(-50%) translateY(2px); }
.start__title { font-size: 22px; font-weight: 900; line-height: 1.15; }
.start__by { font-size: 14px; font-weight: 600; color: #4a4843; }
.start__tap { margin-top: 6px; font-size: 18px; font-weight: 900; color: #e0217e; }
.start__credit { font-size: 11px; font-weight: 600; color: #5c5a55; }
`;

const BACKSLASH = String.fromCharCode(92);
const LINE_SEPARATORS = new RegExp(`[${String.fromCharCode(0x2028)}${String.fromCharCode(0x2029)}]`, 'g');

/** `game.js`: the game as one plain script (no fetch: it also plays from a folder opened on the device). */
export function exportGameScript(game: ExportedGame): string {
  // The two line separators JSON keeps but older script parsers end a line on, escaped.
  const json = JSON.stringify(game).replace(LINE_SEPARATORS, (c) => `${BACKSLASH}u${c.charCodeAt(0).toString(16)}`);
  return `/* ${game.deck.title}: exported from Swipe And Play Studio. */\nwindow.SAP_GAME = ${json};\n`;
}

/** The credit lines: the game's maker, its remix chain and bricks, the pack's licences and sources, the pictures. */
export function exportCredits(input: Pick<ExportInput, 'deck' | 'pack' | 'pictures' | 'day' | 'site'>): string {
  const { deck, pack } = input;
  const lines = [deck.title, '', `Made by ${deck.creator} in Swipe And Play Studio${input.site ? ` (${input.site})` : ''}.`];
  if (deck.remix?.chain.length) lines.push(`Remixed from ${deck.remix.chain.map((c) => `${c.id} by ${c.creator}`).join(', then ')}.`);
  for (const b of deck.bricks ?? []) lines.push(`Made with the brick "${b.title}" by ${b.creator}.`);
  if (pack) {
    lines.push('', `Art and sounds: the ${pack.name} pack.`);
    const seen = new Set<string>();
    const entries = [...Object.values(pack.slots ?? {}), ...(pack.sounds ?? [])] as Array<{ license?: string; source?: string }>;
    for (const e of entries) {
      const line = `- ${e.license ?? 'own'}: ${e.source ?? 'Swipe And Play'}`;
      if (seen.has(line)) continue;
      seen.add(line);
      lines.push(line);
    }
  }
  const own = Object.keys(input.pictures).filter((ref) => artKind(ref) === 'local' || artKind(ref) === 'screened').length;
  const library = Object.keys(input.pictures).length - own;
  if (own) lines.push('', `${own === 1 ? 'One picture' : `${own} pictures`} drawn by ${deck.creator}.`);
  if (library) lines.push('', `${library === 1 ? 'One picture' : `${library} pictures`} from the Swipe And Play library (made for it, free to use in this game).`);
  lines.push('', `Exported on ${input.day}. Open index.html in a browser to play: it needs no connection and sends nothing anywhere.`, 'Keep these credits with the game.', '');
  return lines.join('\n');
}

/**
 * Every file of the exported game, under its folder: the page, its look, the game, the player, the credits, the pack's files and
 * the pictures (named by their place: `pictures/1.png`...). The order is fixed (the same game gives the same zip).
 */
export function exportFiles(input: ExportInput): Array<readonly [string, ExportBytes]> {
  const folder = `${exportFolder(input.deck)}/`;
  const refs = Object.keys(input.pictures).sort();
  const pictures: Record<string, string> = {};
  const pictureFiles: Array<readonly [string, ExportBytes]> = [];
  refs.forEach((ref, i) => {
    const picture = input.pictures[ref];
    if (!picture) return;
    const name = `${EXPORT_PICTURES_DIR}${i + 1}.${picture.type}`;
    pictures[ref] = name;
    pictureFiles.push([`${folder}${name}`, picture.bytes]);
  });
  const sounds: Record<string, string> = {};
  const packFiles: Array<readonly [string, ExportBytes]> = [];
  for (const name of Object.keys(input.packFiles).sort()) {
    const bytes = input.packFiles[name] as Uint8Array;
    if (/\.(wav|mp3)$/i.test(name)) sounds[name] = base64Of(bytes);
    else packFiles.push([`${folder}${EXPORT_PACK_DIR}${name}`, bytes]);
  }
  const game: ExportedGame = { deck: input.deck, pack: input.pack, sounds, pictures };
  return [
    [`${folder}index.html`, exportIndexHtml(input.deck)],
    [`${folder}style.css`, EXPORT_CSS],
    [`${folder}${EXPORT_GAME_FILE}`, exportGameScript(game)],
    [`${folder}${EXPORT_PLAYER_FILE}`, input.player],
    [`${folder}${EXPORT_CREDITS_FILE}`, exportCredits(input)],
    ...packFiles,
    ...pictureFiles,
  ];
}

/** Bytes as base64 (no `Buffer`: the browser builds the zip). */
export function base64Of(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
