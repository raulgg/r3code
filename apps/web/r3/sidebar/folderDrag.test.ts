import { activeSortKeys } from "@t3tools/client-runtime/state/thread-sort";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import {
  createFolderSortingStrategy,
  keepShownGroupOrder,
  resolveFolderDrop,
} from "~/components/sidebar/folderDrag";
import {
  sidebarListItemId,
  sidebarMarkerId,
  type SidebarListItem,
} from "~/components/Sidebar.logic";
import { makeThreadFixture } from "~/test-fixtures";

const row = (key: string, folder?: string, group?: string): SidebarListItem => ({
  kind: "thread",
  key,
  section: "active",
  ...(folder ? { folder } : {}),
  ...(group ? { group } : {}),
});
const heading = (group: string, folder?: string): SidebarListItem => ({
  kind: "group",
  key: `group:active:${group}`,
  section: "active",
  group,
  ...(folder ? { folder } : {}),
});
const items: readonly SidebarListItem[] = [
  { kind: "marker", marker: "pinned-header" },
  { kind: "marker", marker: "pinned-divider" },
  heading("mixed"),
  row("mixed-web", undefined, "mixed"),
  row("mixed-api", undefined, "mixed"),
  { kind: "marker", marker: "active-placeholder" },
  { kind: "marker", marker: "folder-header:web" },
  heading("checkout", "web"),
  row("pay", "web", "checkout"),
  row("address", "web", "checkout"),
  row("flaky", "web"),
  row("router", "web"),
  { ...row("folded", "web"), hidden: true } as SidebarListItem,
  { kind: "marker", marker: "folder-more:web" },
  { kind: "marker", marker: "folder-header:api" },
  heading("auth", "api"),
  row("tokens", "api", "auth"),
  row("limits", "api"),
  { kind: "marker", marker: "settled-header" },
  { kind: "marker", marker: "settled-placeholder" },
];
const web = (active: string, over: string) => resolveFolderDrop(items, active, over, "web");
const header = (folder: string) => sidebarMarkerId(`folder-header:${folder}`);

describe("resolveFolderDrop", () => {
  it("reorders loose threads above another project's group", () => {
    expect(web("router", "flaky")?.target).toMatchObject({
      group: null,
      activeOrder: ["mixed-web", "mixed-api", "pay", "address", "router", "flaky", "folded"],
    });
  });

  it("joins a group between its members and leaves it on the project header", () => {
    expect(web("flaky", "address")?.target.group).toBe("checkout");
    expect(web("flaky", "mixed-api")?.target.group).toBe("mixed");
    expect(web("pay", header("web"))?.target).toMatchObject({
      group: null,
      activeOrder: ["mixed-web", "mixed-api", "address", "pay", "flaky", "router", "folded"],
    });
    expect(web("mixed-web", header("web"))?.target.group).toBeNull();
  });

  it("drops above the threads that Show more hides", () => {
    const order = web("flaky", sidebarMarkerId("folder-more:web"))?.target.activeOrder;
    expect(order?.slice(-3)).toEqual(["router", "flaky", "folded"]);
  });

  it("refuses the rows of another project", () => {
    for (const over of ["tokens", "limits", "group:active:auth", header("api")]) {
      expect(web("flaky", over)).toBeNull();
      expect(web("group:active:checkout", over)).toBeNull();
    }
    expect(web("group:active:mixed", "pay")).toBeNull();
  });
});

describe("createFolderSortingStrategy", () => {
  it("slides the project headers between the dragged thread and its slot", () => {
    let top = 100;
    const rects = items.map((item) => {
      if (item.kind === "thread" && item.hidden) return undefined!;
      if (item.kind === "marker" && item.marker === "active-placeholder") return undefined!;
      const height = item.kind === "marker" && item.marker.endsWith("placeholder") ? 0 : 36;
      const rect = { top, height, bottom: top + height, left: 0, right: 260, width: 260 };
      top += height + 1;
      return rect;
    });
    const at = (id: string) => items.findIndex((item) => sidebarListItemId(item) === id);
    const strategy = createFolderSortingStrategy({
      items,
      homeOf: () => "web",
      settledExpanded: true,
    });
    const offset = (id: string) =>
      strategy({
        rects,
        activeIndex: at("flaky"),
        overIndex: at("mixed-api"),
        activeNodeRect: rects[at("flaky")]!,
        index: at(id),
      })?.y;
    expect(["mixed-web", "mixed-api", header("web"), "pay", "router", header("api")].map(offset))
      // The thread lands between the mixed group's members. Rows below its old place stay.
      .toEqual([0, 37, 37, 37, 0, 0]);
  });
});

describe("keepShownGroupOrder", () => {
  const group = { id: "checkout", name: "Checkout" };
  const thread = (id: string, minute: number, grouped = true) =>
    makeThreadFixture({
      environmentId: EnvironmentId.make("local"),
      id: ThreadId.make(id),
      createdAt: `2026-01-01T00:${String(minute).padStart(2, "0")}:00.000Z`,
      updatedAt: `2026-01-01T00:${String(minute).padStart(2, "0")}:00.000Z`,
      group: grouped ? group : null,
    });
  const keyOf = (value: ReturnType<typeof thread>) =>
    scopedThreadKey(scopeThreadRef(value.environmentId, value.id));

  it("saves the whole group when an older thread would jump to the top of it", () => {
    const older = thread("older", 1, false);
    const first = thread("first", 10);
    const second = thread("second", 11);
    const threads = [first, second, older];
    const keysById = new Map(
      [...activeSortKeys(threads)].map(([value, key]) => [keyOf(value), key]),
    );
    const writes = keepShownGroupOrder({
      thread: older,
      group,
      rows: ["group:active:checkout", keyOf(first), keyOf(older), keyOf(second)],
      assignments: [{ id: keyOf(older), orderKey: `${keysById.get(keyOf(first))}n` }],
      activeThreads: threads,
      visibleThreads: threads,
      keysById,
      reorderableKeys: new Set(threads.map(keyOf)),
    });
    expect(writes.map(({ id }) => id)).toEqual([first, older, second].map(keyOf));
    expect(writes.map(({ orderKey }) => orderKey)).toEqual(
      writes.map(({ orderKey }) => orderKey).toSorted(),
    );
  });
});
