import type { Plugin } from 'vite';
export const THUMB_W: number;
export const THUMB_H: number;
/** Dev-only plugin: POST /__dev/thumb and /__dev/thumb-map (see capture-thumbs-server.mjs). */
export function captureThumbsPlugin(root: string): Plugin;
/** Portrait frame → 4:5 crop around `focus` (0 top … 1 bottom) → 360×450 WebP. */
export function toThumb(input: Buffer, focus?: number): Promise<Buffer>;
/** Regenerates src/examples/images.ts from public/examples/thumbs; returns the number of pictures. */
export function writeImageMap(dir: string, mapFile: string): Promise<number>;
