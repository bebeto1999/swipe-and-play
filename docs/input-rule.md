# The input rule: no vertical swipe in games

Every game in Swipe And Play, made in the engine or submitted to it, may use **tap**, **hold**, **horizontal drag** and **tilt**. It never uses a **vertical swipe** or a **vertical drag**. That gesture is the feed's, in every state, so one swipe works everywhere and the rule stays simple to teach. (Reels and the games inside Snapchat keep one swipe working the same way.)

## For creators (engine games)

You cannot break the rule by accident: a template only offers the four allowed inputs, and the editor shows nothing else. Design around them:

| Input | What the player does | Good for |
|---|---|---|
| tap | a quick touch | jump, shoot, hit the beat |
| hold | a touch kept down (start and end) | charge, float, brake |
| horizontal drag | a finger moved sideways (start, moves with `dx` and `total`, end) | aim, steer, flick |
| tilt | the phone leaning (x and y in -1..1) | nudge, balance |

If a game idea needs an up-or-down gesture, turn it sideways (drag left/right instead of up/down) or make it a tap or a hold.

## For developers (submitted and licensed games)

- The runtime never claims a vertical movement: the input layer listens passively, never calls `preventDefault`, sets `touch-action: pan-y pinch-zoom` on the canvas and emits nothing once a touch moves vertically. The feed, scrolling behind the game, keeps the gesture.
- A template manifest cannot list a vertical input (`@sap/templates` rejects it with a message that says why), so an engine game cannot need one.
- Submitted games are checked before they go live (checker CLI, step 40): a game that needs a vertical swipe or drag is flagged.
- **Licensed games cannot be changed.** They are not rejected: the checker tags them as needing vertical input, they say `sap:ready { needsVerticalInput: true }` over the bridge, and the feed runs them in **handle mode** (step 13): the game keeps the whole screen, and the player leaves with the edge handle (a chevron) instead of a swipe. Engine games always send `needsVerticalInput: false`.

## Where the rule lives in the code

- `@sap/shared` `input-rule.ts`: `INPUT_KINDS`, `FORBIDDEN_INPUTS`, `INPUT_LABELS`, `INPUT_RULE` (the paragraph above), `isInputKind`, `isForbiddenInput`. The one source of truth.
- `@sap/templates` `manifest.ts`: `InputKindSchema` built from the same list.
- `@sap/engine` `rules.ts` re-exports the rule for the editor and the checker; `input.ts` and `player.ts` enforce it at runtime.
- Proof on a phone: `tests/e2e/input-rule.spec.ts` (game side and host side, same-origin and cross-origin); `apps/games/public/dev/scroll.html` lets you feel it by hand at `http://localhost:5174/dev/scroll.html`.
