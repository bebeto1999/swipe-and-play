// Step 37: DELETE /api/photos on the web origin: the caller's checked pictures go from the media bucket
// (Delete my data). The logic and its tests are in apps/api/src/photoDelete.ts.
import type { FunctionContext } from '../../../src/env';
import { handlePhotoDelete } from '../../../src/photoDelete';

export const onRequest = (context: FunctionContext): Promise<Response> => handlePhotoDelete(context.request, context.env);
