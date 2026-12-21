import { describe, expect, it } from "vite-plus/test";

import { arrangeProjectFolderThreads, folderSendAt } from "./folderThreads";

const thread = (
  id: string,
  fields: {
    readonly group?: { readonly id: string } | null;
    readonly createdAt?: string;
    readonly latestUserAuthoredMessageAt?: string;
    readonly working?: boolean;
  } = {},
) => ({
  id,
  createdAt: fields.createdAt ?? "2026-01-01T00:00:00.000Z",
  ...(fields.group !== undefined ? { group: fields.group } : {}),
  ...(fields.latestUserAuthoredMessageAt !== undefined
    ? { latestUserAuthoredMessageAt: fields.latestUserAuthoredMessageAt }
    : {}),
  working: fields.working === true,
});

describe("arrangeProjectFolderThreads", () => {
  it("lifts grouped threads out of the folders and parks loose working threads last", () => {
    const group = { id: "auth", name: "Auth" };
    const activeThreads = [
      thread("idle-new", { createdAt: "2026-06-01T00:00:00.000Z" }),
      thread("grouped-working", { group, working: true }),
      thread("working-old", {
        working: true,
        latestUserAuthoredMessageAt: "2026-02-01T00:00:00.000Z",
      }),
      thread("idle-old"),
      thread("working-new", {
        working: true,
        latestUserAuthoredMessageAt: "2026-08-01T00:00:00.000Z",
      }),
    ];
    const result = arrangeProjectFolderThreads({
      activeThreads,
      parkWorking: true,
      isWorking: (row) => row.working,
      hasGroup: (row) => row.group != null,
      sendAt: folderSendAt,
    });
    expect(result.outlineThreads.map((row) => row.id)).toEqual(["grouped-working"]);
    expect(result.folderThreads.map((row) => row.id)).toEqual([
      "idle-new",
      "idle-old",
      "working-new",
      "working-old",
    ]);
  });

  it("leaves loose working threads in place when the Working shelf is off", () => {
    const activeThreads = [thread("working", { working: true }), thread("idle")];
    const result = arrangeProjectFolderThreads({
      activeThreads,
      parkWorking: false,
      isWorking: (row) => row.working,
      hasGroup: (row) => row.group != null,
      sendAt: folderSendAt,
    });
    expect(result.outlineThreads).toEqual([]);
    expect(result.folderThreads.map((row) => row.id)).toEqual(["working", "idle"]);
  });
});
