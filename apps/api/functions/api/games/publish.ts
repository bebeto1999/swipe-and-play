// v1.2 step 1: POST /api/games/publish on the web origin (Cloudflare Pages Functions, project swipeandplay): a
// creator game published for everyone once its checks pass (the template schema, its pictures' screening, the
// text filter on its title and words, the daily limit), poster first. The logic and its tests are in
// apps/api/src/publish.ts; every other method answers 405 there.
import type { FunctionContext } from '../../../src/env';
import { handlePublish } from '../../../src/publish';

export const onRequest = (context: FunctionContext): Promise<Response> => handlePublish(context.request, context.env);
