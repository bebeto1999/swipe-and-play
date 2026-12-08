import type { Plugin } from 'vite';

/** The game origin's policy for /studio-play/* (see engine-files.mjs). */
export const STUDIO_PLAY_CSP: string;
/** The studio pages' policy (see engine-files.mjs and MOVE.md). */
export const STUDIO_CSP: string;
/** The engine's media, runtime and play frame under the studio's base URL (see engine-files.mjs). */
export function engineFiles(engineDir: string): Plugin;
