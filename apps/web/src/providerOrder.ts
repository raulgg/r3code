// R3 Code fork (see FORK.md).
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { parseR3Version } from "@t3tools/shared/r3Release";
import { compareSemverVersions } from "@t3tools/shared/semver";

import { APP_VERSION } from "./branding";

/** First R3 release whose server keeps `providerOrder`. Older hosts drop the key. */
const PROVIDER_ORDER_SINCE_R3 = "0.1.8";

/**
 * Listed ids rank by their first saved index. Anything else ties at the end, so a stable sort
 * leaves an empty order unchanged and keeps new providers in the built-in order.
 */
export function byProviderOrder<T extends { readonly instanceId: ProviderInstanceId }>(
  order: ReadonlyArray<ProviderInstanceId> | undefined,
): (left: T, right: T) => number {
  const listed = order ?? [];
  const rank = new Map<ProviderInstanceId, number>();
  for (const [index, id] of listed.entries()) {
    if (!rank.has(id)) rank.set(id, index);
  }
  const unlisted = listed.length;
  return (left, right) =>
    (rank.get(left.instanceId) ?? unlisted) - (rank.get(right.instanceId) ?? unlisted);
}

/** Display order for pickers and menus. Selection and new threads keep the built-in order. */
export function orderProviderInstancesForDisplay<
  T extends { readonly instanceId: ProviderInstanceId },
>(
  entries: ReadonlyArray<T>,
  order: ReadonlyArray<ProviderInstanceId> | undefined,
): ReadonlyArray<T> {
  if (order === undefined || order.length === 0) return entries;
  return entries.toSorted(byProviderOrder(order));
}

/** Dev matches on `APP_VERSION` because the dev server and client share a plain T3 version. */
export function supportsProviderOrder(serverVersion: string | null | undefined): boolean {
  if (serverVersion === APP_VERSION) return true;
  const r3 = serverVersion ? parseR3Version(serverVersion)?.r3 : undefined;
  return r3 !== undefined && compareSemverVersions(r3, PROVIDER_ORDER_SINCE_R3) >= 0;
}
