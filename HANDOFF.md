# Handoff: Swipe And Play
Updated 2026-11-17T16:10:00Z by relay chat 1

Board: https://claude.ai/artifact/CxqgeiXBJ4p5pxwsfhYwhc#swipe-and-play-o3gv · project id `swipe-and-play-o3gv` · build record `builds/swipe-and-play-o3gv`.
Use THIS artifact URL for every ArtifactData call: the bluep-build skill's default board URL is not reachable from this account.

## Run and test
- `npm install` once (Node 24, npm 11).
- `npm run dev`: web PWA on http://localhost:5173, game origin on http://localhost:5174 (concurrently, both strict ports).
- `npm run build`: type-checks (`tsc -b`) and builds every workspace; the web build emits `manifest.webmanifest`, `sw.js` and precache.
- `npm run typecheck`: project references only.
- `npm test`, `npm run e2e`, `npm run lint:design`: not yet, step 2 and 3 add them.
- Icons: `node apps/web/scripts/make-icons.mjs` regenerates `icon-192.png` / `icon-512.png` (no image deps).

## Stack and conventions
- Vite + React 19 + TypeScript, npm workspaces, Node 24, Windows (PowerShell/Git Bash). Package scope `@sap/*`.
- Layout: `apps/web` (feed PWA), `apps/games` (game origin: engine player + third-party games), `packages/engine`, `packages/templates`, `packages/sdk`, `packages/shared`, `tools/`, `supabase/`, `tests/e2e`. See PLAN.md.
- TypeScript strict, ESLint + Prettier defaults, 2-space indent, named exports, no `any` without a comment.
- Every step adds or extends tests; `npm test` must be green before a step is marked done.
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

## Decisions to keep
- All 26 weak-review steps are pre-approved by the owner in the planning chat: do not pause for them; note "Built despite a weak review, approved in the planning chat".
- Framework: Vite + React, not Next.js (static PWA on Cloudflare).
- Hallmark theme: Sticker (fallback Squeeze), decided when `design.md` is written in step 3.
- Steps needing setup the owner has not done (`needs` on the board): mark `blocked` with the reason and move to the next step that does not depend on it.

## Known issues
- Relay hand-over: in chat 1 (unattended, nobody had the run open) `update_scheduled_task` (fireAt) and `run_scheduled_task` were both refused: "needs a person approval". The build was set to paused with the instructions on the board. Until the owner turns on automatic approval for the task "Blueprint build · Swipe And Play", each step must be started by pressing Run now on the task or by pasting `/bluep-build Swipe And Play` in a new chat. If a later chat finds the schedule call approved, resume the normal hand-over and remove this note.
- Dev mode logs a vite-plugin-pwa warning that the precache glob matches nothing in `dev-dist`: harmless, dev only.
- `concurrently` is called through npm; on Windows the smoke run used `taskkill /T` to stop both servers.

## Last task
- Step 1 `jztj5jg` (relay chat 1): npm-workspaces monorepo scaffold. Root `package.json` (workspaces apps/*, packages/*, tools/*; dev/build/preview/typecheck), `tsconfig.base.json` (strict) + root project references, `.editorconfig`, `.prettierrc`, `.npmrc`, README.
- `apps/web` (@sap/web): Vite 6 + React 19 + TS, `vite-plugin-pwa` 0.21 (autoUpdate, manifest, workbox precache, dev SW on), `src/App.tsx` shell, `styles/tokens.css` (placeholder tokens until step 3) + `base.css`, SVG + PNG icons.
- `apps/games` (@sap/games): plain Vite static origin on 5174 with a placeholder index and `src/main.ts`.
- `packages/shared` (@sap/shared): APP_NAME, TAGLINE, DEV_ORIGINS; consumed by web via workspace link, TS source exports (no build step).
- Tests run: `npm run build` green for all three; a smoke script started `npm run dev` and fetched 5173 shell, manifest, icon-192.png, dev-sw.js and 5174 index, all 200. Lighthouse not run (no browser audit in this chat).

## Next
- Step 2 of 42: `qa7hrns` test harness. Add Vitest (root or per workspace, jsdom for web), Playwright with a Pixel 7 phone project in `tests/e2e` that starts `npm run dev` via `webServer` (both ports), one smoke e2e that loads the shell (`[data-testid="shell"]`) and the game origin, root scripts `test` (vitest + playwright), `e2e`, `test:unit`. Install Chromium with `npx playwright install chromium`. Commit "Step 2: Test harness from day one, because the code is written by AI (Fable 5.1)". Then step 3 (Hallmark design.md + tokens) in the next chat.
