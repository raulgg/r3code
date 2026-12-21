import { describe, expect, it, vi } from "vite-plus/test";

import {
  DEFAULT_R3_SIDEBAR_VIEW,
  migrateSidebarViewJson,
  readR3SidebarView,
} from "./viewPreferences";

describe("migrateSidebarViewJson", () => {
  it("turns the r3.0.1.2 blob into row size", () => {
    const next = JSON.parse(
      migrateSidebarViewJson(
        JSON.stringify({
          projectIcon: false,
          projectName: true,
          cardDetailsLine: false,
          collapsedRows: true,
          folderAgentIcon: false,
          agentIconPosition: "none",
        }),
      ),
    );
    expect(next).toEqual({ rowSize: "oneLine" });
  });

  it("keeps a details-off card as compact when rows are not collapsed", () => {
    const next = JSON.parse(
      migrateSidebarViewJson(JSON.stringify({ cardDetailsLine: false, collapsedRows: false })),
    );
    expect(next).toEqual({ rowSize: "compact" });
  });

  it("leaves the current blob and empty storage alone", () => {
    const current = JSON.stringify({ rowSize: "compact" });
    expect(migrateSidebarViewJson(current)).toBe(current);
    expect(migrateSidebarViewJson("{}")).toBe("{}");
    expect(migrateSidebarViewJson("not json")).toBe("not json");
  });
});

describe("readR3SidebarView", () => {
  it("decodes a blob that only has row size as manual thread order", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) =>
          key === "r3.sidebarView" ? JSON.stringify({ rowSize: "compact" }) : null,
      },
    });
    try {
      const view = readR3SidebarView();
      expect(view).toEqual({ rowSize: "compact", threadSort: "manual" });
      expect(readR3SidebarView()).toBe(view);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("returns the default when storage is missing or window throws", () => {
    vi.stubGlobal("window", {
      localStorage: { getItem: () => null },
    });
    try {
      expect(readR3SidebarView()).toBe(DEFAULT_R3_SIDEBAR_VIEW);
      expect(DEFAULT_R3_SIDEBAR_VIEW.threadSort).toBe("manual");
    } finally {
      vi.unstubAllGlobals();
    }

    vi.stubGlobal("window", {
      get localStorage() {
        throw new Error("blocked");
      },
    });
    try {
      expect(readR3SidebarView()).toBe(DEFAULT_R3_SIDEBAR_VIEW);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
