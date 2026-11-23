// v1.1 step 6: DELETE /api/comments/<id> on the web origin (Cloudflare Pages Functions, project
// swipeandplay): the comment's author or the creator of its game deletes it. The logic and its tests are in
// apps/api/src/comments.ts; every other method answers 405 there.
import type { FunctionContext } from '../../../src/env';
import { handleComments } from '../../../src/comments';

export const onRequest = (context: FunctionContext): Promise<Response> => {
  const id = context.params?.id;
  return handleComments(context.request, context.env, {}, typeof id === 'string' ? id : '');
};
