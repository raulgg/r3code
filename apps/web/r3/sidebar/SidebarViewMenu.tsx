import { useAtomValue } from "@effect/atom-react";
import { SidebarProjectSortOrder } from "@t3tools/contracts/settings";
import { useGT } from "gt-react";
import { ListFilterIcon } from "lucide-react";
import * as Schema from "effect/Schema";
import { useLayoutEffect, useRef } from "react";

import { updateClientSettings, useClientSettings } from "~/hooks/useSettings";
import { shortcutLabelForCommand } from "~/keybindings";
import { cn } from "~/lib/utils";
import { primaryServerKeybindingsAtom } from "~/state/server";
import {
  Menu,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "~/components/ui/menu";
import { SidebarMenuButton } from "~/components/ui/sidebar";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";

import { useSidebarMenuShortcut } from "./sidebarMenuShortcut";

import {
  CardRowSize,
  R3_SIDEBAR_VIEW_LAYOUT_EVENT,
  type ThreadSort,
  useR3SidebarView,
} from "./viewPreferences";

function RadioCheck() {
  return (
    <MenuRadioItemIndicator className="ms-auto">
      <svg
        aria-hidden
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
        viewBox="0 0 24 24"
      >
        <path d="M5.252 12.7 10.2 18.63 18.748 5.37" />
      </svg>
    </MenuRadioItemIndicator>
  );
}

/** Keeps the trigger width steady when the selected label changes. */
function SubmenuValue(props: { labels: ReadonlyArray<string>; current: string }) {
  return (
    <span className="ms-auto grid text-end text-muted-foreground">
      {[...new Set(props.labels)].map((label) => (
        <span
          key={label}
          aria-hidden={label !== props.current}
          className={cn("col-start-1 row-start-1", label !== props.current && "invisible")}
        >
          {label}
        </span>
      ))}
    </span>
  );
}

const THREAD_SORTS = [
  "manual",
  "created_at",
  "updated_at",
] as const satisfies ReadonlyArray<ThreadSort>;

const PROJECT_ORDERS = SidebarProjectSortOrder.literals;
const ROW_SIZES = CardRowSize.literals;
const isProjectOrder = Schema.is(SidebarProjectSortOrder);
const isRowSize = Schema.is(CardRowSize);

/**
 * Sidebar view options beside Search. Grouping, project order, and two-line project rows write
 * the same client settings as Settings. Status-card row size and thread order stay on this
 * computer. Which items a row shows comes from Settings → Appearance.
 */
export function SidebarViewMenu() {
  const gt = useGT();
  const folderMode = useClientSettings((settings) => settings.boringSidebarEnabled);
  const folderDetails = useClientSettings((settings) => settings.boringSidebarMultilineRows);
  const projectOrder = useClientSettings((settings) => settings.sidebarProjectSortOrder);
  const [prefs, patchPrefs] = useR3SidebarView();
  const statusLabel = gt`Status`;
  const projectLabel = gt`Project`;
  const groupLabel = folderMode ? projectLabel : statusLabel;
  const sortLabels: Record<ThreadSort, string> = {
    manual: gt`Manual`,
    created_at: gt`Created at`,
    updated_at: gt`Last updated at`,
  };
  const projectOrderLabels: Record<SidebarProjectSortOrder, string> = {
    updated_at: gt`Last user message`,
    created_at: gt`Created at`,
    manual: gt`Manual`,
  };
  const rowSizeLabels: Record<CardRowSize, string> = {
    full: gt`Full`,
    compact: gt`Compact`,
    oneLine: gt`One line`,
  };
  // Project rows are Full (two lines) or One line. Compact is a status card only.
  const rowSizeValue: CardRowSize = folderMode
    ? folderDetails
      ? "full"
      : "oneLine"
    : prefs.rowSize;
  // Grouping and sort change list membership, which Sidebar animates itself; resnapshotting here
  // first would cancel that slide. Only row-height changes need the event.
  const rowLayoutKey = JSON.stringify([prefs.rowSize, folderDetails]);
  useLayoutEffect(() => {
    window.dispatchEvent(new CustomEvent(R3_SIDEBAR_VIEW_LAYOUT_EVENT, { detail: rowLayoutKey }));
  }, [rowLayoutKey]);

  const label = gt`View options`;
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const shortcutLabel = shortcutLabelForCommand(keybindings, "sidebar.viewOptions");
  const tooltip = shortcutLabel ? gt`View options (${{ shortcut: shortcutLabel }})` : label;
  const rootRef = useRef<HTMLDivElement>(null);
  useSidebarMenuShortcut(
    "sidebar.viewOptions",
    () => rootRef.current?.querySelector("button") ?? null,
  );
  return (
    <div className="contents" ref={rootRef}>
      <Menu>
        <SharedTooltipTrigger
          label={tooltip}
          render={
            <MenuTrigger
              render={
                <SidebarMenuButton
                  aria-label={label}
                  className="relative size-7 shrink-0 not-pointer-fine:overflow-visible"
                  size="icon"
                  type="button"
                />
              }
            >
              <ListFilterIcon />
              <span
                aria-hidden
                className="absolute left-1/2 top-1/2 -z-10 size-[max(100%,3rem)] -translate-1/2 pointer-fine:hidden"
              />
            </MenuTrigger>
          }
        />
        <MenuPopup
          align="start"
          className="min-w-72"
          finalFocus={(closeType) => closeType === "keyboard"}
        >
          <MenuSub>
            <MenuSubTrigger>
              <span className="flex min-w-0 flex-1 items-center gap-3">
                {gt`Group by`}
                <SubmenuValue current={groupLabel} labels={[statusLabel, projectLabel]} />
              </span>
            </MenuSubTrigger>
            <MenuSubPopup>
              <MenuRadioGroup
                value={folderMode ? "folder" : "status"}
                onValueChange={(value) =>
                  void updateClientSettings({ boringSidebarEnabled: value === "folder" })
                }
              >
                <MenuRadioItem value="status">
                  <span className="flex items-center gap-3">
                    {statusLabel}
                    <RadioCheck />
                  </span>
                </MenuRadioItem>
                <MenuRadioItem value="folder">
                  <span className="flex items-center gap-3">
                    {projectLabel}
                    <RadioCheck />
                  </span>
                </MenuRadioItem>
              </MenuRadioGroup>
            </MenuSubPopup>
          </MenuSub>
          <MenuSub>
            <MenuSubTrigger>
              <span className="flex min-w-0 flex-1 items-center gap-3">
                {gt`Thread order`}
                <SubmenuValue
                  current={sortLabels[prefs.threadSort]}
                  labels={Object.values(sortLabels)}
                />
              </span>
            </MenuSubTrigger>
            <MenuSubPopup>
              <MenuRadioGroup
                value={prefs.threadSort}
                onValueChange={(value) => {
                  const order = THREAD_SORTS.find((candidate) => candidate === value);
                  if (order === undefined) return;
                  patchPrefs({ threadSort: order });
                }}
              >
                {THREAD_SORTS.map((order) => (
                  <MenuRadioItem key={order} value={order}>
                    <span className="flex items-center gap-3">
                      {sortLabels[order]}
                      <RadioCheck />
                    </span>
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuSubPopup>
          </MenuSub>
          <MenuSub>
            <MenuSubTrigger>
              <span className="flex min-w-0 flex-1 items-center gap-3">
                {gt`Project order`}
                <SubmenuValue
                  current={projectOrderLabels[projectOrder]}
                  labels={PROJECT_ORDERS.map((order) => projectOrderLabels[order])}
                />
              </span>
            </MenuSubTrigger>
            <MenuSubPopup>
              <MenuRadioGroup
                value={projectOrder}
                onValueChange={(value) => {
                  if (!isProjectOrder(value)) return;
                  void updateClientSettings({ sidebarProjectSortOrder: value });
                }}
              >
                {PROJECT_ORDERS.map((order) => (
                  <MenuRadioItem key={order} value={order}>
                    <span className="flex items-center gap-3">
                      {projectOrderLabels[order]}
                      <RadioCheck />
                    </span>
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuSubPopup>
          </MenuSub>
          <MenuSub>
            <MenuSubTrigger>
              <span className="flex min-w-0 flex-1 items-center gap-3">
                {gt`Row size`}
                <SubmenuValue
                  current={rowSizeLabels[rowSizeValue]}
                  labels={ROW_SIZES.map((size) => rowSizeLabels[size])}
                />
              </span>
            </MenuSubTrigger>
            <MenuSubPopup>
              <MenuRadioGroup
                value={rowSizeValue}
                onValueChange={(value) => {
                  if (!isRowSize(value) || (folderMode && value === "compact")) return;
                  if (folderMode) {
                    void updateClientSettings({ boringSidebarMultilineRows: value === "full" });
                    return;
                  }
                  patchPrefs({ rowSize: value });
                }}
              >
                {ROW_SIZES.map((size) => (
                  <MenuRadioItem
                    key={size}
                    disabled={folderMode && size === "compact"}
                    value={size}
                  >
                    <span className="flex items-center gap-3">
                      {rowSizeLabels[size]}
                      <RadioCheck />
                    </span>
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuSubPopup>
          </MenuSub>
        </MenuPopup>
      </Menu>
    </div>
  );
}
