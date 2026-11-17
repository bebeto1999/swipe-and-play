/**
 * The input rule as the engine offers it to the editor, the checker CLI and the docs: the kinds a
 * game may use (`INPUT_KINDS`: tap, hold, horizontal drag, tilt), the ones it never may
 * (`FORBIDDEN_INPUTS`: vertical swipe, vertical drag) and the rule in one paragraph (`INPUT_RULE`).
 *
 * The values live in `@sap/shared` so the template schema reads the same list; this module is the
 * engine's named surface for them. The engine enforces the rule in three places: a manifest cannot
 * list a vertical input (`@sap/templates` InputKindSchema), `input.ts` hands any vertical movement to
 * the browser and emits nothing, and `player.ts` forwards only the manifest's kinds and always says
 * `sap:ready { needsVerticalInput: false }`. Proof on a phone: tests/e2e/input-rule.spec.ts.
 */
export { FORBIDDEN_INPUTS, INPUT_KINDS, INPUT_LABELS, INPUT_RULE, isForbiddenInput, isInputKind } from '@sap/shared';
export type { ForbiddenInput, InputKind } from '@sap/shared';
