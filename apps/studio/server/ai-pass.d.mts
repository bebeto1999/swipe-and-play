/** Types for ai-pass.mjs (the AI pass-through's checks). */
export const ALLOWED_BETAS: string[];
export const MAX_TOKENS: number;
export function checkMessagesBody(body: string, opts: { model: string; maxTokens?: number }): string | null;
export function allowedBetas(header: string | string[] | undefined | null): string;
