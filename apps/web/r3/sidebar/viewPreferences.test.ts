import { describe, expect, it } from "vite-plus/test";

import { migrateSidebarViewJson } from "./viewPreferences";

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
    expect(next).toEqual({
      rowSize: "oneLine",
      projectIcon: false,
      projectName: true,
      agentIcon: false,
    });
  });

  it("hides the agent icon when a one-line card had no details line", () => {
    const next = JSON.parse(
      migrateSidebarViewJson(
        JSON.stringify({
          cardDetailsLine: false,
          collapsedRows: true,
          folderAgentIcon: true,
          agentIconPosition: "none",
        }),
      ),
    );
    expect(next).toMatchObject({ rowSize: "oneLine", agentIcon: false });
  });

  it("keeps the agent icon when None meant after the details line", () => {
    const next = JSON.parse(
      migrateSidebarViewJson(
        JSON.stringify({ collapsedRows: true, cardDetailsLine: true, agentIconPosition: "none" }),
      ),
    );
    expect(next).toMatchObject({ rowSize: "oneLine", agentIcon: true });
  });

  it("keeps a details-off card as compact when rows are not collapsed", () => {
    const next = JSON.parse(
      migrateSidebarViewJson(JSON.stringify({ cardDetailsLine: false, collapsedRows: false })),
    );
    expect(next.rowSize).toBe("compact");
    expect(next.agentIcon).toBe(true);
  });

  it("leaves the current blob and empty storage alone", () => {
    const current = JSON.stringify({
      rowSize: "compact",
      projectIcon: true,
      projectName: true,
      agentIcon: true,
    });
    expect(migrateSidebarViewJson(current)).toBe(current);
    expect(migrateSidebarViewJson("{}")).toBe("{}");
    expect(migrateSidebarViewJson("not json")).toBe("not json");
  });
});
