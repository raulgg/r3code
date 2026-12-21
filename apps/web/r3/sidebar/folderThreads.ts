export interface ArrangedFolderThreads<T> {
  readonly outlineThreads: readonly T[];
  readonly folderThreads: readonly T[];
}

/**
 * Grouped threads leave the folders, in the order they arrived. Loose working
 * threads sit at the bottom of that list, newest send first, when the Working
 * shelf setting is on. Each folder keeps this relative order.
 */
export function arrangeProjectFolderThreads<T>(input: {
  readonly activeThreads: readonly T[];
  readonly parkWorking: boolean;
  readonly isWorking: (thread: T) => boolean;
  readonly hasGroup: (thread: T) => boolean;
  readonly sendAt: (thread: T) => number;
}): ArrangedFolderThreads<T> {
  const outlineThreads: T[] = [];
  const idle: T[] = [];
  const working: T[] = [];
  for (const thread of input.activeThreads) {
    if (input.hasGroup(thread)) outlineThreads.push(thread);
    else if (input.parkWorking && input.isWorking(thread)) working.push(thread);
    else idle.push(thread);
  }
  if (working.length > 1) {
    working.sort((left, right) => input.sendAt(right) - input.sendAt(left));
  }
  return { outlineThreads, folderThreads: [...idle, ...working] };
}

/** Newest user message, or the latest run request when the shell has no message stamp. */
export function folderSendAt(thread: {
  readonly createdAt: string;
  readonly latestUserAuthoredMessageAt?: string | null | undefined;
  readonly latestRun?: { readonly requestedAt?: string | null | undefined } | null | undefined;
}): number {
  const created = Date.parse(thread.createdAt);
  const message =
    thread.latestUserAuthoredMessageAt === undefined
      ? thread.latestRun?.requestedAt
      : thread.latestUserAuthoredMessageAt;
  const sent = message == null ? Number.NaN : Date.parse(message);
  return Math.max(Number.isNaN(created) ? 0 : created, Number.isNaN(sent) ? 0 : sent);
}
