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

/** Where a collapsed card puts the provider icon; `none` puts it on the details line, if shown. */
export const AgentIconPosition = Schema.Literals([
  "beforeProject",
  "beforeThread",
  "beforeTime",
  "afterTime",
  "none",
]);
export type AgentIconPosition = typeof AgentIconPosition.Type;

const R3SidebarViewSchema = Schema.Struct({
  projectIcon: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))),
  projectName: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))),
  cardDetailsLine: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))),
  collapsedRows: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(false))),
  folderAgentIcon: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))),
  agentIconPosition: AgentIconPosition.pipe(
    Schema.withDecodingDefault(Effect.succeed("none" as const)),
  ),
});
export type R3SidebarView = typeof R3SidebarViewSchema.Type;

export const DEFAULT_R3_SIDEBAR_VIEW = Schema.decodeSync(
  Schema.fromJsonString(R3SidebarViewSchema),
)("{}");

function rawView(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

// Rows memo on their props, so every subscriber must share one object per stored value.
let cache: { readonly raw: string | null; readonly view: R3SidebarView } | null = null;

function readView(): R3SidebarView {
  const raw = rawView();
  if (cache?.raw !== raw) {
    cache = {
      raw,
      view: readLocalStorageValue(STORAGE_KEY, DEFAULT_R3_SIDEBAR_VIEW, R3SidebarViewSchema),
    };
  }
  return cache.view;
}

function patchView(patch: Partial<R3SidebarView>): void {
  writeLocalStorageValue(
    STORAGE_KEY,
    (current) => ({ ...current, ...patch }),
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
