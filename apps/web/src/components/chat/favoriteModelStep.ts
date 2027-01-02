import { providerModelKey, sortProviderModelItems } from "@t3tools/client-runtime/model-ordering";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";

interface FavoriteModel {
  readonly instanceId: ProviderInstanceId;
  readonly slug: string;
}

/**
 * The favorite one step from the current model, in the order the picker's Favorites tab lists them.
 * It wraps past either end. From a model that is no favorite, it starts at the end it comes from.
 */
export function stepFavoriteModel(input: {
  readonly models: ReadonlyArray<FavoriteModel>;
  readonly favorites: ReadonlyArray<{
    readonly provider: ProviderInstanceId;
    readonly model: string;
  }>;
  readonly instanceOrder: ReadonlyArray<ProviderInstanceId>;
  readonly current: FavoriteModel;
  readonly direction: 1 | -1;
}): FavoriteModel | null {
  const keys = new Set(
    input.favorites.map(({ provider, model }) => providerModelKey(provider, model)),
  );
  const favorites = sortProviderModelItems(
    input.models.filter((item) => keys.has(providerModelKey(item.instanceId, item.slug))),
    { instanceOrder: input.instanceOrder },
  );
  const at = favorites.findIndex(
    (item) => item.instanceId === input.current.instanceId && item.slug === input.current.slug,
  );
  const from = at === -1 && input.direction === -1 ? 0 : at;
  const next = favorites[(from + input.direction + favorites.length) % favorites.length];
  return next && next !== favorites[at] ? next : null;
}
