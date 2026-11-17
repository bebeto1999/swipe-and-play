# Handoff: Swipe And Play
Updated 2026-11-17T16:30:00Z by the planning chat (relay chat 0)

Board: https://claude.ai/artifact/CxqgeiXBJ4p5pxwsfhYwhc#swipe-and-play-o3gv · project id `swipe-and-play-o3gv` · build record `builds/swipe-and-play-o3gv`.
Use THIS artifact URL for every ArtifactData call: the bluep-build skill's default board URL is not reachable from this account.

## Run and test
Nothing is scaffolded yet. After step 1: `npm install`, `npm run dev` (web 5173, game origin 5174), `npm test` (vitest + playwright), `npm run lint:design`.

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
- None yet.

## Last task
- Planning chat: repo initialised (`git init -b main`, `.gitignore`), Hallmark skill installed at `~/.claude/skills/hallmark`, PLAN.md and this file written, plan written to the board.

## Next
- Step 1 of 42: `jztj5jg` scaffold. Create the npm-workspaces monorepo described in PLAN.md with Vite + React + TS in `apps/web` (vite-plugin-pwa, manifest, service worker) and a static `apps/games` origin on port 5174; `npm run dev` runs both (use `concurrently`). Commit as "Step 1: Next.js or React with PWA support". Then step 2 (test harness) in the next chat.
