// The merge (2026-12-08): GET /api/ai/health on the web origin (Cloudflare Pages Functions, project swipeandplay): whether
// the AI game maker runs on Claude here (the owner's key is set) or the studio's offline writer, and the model. The logic
// and its tests are in apps/api/src/ai.ts; every other method answers 405 there. With a signed-in account's session it also
// says the account's tokens left today (x-ai-left).
import type { FunctionContext } from '../../../src/env';
import { handleAiHealth } from '../../../src/ai';

export const onRequest = (context: FunctionContext): Promise<Response> => handleAiHealth(context.request, context.env);
