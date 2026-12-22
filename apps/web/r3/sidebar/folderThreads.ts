export interface ArrangedFolderThreads<T> {
  readonly outlineThreads: readonly T[];
  readonly aboveThreads: readonly T[];
  readonly folderThreads: readonly T[];
}

/**
 * A group nests in a folder when all its active threads belong there. A group that spans folders
 * lists above them. Each folder lists its groups first, then loose threads. Loose working threads
 * go last, newest send first, when the Working shelf setting is on.
 */
export function arrangeProjectFolderThreads<T>(input: {
  readonly activeThreads: readonly T[];
  readonly filteredOutThreads: readonly T[];
  readonly folderKeyOf: (thread: T) => string | undefined;
  readonly parkWorking: boolean;
  readonly isWorking: (thread: T) => boolean;
  readonly groupIdOf: (thread: T) => string | undefined;
  readonly sendAt: (thread: T) => number;
}): ArrangedFolderThreads<T> {
  const foldersByGroup = new Map<string, Set<string | undefined>>();
  for (const thread of [...input.activeThreads, ...input.filteredOutThreads]) {
    const group = input.groupIdOf(thread);
    if (group === undefined) continue;
    const folders = foldersByGroup.get(group) ?? new Set();
    foldersByGroup.set(group, folders.add(input.folderKeyOf(thread)));
  }
  const outlineThreads: T[] = [];
  const aboveThreads: T[] = [];
  const nested: T[] = [];
  const idle: T[] = [];
  const working: T[] = [];
  for (const thread of input.activeThreads) {
    const group = input.groupIdOf(thread);
    if (group !== undefined) {
      outlineThreads.push(thread);
      const spans = foldersByGroup.get(group)!.size > 1 || input.folderKeyOf(thread) === undefined;
      (spans ? aboveThreads : nested).push(thread);
    } else if (input.parkWorking && input.isWorking(thread)) working.push(thread);
    else idle.push(thread);
  }
  if (working.length > 1) {
    working.sort((left, right) => input.sendAt(right) - input.sendAt(left));
  }
  return { outlineThreads, aboveThreads, folderThreads: [...nested, ...idle, ...working] };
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
