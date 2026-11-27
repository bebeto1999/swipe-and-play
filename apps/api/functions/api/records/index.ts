// v2.0 step 23: POST /api/records on the web origin (Cloudflare Pages Functions, project swipeandplay): a run that beat a
// game's record, kept only after the function replayed it on the deterministic v2 runtime against the game's own definition.
// The logic and its tests are in apps/api/src/records.ts; every other method answers 405 there.
import type { FunctionContext } from '../../../src/env';
import { handleRecordClaim } from '../../../src/records';

export const onRequest = (context: FunctionContext): Promise<Response> => handleRecordClaim(context.request, context.env);
