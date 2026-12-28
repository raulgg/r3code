import * as Upstream from "~/components/chat/useComposerMenuItems";
import { useEnvironmentSettings } from "~/hooks/useSettings";

import { orderProviderInstancesForDisplay } from "../../../providerOrder";

/** The @ menu lists models in the saved provider order. */
export const useComposerMenuItems: typeof Upstream.useComposerMenuItems = (input) => {
  const providerOrder = useEnvironmentSettings(input.environmentId, (s) => s.providerOrder);
  const { instanceEntries, modelOptionsByInstance } = input.modelMentions;
  return Upstream.useComposerMenuItems({
    ...input,
    modelMentions: {
      instanceEntries: orderProviderInstancesForDisplay(instanceEntries, providerOrder),
      modelOptionsByInstance,
    },
  });
};
