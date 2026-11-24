# Swipe And Play

Swipe. Play. No more choosing.

A mobile-first PWA with a vertical feed where each card is a short game preview that becomes a playable HTML5 game in one tap.

```bash
npm install                      # once (Node 24)
npx playwright install chromium  # once: the browser the phone tests run in
npm run dev                      # web on :5173, game origin on :5174
npm test                         # unit (Vitest) then e2e (Playwright, Pixel 7 viewport)
npm run test:unit                # Vitest only
npm run e2e                      # Playwright only; it starts both dev servers itself
npm run typecheck                # tsc over every workspace and the e2e tests
```

See `PLAN.md` for the build plan, `HANDOFF.md` for conventions and how to run (short, the rules every chat follows) and `docs/handoff-v1.md` for the v1.x detail behind each of them.
