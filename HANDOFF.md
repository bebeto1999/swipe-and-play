# Handoff: Swipe And Play
Updated 2026-11-17T17:20:00Z by relay chat 2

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
- `npm run lint:design`: not yet, step 3 adds it.
- Icons: `node apps/web/scripts/make-icons.mjs` regenerates `icon-192.png` / `icon-512.png` (no image deps).

## Stack and conventions
- Vite + React 19 + TypeScript, npm workspaces, Node 24, Windows (PowerShell/Git Bash). Package scope `@sap/*`.
- Layout: `apps/web` (feed PWA), `apps/games` (game origin: engine player + third-party games), `packages/engine`, `packages/templates`, `packages/sdk`, `packages/shared`, `tools/`, `supabase/`, `tests/e2e`. See PLAN.md.
- TypeScript strict, ESLint + Prettier defaults, 2-space indent, named exports, no `any` without a comment.
- Tests: unit tests sit next to the code as `*.test.ts(x)`; a new workspace gets its own `vitest.config.ts` (copy `packages/shared/vitest.config.ts`) and the root picks it up. `apps/web/src/test/setup.ts` cleans up after each test; `src/test/pwa-register.stub.ts` stands in for `virtual:pwa-register/react` (aliased in `apps/web/vitest.config.ts`). E2e specs are `tests/e2e/*.spec.ts`; finger gestures go through `tests/e2e/helpers/gestures.ts`: `swipe(page, 'up'|'down'|'left'|'right', {distance, steps, durationMs, from})` sends real CDP touch events (Chromium only). `tests/e2e/smoke.spec.ts` shows the patterns (time-to-shell annotation, manifest + SW check, cross-origin check, swipe). Every step adds or extends tests; `npm test` must be green before a step is marked done.
- Hallmark: theme locked in `design.md` at the repo root (step 3). Every colour and font goes through a token in `apps/web/src/styles/tokens.css`. Run `node ~/.claude/skills/hallmark/scripts/sloplint.mjs <html> --render` on each new screen; fix FAIL, waive REFLEX with a reason in the CSS header.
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
- Dev mode logs a vite-plugin-pwa warning that the precache glob matches nothing in `dev-dist`: harmless, dev only (also shows in the Playwright webServer output).
- Shell commands over ~6 KB are cut short on this PC: write big files in parts (one heredoc per command) and check the tail.

## Last task
- Step 2 `qa7hrns` (relay chat 2): test harness. Root devDeps vitest 3.2, jsdom, @testing-library/react + dom, @playwright/test 1.65, @types/node; Chromium installed with `npx playwright install chromium`.
- Files: `vitest.config.ts` (root projects), `apps/web/vitest.config.ts` + `src/test/{setup,pwa-register.stub}.ts` + `src/App.test.tsx`, `packages/shared/vitest.config.ts` + `src/index.test.ts`, `tests/e2e/{playwright.config.ts,smoke.spec.ts,tsconfig.json,helpers/gestures.ts}`, root scripts `test`, `test:unit`, `test:watch`, `e2e`, `e2e:report`, `typecheck` (now also `tsc -p tests/e2e`), README.
- Tests run: `npm run typecheck` green; `npm run test:unit` 4 passed (2 files); `npm run e2e` 4 passed on `phone` in 17.9 s (shell loads, manifest + SW active, game origin cross-origin, CDP swipe reaches the page). Both dev servers started and stopped by Playwright.

## Next
- Step 3 of 42: `hlmrk01` Design system: Hallmark. Read `~/.claude/skills/hallmark/SKILL.md` (and its references) first. Lock the Sticker theme in `design.md` at the repo root (Squeeze only if Sticker can't carry a game feed), replace the placeholder tokens in `apps/web/src/styles/tokens.css`, restyle the shell (`App.tsx`, `base.css`) in the theme, add a root `lint:design` script that runs `sloplint.mjs --render` over the built `apps/web/dist/index.html` (build first) and fails on FAIL, extend `App.test.tsx` and the smoke spec for the themed shell (tokens applied, no horizontal scroll at 412 px). Commit "Step 3: Design system: Hallmark". Then step 4 (`engmani` template manifest, zod schema in `packages/templates`) in the next chat.
