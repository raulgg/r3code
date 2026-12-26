// R3 Code fork (see FORK.md).
// `@t3tools/shared/markdownHast` resolves here. The real module is imported by path so this
// file is not aliased to itself. Do not call upstream sanitizeChatHast: it drops paper: links.
import type { Element, Root } from "hast";
// The web package does not depend on hast-util-sanitize; the shared package does.
import {
  sanitize,
  type Schema,
} from "../../../packages/shared/node_modules/hast-util-sanitize/index.js";
import type * as Upstream from "../../../packages/shared/src/markdownHast.ts";
import { CHAT_MARKDOWN_SANITIZE_SCHEMA } from "../../../packages/shared/src/markdownHast.ts";

import { isOpenablePaperUrl } from "./paperUrl";

export * from "../../../packages/shared/src/markdownHast.ts";

const paperChatSanitizeSchema = {
  ...CHAT_MARKDOWN_SANITIZE_SCHEMA,
  protocols: {
    ...CHAT_MARKDOWN_SANITIZE_SCHEMA.protocols,
    href: [...(CHAT_MARKDOWN_SANITIZE_SCHEMA.protocols?.href ?? []), "paper"],
  },
} satisfies Schema;

function eachElement(node: Root | Element, visit: (element: Element) => void): void {
  for (const child of node.children) {
    if (child.type !== "element") continue;
    visit(child);
    eachElement(child, visit);
  }
}

// The sanitizer compares schemes case-sensitively, and paper is only on this copy of the schema.
function lowercasePaperSchemes(tree: Root): void {
  eachElement(tree, (element) => {
    const href = element.properties.href;
    if (typeof href !== "string" || !/^paper:/i.test(href)) return;
    const lowered = href.replace(/^paper:/i, "paper:");
    if (lowered !== href) element.properties.href = lowered;
  });
}

function scrubClosedPaperHrefs(tree: Root): void {
  eachElement(tree, (element) => {
    const href = element.properties.href;
    if (typeof href !== "string" || !/^paper:/i.test(href) || isOpenablePaperUrl(href)) return;
    delete element.properties.href;
  });
}

export const sanitizeChatHast: typeof Upstream.sanitizeChatHast = (tree) => {
  lowercasePaperSchemes(tree);
  const clean = sanitize(tree, paperChatSanitizeSchema) as Root;
  scrubClosedPaperHrefs(clean);
  return clean;
};
