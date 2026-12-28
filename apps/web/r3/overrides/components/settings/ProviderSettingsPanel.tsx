import * as Upstream from "~/components/settings/ProviderSettingsPanel";

import { ProviderOrderEnvironment } from "../../../settings/providerOrderEnvironment";

export * from "~/components/settings/ProviderSettingsPanel";

/** Tells the header's order button which environment the page shows. */
export const ProviderSettingsPanel: typeof Upstream.ProviderSettingsPanel = (props) => (
  <ProviderOrderEnvironment value={props.environmentId}>
    <Upstream.ProviderSettingsPanel {...props} />
  </ProviderOrderEnvironment>
);
