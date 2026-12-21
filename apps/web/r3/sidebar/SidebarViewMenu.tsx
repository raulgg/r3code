import type { SidebarProjectSortOrder } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { ListFilterIcon } from "lucide-react";
import * as Schema from "effect/Schema";
import { useLayoutEffect } from "react";

import { updateClientSettings, useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import {
  Menu,
  MenuCheckboxItem,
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

import { CardRowSize, R3_SIDEBAR_VIEW_LAYOUT_EVENT, useR3SidebarView } from "./viewPreferences";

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

const SORT_ORDERS = [
  "updated_at",
  "created_at",
  "manual",
] as const satisfies ReadonlyArray<SidebarProjectSortOrder>;

const ROW_SIZES = CardRowSize.literals;
const isRowSize = Schema.is(CardRowSize);

/**
 * Sidebar view options beside Search. Grouping, sort, and two-line project rows write the same
 * client settings as Settings. Row size and the Show checkboxes are local to this browser.
 */
export function SidebarViewMenu() {
  const gt = useGT();
  const folderMode = useClientSettings((settings) => settings.boringSidebarEnabled);
  const projectSort = useClientSettings((settings) => settings.sidebarProjectSortOrder);
  const folderDetails = useClientSettings((settings) => settings.boringSidebarMultilineRows);
  const [prefs, patchPrefs] = useR3SidebarView();
  const statusLabel = gt`Status`;
  const projectLabel = gt`Project`;
  const groupLabel = folderMode ? projectLabel : statusLabel;
  const sortLabels: Record<SidebarProjectSortOrder, string> = {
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
  const rowLayoutKey = JSON.stringify([prefs.rowSize, prefs.agentIcon, folderDetails]);
  useLayoutEffect(() => {
    window.dispatchEvent(new CustomEvent(R3_SIDEBAR_VIEW_LAYOUT_EVENT, { detail: rowLayoutKey }));
  }, [rowLayoutKey]);

  const label = gt`View options`;
  return (
    <Menu>
      <SharedTooltipTrigger
        label={label}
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
        className="min-w-52"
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
              {gt`Sort by`}
              <SubmenuValue current={sortLabels[projectSort]} labels={Object.values(sortLabels)} />
            </span>
          </MenuSubTrigger>
          <MenuSubPopup>
            <MenuRadioGroup
              value={projectSort}
              onValueChange={(value) => {
                const order = SORT_ORDERS.find((candidate) => candidate === value);
                if (order === undefined) return;
                void updateClientSettings(
                  order === "manual"
                    ? { sidebarProjectSortOrder: order }
                    : { sidebarProjectSortOrder: order, sidebarThreadSortOrder: order },
                );
              }}
            >
              {SORT_ORDERS.map((order) => (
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
                <MenuRadioItem key={size} disabled={folderMode && size === "compact"} value={size}>
                  <span className="flex items-center gap-3">
                    {rowSizeLabels[size]}
                    <RadioCheck />
                  </span>
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuSubPopup>
        </MenuSub>
        <MenuSub>
          <MenuSubTrigger>{gt`Show`}</MenuSubTrigger>
          <MenuSubPopup>
            <MenuCheckboxItem
              checked={prefs.projectIcon}
              disabled={folderMode}
              indicatorPlacement="end"
              onCheckedChange={(checked) => patchPrefs({ projectIcon: Boolean(checked) })}
            >
              {gt`Project icon`}
            </MenuCheckboxItem>
            <MenuCheckboxItem
              checked={prefs.projectName}
              disabled={folderMode}
              indicatorPlacement="end"
              onCheckedChange={(checked) => patchPrefs({ projectName: Boolean(checked) })}
            >
              {gt`Project name`}
            </MenuCheckboxItem>
            <MenuCheckboxItem
              checked={prefs.agentIcon}
              disabled={folderMode && !folderDetails}
              indicatorPlacement="end"
              onCheckedChange={(checked) => patchPrefs({ agentIcon: Boolean(checked) })}
            >
              {gt`Agent icon`}
            </MenuCheckboxItem>
          </MenuSubPopup>
        </MenuSub>
      </MenuPopup>
    </Menu>
  );
}
