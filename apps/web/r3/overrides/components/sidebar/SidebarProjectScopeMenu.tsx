// R3 Code fork (see FORK.md).
// Replaces the project menu. The upstream file stays unchanged, so tag merges leave it alone.
import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { part, plural, T, useGT } from "gt-react";
import { FolderIcon, FolderPlusIcon, SettingsIcon } from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  useReducer,
  useRef,
  useState,
} from "react";

import { useOrderWhileOpen } from "~/hooks/useOrderWhileOpen";
import { useProjectPin } from "~/hooks/useProjectGroupUpdate";
import { shortcutLabelForCommand } from "~/keybindings";
import { cn } from "~/lib/utils";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { textDirection } from "~/textDirection";
import { ProjectRowActions } from "~/components/ProjectComboboxRow";
import { ProjectEnvironmentBadge } from "~/components/ProjectEnvironmentBadge";
import { ProjectFavicon } from "~/components/ProjectFavicon";
import { isProjectPinShortcut, ProjectPinButton } from "~/components/ProjectPinButton";
import {
  ADD_PROJECT_SCOPE_ITEM_VALUE,
  reduceSidebarProjectScopeMenuState,
} from "~/components/Sidebar.logic";
import {
  useVirtualizedCombobox,
  VirtualizedComboboxList,
} from "~/components/VirtualizedComboboxList";
import { Button } from "~/components/ui/button";
import { CheckboxMark } from "~/components/ui/checkbox";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "~/components/ui/combobox";
import { SidebarEnvironmentFilter } from "~/components/sidebar/SidebarEnvironmentFilter";
import { SidebarHeaderIconButton } from "~/components/sidebar/SidebarThreadHeader";
import { TooltipScrollDismissArea } from "~/components/ui/tooltip";

import * as Upstream from "~/components/sidebar/SidebarProjectScopeMenu";

import {
  claimSidebarHeaderPanel,
  releaseSidebarHeaderPanel,
  useExclusiveSidebarHeaderPanel,
} from "../../../sidebar/headerPanels";
import { useSidebarMenuShortcut } from "../../../sidebar/sidebarMenuShortcut";

export * from "~/components/sidebar/SidebarProjectScopeMenu";

const ALL_PROJECTS_SCOPE_VALUE = "all";
const PROJECT_FILTER_TRIGGER = "button[data-slot='combobox-trigger']";
const ROW_SLOT = "size-7 shrink-0 sm:size-6";

const EMPTY_PROJECT_GROUP_MAP: ReadonlyMap<string, SidebarProjectSnapshot> = new Map();
const EMPTY_STRING_SET: ReadonlySet<string> = new Set();

function identityKey(value: string) {
  return value;
}

function preventBaseUi(event: object) {
  (event as { preventBaseUIHandler?: () => void }).preventBaseUIHandler?.();
}

function stopRowPress(event: { stopPropagation: () => void }) {
  event.stopPropagation();
}

// Pointer target for adding or removing one project. The rest of the row selects only that project.
// The box stays in the gutter, and draws only for a checked, hovered, or highlighted row. Touch always shows it.
function ProjectScopeToggle(props: { readonly checked: boolean; readonly onToggle: () => void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      data-project-scope-toggle=""
      className={cn(
        "flex cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-inherit",
        ROW_SLOT,
        !props.checked &&
          "pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:in-data-highlighted:opacity-100",
      )}
      onPointerDown={stopRowPress}
      onMouseUp={stopRowPress}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        props.onToggle();
      }}
    >
      <CheckboxMark checked={props.checked} />
    </button>
  );
}

export const SidebarProjectScopeMenu: typeof Upstream.SidebarProjectScopeMenu = ({
  environments,
  excludedEnvironmentIds,
  onChangeEnvironmentFilter,
  scopeGroups,
  scopedProjectGroups,
  projectScopeKeys,
  showProjectEnvironments,
  primaryEnvironmentId,
  environmentMachineById,
  keybindings,
  onSetProjectScopeKeys,
  onToggleProjectScopeKey,
  onOpenProjectSettings,
  onOpenAddProject,
}) => {
  const gt = useGT();
  const rootRef = useRef<HTMLDivElement>(null);
  useSidebarMenuShortcut(
    "sidebar.projectFilter",
    () => rootRef.current?.querySelector<HTMLElement>(PROJECT_FILTER_TRIGGER) ?? null,
  );
  const selected = environments.filter(
    (environment) => !excludedEnvironmentIds.has(environment.environmentId),
  );
  const filtered = selected.length < environments.length;
  const showEnvironmentFilter = environments.length > 1 || filtered;
  const environmentLabel = !filtered
    ? gt`All environments`
    : selected.length === 0
      ? gt`No environments`
      : selected.length === 1
        ? selected[0]!.label
        : gt`${plural(
            { count: selected.length },
            {
              one: part`${{ count: selected.length }} environments`,
              other: part`${{ count: selected.length }} environments`,
            },
          )}`;

  const projectLabel =
    scopedProjectGroups.length > 0
      ? gt`Projects: ${{ projects: scopedProjectGroups.map((project) => project.displayName).join(", ") }}`
      : gt`Projects`;
  const [menuState, dispatchMenu] = useReducer(reduceSidebarProjectScopeMenuState, {
    open: false,
    query: "",
  });
  const [popupMounted, setPopupMounted] = useState(false);
  const hasPopupContent = menuState.open || popupMounted;
  const baseFilter = ComboboxPrimitive.useFilter();
  const { canPinProjectGroup, toggleProjectGroupPin } = useProjectPin();
  const combobox = useVirtualizedCombobox();
  const projectsOpen = useExclusiveSidebarHeaderPanel("projects", () => {
    combobox.clearHighlight();
    dispatchMenu({ type: "open-changed", open: false });
  });
  // Safari may click after Ctrl+click opens settings; suppress that selection until the picker reopens.
  const suppressNextScopeChangeRef = useRef(false);

  // Keeping string keys available while closed lets Base UI track selectedIndex before open
  // without allocating row maps or search sets.
  const baseKeys: readonly string[] = [
    ADD_PROJECT_SCOPE_ITEM_VALUE,
    ALL_PROJECTS_SCOPE_VALUE,
    ...scopeGroups.map((project) => project.projectKey),
  ];
  const projectGroupByScopeKey: ReadonlyMap<string, SidebarProjectSnapshot> = hasPopupContent
    ? new Map(scopeGroups.map((project) => [project.projectKey, project] as const))
    : EMPTY_PROJECT_GROUP_MAP;

  // Pinning from a row keeps rows in place while the menu is open.
  const orderedKeys = useOrderWhileOpen(baseKeys, identityKey, hasPopupContent);

  const projectScopeKeySet: ReadonlySet<string> = hasPopupContent
    ? new Set(projectScopeKeys)
    : EMPTY_STRING_SET;

  const selectedKey =
    projectScopeKeys.length > 1
      ? null
      : (orderedKeys.find((key) => key === (projectScopeKeys[0] ?? ALL_PROJECTS_SCOPE_VALUE)) ??
        ALL_PROJECTS_SCOPE_VALUE);

  const initialSelectedIndex =
    hasPopupContent && projectScopeKeys.length > 0 ? orderedKeys.indexOf(projectScopeKeys[0]!) : -1;

  const normalizedQuery = hasPopupContent ? menuState.query.trim().normalize("NFC") : "";
  const filteredKeys: readonly string[] =
    !hasPopupContent || normalizedQuery.length === 0
      ? orderedKeys
      : orderedKeys.filter((key) => {
          if (key === ALL_PROJECTS_SCOPE_VALUE || key === ADD_PROJECT_SCOPE_ITEM_VALUE) {
            return false;
          }
          const project = projectGroupByScopeKey.get(key);
          return (
            project !== undefined &&
            baseFilter.contains(project.displayName.normalize("NFC"), normalizedQuery)
          );
        });

  const labelForKey = (key: string) => {
    if (key === ADD_PROJECT_SCOPE_ITEM_VALUE) return gt`Add project`;
    if (key === ALL_PROJECTS_SCOPE_VALUE) return gt`All projects`;
    return projectGroupByScopeKey.get(key)?.displayName ?? key;
  };

  const pinShortcutLabel = hasPopupContent
    ? shortcutLabelForCommand(keybindings, "thread.pin")
    : null;
  const triggerLabel = filtered
    ? gt`${{ projects: projectLabel }} · ${{ environments: environmentLabel }}`
    : projectLabel;
  const projectFilterShortcutLabel = shortcutLabelForCommand(keybindings, "sidebar.projectFilter");
  const triggerTooltip = projectFilterShortcutLabel
    ? gt`${{ label: triggerLabel }} (${{ shortcut: projectFilterShortcutLabel }})`
    : triggerLabel;

  const handleProjectSettings = (
    event: ReactMouseEvent<HTMLElement> | ReactKeyboardEvent<HTMLInputElement>,
    projectGroup: SidebarProjectSnapshot,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    suppressNextScopeChangeRef.current = true;
    combobox.clearHighlight();
    releaseSidebarHeaderPanel("projects");
    dispatchMenu({ type: "project-settings-opened" });
    onOpenProjectSettings(projectGroup);
  };

  const commitKeySelection = (key: string) => {
    if (key === ADD_PROJECT_SCOPE_ITEM_VALUE) {
      releaseSidebarHeaderPanel("projects");
      dispatchMenu({ type: "open-changed", open: false });
      onOpenAddProject();
      return;
    }
    if (key === ALL_PROJECTS_SCOPE_VALUE) {
      onSetProjectScopeKeys([]);
    } else {
      onSetProjectScopeKeys([key]);
    }
  };

  // Base UI ignores Shift+Enter, so this path closes the menu itself.
  const replaceScopeAndClose = (key: string) => {
    commitKeySelection(key);
    combobox.clearHighlight();
    releaseSidebarHeaderPanel("projects");
    dispatchMenu({ type: "open-changed", open: false });
  };

  const listExtraData = {
    projectScopeKeys,
    showProjectEnvironments,
    primaryEnvironmentId,
    environmentMachineById,
    pinShortcutLabel,
    scopeGroups,
  };

  return (
    <div className="contents" ref={rootRef}>
      <Combobox
        items={orderedKeys}
        filteredItems={filteredKeys}
        autoHighlight
        virtualized
        itemToStringLabel={labelForKey}
        open={menuState.open && projectsOpen}
        onOpenChange={(open, eventDetails) => {
          if (eventDetails.isCanceled) return;
          if (open) {
            claimSidebarHeaderPanel("projects");
            suppressNextScopeChangeRef.current = false;
            setPopupMounted(true);
          }
          if (!open) {
            releaseSidebarHeaderPanel("projects");
            combobox.clearHighlight();
          }
          dispatchMenu({ type: "open-changed", open });
        }}
        onOpenChangeComplete={(open) => {
          if (!open) setPopupMounted(false);
        }}
        onItemHighlighted={(key, eventDetails) => {
          combobox.onItemHighlighted(menuState.open, key, eventDetails);
        }}
        value={selectedKey}
        onValueChange={(key, eventDetails) => {
          if (suppressNextScopeChangeRef.current) {
            suppressNextScopeChangeRef.current = false;
            return;
          }
          if (!key) return;
          if (
            key !== ADD_PROJECT_SCOPE_ITEM_VALUE &&
            key !== ALL_PROJECTS_SCOPE_VALUE &&
            eventDetails.event instanceof MouseEvent &&
            eventDetails.event.shiftKey
          ) {
            // Canceling skips Base UI's commit, which would freeze the search query, and its close.
            eventDetails.cancel();
            onToggleProjectScopeKey(key);
            return;
          }
          commitKeySelection(key);
        }}
      >
        <ComboboxTrigger
          render={
            <SidebarHeaderIconButton
              className="me-1"
              label={triggerLabel}
              tooltip={triggerTooltip}
            />
          }
        >
          {scopedProjectGroups.length > 1 ? (
            <span className="flex shrink-0 items-center">
              {scopedProjectGroups.slice(0, 2).map((project, index) => (
                <span
                  key={project.projectKey}
                  className={
                    index === 0 ? "flex" : "-ml-1 flex rounded-[25%] bg-sidebar ring-2 ring-sidebar"
                  }
                >
                  <ProjectFavicon
                    project={project}
                    fallbackProjects={groupIconFallbacks(project.memberProjects, project)}
                    className={scopedProjectGroups.length > 2 ? "size-3" : "size-3.5"}
                  />
                </span>
              ))}
              {scopedProjectGroups.length > 2 ? (
                <span
                  aria-hidden
                  className="-ml-1 flex size-3 items-center justify-center rounded-[25%] bg-muted text-4xs font-medium leading-none tracking-tight text-foreground ring-2 ring-sidebar"
                >
                  {scopedProjectGroups.length - 2 > 9 ? "9+" : `+${scopedProjectGroups.length - 2}`}
                </span>
              ) : null}
            </span>
          ) : scopedProjectGroups[0] ? (
            <span className="flex shrink-0">
              <ProjectFavicon
                project={scopedProjectGroups[0]}
                fallbackProjects={groupIconFallbacks(
                  scopedProjectGroups[0].memberProjects,
                  scopedProjectGroups[0],
                )}
                className="size-4"
              />
            </span>
          ) : (
            <FolderIcon className="size-4" />
          )}
          {filtered ? (
            <span
              aria-hidden
              className="absolute top-1 right-1 size-1.5 rounded-full bg-warning ring-2 ring-sidebar"
            />
          ) : null}
        </ComboboxTrigger>
        {/* Refocusing the trigger after a pointer close shows its focus ring and opens its tooltip. */}
        <ComboboxPopup
          maxHeight={showEnvironmentFilter ? "available" : "default"}
          aria-label={gt`Projects`}
          align="start"
          collisionAvoidance={{ side: "flip", align: "shift" }}
          className="w-[min(18rem,var(--available-width))] overflow-hidden"
          finalFocus={(closeType) => closeType === "keyboard"}
          render={<TooltipScrollDismissArea holdPositionOnExit />}
        >
          <ComboboxSearchInput
            aria-label={gt`Search projects`}
            placeholder={gt`Search projects...`}
            value={menuState.query}
            onKeyDown={(event) => {
              if (
                event.defaultPrevented ||
                event.nativeEvent.isComposing ||
                event.keyCode === 229
              ) {
                return;
              }
              const scopeKey = combobox.getHighlightedKey();
              const project = scopeKey ? projectGroupByScopeKey.get(scopeKey) : null;
              // The thread pin shortcut pins the highlighted project here.
              if (
                project &&
                canPinProjectGroup(project) &&
                isProjectPinShortcut(event, keybindings)
              ) {
                event.preventDefault();
                event.stopPropagation();
                toggleProjectGroupPin(project);
                return;
              }
              if (event.ctrlKey || event.altKey || event.metaKey) return;
              // Enter ticks the highlighted project. Shift+Enter selects only it and closes.
              if (
                event.shiftKey &&
                event.key === "Enter" &&
                (project || scopeKey === ALL_PROJECTS_SCOPE_VALUE)
              ) {
                event.preventDefault();
                preventBaseUi(event);
                replaceScopeAndClose(project ? project.projectKey : ALL_PROJECTS_SCOPE_VALUE);
                return;
              }
              if (event.key === "Enter" && project) {
                event.preventDefault();
                preventBaseUi(event);
                onToggleProjectScopeKey(project.projectKey);
                return;
              }
              if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) {
                return;
              }
              if (project) handleProjectSettings(event, project);
            }}
            onChange={(event) => {
              dispatchMenu({
                type: "query-changed",
                query: event.target.value,
              });
            }}
          />
          <ComboboxEmpty>
            <T>No matching projects.</T>
          </ComboboxEmpty>
          <VirtualizedComboboxList
            items={filteredKeys}
            controller={combobox}
            extraData={listExtraData}
            initialSelectedIndex={initialSelectedIndex}
            searchQuery={menuState.query}
            aria-multiselectable
            aria-label={gt`Projects`}
            renderItem={(key, index) => {
              const label = labelForKey(key);
              if (key === ADD_PROJECT_SCOPE_ITEM_VALUE) {
                return (
                  <ComboboxItem
                    key={key}
                    index={index}
                    aria-posinset={index + 1}
                    aria-setsize={filteredKeys.length}
                    hideIndicator
                    value={key}
                  >
                    <span className={ROW_SLOT} />
                    <FolderPlusIcon className="size-4 shrink-0" />
                    <span dir="auto" className="min-w-0 truncate text-sm">
                      {label}
                    </span>
                    {/* Keeps "Add project" as tall as the project rows. */}
                    <span className={cn("ml-auto", ROW_SLOT)} />
                  </ComboboxItem>
                );
              }
              const project = projectGroupByScopeKey.get(key) ?? null;
              const isSelected = project
                ? projectScopeKeySet.has(key)
                : projectScopeKeys.length === 0;
              return (
                <ComboboxItem
                  key={key}
                  index={index}
                  aria-posinset={index + 1}
                  aria-setsize={filteredKeys.length}
                  hideIndicator
                  value={key}
                  aria-selected={isSelected}
                  // The checkbox marks the project. Base UI's single value would shade one row.
                  data-selected={undefined}
                  className={project ? "group" : undefined}
                  onContextMenu={
                    project
                      ? (event) => {
                          handleProjectSettings(event, project);
                        }
                      : undefined
                  }
                >
                  {project ? (
                    <>
                      <ProjectScopeToggle
                        checked={isSelected}
                        onToggle={() => onToggleProjectScopeKey(project.projectKey)}
                      />
                      <ProjectFavicon
                        project={project}
                        fallbackProjects={groupIconFallbacks(project.memberProjects, project)}
                        className="size-4 shrink-0"
                        defer
                      />
                      <span className="min-w-0 truncate text-sm" dir={textDirection(label)}>
                        {label}
                      </span>
                      {showProjectEnvironments ? (
                        <ProjectEnvironmentBadge
                          group={project}
                          primaryEnvironmentId={primaryEnvironmentId}
                          machineByEnvironmentId={environmentMachineById}
                        />
                      ) : null}
                      <ProjectRowActions
                        pin={
                          canPinProjectGroup(project) ? (
                            <ProjectPinButton
                              name={project.displayName}
                              pinned={project.pinned}
                              shortcutLabel={pinShortcutLabel}
                              onToggle={() => toggleProjectGroupPin(project)}
                            />
                          ) : null
                        }
                        settings={
                          <Button
                            size="icon-xs"
                            variant="ghost-muted"
                            tabIndex={-1}
                            aria-hidden="true"
                            title={gt`Project settings for ${{ project: project.displayName }}`}
                            onPointerDown={stopRowPress}
                            onClick={(event) => {
                              handleProjectSettings(event, project);
                            }}
                          >
                            <SettingsIcon className="size-3.5" />
                          </Button>
                        }
                      />
                    </>
                  ) : (
                    <span
                      className={cn(
                        "-mx-2 -my-1 flex min-w-0 flex-1 items-center gap-2 px-2 py-1",
                        scopeGroups.length > 0 && "border-b border-border/70",
                      )}
                    >
                      {isSelected ? (
                        <span
                          data-all-projects-current=""
                          className={cn("flex items-center justify-center", ROW_SLOT)}
                        >
                          <CheckboxMark checked />
                        </span>
                      ) : (
                        <span className={ROW_SLOT} />
                      )}
                      <FolderIcon className="size-4 shrink-0" />
                      <span className="min-w-0 truncate text-sm">{label}</span>
                      {/* Keeps "All projects" as tall as the project rows. */}
                      <span className={cn("ml-auto", ROW_SLOT)} />
                    </span>
                  )}
                </ComboboxItem>
              );
            }}
          />
          {showEnvironmentFilter ? (
            <SidebarEnvironmentFilter
              label={environmentLabel}
              selectedCount={selected.length}
              environments={environments}
              excludedEnvironmentIds={excludedEnvironmentIds}
              machineByEnvironmentId={environmentMachineById}
              primaryEnvironmentId={primaryEnvironmentId}
              onChange={onChangeEnvironmentFilter}
            />
          ) : null}
        </ComboboxPopup>
      </Combobox>
    </div>
  );
};
