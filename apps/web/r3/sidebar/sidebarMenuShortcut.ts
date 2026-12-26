import { useEffect, useRef } from "react";

import type { KeybindingCommand } from "@t3tools/contracts/keybindings";
import { useSidebar } from "~/components/ui/sidebar";
import { registerCommands } from "~/shortcuts/dispatcher";

export interface SidebarVisibility {
  readonly isMobile: boolean;
  readonly open: boolean;
  readonly openMobile: boolean;
}

const SLIDE_PROPERTIES = new Set(["all", "left", "right", "transform", "translate"]);

/** Click now, or expand the sidebar first and click once the slide can show the menu. */
export function sidebarMenuOpenPlan(
  state: SidebarVisibility,
): "click" | "reveal-desktop" | "reveal-mobile" {
  if (state.isMobile) return state.openMobile ? "click" : "reveal-mobile";
  return state.open ? "click" : "reveal-desktop";
}

function cssTimeMs(value: string): number {
  const match = /^([\d.]+)(ms|s)$/.exec(value.trim());
  if (!match) return 0;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return match[2] === "s" ? amount * 1000 : amount;
}

/**
 * How long the sidebar's own slide lasts. Zero means there is nothing to wait for:
 * a reduced-motion or disabled panel animation, or a transition that does not move the sidebar.
 */
export function slideTransitionMs(style: {
  readonly transitionDuration: string;
  readonly transitionProperty: string;
}): number {
  const properties = style.transitionProperty.split(",").map((part) => part.trim());
  const durations = style.transitionDuration.split(",").map(cssTimeMs);
  let longest = 0;
  for (let index = 0; index < properties.length; index += 1) {
    const property = properties[index];
    if (!property || !SLIDE_PROPERTIES.has(property)) continue;
    const duration = durations[Math.min(index, durations.length - 1)] ?? 0;
    if (duration > longest) longest = duration;
  }
  return longest;
}

interface Slide {
  readonly element: HTMLElement;
  readonly ms: number;
}

function longestSlide(trigger: HTMLElement): Slide | null {
  const sidebar = trigger.closest<HTMLElement>("[data-slot='sidebar']");
  let node: HTMLElement | null = trigger;
  let best: Slide | null = null;
  while (node) {
    const ms = slideTransitionMs(getComputedStyle(node));
    if (ms > 0 && (!best || ms > best.ms)) best = { element: node, ms };
    if (node === sidebar) break;
    node = node.parentElement;
  }
  return best;
}

function sidebarStillHidden(sidebar: HTMLElement): boolean {
  if (sidebar.hasAttribute("inert")) return true;
  // A closed mobile sheet stays mounted. Base UI marks it open with data-open.
  return sidebar.dataset.mobile === "true" && !sidebar.hasAttribute("data-open");
}

/**
 * Clicks `trigger` immediately when the sidebar is already open. Otherwise waits until the
 * collapsed sidebar is no longer inert, or the mobile sheet is open, and its slide has finished.
 * A zero-duration transition clicks on the next frame. Returns a cancel function.
 */
export function clickSidebarMenuTrigger(trigger: HTMLElement, alreadyOpen: boolean): () => void {
  if (alreadyOpen) {
    trigger.click();
    return () => {};
  }

  let cancelled = false;
  let observer: MutationObserver | null = null;
  let timer = 0;
  let slideElement: HTMLElement | null = null;
  let onEnd: ((event: TransitionEvent) => void) | null = null;
  const clearTimer = () => {
    if (!timer) return;
    window.clearTimeout(timer);
    timer = 0;
  };
  const cancel = () => {
    cancelled = true;
    observer?.disconnect();
    clearTimer();
    if (slideElement && onEnd) slideElement.removeEventListener("transitionend", onEnd);
  };
  const click = () => {
    if (cancelled) return;
    cancel();
    trigger.click();
  };
  const waitForSlide = () => {
    if (cancelled) return;
    clearTimer();
    const slide = longestSlide(trigger);
    if (!slide) {
      requestAnimationFrame(click);
      return;
    }
    slideElement = slide.element;
    onEnd = (event) => {
      if (event.target !== slide.element || !SLIDE_PROPERTIES.has(event.propertyName)) return;
      click();
    };
    slide.element.addEventListener("transitionend", onEnd);
    timer = window.setTimeout(click, slide.ms + 40);
  };
  const sidebar = trigger.closest<HTMLElement>("[data-slot='sidebar']");
  if (!sidebar || !sidebarStillHidden(sidebar)) {
    waitForSlide();
    return cancel;
  }
  observer = new MutationObserver(() => {
    if (cancelled || sidebarStillHidden(sidebar)) return;
    observer?.disconnect();
    observer = null;
    waitForSlide();
  });
  observer.observe(sidebar, {
    attributes: true,
    attributeFilter: ["inert", "data-open"],
  });
  timer = window.setTimeout(click, 1000);
  return cancel;
}

export function useSidebarMenuShortcut(
  command: Extract<KeybindingCommand, "sidebar.projectFilter" | "sidebar.viewOptions">,
  getTrigger: () => HTMLElement | null,
): void {
  const sidebar = useSidebar();
  const sidebarRef = useRef(sidebar);
  const getTriggerRef = useRef(getTrigger);
  useEffect(() => {
    sidebarRef.current = sidebar;
    getTriggerRef.current = getTrigger;
  }, [sidebar, getTrigger]);

  useEffect(() => {
    let cancel = () => {};
    const unregister = registerCommands({
      [command](event: KeyboardEvent) {
        const trigger = getTriggerRef.current();
        if (!trigger) return false;
        event.preventDefault();
        cancel();
        const current = sidebarRef.current;
        const plan = sidebarMenuOpenPlan(current);
        if (plan === "reveal-desktop") current.setOpen(true);
        if (plan === "reveal-mobile") current.setOpenMobile(true);
        cancel = clickSidebarMenuTrigger(trigger, plan === "click");
      },
    });
    return () => {
      cancel();
      unregister();
    };
  }, [command]);
}
