import { describe, expect, it } from "vite-plus/test";

import {
  hideProjectFilterPill,
  isProjectFilterPillSource,
  PROJECT_FILTER_PILL_CONDITION,
} from "./projectFilterPill";

const sample = `header\n            ${PROJECT_FILTER_PILL_CONDITION}\n              <div />\n            ) : null}\n`;

describe("hideProjectFilterPill", () => {
  it("turns the pill condition false", () => {
    const hidden = hideProjectFilterPill(sample);
    expect(hidden).toContain("{false ? (");
    expect(hidden).not.toContain(PROJECT_FILTER_PILL_CONDITION);
    expect(hidden).toContain("<div />");
  });

  it("fails when the pill condition is missing or repeated", () => {
    expect(() => hideProjectFilterPill("no pill here")).toThrow(/moved/);
    expect(() => hideProjectFilterPill(`${sample}${sample}`)).toThrow(/moved/);
  });
});

describe("isProjectFilterPillSource", () => {
  it("matches Sidebar.tsx and ignores a query", () => {
    expect(isProjectFilterPillSource("/repo/apps/web/src/components/Sidebar.tsx")).toBe(true);
    expect(isProjectFilterPillSource("/repo/apps/web/src/components/Sidebar.tsx?t=1")).toBe(true);
    expect(isProjectFilterPillSource("/repo/apps/web/src/components/Sidebar.logic.ts")).toBe(false);
  });
});
