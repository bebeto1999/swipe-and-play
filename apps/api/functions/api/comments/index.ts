// v1.1 step 6: POST /api/comments on the web origin (Cloudflare Pages Functions, project swipeandplay): a
// comment between accounts of 16 and over, filtered before it is stored. The logic and its tests are in
// apps/api/src/comments.ts; every other method answers 405 there.
import type { FunctionContext } from '../../../src/env';
import { handleComments } from '../../../src/comments';

export const onRequest = (context: FunctionContext): Promise<Response> => handleComments(context.request, context.env);
