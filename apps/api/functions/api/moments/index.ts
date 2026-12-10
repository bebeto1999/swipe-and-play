// Part 6: POST /api/moments on the web origin (Cloudflare Pages Functions, project swipeandplay, and the owner's server,
// apps/server): a player's moment ("Share my run"), the last 10 seconds of a great run with their face and voice for 16
// and over. The logic and its tests are in apps/api/src/moments.ts.
import type { FunctionContext } from '../../../src/env';
import { handleMoments } from '../../../src/moments';

export const onRequest = (context: FunctionContext): Promise<Response> => handleMoments(context.request, context.env, {});
