import { memo, useMemo, type ComponentProps } from "react";

import * as Upstream from "~/components/sidebar/SidebarDraftBlock";
import { useClientSettings } from "~/hooks/useSettings";

import { applySidebarView } from "../../../sidebar/viewLayout";
import { useR3SidebarView } from "../../../sidebar/viewPreferences";

export * from "~/components/sidebar/SidebarDraftBlock";

/** Draft cards size themselves from the layout, so they follow collapsed and details-off cards. */
export const SidebarDraftBlock: typeof Upstream.SidebarDraftBlock = memo(function SidebarDraftBlock(
  props: ComponentProps<typeof Upstream.SidebarDraftBlock>,
) {
  const folderMode = useClientSettings((settings) => settings.boringSidebarEnabled);
  const [view] = useR3SidebarView();
  const layout = useMemo(
    () => (folderMode ? props.layout : applySidebarView(props.layout, "card", view)),
    [folderMode, props.layout, view],
  );
  return <Upstream.SidebarDraftBlock {...props} layout={layout} />;
});
