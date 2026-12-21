import * as Upstream from "~/components/sidebar/SidebarThreadGroup";

import { useR3SidebarView } from "../../../sidebar/viewPreferences";

export * from "~/components/sidebar/SidebarThreadGroup";

export const useSidebarOutlines: typeof Upstream.useSidebarOutlines = (input) => {
  // Re-renders Sidebar when the local thread order changes. This hook does not reorder threads.
  useR3SidebarView();
  return Upstream.useSidebarOutlines(input);
};

export const SidebarThreadGroup: typeof Upstream.SidebarThreadGroup = (props) => {
  const [view] = useR3SidebarView();
  return (
    <Upstream.SidebarThreadGroup
      {...props}
      draggable={props.draggable && view.threadSort === "manual"}
    />
  );
};
