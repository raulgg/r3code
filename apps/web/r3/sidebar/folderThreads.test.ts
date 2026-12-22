import { describe, expect, it } from "vite-plus/test";

import { arrangeProjectFolderThreads, folderSendAt } from "./folderThreads";

const thread = (
  id: string,
  fields: {
    readonly group?: { readonly id: string } | null;
    readonly createdAt?: string;
    readonly latestUserAuthoredMessageAt?: string;
    readonly working?: boolean;
    readonly folder?: string | undefined;
  } = {},
) => ({
  id,
  createdAt: fields.createdAt ?? "2026-01-01T00:00:00.000Z",
  ...(fields.group !== undefined ? { group: fields.group } : {}),
  ...(fields.latestUserAuthoredMessageAt !== undefined
    ? { latestUserAuthoredMessageAt: fields.latestUserAuthoredMessageAt }
    : {}),
  working: fields.working === true,
  folder: "folder" in fields ? fields.folder : "web",
});

const arrange = (
  activeThreads: ReadonlyArray<ReturnType<typeof thread>>,
  options: {
    readonly parkWorking?: boolean;
    readonly filteredOut?: ReadonlyArray<ReturnType<typeof thread>>;
  } = {},
) => {
  const result = arrangeProjectFolderThreads({
    activeThreads,
    filteredOutThreads: options.filteredOut ?? [],
    folderKeyOf: (row) => row.folder,
    parkWorking: options.parkWorking ?? false,
    isWorking: (row) => row.working,
    groupIdOf: (row) => row.group?.id,
    sendAt: folderSendAt,
  });
  return {
    above: result.aboveThreads.map((row) => row.id),
    folder: result.folderThreads.map((row) => row.id),
    outline: result.outlineThreads.map((row) => row.id),
  };
};

describe("arrangeProjectFolderThreads", () => {
  const group = { id: "auth" };

  it("nests a group of one project and lists a group of several above the folders", () => {
    const mixed = { id: "billing" };
    expect(
      arrange([
        thread("loose"),
        thread("nested", { group }),
        thread("mixed-web", { group: mixed }),
        thread("mixed-api", { group: mixed, folder: "api" }),
        thread("no-folder", { group: { id: "gone" }, folder: undefined }),
      ]),
    ).toEqual({
      above: ["mixed-web", "mixed-api", "no-folder"],
      folder: ["nested", "loose"],
      outline: ["nested", "mixed-web", "mixed-api", "no-folder"],
    });
  });

  it("keeps a group above the folders when the project filter hides its other project", () => {
    const filteredOut = [thread("hidden", { group, folder: undefined })];
    expect(arrange([thread("shown", { group })], { filteredOut }).above).toEqual(["shown"]);
  });

  it("parks loose working threads last while the Working shelf is on", () => {
    const threads = [
      thread("grouped-working", { group, working: true }),
      thread("working-old", {
        working: true,
        latestUserAuthoredMessageAt: "2026-02-01T00:00:00.000Z",
      }),
      thread("idle"),
      thread("working-new", {
        working: true,
        latestUserAuthoredMessageAt: "2026-08-01T00:00:00.000Z",
      }),
    ];
    expect(arrange(threads, { parkWorking: true }).folder).toEqual([
      "grouped-working",
      "idle",
      "working-new",
      "working-old",
    ]);
    expect(arrange(threads).folder).toEqual([
      "grouped-working",
      "working-old",
      "idle",
      "working-new",
    ]);
  });
});
