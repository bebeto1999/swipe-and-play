// The merge (2026-12-08): POST /api/ai/v1/messages on the web origin (Cloudflare Pages Functions, project swipeandplay):
// the AI game maker's thin pass-through to Claude for a signed-in account, within its daily allowance; the body is checked
// without parsing and streamed to Anthropic, the answer streamed back. The logic and its tests are in apps/api/src/ai.ts
// (the body checks in apps/api/src/aiPass.ts); every other method answers 405 there.
import type { FunctionContext } from '../../../../src/env';
import { handleAiMessages } from '../../../../src/ai';

// The answer's settle (what it really used) runs after its stream has ended, so it is handed to waitUntil.
export const onRequest = (context: FunctionContext): Promise<Response> =>
  handleAiMessages(context.request, context.env, { waitUntil: (promise) => context.waitUntil?.(promise) });
