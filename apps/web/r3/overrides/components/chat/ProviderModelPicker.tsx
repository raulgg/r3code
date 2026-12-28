import { useAtomValue } from "@effect/atom-react";
import type { ServerSettings } from "@t3tools/contracts/settings";
import * as Atom from "effect/reactivity/Atom";
import { memo } from "react";

import * as Upstream from "~/components/chat/ProviderModelPicker";
import { serverEnvironment } from "~/state/server";

import { orderProviderInstancesForDisplay } from "../../../providerOrder";

export * from "~/components/chat/ProviderModelPicker";

const noSettingsAtom = Atom.make<ServerSettings | null>(null);

/** Lists providers in the saved order. */
export const ProviderModelPicker: typeof Upstream.ProviderModelPicker = memo(
  function ProviderModelPicker(props) {
    const { environmentId, instanceEntries } = props;
    const settings = useAtomValue(
      environmentId ? serverEnvironment.settingsValueAtom(environmentId) : noSettingsAtom,
    );
    return (
      <Upstream.ProviderModelPicker
        {...props}
        instanceEntries={orderProviderInstancesForDisplay(instanceEntries, settings?.providerOrder)}
      />
    );
  },
);
