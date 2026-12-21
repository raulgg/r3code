import {
  withoutSidebarRowItem,
  type SidebarRowLayout,
  type SidebarRowLine,
  type SidebarRowToken,
} from "@t3tools/client-runtime/thread-row-layout";

import type { R3SidebarView } from "./viewPreferences";

export type SidebarViewVariant = "card" | "slim" | "folder" | "folder-multiline" | "outline";

const VISIBLE_LINES = ["top", "middle", "bottom"] as const satisfies ReadonlyArray<SidebarRowLine>;

function titleLineOf(layout: SidebarRowLayout): (typeof VISIBLE_LINES)[number] {
  return (
    VISIBLE_LINES.find((line) => layout[line].some((token) => token.id === "title")) ?? "middle"
  );
}

/** Drops the bottom line. The provider icon moves onto the title's line, as a folded line's would. */
function withoutDetailsLine(layout: SidebarRowLayout): SidebarRowLayout {
  const titleLine = titleLineOf(layout);
  if (titleLine === "bottom") {
    const keep = (token: SidebarRowToken) => token.id === "title" || token.id === "agents";
    return {
      ...layout,
      bottom: layout.bottom.filter(keep),
      hidden: [...layout.hidden, ...layout.bottom.filter((token) => !keep(token))],
    };
  }
  const agents = layout.bottom.filter((token) => token.id === "agents");
  const rest = layout.bottom.filter((token) => token.id !== "agents");
  return {
    ...layout,
    [titleLine]: [...layout[titleLine], ...agents],
    bottom: [],
    hidden: [...layout.hidden, ...rest],
    keepLines: layout.keepLines.filter((line) => line !== "bottom"),
  };
}

/** Project, title, provider icon, then time, which stays last so hover can swap it for actions. */
function oneLine(layout: SidebarRowLayout): SidebarRowLayout {
  const tokens = VISIBLE_LINES.flatMap((line) => layout[line]);
  const find = (id: SidebarRowToken["id"]) => tokens.find((token) => token.id === id);
  const top = [
    find("projectIcon"),
    find("projectName"),
    find("title"),
    find("agents"),
    find("time"),
  ].filter((token) => token !== undefined);
  const placed = new Set(top);
  return {
    top,
    middle: [],
    bottom: [],
    hidden: [
      ...layout.hidden,
      ...tokens.filter((token) => !placed.has(token) && token.id !== "spacer"),
    ],
    keepLines: [],
  };
}

function withoutHiddenItems(layout: SidebarRowLayout, prefs: R3SidebarView): SidebarRowLayout {
  let next = layout;
  if (!prefs.projectIcon) next = withoutSidebarRowItem(next, "projectIcon");
  if (!prefs.projectName) next = withoutSidebarRowItem(next, "projectName");
  if (!prefs.agentIcon) next = withoutSidebarRowItem(next, "agents");
  return next;
}

/** Applies the sidebar view menu to one row. Returns `layout` unchanged when the view does not. */
export function applySidebarView(
  layout: SidebarRowLayout,
  variant: SidebarViewVariant,
  prefs: R3SidebarView,
): SidebarRowLayout {
  if (variant === "outline" || variant === "slim") return layout;
  if (variant === "folder" || variant === "folder-multiline") {
    return prefs.agentIcon ? layout : withoutSidebarRowItem(layout, "agents");
  }
  const sized =
    prefs.rowSize === "oneLine"
      ? oneLine(layout)
      : prefs.rowSize === "compact"
        ? withoutDetailsLine(layout)
        : layout;
  return withoutHiddenItems(sized, prefs);
}
