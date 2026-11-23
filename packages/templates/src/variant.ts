import { variantKey } from '@sap/shared';
import type { Game, ParamValue } from './game';
import type { Param, TemplateManifest } from './manifest';

/**
 * v1.2 step 3 (`crvarnt`): template variants as manifest knobs. A variant is an ordinary param (a choice or a
 * switch) that the manifest lists in `variants`: the runner's move, obstacles and power-up, tap-timing's lanes
 * and hold notes, flick's moving goals and wind. Its default plays exactly as the template did before it
 * existed (the engine's `golden.test.ts` proves it on every game made before), so nothing else changes for an
 * old game. A game's VARIANT is the variant params it sets off their defaults, in the manifest's order, as
 * words joined with `+` (`double-jump+shield`); '' is the template's own way of playing. The feed's
 * diversity rule counts template plus variant (`@sap/shared` `variantKey`); the server computes the same
 * word from the game's params (`private.game_variant`, from `templateShape(m).variants`).
 */
export const VARIANT_JOIN = '+';

type VariantParam = Extract<Param, { type: 'choice' | 'boolean' }>;

/** The template's variant params, in the manifest's order (none for a template without variants). */
export function variantParams(manifest: Pick<TemplateManifest, 'params' | 'variants'>): VariantParam[] {
  return (manifest.variants ?? []).flatMap((id) => {
    const param = manifest.params.find((p) => p.id === id);
    return param && param.type !== 'number' ? [param] : [];
  });
}

/** Whether `id` is one of the template's variant params. */
export const isVariantParam = (manifest: Pick<TemplateManifest, 'variants'>, id: string): boolean => (manifest.variants ?? []).includes(id);

/** One variant param's value as its word, or null on its default (or for a value of the wrong kind). */
export function variantWord(param: VariantParam, value: ParamValue | undefined): string | null {
  const v = value ?? param.default;
  if (v === param.default) return null;
  if (param.type === 'boolean') return typeof v === 'boolean' ? (v ? param.id : `no-${param.id}`) : null;
  return typeof v === 'string' ? v : null;
}

/** A game's variant (see the module comment): '' when every variant param is on its default. */
export function variantOf(manifest: Pick<TemplateManifest, 'params' | 'variants'>, params: Readonly<Record<string, ParamValue>>): string {
  return variantParams(manifest)
    .map((param) => variantWord(param, params[param.id]))
    .filter((word): word is string => word !== null)
    .join(VARIANT_JOIN);
}

/** The diversity key of a game: its template, and `:<variant>` when it has one. */
export function gameVariantKey(manifest: Pick<TemplateManifest, 'id' | 'params' | 'variants'>, game: Pick<Game, 'params'>): string {
  return variantKey(manifest.id, variantOf(manifest, game.params));
}
