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

  it("returns the same layout when the view changes nothing for that row", () => {
    expect(applySidebarView(layout, "card", view())).toBe(layout);
    expect(applySidebarView(layout, "outline", view({ rowSize: "oneLine" }))).toBe(layout);
    expect(applySidebarView(layout, "slim", view({ projectIcon: false }))).toBe(layout);
    expect(applySidebarView(layout, "folder", view({ projectName: false }))).toBe(layout);
  });

  it("hides project and agent items on a full card", () => {
    const next = applySidebarView(
      layout,
      "card",
      view({ projectIcon: false, projectName: false, agentIcon: false }),
    );
    expect(ids(next.top)).toEqual(["spacer", "time"]);
    expect(ids(next.hidden)).toEqual(
      expect.arrayContaining(["projectIcon", "projectName", "agents"]),
    );
    expect(ids(next.middle)).toEqual(ids(layout.middle));
  });

  it("keeps the title when Compact finds it on the bottom line", () => {
    const title = layout.middle.find((token) => token.id === "title");
    const bottomTitle = {
      ...layout,
      middle: layout.middle.filter((token) => token.id !== "title"),
      bottom: title === undefined ? layout.bottom : [...layout.bottom, title],
    };
    const next = applySidebarView(bottomTitle, "card", view({ rowSize: "compact" }));
    expect(ids(next.bottom)).toEqual(["agents", "title"]);
    expect(ids(next.hidden)).toEqual(
      expect.arrayContaining(["environment", "terminals", "subagents", "pullRequest", "issues"]),
    );
  });

  it("drops the details line on a compact card and keeps the provider icon by the title", () => {
    const next = applySidebarView(layout, "card", view({ rowSize: "compact" }));
    expect(ids(next.top)).toEqual(["projectIcon", "projectName", "spacer", "time"]);
    expect(ids(next.middle)).toEqual(["title", "agents"]);
    expect(ids(next.bottom)).toEqual([]);
    expect(ids(next.hidden)).toEqual(
      expect.arrayContaining(["environment", "terminals", "subagents", "pullRequest", "issues"]),
    );
    expect(next.keepLines).not.toContain("bottom");
  });

  it("puts a one-line card in a fixed order with time last", () => {
    const next = applySidebarView(layout, "card", view({ rowSize: "oneLine" }));
    expect(ids(next.top)).toEqual(["projectIcon", "projectName", "title", "agents", "time"]);
    expect(ids(next.middle)).toEqual([]);
    expect(ids(next.bottom)).toEqual([]);
    expect(next.keepLines).toEqual([]);
  });

  it("applies the Show items to one-line cards", () => {
    const next = applySidebarView(
      layout,
      "card",
      view({ rowSize: "oneLine", projectName: false, agentIcon: false }),
    );
    expect(ids(next.top)).toEqual(["projectIcon", "title", "time"]);
  });

  it("hides the provider icon on project rows", () => {
    const next = applySidebarView(layout, "folder-multiline", view({ agentIcon: false }));
    expect(ids(next.bottom)).not.toContain("agents");
    expect(ids(next.hidden)).toContain("agents");
  });
});
