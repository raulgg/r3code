// R3 Code fork (see FORK.md).
import {
  DndContext,
  type DragEndEvent,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useAtomValue } from "@effect/atom-react";
import { AuthProvidersManageScope, AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  ProviderDriverKind,
  ProviderInstanceConfig,
  ProviderInstanceId,
} from "@t3tools/contracts/providerInstance";
import { T, useGT } from "gt-react";
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, GripVerticalIcon } from "lucide-react";
import { useState } from "react";

import { useEnvironmentSettings, useUpdateEnvironmentSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { deriveProviderInstanceRows } from "../providerInstanceSettings";
import { supportsProviderOrder } from "../providerOrder";
import { providersIgnoringCheckedAtAtom, serverEnvironment } from "~/state/server";
import { useEnvironmentScope } from "~/state/session";
import { ProviderInstanceIcon } from "~/components/chat/ProviderInstanceIcon";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { providerClients } from "~/components/settings/providerDriverMeta";

export interface ProviderOrderRow {
  readonly instanceId: ProviderInstanceId;
  readonly driver: ProviderDriverKind;
  readonly explicitInstance: ProviderInstanceConfig | undefined;
}

function providerOrderName(row: ProviderOrderRow): string {
  return (
    row.explicitInstance?.displayName?.trim() ||
    providerClients.get(row.driver)?.label ||
    String(row.driver)
  );
}

function moved(
  ids: ReadonlyArray<ProviderInstanceId>,
  id: ProviderInstanceId,
  steps: number,
): ReadonlyArray<ProviderInstanceId> {
  const from = ids.indexOf(id);
  const to = from + steps;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  const next = [...ids];
  const [item] = next.splice(from, 1);
  if (item === undefined) return ids;
  next.splice(to, 0, item);
  return next;
}

function visibleOrder(
  rows: ReadonlyArray<ProviderOrderRow>,
  draft: ReadonlyArray<ProviderInstanceId>,
): ReadonlyArray<ProviderInstanceId> {
  const present = new Set(rows.map((row) => row.instanceId));
  return [
    ...draft.filter((id) => present.has(id)),
    ...rows.map((row) => row.instanceId).filter((id) => !draft.includes(id)),
  ];
}

export function ProviderOrderButton(props: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const canWrite = useEnvironmentScope(props.environmentId, AuthSettingsWriteScope);
  // Without it Settings → Providers is read-only, and the button stays hidden there.
  const canManageProviders = useEnvironmentScope(props.environmentId, AuthProvidersManageScope);
  const settings = useEnvironmentSettings(props.environmentId);
  const providers = useAtomValue(providersIgnoringCheckedAtAtom(props.environmentId));
  const serverVersion = useAtomValue(
    serverEnvironment.configValueAtom(props.environmentId),
    (config) => config?.environment.serverVersion ?? null,
  );
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ReadonlyArray<ProviderInstanceId>>([]);
  if (!canWrite || !canManageProviders || !supportsProviderOrder(serverVersion)) return null;
  const rows = deriveProviderInstanceRows(settings, providers);

  return (
    <>
      <SharedTooltipTrigger
        render={
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label={gt`Provider order`}
            onClick={() => {
              setDraft(rows.map((row) => row.instanceId));
              setOpen(true);
            }}
          >
            <ArrowUpDownIcon />
          </Button>
        }
        label={
          <>
            <T>Provider order</T>
          </>
        }
      />
      {open ? (
        <ProviderOrderDialog
          environmentId={props.environmentId}
          rows={rows}
          draft={draft}
          onDraftChange={setDraft}
          onOpenChange={setOpen}
        />
      ) : null}
    </>
  );
}

function ProviderOrderDialog(props: {
  readonly environmentId: EnvironmentId;
  readonly rows: ReadonlyArray<ProviderOrderRow>;
  readonly draft: ReadonlyArray<ProviderInstanceId>;
  readonly onDraftChange: (draft: ReadonlyArray<ProviderInstanceId>) => void;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const gt = useGT();
  const settings = useEnvironmentSettings(props.environmentId);
  const updateSettings = useUpdateEnvironmentSettings(props.environmentId);
  const providers = useAtomValue(providersIgnoringCheckedAtAtom(props.environmentId));
  const [saving, setSaving] = useState(false);
  const orderedIds = visibleOrder(props.rows, props.draft);
  const rowsById = new Map(props.rows.map((row) => [row.instanceId, row]));
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const write = (providerOrder: ReadonlyArray<ProviderInstanceId>) => {
    setSaving(true);
    updateSettings(
      { providerOrder: [...providerOrder] },
      {
        onSaved: () => {
          setSaving(false);
          props.onOpenChange(false);
        },
        onFailed: () => setSaving(false),
      },
    );
  };
  const handleDragEnd = (event: DragEndEvent) => {
    if (event.over === null || event.active.id === event.over.id) return;
    const active = String(event.active.id);
    const over = String(event.over.id);
    const from = orderedIds.indexOf(active as ProviderInstanceId);
    const to = orderedIds.indexOf(over as ProviderInstanceId);
    if (from !== -1 && to !== -1) {
      props.onDraftChange(moved(orderedIds, orderedIds[from]!, to - from));
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) props.onOpenChange(false);
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>
            <T>Provider order</T>
          </DialogTitle>
          <DialogDescription>
            <T>
              Drag a provider, or use the arrow buttons, to choose the order in the model picker;
              providers you add later go at the end.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[restrictToVerticalAxis, restrictToParentElement]}
            onDragEnd={handleDragEnd}
          >
            <SortableContext items={[...orderedIds]} strategy={verticalListSortingStrategy}>
              <ol
                aria-label={gt`Provider order`}
                className="divide-y divide-border/60 rounded-lg border border-border/60"
              >
                {orderedIds.map((instanceId, index) => {
                  const row = rowsById.get(instanceId);
                  if (row === undefined) return null;
                  const snapshot = providers.find(
                    (candidate) => candidate.instanceId === instanceId,
                  );
                  return (
                    <ProviderOrderListRow
                      key={instanceId}
                      row={row}
                      name={providerOrderName(row)}
                      position={index + 1}
                      count={orderedIds.length}
                      accentColor={snapshot?.accentColor ?? row.explicitInstance?.accentColor}
                      iconUrl={snapshot?.iconUrl}
                      disabled={saving}
                      onMove={(steps) => props.onDraftChange(moved(orderedIds, instanceId, steps))}
                    />
                  );
                })}
              </ol>
            </SortableContext>
          </DndContext>
        </DialogPanel>
        <DialogFooter>
          <div className="sm:me-auto">
            <Button
              variant="ghost"
              disabled={saving || settings.providerOrder.length === 0}
              onClick={() => write([])}
            >
              <T>Reset to default</T>
            </Button>
          </div>
          <Button variant="ghost" disabled={saving} onClick={() => props.onOpenChange(false)}>
            <T>Cancel</T>
          </Button>
          <Button disabled={saving} onClick={() => write(orderedIds)}>
            <T>Save</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function ProviderOrderListRow(props: {
  readonly row: ProviderOrderRow;
  readonly name: string;
  readonly position: number;
  readonly count: number;
  readonly accentColor: string | undefined;
  readonly iconUrl: string | undefined;
  readonly disabled: boolean;
  readonly onMove: (steps: number) => void;
}) {
  const gt = useGT();
  const { name } = props;
  const { listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: props.row.instanceId, disabled: props.disabled });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "grid grid-cols-[1rem_auto_minmax(0,1fr)_auto_auto] items-center gap-x-2 py-1.5 ps-3 pe-1.5",
        isDragging && "relative z-10 rounded-lg bg-background shadow-md",
      )}
    >
      <span className="text-xs tabular-nums text-muted-foreground">{props.position}</span>
      <ProviderInstanceIcon
        driverKind={props.row.driver}
        displayName={name}
        accentColor={props.accentColor}
        acpRegistryIconUrl={props.iconUrl}
        size="compact"
      />
      <span className="min-w-0 truncate text-sm leading-5">{name}</span>
      <span
        ref={setActivatorNodeRef}
        {...listeners}
        aria-hidden
        className="flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground/70 hover:text-foreground active:cursor-grabbing"
      >
        <GripVerticalIcon className="size-3.5" />
      </span>
      <span className="flex items-center gap-0.5">
        <Button
          size="icon-xs"
          variant="ghost-muted"
          disabled={props.disabled || props.position === 1}
          aria-label={gt`Move ${{ name }} up`}
          onClick={() => props.onMove(-1)}
        >
          <ArrowUpIcon />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost-muted"
          disabled={props.disabled || props.position === props.count}
          aria-label={gt`Move ${{ name }} down`}
          onClick={() => props.onMove(1)}
        >
          <ArrowDownIcon />
        </Button>
      </span>
    </li>
  );
}
