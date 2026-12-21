import * as Upstream from "~/components/sidebar/SidebarThreadHeader";

import { SidebarViewMenu } from "../../../sidebar/SidebarViewMenu";

export * from "~/components/sidebar/SidebarThreadHeader";

export const SidebarThreadHeader: typeof Upstream.SidebarThreadHeader = (props) => (
  <Upstream.SidebarThreadHeader
    {...props}
    hasProjects
    projectScope={
      <>
        <SidebarViewMenu />
        {props.hasProjects ? props.projectScope : null}
      </>
    }
  />
);
