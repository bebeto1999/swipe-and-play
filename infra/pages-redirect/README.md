# The old address, sent to the new one

What `https://swipeandplay.pages.dev` (the Pages project `swipeandplay`) becomes once the app lives at `https://play.sholagames.com` (`docs/server.md`). Prepared on 2026-12-08; deployed only at the cutover, with the owner's yes.

- `index.html`: every path of the old address (Pages serves it for any path that is not a file) goes to the same path, query and hash on the new one, so a shared game link (`/?g=<id>&s=share`) or a challenge still opens its game. With JavaScript off, a meta refresh goes to the new home instead.
- `sw.js`: phones that had the old app keep its service worker, which would go on serving the old app from its cache. The browser fetches `/sw.js` to update it; this one deletes the caches, removes itself and reloads the page, which the redirect then moves.
- `_headers`: nothing is cached, and nothing is indexed.

It replaces the whole Pages project's deploy, its functions (`/api/*`) included: the old app's server functions end with it, which is the point (the new address has its own).

Deploy (at the cutover, after the new address answers):

```
npx.cmd wrangler pages deploy infra/pages-redirect --project-name swipeandplay --branch main --commit-dirty=true
```

Undo: deploy the previous version again from the Pages dashboard (swipeandplay, Deployments, the one before, Rollback).
