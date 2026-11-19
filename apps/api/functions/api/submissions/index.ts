// Step 41: /api/submissions on the web origin (Cloudflare Pages Functions, project swipeandplay): POST a
// developer's zipped HTML5 build, GET the caller's submissions (builds and creator games), DELETE the
// caller's zips. The logic and its tests are in apps/api/src/submissions.ts.
import type { FunctionContext } from '../../../src/env';
import { handleSubmissions } from '../../../src/submissions';

export const onRequest = (context: FunctionContext): Promise<Response> => handleSubmissions(context.request, context.env);
