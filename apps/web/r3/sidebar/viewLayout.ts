import {
  withoutSidebarRowItem,
  type SidebarRowItemId,
  type SidebarRowLayout,
  type SidebarRowLine,
  type SidebarRowToken,
} from "@t3tools/client-runtime/thread-row-layout";

import type { AgentIconPosition, R3SidebarView } from "./viewPreferences";

export type SidebarViewVariant = "card" | "slim" | "folder" | "folder-multiline" | "outline";

const LINES = [
  "top",
  "middle",
  "bottom",
  "hidden",
] as const satisfies ReadonlyArray<SidebarRowLine>;

type LineMap = Record<SidebarRowLine, SidebarRowToken[]>;

function copyLines(layout: SidebarRowLayout): LineMap {
  return {
    top: [...layout.top],
    middle: [...layout.middle],
    bottom: [...layout.bottom],
    hidden: [...layout.hidden],
  };
}

function titleLineOf(lines: LineMap): Exclude<SidebarRowLine, "hidden"> {
  for (const line of ["top", "middle", "bottom"] as const) {
    if (lines[line].some((token) => token.id === "title")) return line;
  }
  return "middle";
}

function take(lines: LineMap, id: SidebarRowItemId): SidebarRowToken | undefined {
  for (const line of LINES) {
    const index = lines[line].findIndex((token) => token.id === id);
    if (index < 0) continue;
    const [token] = lines[line].splice(index, 1);
    return token;
  }
  return undefined;
}

function add(line: SidebarRowToken[], token: SidebarRowToken | undefined) {
  if (token) line.push(token);
}

function hiddenRest(layout: SidebarRowLayout, placed: ReadonlySet<string>): SidebarRowToken[] {
  return LINES.flatMap((line) => layout[line].filter((token) => !placed.has(token.key)));
}

/**
 * Card rows with the details line off lose the bottom line. The provider icon moves onto the
 * title's line, matching a folded agents-only line.
 */
function hideCardDetails(layout: SidebarRowLayout, showProjectIcon: boolean): SidebarRowLayout {
  const lines = copyLines(layout);
  if (!showProjectIcon) {
    const icon = take(lines, "projectIcon");
    if (icon) lines.hidden.push(icon);
  }
  const titleLine = titleLineOf(lines);
  const keptBottom: SidebarRowToken[] = [];
  for (const token of lines.bottom) {
    if (token.id === "title") keptBottom.push(token);
    else if (token.id === "agents") lines[titleLine].push(token);
    else lines.hidden.push(token);
  }
  lines.bottom = keptBottom;
  const keepBottom = keptBottom.some((token) => token.id === "title");
  return {
    top: lines.top,
    middle: lines.middle,
    bottom: lines.bottom,
    hidden: lines.hidden,
    keepLines: keepBottom ? layout.keepLines : layout.keepLines.filter((line) => line !== "bottom"),
  };
}

/**
 * Collapsed cards are one line (title, project, time) or two when the details line stays.
 * `time` stays last on the top line except for "after time", which takes it out of the status slot.
 */
function collapseCard(layout: SidebarRowLayout, prefs: R3SidebarView): SidebarRowLayout {
  const pool = copyLines(layout);
  const projectIconToken = take(pool, "projectIcon");
  const projectNameToken = take(pool, "projectName");
  const projectIcon = prefs.projectIcon ? projectIconToken : undefined;
  const projectName = prefs.projectName ? projectNameToken : undefined;
  const title = take(pool, "title");
  const time = take(pool, "time");
  const agents = take(pool, "agents");
  const details = (["top", "middle", "bottom"] as const).flatMap((line) =>
    pool[line].filter((token) => token.id !== "spacer"),
  );
  const position: AgentIconPosition = prefs.agentIconPosition;
  const top: SidebarRowToken[] = [];
  const bottom: SidebarRowToken[] = [];

  if (!prefs.cardDetailsLine) {
    if (position === "beforeProject") add(top, agents);
    add(top, projectIcon);
    add(top, projectName);
    if (position === "beforeThread") add(top, agents);
    add(top, title);
    if (position === "beforeTime") add(top, agents);
    add(top, time);
    if (position === "afterTime") add(top, agents);
  } else {
    if (position === "beforeThread") add(top, agents);
    add(top, title);
    if (position === "beforeTime") add(top, agents);
    add(top, time);
    if (position === "afterTime") add(top, agents);
    if (position === "beforeProject") add(bottom, agents);
    add(bottom, projectIcon);
    add(bottom, projectName);
    for (const token of details) add(bottom, token);
    if (position === "none") add(bottom, agents);
  }

  const placed = new Set([...top, ...bottom].map((token) => token.key));
  return { top, middle: [], bottom, hidden: hiddenRest(layout, placed), keepLines: [] };
}

/** Applies the sidebar view menu to one row. Returns `layout` unchanged when the view does not. */
export function applySidebarView(
  layout: SidebarRowLayout,
  variant: SidebarViewVariant,
  prefs: R3SidebarView,
): SidebarRowLayout {
  if (variant === "outline" || variant === "slim") return layout;
  if (variant === "folder" || variant === "folder-multiline") {
    return prefs.folderAgentIcon ? layout : withoutSidebarRowItem(layout, "agents");
  }
  if (prefs.collapsedRows) return collapseCard(layout, prefs);
  if (prefs.cardDetailsLine && prefs.projectIcon) return layout;
  if (prefs.cardDetailsLine) return withoutSidebarRowItem(layout, "projectIcon");
  return hideCardDetails(layout, prefs.projectIcon);
}
