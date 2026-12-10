import type { FunctionContext } from '../../../src/env';
import { handleProfileText } from '../../../src/profileText';

/** `POST /api/profile`: the player's name and bio through the word list and the model (the Instagram-style profile, 2026-12-09). */
export const onRequest = (context: FunctionContext): Promise<Response> => handleProfileText(context.request, context.env);
