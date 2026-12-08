// The merge (2026-12-08, docs/merge-mminer.md "The review" item 4): GET and HEAD /u/<game id>/<path> on the game origin
// (Cloudflare Pages Functions, project swipeandplay-games): a studio game the automated review published, read from the
// media bucket (binding MEDIA, apps/games/wrangler.toml) under games/<game id>/, with the headers of /builds/*. The logic
// and its tests are in apps/games/src/studioGames.ts; every other method answers 405 there. Pages routes only /u/* here
// (the `_routes.json` Wrangler generates from this folder): every other path stays a static file under `_headers`.
import { serveStudioGame, type GamesFunctionContext } from '../../src/studioGames';

export const onRequest = (context: GamesFunctionContext): Promise<Response> => serveStudioGame(context.request, context.env);
