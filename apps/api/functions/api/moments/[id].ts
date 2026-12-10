// Part 6: DELETE /api/moments/<moment id> on the web origin: the player deletes one of their own moments (its made video
// and poster and any sealed pieces left). The logic and its tests are in apps/api/src/moments.ts.
import type { FunctionContext } from '../../../src/env';
import { handleMoment } from '../../../src/moments';

export const onRequest = (context: FunctionContext): Promise<Response> => {
  const id = context.params?.id;
  return handleMoment(context.request, context.env, {}, typeof id === 'string' ? id : '');
};
