import {
  folderThreadLayout as folderThreadLayoutUpstream,
  type FolderThreadLayout,
} from "~/components/sidebar/folderThreadLayout";

import { arrangeProjectFolderThreads, folderSendAt } from "../../../sidebar/folderThreads";
import { readR3SidebarView } from "../../../sidebar/viewPreferences";

export type { FolderThreadLayout };

/** Thread groups nest in their project's folder. Manual sort is the one that reorders rows. */
export const folderThreadLayout: typeof folderThreadLayoutUpstream = (input) => {
  if (!input.folders) return folderThreadLayoutUpstream(input);
  return {
    ...arrangeProjectFolderThreads({
      activeThreads: input.activeThreads,
      filteredOutThreads: input.filteredOutThreads,
      folderKeyOf: input.folderKeyOf,
      parkWorking: input.parkWorking,
      isWorking: input.isWorking ?? (() => false),
      groupIdOf: (thread) => (thread as { group?: { id: string } | null }).group?.id,
      sendAt: (thread) => folderSendAt(thread as Parameters<typeof folderSendAt>[0]),
    }),
    reorderInFolders: readR3SidebarView().threadSort === "manual",
  };
};
