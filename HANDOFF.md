# Handoff: Swipe And Play
Updated 2026-11-17T17:45:00Z by relay chat 3

Board: https://claude.ai/artifact/CxqgeiXBJ4p5pxwsfhYwhc#swipe-and-play-o3gv · project id `swipe-and-play-o3gv` · build record `builds/swipe-and-play-o3gv`.
Use THIS artifact URL for every ArtifactData call: the bluep-build skill's default board URL is not reachable from this account.

## Run and test
- `npm install` once (Node 24, npm 11), then `npx playwright install chromium` once (the phone tests run in it).
- `npm run dev`: web PWA on http://localhost:5173, game origin on http://localhost:5174 (concurrently, both strict ports).
- `npm run build`: type-checks (`tsc -b`) and builds every workspace; the web build emits `manifest.webmanifest`, `sw.js` and precache.
- `npm run typecheck`: `tsc -b` over the workspaces, then `tsc -p tests/e2e`.
- `npm test` = `npm run test:unit` then `npm run e2e`.
  - Unit: Vitest 3, root `vitest.config.ts` runs every workspace that has its own `vitest.config.ts` (web in jsdom with Testing Library, shared in node). No globals: import `describe/it/expect` from `vitest`.
  - E2e: Playwright 1.65, `tests/e2e/playwright.config.ts`, one project `phone` (Pixel 7, touch on). It starts both dev servers itself (`webServer`, reuses ones already running), ~20 s in all; the service-worker test waits for activation (~11 s). `npm run e2e:report` opens the HTML report. Traces and screenshots only on failure, in `test-results/`.
- `npm run lint:design`: builds `apps/web`, serves it on 4173 and runs Hallmark's `sloplint` (static tier over `apps/web/src`, render tier over the live page) with `--scope app --genre playful`; exits 2 on any FAIL or unwaived REFLEX. ~25 s. `LINT_DESIGN_SKIP_BUILD=1` reuses `apps/web/dist`. Screenshots land in `.hallmark/shots/` (git-ignored). Run it on every new screen before the step is marked done.
- Icons: `node apps/web/scripts/make-icons.mjs` regenerates `icon-192.png` / `icon-512.png` (no image deps).

## Stack and conventions
- Vite + React 19 + TypeScript, npm workspaces, Node 24, Windows (PowerShell/Git Bash). Package scope `@sap/*`.
- Layout: `apps/web` (feed PWA), `apps/games` (game origin: engine player + third-party games), `packages/engine`, `packages/templates`, `packages/sdk`, `packages/shared`, `tools/`, `supabase/`, `tests/e2e`. See PLAN.md.
- TypeScript strict, ESLint + Prettier defaults, 2-space indent, named exports, no `any` without a comment.
- Tests: unit tests sit next to the code as `*.test.ts(x)`; a new workspace gets its own `vitest.config.ts` (copy `packages/shared/vitest.config.ts`) and the root picks it up. `apps/web/src/test/setup.ts` cleans up after each test; `src/test/pwa-register.stub.ts` stands in for `virtual:pwa-register/react` (aliased in `apps/web/vitest.config.ts`). E2e specs are `tests/e2e/*.spec.ts`; finger gestures go through `tests/e2e/helpers/gestures.ts`: `swipe(page, 'up'|'down'|'left'|'right', {distance, steps, durationMs, from})` sends real CDP touch events (Chromium only). `tests/e2e/smoke.spec.ts` shows the patterns (time-to-shell annotation, manifest + SW check, cross-origin check, swipe). Every step adds or extends tests; `npm test` must be green before a step is marked done.
- Hallmark: `design.md` at the repo root is the locked system (Sticker, sheet colourway, app scope): read it before any screen. `apps/web/src/main.tsx` imports the Fontsource faces and `styles/app.css`; `app.css` starts with the Hallmark stamp block (stamp, critique, `waive`/`dismissed` lines) and imports `tokens.css` (Hallmark roles: `--color-paper/-2/-3`, `--color-ink/-2`, `--color-muted`, `--color-rule`, `--color-white`, `--color-accent` pink, `--color-accent-2` lime, `--color-accent-ink`, `--color-focus`, `--font-display` Bowlby One SC, `--font-body` Sofia Sans, spacing `--space-*`, type `--text-*`, `--radius-card/-pill`, `--shadow-card/-press`, `--dur-*`, `--ease-*`) and `base.css` (the Floor). The old `--color-bg/--color-text/--font-sans` tokens are gone. No literal colour or font outside `tokens.css`. Shell classes: `.app`, `.topbar`, `.wordmark`, `.stage`, `.diecut`, `.fill`, `.fill--tilt`, `.tagline`, `.tag`. New screens add their rules to `app.css` or a new stylesheet imported from it (keep one stamp block, in `app.css`). Floor rules that bite: `:focus-visible` on every control, `transform`/`opacity`-only motion, never `transition: all`, `overflow-x: clip` (never hidden), no eyebrow or tracked-caps labels, no emoji icons, Bowlby never on labels, buttons or data.
- Prototype is NOT the UI spec (`proto.spec` false): build the UI from the feature boxes; reuse the prototype's screen names and flow only.
- Game JSON: `{ id, template, version, title, creator, source: 'engine'|'submitted'|'licensed', tags[], length: 'short'|'medium', assets: {slot: url}, params: {}, texts: {}, levels: [] }`.
- Bridge (postMessage, both ways, `type` prefixed `sap:`): host→game `sap:mode {mode:'preview'|'play'}`, `sap:pause`, `sap:resume`, `sap:restart`; game→host `sap:ready {needsVerticalInput?:boolean}`, `sap:score {score}`, `sap:over {score, seconds}`, `sap:event {name, data}`.
- Input rule: the runtime offers tap, hold, horizontal drag and tilt only; vertical gestures are never consumed by a game. The feed owns vertical swipe in every state.
- Dev data until M3: catalog JSON in `apps/web/public/catalog/`, events in an IndexedDB queue behind a sink interface.
- Secrets only in `.env.local` (git-ignored) or Supabase secrets. Never on the board or in chat.

## Relay mechanics (this computer)
- Scheduled task id `blueprint-build-swipe-and-play` (title "Blueprint build · Swipe And Play"). This app has no create_trigger/fire_trigger. Start the next chat (and any check-back) with `mcp__scheduled-tasks__update_scheduled_task`, taskId above, `fireAt` = now + 2 minutes (or the check-back time) as an ISO timestamp with `+00:00` (this PC runs on Greenwich time). `run_scheduled_task` is refused while your own run is in progress. Load tools with ToolSearch `select:ArtifactData,mcp__scheduled-tasks__update_scheduled_task,mcp__scheduled-tasks__list_scheduled_tasks`.
- Never use AskUserQuestion in a relay chat; questions go on the board (`question` in the build record).
- The relay runs only while the Claude desktop app is open on this computer.
- Board documents saved with ArtifactData `out_dir` are bare documents (no `data` wrapper). `update` deep-merges nested objects, so `items.<id>` can be written alone; arrays (`plan`, `log`) replace wholesale.

## Decisions to keep
- All 26 weak-review steps are pre-approved by the owner in the planning chat: do not pause for them; note "Built despite a weak review, approved in the planning chat".
- Framework: Vite + React, not Next.js (static PWA on Cloudflare).
- Hallmark theme: Sticker (fallback Squeeze), decided when `design.md` is written in step 3.
- Steps needing setup the owner has not done (`needs` on the board): mark `blocked` with the reason and move to the next step that does not depend on it.
- Test harness at the root (not per workspace) so one command covers everything; Pixel 7 is the reference phone; the Hallmark checker is wired in step 3 as `lint:design`, outside the e2e run.

## Known issues
- Relay hand-over: chat 1 (unattended) could not call `update_scheduled_task` ("needs a person approval"). The owner answered on the board that auto-approve is now on for the task, and chat 2 (a pasted-command chat) scheduled chat 3 with `fireAt`. Chat 3: if your own `fireAt` call goes through, delete this note; if it is refused again, set the build to paused with the board message "Turn on automatic approval for the task 'Blueprint build · Swipe And Play', then press Run now" and stop.
- Playwright's full `chrome.exe` (chromium-1255) does not start on this PC (Windows side-by-side configuration error); Playwright's own tests use the headless shell and are fine, and `lint:design` points puppeteer-core at that shell too (`CHROME_PATH` overrides).
- Dev mode logs a vite-plugin-pwa warning that the precache glob matches nothing in `dev-dist`: harmless, dev only (also shows in the Playwright webServer output).
- Shell commands over ~6 KB are cut short on this PC: write big files in parts (one heredoc per command) and check the tail.

## Last task
- Step 3 `hlmrk01` (relay chat 3): Hallmark design system. `design.md` locks Sticker (sheet, app scope, genre playful). `apps/web/src/styles/`: `tokens.css` and `base.css` from `theme.mjs scaffold sticker --scope app` (base gets the app's `html, body, #root { height: 100% }` and `overscroll-behavior: none`), new `app.css` (stamp block, imports, shell rules). `App.tsx`: `.app` > `header.topbar` (h1 wordmark) + `main.stage` (tagline as the one pink die-cut fill, tilted -2deg; lime `.tag` with `role="status"` when offline-ready). `main.tsx` imports `@fontsource/bowlby-one-sc` and `@fontsource/sofia-sans` latin subsets (self-hosted, precached: `woff2` added to the PWA glob) and `app.css`. `index.html` and the manifest use the paper colour `#f5f0e7`. Root devDep `puppeteer-core` for the render tier; `scripts/lint-design.mjs` + root script `lint:design`; `.hallmark/log.json` has the build entry, `.hallmark/shots` git-ignored.
- Tests: `App.test.tsx` rewritten (banner + main, one `.fill`, no status before the SW reports); new `tests/e2e/theme.spec.ts` (tokens resolve to the body colours, both faces loaded, `overflow-x: clip`, no sideways scroll, the tilted fill inside the 412 px viewport). `npm run typecheck` green, `npm test`: 5 unit + 6 e2e passed. `npm run lint:design`: 0 FAIL, 0 REFLEX, 0 WARN (26b waived: no control yet; 23 dismissed: the pink fill is the declared posture).

## Next
- Step 4 of 42: `engmani` Template manifest. Create workspace `packages/templates` (`@sap/templates`, copy `packages/shared` for tsconfig/vitest shape, add `zod`): a zod schema for a template manifest (`id`, `name`, `version`, `assetSlots[]` {id, kind image|sound, label, size?}, `textSlots[]` {id, label, max}, `params[]` {id, label, type number|boolean|choice, min, max, step, default, choices}, `levelPatterns[]`, `inputs[]` restricted to `tap|hold|hdrag|tilt`), a `validateManifest`, a `validateGame(manifest, gameJson)` that checks a game JSON (shape in Stack and conventions) against its manifest, and a seeded `randomGame(manifest, seed)` generator for the harness. Put the three planned templates' manifests (`tap-timing`, `runner`, `flick`) in `packages/templates/src/manifests/` as data (implementations come in step 7). Unit tests: schema rejects a vertical-swipe input, random games validate, bad games fail with a readable path. Commit "Step 4: Template manifest". Then step 5 (`engrunt` engine runtime in `packages/engine` + player page in `apps/games`) in the next chat.
