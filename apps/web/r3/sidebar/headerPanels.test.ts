import { beforeEach, describe, expect, it } from "vite-plus/test";

import {
  bindSidebarHeaderPanel,
  claimSidebarHeaderPanel,
  getSidebarHeaderPanel,
  releaseSidebarHeaderPanel,
  resetSidebarHeaderPanelForTests,
  type SidebarHeaderPanel,
} from "./headerPanels";

describe("sidebar header panels", () => {
  beforeEach(() => {
    resetSidebarHeaderPanelForTests();
  });

  it("keeps view options and the project picker from staying open together", () => {
    const closed: SidebarHeaderPanel[] = [];
    const unbindProjects = bindSidebarHeaderPanel("projects", () => {
      closed.push("projects");
    });
    const unbindView = bindSidebarHeaderPanel("view", () => {
      closed.push("view");
    });

    claimSidebarHeaderPanel("projects");
    expect(getSidebarHeaderPanel()).toBe("projects");
    expect(closed).toEqual([]);

    claimSidebarHeaderPanel("view");
    expect(getSidebarHeaderPanel()).toBe("view");
    expect(closed).toEqual(["projects"]);

    claimSidebarHeaderPanel("view");
    expect(closed).toEqual(["projects"]);

    releaseSidebarHeaderPanel("projects");
    expect(getSidebarHeaderPanel()).toBe("view");

    releaseSidebarHeaderPanel("view");
    expect(getSidebarHeaderPanel()).toBeNull();
    releaseSidebarHeaderPanel("view");
    expect(getSidebarHeaderPanel()).toBeNull();

    unbindView();
    unbindProjects();
  });

  it("releases a panel when its menu unmounts", () => {
    const unbind = bindSidebarHeaderPanel("view", () => {});
    claimSidebarHeaderPanel("view");
    unbind();
    expect(getSidebarHeaderPanel()).toBeNull();
  });
});
