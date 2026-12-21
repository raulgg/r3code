import { useMemo } from "react";

import * as Upstream from "~/components/sidebar/SidebarThreadRow";

import { applySidebarView } from "../../../sidebar/viewLayout";
import { useR3SidebarView } from "../../../sidebar/viewPreferences";

export * from "~/components/sidebar/SidebarThreadRow";

export const SortableThreadRow: typeof Upstream.SortableThreadRow = (props) => {
  const [view] = useR3SidebarView();
  const layout = useMemo(
    () => applySidebarView(props.layout, props.variant, view),
    [props.layout, props.variant, view],
  );
  return (
    <Upstream.SortableThreadRow
      {...props}
      layout={layout}
      sortableDisabled={props.sortableDisabled || view.threadSort !== "manual"}
    />
  );
};
