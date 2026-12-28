import { use } from "react";

import * as Upstream from "~/components/ProviderUpdatesAction";

import { ProviderOrderButton } from "../../settings/ProviderOrderDialog";
import { ProviderOrderEnvironment } from "../../settings/providerOrderEnvironment";

export * from "~/components/ProviderUpdatesAction";

/** Sits in the Settings → Providers header, so the order button goes next to it. */
export const ProviderUpdatesAction: typeof Upstream.ProviderUpdatesAction = () => {
  const environmentId = use(ProviderOrderEnvironment);
  return (
    <>
      <Upstream.ProviderUpdatesAction />
      {environmentId ? <ProviderOrderButton environmentId={environmentId} /> : null}
    </>
  );
};
