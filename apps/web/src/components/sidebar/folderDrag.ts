import { adjacentGroupMembers } from "@t3tools/client-runtime/state/thread-groups";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { sortActiveThreadsByOrderKey } from "@t3tools/client-runtime/state/thread-sort";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import type { SortingStrategy } from "@dnd-kit/sortable";

import type { SidebarThreadSummary } from "../../types";
import { hidden, offsetBy } from "../Sidebar.drag";
import {
  applySidebarThreadDrop,
  planSidebarGroupMove,
  resolveSidebarDropTarget,
  sidebarListItemId,
  sidebarMarkerId,
  type SidebarDropTarget,
  type SidebarListItem,
} from "../Sidebar.logic";

// Dragging while the sidebar groups by project. The shared drop rules expect Active to list every
// group before every loose thread, which holds in one project but not across them. So a drag
// resolves against a slice: Pinned, the groups above the folders, its own project, and the shelves.

type Row = Exclude<SidebarListItem, { kind: "marker" }>;
type KeyWrite = { readonly id: string; readonly orderKey: string };

const ACTIVE_PLACEHOLDER = sidebarMarkerId("active-placeholder");
const PINNED_DIVIDER = sidebarMarkerId("pinned-divider");

const isLoose = (item: SidebarListItem) =>
  item.kind === "thread" && item.section === "active" && item.group === undefined;

function sliceOf(
  items: readonly SidebarListItem[],
  active: Row,
  home: string | undefined,
): readonly SidebarListItem[] {
  const folder = active.kind === "group" ? active.folder : home;
  const groups: SidebarListItem[] = [];
  const loose: SidebarListItem[] = [];
  const shelves: SidebarListItem[] = [];
  let inShelves = false;
  for (const item of items) {
    if (item.kind === "marker") {
      if (item.marker.startsWith("folder-") || item.marker === "active-placeholder") continue;
      inShelves ||= item.marker.endsWith("-header") && item.marker !== "pinned-header";
    } else if (item.section === "active") {
      // A nested group moves among the groups of its project only.
      const listed =
        item.folder === folder || (item.folder === undefined && active.kind === "thread");
      if (!listed) continue;
    }
    (inShelves ? shelves : isLoose(item) ? loose : groups).push(item);
  }
  return [...groups, { kind: "marker", marker: "active-placeholder" }, ...loose, ...shelves];
}

export interface FolderDrop {
  readonly target: SidebarDropTarget;
  /** The active threads of the slice in their current order, to compare with `target.activeOrder`. */
  readonly activeOrder: readonly string[];
}

/**
 * Where a drag over `overId` puts the row. `home` is the folder of the dragged thread. Its own
 * folder header takes the thread out of its group, to the top of the project's loose threads.
 * Rows of other projects return null: dropping there moves the thread to that project instead.
 */
export function resolveFolderDrop(
  items: readonly SidebarListItem[],
  activeKey: string,
  overId: string,
  home: string | undefined,
): FolderDrop | null {
  const active = items.find(
    (item): item is Row => item.kind !== "marker" && item.key === activeKey,
  );
  if (!active) return null;
  const slice = sliceOf(items, active, home);
  let over = overId;
  if (active.kind === "thread" && home !== undefined) {
    if (overId === sidebarMarkerId(`folder-header:${home}`)) over = ACTIVE_PLACEHOLDER;
    else if (overId === sidebarMarkerId(`folder-more:${home}`)) {
      const last = slice.findLast(
        (item) => isLoose(item) && !(item.kind === "thread" && item.hidden),
      );
      over = last ? sidebarListItemId(last) : ACTIVE_PLACEHOLDER;
    }
  }
  let target = resolveSidebarDropTarget(slice, activeKey, over);
  // Groups sit between the Active label and the loose threads, so the label stands for the latter.
  if (target === null && over === PINNED_DIVIDER && active.kind === "thread")
    target = resolveSidebarDropTarget(slice, activeKey, ACTIVE_PLACEHOLDER);
  if (target === null) return null;
  return {
    target,
    activeOrder: slice.flatMap((item) =>
      item.kind === "thread" && item.section === "active" ? [item.key] : [],
    ),
  };
}

/** The ids of the whole list with the dragged rows at the slot `target` gives them. */
function projectFolderList(
  items: readonly SidebarListItem[],
  active: Row,
  target: SidebarDropTarget,
  home: string | undefined,
): { readonly ids: readonly string[]; readonly emptied: string | null } {
  const inBlock = (item: SidebarListItem) =>
    item === active ||
    (active.kind === "group" &&
      item.kind === "thread" &&
      item.group === active.group &&
      item.section === active.section);
  // A heading whose last member leaves has no row after the drop.
  const heading =
    active.kind === "thread" &&
    active.group !== undefined &&
    (target.group !== active.group || target.section !== active.section)
      ? items.find(
          (item) =>
            item.kind === "group" && item.group === active.group && item.section === active.section,
        )
      : undefined;
  const emptied =
    heading !== undefined &&
    !items.some(
      (item) =>
        item !== active &&
        item.kind === "thread" &&
        item.group === active.group &&
        item.section === active.section,
    )
      ? heading
      : undefined;
  const block = items.filter(inBlock).map(sidebarListItemId);
  const rest = items.filter((item) => !inBlock(item) && item !== emptied);
  const folder =
    active.kind === "group"
      ? active.folder
      : target.group === null
        ? home
        : items.find(
            (item): item is Extract<Row, { kind: "group" }> =>
              item.kind === "group" && item.section === "active" && item.group === target.group,
          )?.folder;
  const at = (id: string) => rest.findIndex((item) => sidebarListItemId(item) === id);
  let index: number;
  if (target.section === "settled") index = at(sidebarMarkerId("settled-placeholder"));
  else {
    const above = new Set(target.rows.slice(0, target.rows.indexOf(active.key)));
    index = rest.findLastIndex(
      (item) =>
        item.kind !== "marker" &&
        item.section === target.section &&
        above.has(item.key) &&
        (target.section === "pinned" || item.folder === folder),
    );
    if (index < 0 && target.section === "pinned") index = at(sidebarMarkerId("pinned-header"));
    if (index < 0 && folder !== undefined) index = at(sidebarMarkerId(`folder-header:${folder}`));
    // The thread's project lists no folder yet, so it goes below the groups above the folders.
    if (index < 0)
      index = rest.findLastIndex((item) =>
        item.kind === "marker"
          ? item.marker === "pinned-divider"
          : active.kind === "thread" &&
            target.group === null &&
            item.section === "active" &&
            item.folder === undefined,
      );
  }
  const ids = rest.map(sidebarListItemId);
  ids.splice(index + 1, 0, ...block);
  return { ids, emptied: emptied ? sidebarListItemId(emptied) : null };
}

/** Slides rows, folder headers included, to where the drop would put them. */
export function createFolderSortingStrategy(input: {
  readonly items: readonly SidebarListItem[];
  readonly homeOf: (threadKey: string) => string | undefined;
  readonly settledExpanded: boolean;
}): SortingStrategy {
  const { items } = input;
  const ids = items.map(sidebarListItemId);
  const indexById = new Map(ids.map((id, index) => [id, index]));
  type Layout = Parameters<SortingStrategy>[0];
  let previous: Pick<Layout, "rects" | "activeIndex" | "overIndex"> | undefined;
  let transforms: ReturnType<SortingStrategy>[] = [];

  function project({ rects, activeIndex, overIndex }: Layout) {
    const active = items[activeIndex];
    const overId = ids[overIndex] ?? ids[activeIndex];
    if (!active || active.kind === "marker" || overId === undefined) return [];
    const home = input.homeOf(active.key);
    const target = resolveFolderDrop(items, active.key, overId, home)?.target;
    if (!target || target.stays) return [];
    const { ids: projected, emptied } = projectFolderList(items, active, target, home);
    // Collapsed members and closed folders mount no rows, so their rects are holes.
    const gaps = new Map<string, number>();
    let above: (typeof rects)[number] | undefined;
    let first: number | undefined;
    for (const [index, id] of ids.entries()) {
      const rect = rects[index];
      if (!rect) continue;
      first ??= rect.top;
      gaps.set(id, above ? rect.top - above.bottom : 0);
      above = rect;
    }
    if (first === undefined) return [];
    const moves =
      active.kind === "thread" &&
      (active.section !== target.section ||
        (active.group === undefined) !== (target.group === null));
    // A row that changes section, or joins or leaves a group, takes the height of the rows it lands beside.
    const landed = moves
      ? items.findIndex(
          (item, index) =>
            index !== activeIndex &&
            rects[index] !== undefined &&
            item.kind === "thread" &&
            item.section === target.section &&
            (item.group === undefined) === (target.group === null),
        )
      : activeIndex;
    const height =
      target.section === "settled" && !input.settledExpanded
        ? -1
        : (rects[landed] ?? rects[activeIndex])?.height;
    const result: ReturnType<SortingStrategy>[] = items.map(() => hidden);
    let top = first;
    for (const id of projected) {
      const index = indexById.get(id)!;
      const rect = rects[index];
      if (!rect) continue;
      if (index === activeIndex) {
        top += 1 + (height ?? rect.height);
        continue;
      }
      top += gaps.get(id)!;
      result[index] = offsetBy(top - rect.top);
      top += rect.height;
    }
    if (emptied !== null) result[indexById.get(emptied)!] = hidden;
    result[activeIndex] = offsetBy(0);
    return result;
  }

  return (args) => {
    if (
      previous?.rects !== args.rects ||
      previous.activeIndex !== args.activeIndex ||
      previous.overIndex !== args.overIndex
    ) {
      previous = args;
      transforms = project(args);
    }
    return transforms[args.index] ?? offsetBy(0);
  };
}

/**
 * Group members nobody arranged list by creation time, so a thread dropped among them can land
 * elsewhere in the group. When it would, the drop saves the order it showed for the whole group.
 */
export function keepShownGroupOrder<T extends SidebarThreadSummary>(input: {
  readonly thread: T;
  readonly group: ThreadGroup;
  readonly rows: readonly string[];
  readonly assignments: readonly KeyWrite[];
  readonly activeThreads: readonly T[];
  readonly visibleThreads: readonly T[];
  readonly keysById: ReadonlyMap<string, string | null | undefined>;
  readonly reorderableKeys: ReadonlySet<string>;
}): readonly KeyWrite[] {
  const { assignments } = input;
  const keyOf = (thread: T) => scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
  const activeKey = keyOf(input.thread);
  const now = new Date().toISOString();
  const written = new Map(assignments.map((write) => [write.id, write.orderKey]));
  const drop = (thread: T): T => {
    const key = keyOf(thread);
    const placed =
      key === activeKey
        ? { ...applySidebarThreadDrop(thread, "active", now), group: input.group }
        : thread;
    const orderKey = written.get(key);
    return orderKey === undefined
      ? placed
      : { ...placed, activeOrderKey: orderKey, activeOrderAt: now };
  };
  const after = input.activeThreads.map(drop);
  if (!after.some((thread) => keyOf(thread) === activeKey)) after.push(drop(input.thread));
  const lands = adjacentGroupMembers(
    sortActiveThreadsByOrderKey(after, undefined, input.visibleThreads.map(drop)),
    true,
  )
    .filter((thread) => thread.group?.id === input.group.id)
    .map(keyOf);
  const members = new Set(lands);
  const shown = input.rows.filter((key) => members.has(key));
  if (shown.length !== lands.length || shown.every((key, index) => key === lands[index]))
    return assignments;

  // The group keeps its place, so the new keys fit between the groups listed around it.
  const leads = new Map<string, string>();
  for (const thread of adjacentGroupMembers(input.activeThreads, true)) {
    if (thread.group && !leads.has(thread.group.id)) leads.set(thread.group.id, keyOf(thread));
  }
  const order = [...leads]
    .map(([id, lead]) => ({ id, lead, key: input.keysById.get(lead) ?? "" }))
    .sort((left, right) => (left.key < right.key ? -1 : left.key > right.key ? 1 : 0));
  const at = order.findIndex(({ id }) => id === input.group.id);
  const writes = planSidebarGroupMove({
    members: shown,
    target: {
      section: "active",
      bounds: { before: order[at - 1]?.lead ?? null, after: order[at + 1]?.lead ?? null },
    },
    keysById: input.keysById,
    reorderableKeys: input.reorderableKeys,
  });
  return writes === null
    ? assignments
    : [...assignments.filter(({ id }) => !members.has(id)), ...writes];
}
