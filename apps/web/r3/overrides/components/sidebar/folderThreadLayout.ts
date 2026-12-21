import {
  folderThreadLayout as folderThreadLayoutUpstream,
  type FolderThreadLayout,
} from "~/components/sidebar/folderThreadLayout";

import { arrangeProjectFolderThreads, folderSendAt } from "../../../sidebar/folderThreads";
import { readR3SidebarView } from "../../../sidebar/viewPreferences";

export type { FolderThreadLayout };

/** Thread groups sit above the folders. Manual sort is the one that reorders rows. */
export const folderThreadLayout: typeof folderThreadLayoutUpstream = (input) => {
  if (!input.folders) return folderThreadLayoutUpstream(input);
  const isWorking = input.isWorking ?? (() => false);
  const arranged = arrangeProjectFolderThreads({
    activeThreads: input.activeThreads,
    parkWorking: input.parkWorking,
    isWorking,
    hasGroup: (thread) =>
      typeof thread === "object" && thread !== null && "group" in thread && thread.group != null,
    sendAt: (thread) => folderSendAt(thread as Parameters<typeof folderSendAt>[0]),
  });
  return {
    outlineThreads: arranged.outlineThreads,
    folderThreads: arranged.folderThreads,
    reorderInFolders: readR3SidebarView().threadSort === "manual",
  };
};
