import * as Upstream from "~/components/Sidebar.motion";

import { R3_SIDEBAR_VIEW_LAYOUT_EVENT } from "../../sidebar/viewPreferences";

export * from "~/components/Sidebar.motion";

/** Resnapshots row positions without sliding when the view menu changes row heights. */
export function createSidebarListMotion(
  parent: HTMLUListElement,
): ReturnType<typeof Upstream.createSidebarListMotion> {
  const motion = Upstream.createSidebarListMotion(parent);
  const view = parent.ownerDocument.defaultView;
  const onViewLayout = () => motion.update(false);
  view?.addEventListener(R3_SIDEBAR_VIEW_LAYOUT_EVENT, onViewLayout);
  return {
    ...motion,
    dispose() {
      view?.removeEventListener(R3_SIDEBAR_VIEW_LAYOUT_EVENT, onViewLayout);
      motion.dispose();
    },
  };
}
