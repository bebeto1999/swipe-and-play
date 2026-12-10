// Part 5b: /api/reviews/<review id>/preview on the web origin (Cloudflare Pages Functions, project swipeandplay, and the
// owner's server, apps/server): POST the preview a creator made in the Studio for a review Publish opened, GET where it
// stands. The logic and its tests are in apps/api/src/previews.ts.
import type { FunctionContext } from '../../../../src/env';
import { handlePreview } from '../../../../src/previews';

export const onRequest = (context: FunctionContext): Promise<Response> => {
  const id = context.params?.id;
  return handlePreview(context.request, context.env, {}, typeof id === 'string' ? id : '');
};
