// R3 Code fork (see FORK.md).
// A shortcut clicks the other trigger and never presses outside, so that menu would stay open.

import { useLayoutEffect, useRef, useSyncExternalStore } from "react";

export type SidebarHeaderPanel = "view" | "projects";

type Close = () => void;

let openPanel: SidebarHeaderPanel | null = null;
const listeners = new Set<() => void>();
const closers = new Map<SidebarHeaderPanel, Close>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function getSidebarHeaderPanel(): SidebarHeaderPanel | null {
  return openPanel;
}

export function subscribeSidebarHeaderPanel(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Opens this panel and asks the other one to close. */
export function claimSidebarHeaderPanel(panel: SidebarHeaderPanel): void {
  if (openPanel === panel) return;
  const previous = openPanel;
  openPanel = panel;
  if (previous) closers.get(previous)?.();
  emit();
}

/** Clears the slot when this panel closes itself. */
export function releaseSidebarHeaderPanel(panel: SidebarHeaderPanel): void {
  if (openPanel !== panel) return;
  openPanel = null;
  emit();
}

export function bindSidebarHeaderPanel(panel: SidebarHeaderPanel, onSuperseded: Close): () => void {
  closers.set(panel, onSuperseded);
  return () => {
    if (closers.get(panel) === onSuperseded) closers.delete(panel);
    releaseSidebarHeaderPanel(panel);
  };
}

export function resetSidebarHeaderPanelForTests(): void {
  openPanel = null;
  closers.clear();
}

export function useExclusiveSidebarHeaderPanel(
  panel: SidebarHeaderPanel,
  onSuperseded?: Close,
): boolean {
  const onSupersededRef = useRef(onSuperseded);
  const current = useSyncExternalStore(
    subscribeSidebarHeaderPanel,
    getSidebarHeaderPanel,
    () => null,
  );
  useLayoutEffect(() => {
    onSupersededRef.current = onSuperseded;
  }, [onSuperseded]);
  useLayoutEffect(() => {
    return bindSidebarHeaderPanel(panel, () => {
      onSupersededRef.current?.();
    });
  }, [panel]);
  return current === panel;
}
