import { resolveSidebarRowLayout } from "@t3tools/client-runtime/thread-row-layout";
import { describe, expect, it } from "vite-plus/test";

import { applySidebarView } from "./viewLayout";
import { DEFAULT_R3_SIDEBAR_VIEW, type R3SidebarView } from "./viewPreferences";

const ids = (tokens: ReadonlyArray<{ id: string }>) => tokens.map((token) => token.id);

function view(patch: Partial<R3SidebarView> = {}): R3SidebarView {
  return { ...DEFAULT_R3_SIDEBAR_VIEW, ...patch };
}

describe("applySidebarView", () => {
  const layout = resolveSidebarRowLayout({});

  it("returns the same layout when the card view is unchanged", () => {
    expect(applySidebarView(layout, "card", view())).toBe(layout);
    expect(applySidebarView(layout, "outline", view({ collapsedRows: true }))).toBe(layout);
    expect(applySidebarView(layout, "slim", view({ projectIcon: false }))).toBe(layout);
    expect(applySidebarView(layout, "folder", view())).toBe(layout);
  });

  it("hides the project icon on a card without moving the other lines", () => {
    const next = applySidebarView(layout, "card", view({ projectIcon: false }));
    expect(ids(next.top)).toEqual(["projectName", "spacer", "time"]);
    expect(ids(next.hidden)).toContain("projectIcon");
    expect(ids(next.middle)).toEqual(ids(layout.middle));
  });

  it("moves the bottom line onto hidden and the provider icon onto the title line", () => {
    const next = applySidebarView(layout, "card", view({ cardDetailsLine: false }));
    expect(ids(next.bottom)).toEqual([]);
    expect(ids(next.middle)).toEqual(["title", "agents"]);
    expect(ids(next.top)).toEqual(["projectIcon", "projectName", "spacer", "time"]);
    expect(ids(next.hidden)).toEqual(
      expect.arrayContaining(["environment", "terminals", "subagents", "pullRequest", "issues"]),
    );
    expect(next.keepLines).not.toContain("bottom");
  });

  it("collapses a card onto one line with the agent icon before the project", () => {
    const next = applySidebarView(
      layout,
      "card",
      view({ collapsedRows: true, cardDetailsLine: false, agentIconPosition: "beforeProject" }),
    );
    expect(ids(next.top)).toEqual(["agents", "projectIcon", "projectName", "title", "time"]);
    expect(ids(next.middle)).toEqual([]);
    expect(ids(next.bottom)).toEqual([]);
    expect(next.keepLines).toEqual([]);
  });

  it("puts the project on the second line when a collapsed card keeps details", () => {
    const next = applySidebarView(
      layout,
      "card",
      view({ collapsedRows: true, agentIconPosition: "none" }),
    );
    expect(ids(next.top)).toEqual(["title", "time"]);
    expect(ids(next.bottom)).toEqual([
      "projectIcon",
      "projectName",
      "environment",
      "terminals",
      "subagents",
      "pullRequest",
      "issues",
      "agents",
    ]);
  });

  it("places after-time after the timestamp, so time is no longer last", () => {
    const next = applySidebarView(
      layout,
      "card",
      view({ collapsedRows: true, cardDetailsLine: false, agentIconPosition: "afterTime" }),
    );
    expect(ids(next.top)).toEqual(["projectIcon", "projectName", "title", "time", "agents"]);
  });

  it("hides the project name on a collapsed card that still shows details", () => {
    const next = applySidebarView(
      layout,
      "card",
      view({ collapsedRows: true, projectName: false }),
    );
    expect(ids(next.bottom)).not.toContain("projectName");
    expect(ids(next.hidden)).toContain("projectName");
    expect(ids(next.top)).toEqual(["title", "time"]);
  });

  it("hides the provider icon on folder rows", () => {
    const next = applySidebarView(layout, "folder-multiline", view({ folderAgentIcon: false }));
    expect(ids(next.bottom)).not.toContain("agents");
    expect(ids(next.hidden)).toContain("agents");
  });
});
