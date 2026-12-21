/**
 * How project folders present the active shelf.
 *
 * The default build keeps every active thread in its folder and leaves folder
 * drags as project moves. The R3 override splits thread groups out of the folders.
 */
export interface FolderThreadLayout<T> {
  /** Threads whose group headings draw above the folders. Empty hides those headings. */
  readonly outlineThreads: readonly T[];
  /** Threads placed inside the project folders, in folder order. */
  readonly folderThreads: readonly T[];
  /** Manual sort in the R3 build reorders rows. Otherwise a folder drag only moves projects. */
  readonly reorderInFolders: boolean;
}

export function folderThreadLayout<T>(input: {
  readonly folders: boolean;
  readonly activeThreads: readonly T[];
  /** The Working-shelf setting, even while folders hide that shelf. */
  readonly parkWorking: boolean;
  readonly isWorking?: (thread: T) => boolean;
}): FolderThreadLayout<T> {
  return {
    outlineThreads: input.folders ? [] : input.activeThreads,
    folderThreads: input.activeThreads,
    reorderInFolders: false,
  };
}
