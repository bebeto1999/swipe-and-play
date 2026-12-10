// Part 2 of docs/home-b-and-teasers.md: POST /api/teasers on the web origin (the owner's server, apps/server, and
// Cloudflare Pages Functions): a creator's teaser about one of their own published games, their play with their face and
// voice for 16 and over, a track and a sticker. The logic and its tests are in apps/api/src/teasers.ts.
import type { FunctionContext } from '../../../src/env';
import { handleTeasers } from '../../../src/teasers';

export const onRequest = (context: FunctionContext): Promise<Response> => handleTeasers(context.request, context.env, {});
