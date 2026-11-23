import { getManifest, validateCreatorGame, variantOf } from '@sap/templates';
import { isMood } from '@sap/shared';
import type { CreatorGameRow } from '../social/creators';
import { creatorPreview } from '../create/creations';
import type { CatalogEntry } from './catalog';

/**
 * v1.1 step 3, the LAZY chunk (it carries the templates and zod, like Create): a published creator game's
 * definition checked against its template's schema and the creator rules (`validateCreatorGame`: an engine
 * game, library paths of its own slots or a checked picture key, no clip, no handle mode, at most 64 KB)
 * before it may play. The name on the card is the server's (`row.creator`), never the definition's.
 */
export function checkCreatorGame(row: CreatorGameRow): CatalogEntry | null {
  const manifest = getManifest(row.template);
  if (!manifest) return null;
  const checked = validateCreatorGame(manifest, { ...row.definition, id: row.id, creator: row.creator }, { photos: true });
  if (!checked.ok) return null;
  const game = checked.value as unknown as Record<string, unknown>;
  // v1.2 step 3: the variant the feed's spread counts beside the template.
  const variant = variantOf(manifest, checked.value.params);
  return {
    id: row.id,
    source: 'engine',
    template: row.template,
    ...(variant ? { variant } : {}),
    ...(row.category ? { category: row.category } : {}),
    title: row.title,
    creator: row.creator,
    ...(row.creator_handle ? { creatorHandle: row.creator_handle } : {}),
    ...(row.avatar ? { creatorAvatar: row.avatar } : {}),
    tags: row.moods.filter(isMood),
    length: row.length === 'medium' ? 'medium' : 'short',
    url: '',
    // v1.2 step 1: poster first (made on the creator's device at publish), the recorded clip once it is there.
    ...((preview) => (preview ? { preview } : {}))(creatorPreview(row.preview)),
    game,
  };
}
