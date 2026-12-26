// R3 Code fork (see FORK.md).
// Upstream's pill under Search repeats the project picker. The R3 build turns its
// condition false. Sidebar.tsx stays upstream's, so this does not merge.

/** The condition upstream uses to draw the project-filter pill. */
export const PROJECT_FILTER_PILL_CONDITION =
  "{scopedProjectGroups.length > 0 && !showEmptyState ? (";

const HIDDEN_PROJECT_FILTER_PILL = "{false ? (";

export function hideProjectFilterPill(code: string): string {
  const parts = code.split(PROJECT_FILTER_PILL_CONDITION);
  if (parts.length !== 2) {
    throw new Error("The project-filter pill in Sidebar.tsx moved. Update hideProjectFilterPill.");
  }
  return parts.join(HIDDEN_PROJECT_FILTER_PILL);
}

export function isProjectFilterPillSource(id: string): boolean {
  const path = id.split("?", 1)[0] ?? id;
  return path.endsWith("/src/components/Sidebar.tsx");
}
