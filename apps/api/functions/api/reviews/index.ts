// The merge, step 7: /api/reviews on the web origin (Cloudflare Pages Functions, project swipeandplay): POST a build made
// in mMiner Studio for the automated review, GET the caller's reviews, DELETE the caller's zips. The logic and its tests
// are in apps/api/src/reviews.ts.
import type { FunctionContext } from '../../../src/env';
import { handleReviews } from '../../../src/reviews';

export const onRequest = (context: FunctionContext): Promise<Response> => handleReviews(context.request, context.env);
