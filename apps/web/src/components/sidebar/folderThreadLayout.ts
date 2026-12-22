/**
 * How project folders present the active shelf.
 *
 * The default build keeps every active thread in its folder and leaves folder
 * drags as project moves. The R3 override gives thread groups their headings.
 */
export interface FolderThreadLayout<T> {
  /** Threads whose group draws a heading, inside a folder or above them. */
  readonly outlineThreads: readonly T[];
  /** The `outlineThreads` whose group spans projects. They list above the folders. */
  readonly aboveThreads: readonly T[];
  /** Threads placed inside the project folders, in folder order. */
  readonly folderThreads: readonly T[];
  /** Manual sort in the R3 build reorders rows. Otherwise a folder drag only moves projects. */
  readonly reorderInFolders: boolean;
}

export function folderThreadLayout<T>(input: {
  readonly folders: boolean;
  readonly activeThreads: readonly T[];
  /** Active threads the project filter hides. They still decide whether a group spans projects. */
  readonly filteredOutThreads: readonly T[];
  /** The folder a thread lists in, or undefined when its project has none. */
  readonly folderKeyOf: (thread: T) => string | undefined;
  /** The Working-shelf setting, even while folders hide that shelf. */
  readonly parkWorking: boolean;
  readonly isWorking?: (thread: T) => boolean;
}): FolderThreadLayout<T> {
  return {
    outlineThreads: input.folders ? [] : input.activeThreads,
    aboveThreads: [],
    folderThreads: input.activeThreads,
    reorderInFolders: false,
  };
}
