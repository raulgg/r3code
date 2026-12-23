import { useRef } from "react";

import * as Upstream from "~/components/sidebar/SidebarProjectScopeMenu";

import { useSidebarMenuShortcut } from "../../../sidebar/sidebarMenuShortcut";

export * from "~/components/sidebar/SidebarProjectScopeMenu";

const PROJECT_FILTER_TRIGGER = "button[data-slot='combobox-trigger']";

export const SidebarProjectScopeMenu: typeof Upstream.SidebarProjectScopeMenu = (props) => {
  const rootRef = useRef<HTMLDivElement>(null);
  useSidebarMenuShortcut(
    "sidebar.projectFilter",
    () => rootRef.current?.querySelector<HTMLElement>(PROJECT_FILTER_TRIGGER) ?? null,
  );
  return (
    <div className="contents" ref={rootRef}>
      <Upstream.SidebarProjectScopeMenu {...props} />
    </div>
  );
};
