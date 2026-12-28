import type { ServerSettings } from "@t3tools/contracts/settings";

import * as Upstream from "../../../packages/client-runtime/src/providerInstanceSettings";
import { byProviderOrder } from "./providerOrder";

export * from "../../../packages/client-runtime/src/providerInstanceSettings";

/** Settings → Providers lists its rows in the saved order. */
export const deriveProviderInstanceRows: typeof Upstream.deriveProviderInstanceRows = (
  settings,
  ...rest
) =>
  Upstream.deriveProviderInstanceRows(settings, ...rest).toSorted(
    byProviderOrder((settings as Partial<ServerSettings>).providerOrder),
  );
