// R3 Code fork (see FORK.md).
// A paper: link Paper can open: a host, no username or password, and not an auth callback.
import type { Element, ElementContent, Root, Text } from "hast";

import { PAPER_LINK_ICON_SRC } from "./paperIcon";

const REJECTED_HOSTS = new Set(["auth", "figma-oauth"]);
const PAPER_LINK_ICON_STYLE = [
  `background-image:url("${PAPER_LINK_ICON_SRC}")`,
  "background-size:contain",
  "background-repeat:no-repeat",
  "background-position:center",
].join(";");
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;
const SKIP_LINKIFY = new Set(["a", "code", "pre"]);

export function isOpenablePaperUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "paper:") return false;
  if (url.username.length > 0 || url.password.length > 0) return false;
  if (url.hostname.length === 0) return false;
  // paper: is not a special scheme, so the host keeps the case it was written with.
  if (REJECTED_HOSTS.has(url.hostname.toLowerCase())) return false;
  return true;
}

function paperAnchor(href: string): Element {
  return {
    type: "element",
    tagName: "a",
    properties: { href },
    children: [{ type: "text", value: href }],
  };
}

function splitPaperText(value: string): Array<Element | Text> | null {
  const matches = value.matchAll(/\bpaper:\/\/[^\s<>)]+/gi);
  let last = 0;
  let parts: Array<Element | Text> | null = null;
  for (const match of matches) {
    const trimmed = match[0].replace(TRAILING_PUNCTUATION, "");
    if (!isOpenablePaperUrl(trimmed)) continue;
    const start = match.index ?? 0;
    parts ??= [];
    if (start > last) parts.push({ type: "text", value: value.slice(last, start) });
    parts.push(paperAnchor(trimmed));
    last = start + trimmed.length;
  }
  if (parts === null) return null;
  if (last < value.length) parts.push({ type: "text", value: value.slice(last) });
  return parts;
}

function leadingPaperLinkTextLength(text: string): number {
  const protocol = /^paper:\/\//i.exec(text)?.[0];
  if (protocol !== undefined) return protocol.length;
  // A whole code point, so a surrogate pair is not split across elements.
  return Array.from(text)[0]?.length ?? 0;
}

function paperIcon(): Element {
  // A span, not an img: chat treats img as an island and renders it as a media preview.
  return {
    type: "element",
    tagName: "span",
    properties: {
      ariaHidden: "true",
      className: [
        "ms-[0.25em]",
        "me-[0.2em]",
        "inline-block",
        "size-[14px]",
        "[vertical-align:-0.125em]",
        "rounded-sm",
      ],
      style: PAPER_LINK_ICON_STYLE,
    },
    children: [],
  };
}

function decoratePaperAnchor(anchor: Element): void {
  if ("dataPaperIcon" in anchor.properties) return;
  const href = anchor.properties.href;
  if (typeof href !== "string" || !isOpenablePaperUrl(href)) return;

  const icon = paperIcon();
  const [first, ...rest] = anchor.children;
  if (first?.type === "text" && first.value.length > 0) {
    const cut = leadingPaperLinkTextLength(first.value);
    const nowrap: Element = {
      type: "element",
      tagName: "span",
      properties: { className: ["whitespace-nowrap"] },
      children: [icon, { type: "text", value: first.value.slice(0, cut) }],
    };
    const tail = first.value.slice(cut);
    const children: Array<ElementContent> = [nowrap];
    if (tail.length > 0) children.push({ type: "text", value: tail });
    children.push(...rest);
    anchor.children = children;
  } else {
    anchor.children = [icon, ...anchor.children];
  }
  anchor.properties.dataPaperIcon = "";
}

function decoratePaperLinks(node: Root | Element): void {
  if (node.type === "element" && (node.tagName === "code" || node.tagName === "pre")) return;
  for (const child of node.children) {
    if (child.type !== "element") continue;
    if (child.tagName === "a") {
      decoratePaperAnchor(child);
      continue;
    }
    decoratePaperLinks(child);
  }
}

/** Bare paper:// text becomes a link, and each openable paper link gets the Paper icon. */
export function linkifyPaperUrls(tree: Root): void {
  const walk = (node: Root | Element) => {
    if (node.type === "element" && SKIP_LINKIFY.has(node.tagName)) return;
    const children = node.children;
    let next: typeof children | null = null;
    for (let index = 0; index < children.length; index++) {
      const child = children[index];
      if (child === undefined) continue;
      if (child.type === "text") {
        const parts = splitPaperText(child.value);
        if (parts !== null) {
          next ??= children.slice(0, index);
          next.push(...parts);
          continue;
        }
      } else if (child.type === "element") {
        walk(child);
      }
      if (next !== null) next.push(child);
    }
    if (next !== null) node.children = next;
  };
  walk(tree);
  decoratePaperLinks(tree);
}
