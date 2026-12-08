/**
 * What a Pages Function of the web origin gets (step 37): the bindings and variables of
 * `apps/api/wrangler.toml` plus the Pages secrets. Only the parts these functions use are typed here (no
 * `@cloudflare/workers-types` dependency: the code uses web APIs, and Node runs the tests).
 */

/** Workers AI (`[ai] binding = "AI"`). */
export interface AiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

export interface MediaObject {
  key: string;
  /** R2's object size in bytes (v2.0 step 14d: a deck's checked pictures are weighed by it). */
  size?: number;
}

/** The R2 media bucket (`[[r2_buckets]] binding = "MEDIA"`): what the functions call. */
export interface MediaBucket {
  put(
    key: string,
    value: ArrayBuffer | Uint8Array,
    options?: { httpMetadata?: { contentType?: string; cacheControl?: string; contentDisposition?: string }; customMetadata?: Record<string, string>; sha256?: string },
  ): Promise<unknown>;
  head(key: string): Promise<MediaObject | null>;
  list(options: { prefix: string; cursor?: string; limit?: number }): Promise<{ objects: MediaObject[]; truncated: boolean; cursor?: string }>;
  delete(keys: string | string[]): Promise<void>;
}

export interface Env {
  AI?: AiBinding;
  MEDIA?: MediaBucket;
  /** `[vars]`: the Supabase project's origin. */
  SUPABASE_URL?: string;
  /** Pages secret: the project's publishable (browser) key; every call also carries the player's own token. */
  SUPABASE_PUBLISHABLE_KEY?: string;
  /** Pages secret: what `record_photo_check` wants (Supabase keeps only its SHA-256); since step 41 also `open_submission` and `close_submission`, since v1.1 step 6 the comment calls (the web functions' service secret; v1.2 step 1's `open_publish` and `close_publish` went with the engine's publish function on the `app-without-engine` branch). */
  PHOTO_CHECK_SECRET?: string;
  /** The merge (2026-12-08): Pages secret, the owner's Anthropic key for the AI game maker (`/api/ai/*`); unset, the studio's offline writer. Set by the owner, never in git. */
  ANTHROPIC_API_KEY?: string;
  /** `[vars]` (optional): the model the AI game maker uses; `claude-opus-5-5` when unset (`ai.ts`). */
  AI_MODEL?: string;
}

/** The part of a Pages Function's context these functions read. */
export interface FunctionContext {
  request: Request;
  env: Env;
  /** A dynamic route's parts (v1.1 step 6: `functions/api/comments/[id].ts` reads `id`). */
  params?: Record<string, string | string[]>;
  /** Work that may finish after the answer (the merge: the AI answer's settle once its stream has ended). */
  waitUntil?: (promise: Promise<unknown>) => void;
}

/** What a handler may be handed in tests (the network, the log). */
export interface Deps {
  fetch?: typeof fetch;
  /** One line per screening with its scores (no user, no key, no picture); `console.log` by default. */
  log?: (line: string) => void;
  /** The merge: work that may finish after the answer (`FunctionContext.waitUntil`); left to run on its own when absent. */
  waitUntil?: (promise: Promise<unknown>) => void;
}
