// 2026-12-09: DELETE /api/photos/<sha256>.<webp|png> on the web origin: ONE of the caller's checked pictures leaves the
// media bucket (a profile photo removed or replaced), when it is not in use. The logic and its tests are in
// apps/api/src/photoDelete.ts; `/api/photos/check` is its own route (a fixed segment comes first).
import type { FunctionContext } from '../../../src/env';
import { handlePhotoDeleteOne } from '../../../src/photoDelete';

export const onRequest = (context: FunctionContext): Promise<Response> => {
  const name = context.params?.name;
  return handlePhotoDeleteOne(context.request, context.env, {}, typeof name === 'string' ? name : '');
};
