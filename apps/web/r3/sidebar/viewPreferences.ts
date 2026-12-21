import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";

import {
  readLocalStorageValue,
  subscribeLocalStorageKey,
  writeLocalStorageValue,
} from "~/hooks/useLocalStorage";

/** Tells the sidebar list motion to resnapshot row positions without sliding. */
export const R3_SIDEBAR_VIEW_LAYOUT_EVENT = "r3:sidebar-view-layout";

const STORAGE_KEY = "r3.sidebarView";

/** Status cards: as Appearance arranges them, without the details line, or on one line. */
export const CardRowSize = Schema.Literals(["full", "compact", "oneLine"]);
export type CardRowSize = typeof CardRowSize.Type;

/**
 * r3.0.1.2 stored collapsed rows and a details-line flag instead of row size.
 * Agent position `none` hid the icon only on a one-line card with no details line.
 */
export function migrateSidebarViewJson(raw: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return raw;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return raw;
  const record = parsed as Record<string, unknown>;
  if ("rowSize" in record) return raw;
  if (!("collapsedRows" in record || "cardDetailsLine" in record || "folderAgentIcon" in record)) {
    return raw;
  }
  let rowSize: CardRowSize = "full";
  if (record.collapsedRows === true) rowSize = "oneLine";
  else if (record.cardDetailsLine === false) rowSize = "compact";
  const position = typeof record.agentIconPosition === "string" ? record.agentIconPosition : "none";
  const hiddenOnOneLine =
    rowSize === "oneLine" && record.cardDetailsLine === false && position === "none";
  return JSON.stringify({
    rowSize,
    projectIcon: record.projectIcon !== false,
    projectName: record.projectName !== false,
    agentIcon: record.folderAgentIcon !== false && !hiddenOnOneLine,
  });
}

const R3SidebarViewSchema = Schema.Struct({
  rowSize: CardRowSize.pipe(Schema.withDecodingDefault(Effect.succeed("full" as const))),
  projectIcon: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))),
  projectName: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))),
  agentIcon: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))),
});
export type R3SidebarView = typeof R3SidebarViewSchema.Type;

const decodeSidebarView = Schema.decodeSync(Schema.fromJsonString(R3SidebarViewSchema));

export const DEFAULT_R3_SIDEBAR_VIEW = decodeSidebarView("{}");

function rawView(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

// Rows memo on their props, so every subscriber must share one object per stored value.
let cache: { readonly raw: string | null; readonly view: R3SidebarView } | null = null;

function decodeView(raw: string | null): R3SidebarView {
  if (raw === null) return DEFAULT_R3_SIDEBAR_VIEW;
  const migrated = migrateSidebarViewJson(raw);
  if (migrated === raw) {
    return readLocalStorageValue(STORAGE_KEY, DEFAULT_R3_SIDEBAR_VIEW, R3SidebarViewSchema);
  }
  return decodeSidebarView(migrated);
}

function readView(): R3SidebarView {
  const raw = rawView();
  if (cache?.raw !== raw) {
    cache = { raw, view: decodeView(raw) };
  }
  return cache.view;
}

function patchView(patch: Partial<R3SidebarView>): void {
  // Write the whole view. A function update would re-read the old blob and drop the migration.
  writeLocalStorageValue(
    STORAGE_KEY,
    { ...readView(), ...patch },
    DEFAULT_R3_SIDEBAR_VIEW,
    R3SidebarViewSchema,
  );
}

function subscribe(onStoreChange: () => void) {
  return subscribeLocalStorageKey(STORAGE_KEY, onStoreChange);
}

export function useR3SidebarView() {
  const view = useSyncExternalStore(subscribe, readView, readView);
  return [view, patchView] as const;
}
