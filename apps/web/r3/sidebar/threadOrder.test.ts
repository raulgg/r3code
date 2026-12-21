import type { ThreadListPartition } from "@t3tools/client-runtime/state/thread-list";
import { describe, expect, it } from "vite-plus/test";

import { orderSidebarPartition } from "./threadOrder";

const OLD = "2026-01-01T00:00:00.000Z";
const MID = "2026-03-01T00:00:00.000Z";
const NEW = "2026-06-01T00:00:00.000Z";
const NEWEST = "2026-12-01T00:00:00.000Z";

const ids = (threads: ReadonlyArray<{ id: string }>) => threads.map((thread) => thread.id);

function thread(
  id: string,
  fields: {
    readonly environmentId?: string;
    readonly createdAt?: string;
    readonly updatedAt?: string;
    readonly group?: { readonly id: string; readonly name: string } | null;
    readonly latestUserAuthoredMessageAt?: string;
    readonly latestUserMessageAt?: string;
    readonly activeOrderKey?: string;
  } = {},
) {
  return {
    id,
    environmentId: fields.environmentId ?? "env-a",
    createdAt: fields.createdAt ?? OLD,
    updatedAt: fields.updatedAt ?? OLD,
    ...(fields.activeOrderKey !== undefined ? { activeOrderKey: fields.activeOrderKey } : {}),
    ...(fields.group !== undefined ? { group: fields.group } : {}),
    ...(fields.latestUserAuthoredMessageAt !== undefined
      ? { latestUserAuthoredMessageAt: fields.latestUserAuthoredMessageAt }
      : {}),
    ...(fields.latestUserMessageAt !== undefined
      ? { latestUserMessageAt: fields.latestUserMessageAt }
      : {}),
  };
}

function partition<T>(shelves: {
  readonly visibleThreads?: readonly T[];
  readonly pinnedThreads?: readonly T[];
  readonly activeThreads?: readonly T[];
  readonly workingThreads?: readonly T[];
  readonly snoozedThreads?: readonly T[];
  readonly settledThreads?: readonly T[];
  readonly nextSnoozeWakeAt?: string | null;
}): ThreadListPartition<T> {
  const pinnedThreads = shelves.pinnedThreads ?? [];
  const activeThreads = shelves.activeThreads ?? [];
  const workingThreads = shelves.workingThreads ?? [];
  const snoozedThreads = shelves.snoozedThreads ?? [];
  const settledThreads = shelves.settledThreads ?? [];
  return {
    visibleThreads: shelves.visibleThreads ?? [],
    pinnedThreads,
    activeThreads,
    workingThreads,
    snoozedThreads,
    settledThreads,
    searchableThreads: [
      ...pinnedThreads,
      ...activeThreads,
      ...workingThreads,
      ...snoozedThreads,
      ...settledThreads,
    ],
    nextSnoozeWakeAt: shelves.nextSnoozeWakeAt ?? null,
  };
}

describe("orderSidebarPartition", () => {
  it("returns the same partition for manual order", () => {
    const list = partition({
      activeThreads: [thread("older", { createdAt: OLD }), thread("newer", { createdAt: NEW })],
    });
    expect(orderSidebarPartition(list, "manual")).toBe(list);
  });

  it("sorts pinned, active, working, and settled by newest createdAt", () => {
    const visibleThreads = [thread("visible")];
    const pinnedThreads = [
      thread("pin-old", { createdAt: OLD }),
      thread("pin-new", { createdAt: NEW }),
    ];
    const activeThreads = [
      thread("active-mid", { createdAt: MID }),
      thread("active-old", { createdAt: OLD }),
      thread("active-new", { createdAt: NEWEST }),
    ];
    const workingThreads = [
      thread("work-old", { createdAt: MID }),
      thread("work-new", { createdAt: NEW }),
    ];
    const snoozedThreads = [thread("snoozed")];
    const settledThreads = [
      thread("settled-old", { createdAt: OLD }),
      thread("settled-new", { createdAt: NEW }),
    ];
    const list = partition({
      visibleThreads,
      pinnedThreads,
      activeThreads,
      workingThreads,
      snoozedThreads,
      settledThreads,
      nextSnoozeWakeAt: "2026-07-01T00:00:00.000Z",
    });

    const result = orderSidebarPartition(list, "created_at");

    expect(ids(result.pinnedThreads)).toEqual(["pin-new", "pin-old"]);
    expect(ids(result.activeThreads)).toEqual(["active-new", "active-mid", "active-old"]);
    expect(ids(result.workingThreads)).toEqual(["work-new", "work-old"]);
    expect(ids(result.settledThreads)).toEqual(["settled-new", "settled-old"]);
    expect(ids(result.searchableThreads)).toEqual([
      "pin-new",
      "pin-old",
      "active-new",
      "active-mid",
      "active-old",
      "work-new",
      "work-old",
      "snoozed",
      "settled-new",
      "settled-old",
    ]);
    expect(result.visibleThreads).toBe(visibleThreads);
    expect(result.nextSnoozeWakeAt).toBe(list.nextSnoozeWakeAt);
    expect(ids(pinnedThreads)).toEqual(["pin-old", "pin-new"]);
  });

  it("sorts by updatedAt when a newer user message sits on an older shell", () => {
    const activeThreads = [
      thread("old-shell", {
        createdAt: NEWEST,
        updatedAt: OLD,
        latestUserAuthoredMessageAt: NEWEST,
        latestUserMessageAt: NEWEST,
      }),
      thread("new-shell", {
        createdAt: OLD,
        updatedAt: NEW,
        latestUserAuthoredMessageAt: MID,
        latestUserMessageAt: MID,
      }),
    ];
    const result = orderSidebarPartition(partition({ activeThreads }), "updated_at");
    expect(ids(result.activeThreads)).toEqual(["new-shell", "old-shell"]);
  });

  it("lists every active group before the loose threads", () => {
    const group = { id: "pair", name: "Pair" };
    const activeThreads = [
      thread("member-old", { createdAt: OLD, group }),
      thread("loose", { createdAt: MID }),
      thread("member-new", { createdAt: NEW, group }),
    ];
    const result = orderSidebarPartition(partition({ activeThreads }), "created_at", {
      folderActive: true,
    });
    expect(ids(result.activeThreads)).toEqual(["member-new", "member-old", "loose"]);
  });

  it("keeps a pinned or working group at its newest member", () => {
    const group = { id: "pair", name: "Pair" };
    const threads = [
      thread("member-old", { createdAt: OLD, group }),
      thread("between", { createdAt: MID }),
      thread("ahead", { createdAt: NEWEST }),
      thread("member-new", { createdAt: NEW, group }),
    ];
    const expected = ["ahead", "member-new", "member-old", "between"];
    const pinned = orderSidebarPartition(partition({ pinnedThreads: threads }), "created_at");
    const working = orderSidebarPartition(partition({ workingThreads: threads }), "created_at");
    expect(ids(pinned.pinnedThreads)).toEqual(expected);
    expect(ids(working.workingThreads)).toEqual(expected);
  });

  it("lists active groups before loose threads under a time sort", () => {
    const group = { id: "pair", name: "Pair" };
    const threads = [
      thread("member-old", { createdAt: OLD, group }),
      thread("between", { createdAt: MID }),
      thread("ahead", { createdAt: NEWEST }),
      thread("member-new", { createdAt: NEW, group }),
    ];
    const active = orderSidebarPartition(partition({ activeThreads: threads }), "created_at");
    expect(ids(active.activeThreads)).toEqual(["member-new", "member-old", "ahead", "between"]);
  });

  it("uses the saved active order for project folders, with groups first", () => {
    const group = { id: "pair", name: "Pair" };
    const activeThreads = [
      thread("loose-first", { createdAt: NEWEST, activeOrderKey: "m" }),
      thread("member", { createdAt: OLD, activeOrderKey: "z", group }),
      thread("loose-second", { createdAt: NEW, activeOrderKey: "a" }),
    ];
    const result = orderSidebarPartition(partition({ activeThreads }), "manual", {
      folderActive: true,
    });
    expect(ids(result.activeThreads)).toEqual(["member", "loose-second", "loose-first"]);
    expect(orderSidebarPartition(partition({ activeThreads }), "manual").activeThreads).toBe(
      activeThreads,
    );
  });

  it("keeps the snoozed array while another shelf is reordered", () => {
    const snoozedThreads = [
      thread("snooze-late", { createdAt: NEW }),
      thread("snooze-early", { createdAt: OLD }),
    ];
    const activeThreads = [
      thread("active-old", { createdAt: OLD }),
      thread("active-new", { createdAt: NEW }),
    ];
    const result = orderSidebarPartition(
      partition({ snoozedThreads, activeThreads }),
      "created_at",
    );
    expect(result.snoozedThreads).toBe(snoozedThreads);
    expect(ids(result.snoozedThreads)).toEqual(["snooze-late", "snooze-early"]);
    expect(ids(result.activeThreads)).toEqual(["active-new", "active-old"]);
  });

  it("leaves settled threads in individual order", () => {
    const group = { id: "pair", name: "Pair" };
    const settledThreads = [
      thread("old-member", { createdAt: OLD, group }),
      thread("newer-loose", { createdAt: MID }),
      thread("new-member", { createdAt: NEW, group }),
    ];
    const result = orderSidebarPartition(partition({ settledThreads }), "created_at");
    expect(ids(result.settledThreads)).toEqual(["new-member", "newer-loose", "old-member"]);
  });

  it("sorts an unparsable stamp last and breaks ties by id, then environment", () => {
    const activeThreads = [
      thread("b", { environmentId: "env-a", updatedAt: NEW }),
      thread("bad", { updatedAt: "not-a-date" }),
      thread("a", { environmentId: "env-b", updatedAt: NEW }),
      thread("a", { environmentId: "env-a", updatedAt: NEW }),
      thread("older", { updatedAt: OLD }),
    ];
    const result = orderSidebarPartition(partition({ activeThreads }), "updated_at");
    expect(ids(result.activeThreads)).toEqual(["a", "a", "b", "older", "bad"]);
    expect(result.activeThreads.map((thread) => thread.environmentId)).toEqual([
      "env-a",
      "env-b",
      "env-a",
      "env-a",
      "env-a",
    ]);
  });

  it("keeps a shelf array whose order already matches", () => {
    const pinnedThreads = [
      thread("pin-new", { createdAt: NEW }),
      thread("pin-old", { createdAt: OLD }),
    ];
    const activeThreads = [
      thread("active-old", { createdAt: OLD }),
      thread("active-new", { createdAt: NEW }),
    ];
    const list = partition({ pinnedThreads, activeThreads });
    const result = orderSidebarPartition(list, "created_at");
    expect(result.pinnedThreads).toBe(pinnedThreads);
    expect(ids(result.activeThreads)).toEqual(["active-new", "active-old"]);
    expect(result).not.toBe(list);
  });

  it("returns the same partition when a time sort changes nothing", () => {
    const group = { id: "pair", name: "Pair" };
    const list = partition({
      activeThreads: [
        thread("member-new", { createdAt: NEW, group }),
        thread("member-old", { createdAt: OLD, group }),
        thread("ahead", { createdAt: NEWEST }),
        thread("after", { createdAt: "2025-12-01T00:00:00.000Z" }),
      ],
    });
    expect(orderSidebarPartition(list, "created_at")).toBe(list);
  });
});
