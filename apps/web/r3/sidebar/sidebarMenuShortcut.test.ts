import { describe, expect, it } from "vite-plus/test";

import { sidebarMenuOpenPlan, slideTransitionMs } from "./sidebarMenuShortcut";

describe("sidebarMenuOpenPlan", () => {
  it("clicks immediately when the sidebar is already open", () => {
    expect(sidebarMenuOpenPlan({ isMobile: false, open: true, openMobile: false })).toBe("click");
    expect(sidebarMenuOpenPlan({ isMobile: true, open: false, openMobile: true })).toBe("click");
  });

  it("expands a collapsed desktop sidebar or a closed mobile sheet before clicking", () => {
    expect(sidebarMenuOpenPlan({ isMobile: false, open: false, openMobile: false })).toBe(
      "reveal-desktop",
    );
    expect(sidebarMenuOpenPlan({ isMobile: true, open: true, openMobile: false })).toBe(
      "reveal-mobile",
    );
  });
});

describe("slideTransitionMs", () => {
  it("reads the sidebar slide and ignores transitions that do not move it", () => {
    expect(slideTransitionMs({ transitionDuration: "0s", transitionProperty: "left" })).toBe(0);
    expect(slideTransitionMs({ transitionDuration: "180ms", transitionProperty: "opacity" })).toBe(
      0,
    );
    expect(slideTransitionMs({ transitionDuration: "180ms", transitionProperty: "left" })).toBe(
      180,
    );
    expect(
      slideTransitionMs({
        transitionDuration: "120ms, 0.2s",
        transitionProperty: "opacity, transform",
      }),
    ).toBe(200);
  });
});
