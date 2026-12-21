// The package specifier aliases back to this file, so the real module is this path.
import { partitionThreadList as partitionThreadListUpstream } from "../../../../packages/client-runtime/src/state/threadList.ts";

import { orderSidebarPartition } from "./threadOrder";
import { readR3SidebarView } from "./viewPreferences";

export * from "../../../../packages/client-runtime/src/state/threadList.ts";

/** Builds the upstream shelves, then applies the local thread sort. */
export const partitionThreadList: typeof partitionThreadListUpstream = (input) =>
  orderSidebarPartition(partitionThreadListUpstream(input), readR3SidebarView().threadSort, {
    // Project folders ask upstream for send order. Manual replaces that with the saved active order.
    folderActive: input.sortActiveBySend === true,
  });
