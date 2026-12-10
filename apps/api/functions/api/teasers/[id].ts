// Part 2 of docs/home-b-and-teasers.md: DELETE /api/teasers/<teaser id> on the web origin: the creator deletes one of
// their own teasers (its made video and poster and any sealed pieces left). The logic and its tests are in
// apps/api/src/teasers.ts.
import type { FunctionContext } from '../../../src/env';
import { handleTeaser } from '../../../src/teasers';

export const onRequest = (context: FunctionContext): Promise<Response> => {
  const id = context.params?.id;
  return handleTeaser(context.request, context.env, {}, typeof id === 'string' ? id : '');
};
