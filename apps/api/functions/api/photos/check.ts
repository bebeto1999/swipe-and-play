// Step 37: POST /api/photos/check on the web origin (Cloudflare Pages Functions, project swipeandplay).
// The logic and its tests are in apps/api/src/photoCheck.ts; every other method answers 405 there.
import type { FunctionContext } from '../../../src/env';
import { handlePhotoCheck } from '../../../src/photoCheck';

export const onRequest = (context: FunctionContext): Promise<Response> => handlePhotoCheck(context.request, context.env);
