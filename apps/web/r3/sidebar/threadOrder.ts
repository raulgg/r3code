import { adjacentGroupMembers } from "@t3tools/client-runtime/state/thread-groups";
import { sortActiveThreadsByOrderKey } from "@t3tools/client-runtime/state/thread-sort";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import type { ThreadListPartition } from "../../../../packages/client-runtime/src/state/threadList.ts";

export type R3ThreadSort = "manual" | "created_at" | "updated_at";

type SortableThread = {
  readonly id: string;
  readonly environmentId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly archivedAt?: string | null | undefined;
  readonly activeOrderKey?: string | null | undefined;
  readonly activeOrderAt?: string | null | undefined;
  readonly unsettledAt?: string | null | undefined;
  readonly group?: ThreadGroup | null | undefined;
};

type StampField = "createdAt" | "updatedAt";

/**
 * Manual keeps the partition. Folders use the saved active order, groups first.
 * Time sorts are newest first. Active lists every group before loose threads.
 */
export function orderSidebarPartition<T extends SortableThread>(
  partition: ThreadListPartition<T>,
  sort: R3ThreadSort,
  options?: { readonly folderActive?: boolean },
): ThreadListPartition<T> {
  if (sort === "manual") {
    if (options?.folderActive !== true) return partition;
    const activeThreads = arrangeManualFolderActive(
      partition.activeThreads,
      partition.visibleThreads,
    );
    if (activeThreads === partition.activeThreads) return partition;
    return replaceShelves(partition, {
      pinnedThreads: partition.pinnedThreads,
      activeThreads,
      workingThreads: partition.workingThreads,
      settledThreads: partition.settledThreads,
    });
  }
  const field: StampField = sort === "created_at" ? "createdAt" : "updatedAt";
  const pinnedThreads = orderShelf(partition.pinnedThreads, field, "newest");
  const activeThreads = orderShelf(partition.activeThreads, field, "first");
  const workingThreads = orderShelf(partition.workingThreads, field, "newest");
  // Paging gathers settled groups later, so members stay in individual order.
  const settledThreads = orderShelf(partition.settledThreads, field, "none");
  if (
    pinnedThreads === partition.pinnedThreads &&
    activeThreads === partition.activeThreads &&
    workingThreads === partition.workingThreads &&
    settledThreads === partition.settledThreads
  ) {
    return partition;
  }
  return replaceShelves(partition, {
    pinnedThreads,
    activeThreads,
    workingThreads,
    settledThreads,
  });
}

function replaceShelves<T>(
  partition: ThreadListPartition<T>,
  shelves: {
    readonly pinnedThreads: readonly T[];
    readonly activeThreads: readonly T[];
    readonly workingThreads: readonly T[];
    readonly settledThreads: readonly T[];
  },
): ThreadListPartition<T> {
  const snoozedThreads = partition.snoozedThreads;
  return {
    ...partition,
    ...shelves,
    snoozedThreads,
    searchableThreads: [
      ...shelves.pinnedThreads,
      ...shelves.activeThreads,
      ...shelves.workingThreads,
      ...snoozedThreads,
      ...shelves.settledThreads,
    ],
  };
}

/** Project folders list the same active order as Group by status: groups, then loose threads. */
function arrangeManualFolderActive<T extends SortableThread>(
  threads: readonly T[],
  visibleThreads: readonly T[],
): readonly T[] {
  if (threads.length < 2) return threads;
  const ordered = adjacentGroupMembers(
    sortActiveThreadsByOrderKey(threads, undefined, visibleThreads),
    true,
  );
  return sameOrder(ordered, threads) ? threads : ordered;
}

function orderShelf<T extends SortableThread>(
  threads: readonly T[],
  field: StampField,
  gather: "none" | "newest" | "first",
): readonly T[] {
  if (threads.length < 2) return threads;
  const sorted = [...threads].sort((left, right) => compareThreads(left, right, field));
  const ordered = gather === "none" ? sorted : adjacentGroupMembers(sorted, gather === "first");
  return sameOrder(ordered, threads) ? threads : ordered;
}

function sameOrder<T>(next: readonly T[], previous: readonly T[]): boolean {
  if (next.length !== previous.length) return false;
  for (let index = 0; index < next.length; index += 1) {
    if (next[index] !== previous[index]) return false;
  }
  return true;
}

function compareThreads(left: SortableThread, right: SortableThread, field: StampField): number {
  const byTime = compareStamp(left[field], right[field]);
  if (byTime !== 0) return byTime;
  if (left.id !== right.id) return left.id < right.id ? -1 : 1;
  if (left.environmentId === right.environmentId) return 0;
  return left.environmentId < right.environmentId ? -1 : 1;
}

/** Newest first. A stamp Date.parse cannot read sorts last. */
function compareStamp(left: string, right: string): number {
  const leftMillis = stampMillis(left);
  const rightMillis = stampMillis(right);
  if (leftMillis === rightMillis) return 0;
  if (leftMillis === null) return 1;
  if (rightMillis === null) return -1;
  return rightMillis - leftMillis;
}

function stampMillis(stamp: string): number | null {
  const millis = Date.parse(stamp);
  return Number.isNaN(millis) ? null : millis;
}
