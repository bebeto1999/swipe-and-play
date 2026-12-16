// 2026-12-16: DELETE /api/games/<game id> on the web origin (Cloudflare Pages Functions, project swipeandplay, and the
// owner's server, apps/server): a creator deletes one of their own Studio games, its rows and its files. The logic and its
// tests are in apps/api/src/gameDelete.ts; every other method answers 405 there.
import type { FunctionContext } from '../../../src/env';
import { handleGameDelete } from '../../../src/gameDelete';

export const onRequest = (context: FunctionContext): Promise<Response> => {
  const id = context.params?.id;
  return handleGameDelete(context.request, context.env, {}, typeof id === 'string' ? id : '');
};
